// One person edits a project at a time (rules: src/server/calc/project-lock.ts).
//
//   acquireForWrite  called by every change to the project's Part List / nests: takes the lock if it is free or mine,
//                    refuses when somebody else holds it
//   beat             the holder's open page checks in; every page gets the current standing back
//   release          "Finish editing", or the page closed
//   takeOver         a manager takes a stuck / forgotten session over

import { prisma } from "@/server/db/client";
import { freesAt, isActive, standing, type LockRow } from "@/server/calc/project-lock";

export interface LockStatus {
  /** who holds the project now (null = free) */
  holder: { userId: string; name: string; since: string; freesAt: string } | null;
  /** I hold it */
  mine: boolean;
}

const FREE: LockStatus = { holder: null, mine: false };
const isDuplicate = (e: unknown) => (e as { code?: string })?.code === "P2002";

async function statusOf(lock: LockRow | null, userId: string): Promise<LockStatus> {
  if (!lock || !isActive(lock)) return FREE;
  const user = await prisma.user.findUnique({ where: { id: lock.userId }, select: { name: true } });
  return {
    holder: { userId: lock.userId, name: user?.name ?? "Someone", since: new Date(lock.acquiredAt).toISOString(), freesAt: new Date(freesAt(lock)).toISOString() },
    mine: lock.userId === userId,
  };
}

export async function getStatus(projectId: string, userId: string): Promise<LockStatus> {
  return statusOf(await prisma.projectLock.findUnique({ where: { projectId } }), userId);
}

/** Takes the lock for a change (or renews it when it is already mine). `ok: false` = somebody else is editing. */
export async function acquireForWrite(projectId: string, userId: string): Promise<{ ok: true } | { ok: false; status: LockStatus }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const lock = await prisma.projectLock.findUnique({ where: { projectId } });
    const now = new Date();
    const st = standing(lock, userId, now.getTime());
    if (st === "other") return { ok: false, status: await statusOf(lock, userId) };
    if (!lock) {
      try { await prisma.projectLock.create({ data: { projectId, userId, acquiredAt: now, lastBeatAt: now, lastWriteAt: now } }); return { ok: true }; }
      catch (e) { if (isDuplicate(e)) continue; throw e; } // two people took it at the same moment: look again
    }
    // free or mine: take / renew it only if nobody changed the row since it was read (the other person may win the race)
    const hit = await prisma.projectLock.updateMany({
      where: { projectId, userId: lock.userId, lastBeatAt: lock.lastBeatAt, lastWriteAt: lock.lastWriteAt },
      data: { userId, lastBeatAt: now, lastWriteAt: now, ...(st === "free" ? { acquiredAt: now } : {}) },
    });
    if (hit.count === 1) return { ok: true };
  }
  return { ok: false, status: await getStatus(projectId, userId) };
}

/** The holder's open page checks in (keeps the lock); anybody gets the standing back. */
export async function beat(projectId: string, userId: string): Promise<LockStatus> {
  const now = new Date();
  // only the holder, and only while their last change is not older than the idle limit
  await prisma.projectLock.updateMany({ where: { projectId, userId, lastWriteAt: { gte: new Date(now.getTime() - 15 * 60_000) } }, data: { lastBeatAt: now } });
  return getStatus(projectId, userId);
}

/** The holder lets go (or `force`: a manager frees a project that somebody else forgot). */
export async function release(projectId: string, userId: string, force = false): Promise<void> {
  await prisma.projectLock.deleteMany({ where: force ? { projectId } : { projectId, userId } });
}

/** A manager takes the project over from its holder. */
export async function takeOver(projectId: string, userId: string): Promise<LockStatus> {
  const now = new Date();
  await prisma.projectLock.upsert({
    where: { projectId },
    update: { userId, acquiredAt: now, lastBeatAt: now, lastWriteAt: now },
    create: { projectId, userId, acquiredAt: now, lastBeatAt: now, lastWriteAt: now },
  });
  return getStatus(projectId, userId);
}
