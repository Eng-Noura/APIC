import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { TAKEOVER_ROLES } from "@/server/calc/project-lock";
import { beat, getStatus, release, takeOver, type LockStatus } from "@/server/services/project-lock.service";

const withRights = (status: LockStatus, role: string) => ({ ...status, canTakeOver: (TAKEOVER_ROLES as readonly string[]).includes(role) });

// Who is editing a project. GET = the standing; POST { projectId, action }:
//   "beat"     the open page checks in (keeps the holder's lock) and gets the standing back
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
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; action?: unknown } | null;
  if (typeof body?.projectId !== "string") return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  const userId = session!.user.id;
  if (body.action === "release") {
    await release(body.projectId, userId);
    return NextResponse.json(withRights(await getStatus(body.projectId, userId), session!.user.role));
  }
  if (body.action === "takeover") {
    if (!(TAKEOVER_ROLES as readonly string[]).includes(session!.user.role)) return NextResponse.json({ error: "Only a manager can take a project over." }, { status: 403 });
    return NextResponse.json(withRights(await takeOver(body.projectId, userId), session!.user.role));
  }
  return NextResponse.json(withRights(await beat(body.projectId, userId), session!.user.role));
}
