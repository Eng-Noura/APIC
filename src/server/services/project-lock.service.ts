// Who may change a project (rules: src/server/calc/project-lock.ts).
//
//   claim            the person presses "Start editing": they become the project's editor if nobody holds it, otherwise they only look
//   acquireForWrite  called by every change to the project's Part List / nests: takes the lock if it is free or mine (or
//                    renews it when the holder let me edit), refuses when somebody else holds it
//   beat             the open page checks in (the holder's check-in keeps the lock); every page gets the current standing back
//   grant / revoke   the holder lets somebody edit alongside them, or takes it back
//   release          "Finish editing", or the page closed: the holder's lock (and everybody's permission with it) ends
//   takeOver         a manager takes a stuck / forgotten session over

import { prisma } from "@/server/db/client";
import { can } from "@/server/rbac/permissions";
import { IDLE_MS, freesAt, isActive, standing, viewersOf, type LockRow } from "@/server/calc/project-lock";

export interface PersonRef { userId: string; name: string }

export interface LockStatus {
  /** who holds the project now (null = free) */
  holder: { userId: string; name: string; since: string; freesAt: string } | null;
  /** I hold it: I am the project's editor */
  mine: boolean;
  /** the holder let me edit alongside them */
  editor: boolean;
  /** the people the holder let in */
  coEditors: PersonRef[];
  /** people looking at the project right now (only filled in for the holder, who can let them in) */
  viewers: PersonRef[];
}

const FREE: LockStatus = { holder: null, mine: false, editor: false, coEditors: [], viewers: [] };
const isDuplicate = (e: unknown) => (e as { code?: string })?.code === "P2002";

async function namesOf(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}

async function statusOf(lock: LockRow | null, projectId: string, userId: string): Promise<LockStatus> {
  if (!lock || !isActive(lock)) return FREE;
  const mine = lock.userId === userId;
  const viewerRows = mine ? viewersOf(await prisma.projectViewer.findMany({ where: { projectId }, select: { userId: true, lastSeenAt: true } }), lock) : [];
  const coEditors = lock.coEditors ?? [];
  const names = await namesOf([lock.userId, ...coEditors, ...viewerRows.map((v) => v.userId)]);
  const person = (id: string): PersonRef => ({ userId: id, name: names.get(id) ?? "Someone" });
  return {
    holder: { userId: lock.userId, name: names.get(lock.userId) ?? "Someone", since: new Date(lock.acquiredAt).toISOString(), freesAt: new Date(freesAt(lock)).toISOString() },
    mine,
    editor: !mine && coEditors.includes(userId),
    coEditors: coEditors.map(person),
    viewers: viewerRows.map((v) => person(v.userId)),
  };
}

export async function getStatus(projectId: string, userId: string): Promise<LockStatus> {
  return statusOf(await prisma.projectLock.findUnique({ where: { projectId } }), projectId, userId);
}

/** Notes that this person has the project open (the holder sees who is looking). */
async function touchViewer(projectId: string, userId: string): Promise<void> {
  const now = new Date();
  await prisma.projectViewer.upsert({
    where: { projectId_userId: { projectId, userId } },
    update: { lastSeenAt: now },
    create: { projectId, userId, lastSeenAt: now },
  });
  if (Math.random() < 0.05) await prisma.projectViewer.deleteMany({ where: { lastSeenAt: { lt: new Date(Date.now() - 24 * 3600 * 1000) } } }); // housekeeping
}

