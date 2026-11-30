import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit, projectOf } from "@/server/api/project-guard";
import { deleteDrawing } from "@/server/services/takeoff.service";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, res } = await requirePermission("takeoff.delete");
  if (res) return res;
  const { id } = await params;
  const locked = await requireProjectEdit(await projectOf.drawing(id), session!.user.id);
  if (locked) return locked;
  await deleteDrawing(id, session!.user.id);
  return NextResponse.json({ ok: true });
}
