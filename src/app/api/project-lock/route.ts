import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { TAKEOVER_ROLES } from "@/server/calc/project-lock";
import { can } from "@/server/rbac/permissions";
import type { Role } from "@prisma/client";
import { beat, claim, getStatus, grant, release, revoke, takeOver, type LockStatus } from "@/server/services/project-lock.service";

const withRights = (status: LockStatus, role: Role) => ({ ...status, canTakeOver: (TAKEOVER_ROLES as readonly string[]).includes(role), canEdit: can(role, "takeoff.edit") });

// Who is editing a project. GET = the standing; POST { projectId, action }:
//   "claim"    "Start editing": the person becomes the project's editor if nobody holds it
//   "beat"     the open page checks in (keeps the holder's lock) and gets the standing back
//   "grant"    { userId } the editor lets somebody edit alongside them
//   "revoke"   { userId } the editor takes that back
//   "release"  "Finish editing" / the page closed
//   "takeover" a manager takes a stuck session over
export async function GET(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.view");
  if (res) return res;
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  return NextResponse.json(withRights(await getStatus(projectId, session!.user.id), session!.user.role));
}

export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.view");
  if (res) return res;
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; action?: unknown; userId?: unknown } | null;
  if (typeof body?.projectId !== "string") return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  const projectId = body.projectId;
  const userId = session!.user.id;
  const role = session!.user.role;

  if (body.action === "release") {
    await release(projectId, userId);
    return NextResponse.json(withRights(await getStatus(projectId, userId), role));
  }
  if (body.action === "takeover") {
    if (!(TAKEOVER_ROLES as readonly string[]).includes(role)) return NextResponse.json({ error: "Only a manager can take a project over." }, { status: 403 });
    return NextResponse.json(withRights(await takeOver(projectId, userId), role));
  }
  if (body.action === "grant" || body.action === "revoke") {
    if (typeof body.userId !== "string") return NextResponse.json({ error: "userId is required" }, { status: 400 });
    const r = body.action === "grant" ? await grant(projectId, userId, body.userId) : await revoke(projectId, userId, body.userId);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 403 });
    return NextResponse.json(withRights(r.status, role));
  }
  // only a role that may edit can start editing (a read-only role just looks)
  if (body.action === "claim" && can(role, "takeoff.edit")) return NextResponse.json(withRights(await claim(projectId, userId), role));
  return NextResponse.json(withRights(await beat(projectId, userId), role));
}
