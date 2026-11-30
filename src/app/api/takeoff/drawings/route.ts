import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireProjectEdit } from "@/server/api/project-guard";
import { takeoffDrawingSchema } from "@/server/validators/takeoff";
import { createDrawing, listDrawingsForProject } from "@/server/services/takeoff.service";

export async function GET(req: NextRequest) {
  const { res } = await requirePermission("takeoff.view");
  if (res) return res;
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  return NextResponse.json(await listDrawingsForProject(projectId));
}

export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.create");
  if (res) return res;

  const body = await req.json();
  const parsed = takeoffDrawingSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const locked = await requireProjectEdit(parsed.data.projectId, session!.user.id);
  if (locked) return locked;
  const drawing = await createDrawing(parsed.data, session!.user.id);
  return NextResponse.json(drawing, { status: 201 });
}