/** Takes the lock for a change (a fallback for a page that did not press "Start editing"; or renews it when it is already mine / I was let in). `ok: false` = somebody else is editing. */
export async function acquireForWrite(projectId: string, userId: string): Promise<{ ok: true } | { ok: false; status: LockStatus }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const lock = await prisma.projectLock.findUnique({ where: { projectId } });
    const now = new Date();
    const st = standing(lock, userId, now.getTime());
    if (st === "other") return { ok: false, status: await statusOf(lock, projectId, userId) };
    if (st === "editor") {
      // let in by the holder: my changes keep the holder's session from going idle
      await prisma.projectLock.updateMany({ where: { projectId, userId: lock!.userId }, data: { lastWriteAt: now } });
      return { ok: true };
    }
    if (!lock) {
      try { await prisma.projectLock.create({ data: { projectId, userId, acquiredAt: now, lastBeatAt: now, lastWriteAt: now } }); return { ok: true }; }
      catch (e) { if (isDuplicate(e)) continue; throw e; } // two people took it at the same moment: look again
    }
    // free or mine: take / renew it only if nobody changed the row since it was read (the other person may win the race)
    const hit = await prisma.projectLock.updateMany({
      where: { projectId, userId: lock.userId, lastBeatAt: lock.lastBeatAt, lastWriteAt: lock.lastWriteAt },
      data: { userId, lastBeatAt: now, lastWriteAt: now, ...(st === "free" ? { acquiredAt: now, coEditors: { set: [] } } : {}) },
    });
    if (hit.count === 1) return { ok: true };
  }
  return { ok: false, status: await getStatus(projectId, userId) };
}

/** The person pressed "Start editing": its editor if nobody holds it, otherwise they keep looking. Returns the standing. */
export async function claim(projectId: string, userId: string): Promise<LockStatus> {
  await touchViewer(projectId, userId);
  await acquireForWrite(projectId, userId); // refused = somebody else holds it: the person just looks
  return getStatus(projectId, userId);
}

/** An open page checks in (keeps the holder's lock); anybody gets the standing back. */
export async function beat(projectId: string, userId: string): Promise<LockStatus> {
  const now = new Date();
  await touchViewer(projectId, userId);
  // only the holder, and only while their last change is not older than the idle limit
  await prisma.projectLock.updateMany({ where: { projectId, userId, lastWriteAt: { gte: new Date(now.getTime() - IDLE_MS) } }, data: { lastBeatAt: now } });
  return getStatus(projectId, userId);
}

export type GrantResult = { ok: true; status: LockStatus } | { ok: false; error: string };

/** The holder lets somebody edit alongside them. */
export async function grant(projectId: string, ownerId: string, targetId: string): Promise<GrantResult> {
  const lock = await prisma.projectLock.findUnique({ where: { projectId } });
  if (standing(lock, ownerId) !== "mine") return { ok: false, error: "Only the person editing this project can let others edit." };
  if (targetId === ownerId) return { ok: false, error: "You are already editing." };
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { active: true, role: true } });
  if (!target?.active) return { ok: false, error: "That person was not found." };
  if (!can(target.role, "takeoff.edit")) return { ok: false, error: "That person's role cannot edit the Part List." };
  const list = Array.from(new Set([...(lock!.coEditors ?? []), targetId]));
  await prisma.projectLock.updateMany({ where: { projectId, userId: ownerId }, data: { coEditors: { set: list } } });
  return { ok: true, status: await getStatus(projectId, ownerId) };
}

/** The holder takes the permission back. */
export async function revoke(projectId: string, ownerId: string, targetId: string): Promise<GrantResult> {
  const lock = await prisma.projectLock.findUnique({ where: { projectId } });
  if (standing(lock, ownerId) !== "mine") return { ok: false, error: "Only the person editing this project can change who edits." };
  const list = (lock!.coEditors ?? []).filter((id) => id !== targetId);
  await prisma.projectLock.updateMany({ where: { projectId, userId: ownerId }, data: { coEditors: { set: list } } });
  return { ok: true, status: await getStatus(projectId, ownerId) };
}

/** The holder lets go (or `force`: a manager frees a project that somebody else forgot). Everybody's permission ends with it. */
export async function release(projectId: string, userId: string, force = false): Promise<void> {
  await prisma.projectLock.deleteMany({ where: force ? { projectId } : { projectId, userId } });
  if (!force) await prisma.projectViewer.deleteMany({ where: { projectId, userId } });
}

/** A manager takes the project over from its holder. */
export async function takeOver(projectId: string, userId: string): Promise<LockStatus> {
  const now = new Date();
  await prisma.projectLock.upsert({
    where: { projectId },
    update: { userId, acquiredAt: now, lastBeatAt: now, lastWriteAt: now, coEditors: { set: [] } },
    create: { projectId, userId, acquiredAt: now, lastBeatAt: now, lastWriteAt: now },
  });
  return getStatus(projectId, userId);
}
