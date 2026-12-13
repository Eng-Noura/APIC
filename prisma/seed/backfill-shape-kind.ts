// Fills shapeKind / shapeDims for parts whose DXF was uploaded before shapes were read (the rows copied by the migration
// 20261214090000_dxf_into_takeoff_parts). Safe to run again: it only touches valid DXF parts that have no shapeKind yet.
//
//   npx tsx prisma/seed/backfill-shape-kind.ts

import { Prisma, PrismaClient } from "@prisma/client";
import { detectShape } from "../../src/server/calc/dxf-shape";

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.takeoffPart.findMany({ where: { dxfValid: true, shapeKind: null }, select: { id: true, dxfGeometry: true } });
  let done = 0;
  for (const r of rows) {
    const outer = (r.dxfGeometry as { outer?: { x: number; y: number }[] } | null)?.outer;
    const shape = detectShape(outer);
    await prisma.takeoffPart.update({ where: { id: r.id }, data: { shapeKind: shape.kind, shapeDims: shape.dims ?? Prisma.DbNull } });
    done++;
  }
  console.log(`${done} part(s) updated.`);
}

main().finally(() => prisma.$disconnect());
