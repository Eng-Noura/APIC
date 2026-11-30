import { NextResponse } from "next/server";
import { lockedMessage } from "@/server/calc/project-lock";
import { acquireForWrite, getStatus } from "@/server/services/project-lock.service";
import { prisma } from "@/server/db/client";

/**
 * Call after `requirePermission` in every route that changes a project's Part List or nests. Takes the project's edit lock
 * for this person (or renews it); returns the 423 response to send when somebody else is editing, else null.
 *
 *   const locked = await requireProjectEdit(projectId, session!.user.id);
 *   if (locked) return locked;
 */
export async function requireProjectEdit(projectId: string | null | undefined, userId: string, opts: { take?: boolean } = {}): Promise<NextResponse | null> {
  if (!projectId) return null;
  // `take: false` = only refuse while somebody else holds it, without taking it (automatic syncs that run when a page opens)
  const status = opts.take === false ? await getStatus(projectId, userId) : (await acquireForWrite(projectId, userId)).ok ? null : (await getStatus(projectId, userId));
  if (!status || !status.holder || status.mine || status.editor) return null;
  return NextResponse.json({ error: lockedMessage(status.holder.name), code: "PROJECT_LOCKED", holder: status.holder }, { status: 423 });
}

/** The project a Part List entity belongs to (null = not found: let the route answer 404 itself). */
export const projectOf = {
  part: async (id: string) => (await prisma.takeoffPart.findUnique({ where: { id }, select: { drawing: { select: { projectId: true } } } }))?.drawing.projectId ?? null,
  drawing: async (id: string) => (await prisma.takeoffDrawing.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  group: async (id: string) => (await prisma.partGroup.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  grouping: async (kind: string, id: string) =>
    (kind === "scope"
      ? await prisma.scopeItem.findUnique({ where: { id }, select: { projectId: true } })
      : await prisma.workOrderGroup.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
  trash: async (id: string) => (await prisma.takeoffPartTrash.findUnique({ where: { id }, select: { projectId: true } }))?.projectId ?? null,
};
