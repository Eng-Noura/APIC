import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit, projectOf } from "@/server/api/project-guard";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { deletePart, updatePart } from "@/server/services/takeoff.service";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const { id } = await params;
  const locked = await requireProjectEdit(await projectOf.part(id), session!.user.id);
  if (locked) return locked;

  const body = await req.json();
  const parsed = takeoffPartSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const part = await updatePart(id, parsed.data, session!.user.id);
  return NextResponse.json(part);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("takeoff.delete");
  if (res) return res;
  const { id } = await params;
  const locked = await requireProjectEdit(await projectOf.part(id), session!.user.id);
  if (locked) return locked;
  try {
    const { trashId, undoId } = await deletePart(id, session!.user.id);
    // `undoId` = the Ctrl+Z step of this delete (the toast's "Undo"); `trashId` = the copy kept in the Trash
    return NextResponse.json({ ok: true, trashId, undoId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete part";
    if (message === "NOT_FOUND") return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
