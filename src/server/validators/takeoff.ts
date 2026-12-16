import { z } from "zod";

export const takeoffDrawingSchema = z.object({
  projectId: z.string().min(1, "Project is required"),
  drawingNumber: z.string().min(1, "Drawing number is required"),
  title: z.string().min(1, "Title is required"),
  weightFromDwg: z.number().nonnegative().optional().nullable(),
});
export type TakeoffDrawingInput = z.infer<typeof takeoffDrawingSchema>;

const commonFields = {
  drawingId: z.string().min(1),
  itemNo: z.number().int().nonnegative(),
  description: z.string().min(1, "Description is required"),
  // Per-part material — the authoritative material for THIS part. Optional
  // because existing rows predate this field; a part with no material is
  // treated as "Missing material" by the nesting grouping logic, never
  // silently inherited from anything else.
  material: z.string().trim().min(1).optional().nullable(),
  side: z.enum(["INTERNAL", "EXTERNAL", "BOTH"]).default("EXTERNAL"),
  qty: z.number().int().positive(),
  paintSides: z.union([z.literal(1), z.literal(2)]).default(2),
  buyWeightKg: z.number().nonnegative().optional().nullable(),
  // BOQ grouping. For a grouped part the server derives `qty` (group qty x qtyPerAssembly). On update, a field left
  // OUT keeps its stored value; `groupId: null` takes the part out of its assembly.
  groupId: z.string().min(1).optional().nullable(),
  posNo: z.string().trim().max(40).optional().nullable(),
  qtyPerAssembly: z.number().int().positive().optional(),
  remark: z.string().trim().max(500).optional().nullable(),
};

const plateSchema = z.object({
  ...commonFields,
  partType: z.literal("PLATE"),
  thicknessMm: z.number().positive("Thickness is required"),
  geometry: z.object({
    width: z.number().positive("Width is required"),
    length: z.number().positive("Length is required"),
    cutoffFormula: z.string().max(200).optional().nullable(),
    // "1D" = a flat bar: cut to length from stock bars in 1D Nesting instead of nested on a sheet
    nestAs: z.literal("1D").optional().nullable(),
    // The typed-in shape (mm) of a curved plate. The sizes above are only its bounding box, so 2D Nesting uses this to draw
    // the real outline without a DXF. Without it the part would stay "needs a DXF" and never reach the nest.
    nestShape: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("circle"), d: z.number().positive(), hole: z.number().positive().optional() }),
      z.object({ kind: z.literal("triangle"), a: z.number().positive(), b: z.number().positive(), angle: z.number().positive().lt(180), hole: z.number().positive().optional() }),
      z.object({ kind: z.literal("trapezoid"), a: z.number().positive(), b: z.number().positive(), h: z.number().positive(), right: z.boolean().optional(), hole: z.number().positive().optional() }),
      z.object({ kind: z.literal("arc"), r: z.number().min(0), w: z.number().positive(), angle: z.number().positive().max(360), hole: z.number().positive().optional() }),
    ]).optional().nullable(),
  }),
  areaFormula: z.string().max(300).optional().nullable(),
});

const coneSchema = z.object({
  ...commonFields,
  partType: z.literal("CONE"),
  thicknessMm: z.number().positive("Thickness is required"),
  geometry: z.object({
    d1: z.number().positive("D1 is required"),
    d2: z.number().positive("D2 is required"),
    height: z.number().positive("Height is required"),
  }),
  areaFormula: z.string().max(300).optional().nullable(),
});

const pipeSchema = z.object({
  ...commonFields,
  partType: z.literal("PIPE"),
  thicknessMm: z.number().positive("Thickness is required"),
  geometry: z.object({
    od: z.number().positive("OD is required"),
    length: z.number().positive("Length is required"),
  }),
  areaFormula: z.string().max(300).optional().nullable(),
});

const hotRolledSchema = z.object({
  ...commonFields,
  partType: z.literal("HOT_ROLLED"),
  thicknessMm: z.number().positive().optional().nullable(),
  geometry: z.object({
    profile: z.string().min(1, "Profile is required"),
    length: z.number().positive("Length is required"),
    weightPerMeter: z.number().positive("Weight per metre is required"),
    paintAreaPerMeter: z.number().nonnegative().optional().nullable(),
  }),
  areaFormula: z.string().optional().nullable(),
});

// Bought-out item: priced per unit, never nested. The weight is optional.
const accessorySchema = z.object({
  ...commonFields,
  partType: z.literal("ACCESSORY"),
  thicknessMm: z.number().positive().optional().nullable(),
  geometry: z.object({
    unit: z.string().trim().min(1, "Unit is required").max(20),
    unitWeightKg: z.number().nonnegative().optional().nullable(),
  }),
  areaFormula: z.string().optional().nullable(),
});

export const takeoffPartSchema = z.discriminatedUnion("partType", [
  plateSchema,
  coneSchema,
  pipeSchema,
  hotRolledSchema,
  accessorySchema,
]);
export type TakeoffPartInputData = z.infer<typeof takeoffPartSchema>;
