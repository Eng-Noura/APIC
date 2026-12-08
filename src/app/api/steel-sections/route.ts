import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/server/api/guard";
import { prisma } from "@/server/db/client";
import { sectionKey } from "@/server/calc/steel-sections";

// The company's own sections (the standard tables live in code). Anyone who can see the Part List reads them,
// anyone who can create parts adds / corrects one, anyone who can edit parts removes one.
export async function GET() {
  const { res } = await requirePermission("takeoff.view");
  if (res) return res;
  const rows = await prisma.steelSection.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json(rows.map((r) => ({ id: r.id, name: r.name, weightPerMeter: r.weightPerMeter, paintAreaPerMeter: r.paintAreaPerMeter })));
}

const createSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  weightPerMeter: z.number().positive("Weight per metre must be more than 0").max(5000),
  paintAreaPerMeter: z.number().positive().max(100).nullable().optional(),
});

// Saving a name that already exists (custom) updates its weight.
export async function POST(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.create");
  if (res) return res;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid section" }, { status: 400 });
  const { name, weightPerMeter, paintAreaPerMeter } = parsed.data;
  const nameKey = sectionKey(name);
  const row = await prisma.steelSection.upsert({
    where: { nameKey },
    create: { name, nameKey, weightPerMeter, paintAreaPerMeter: paintAreaPerMeter ?? null, createdById: session!.user.id },
    update: { name, weightPerMeter, paintAreaPerMeter: paintAreaPerMeter ?? null },
  });
  return NextResponse.json({ id: row.id, name: row.name, weightPerMeter: row.weightPerMeter, paintAreaPerMeter: row.paintAreaPerMeter }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  await prisma.steelSection.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}
