"use client";

import { Circle as CircleIcon, Plus, Square, Triangle as TriangleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { coneFlat, cylPartFlat, manualPartName } from "../engine";
import { ManualForm } from "../manual-form";
import { selectCls, Field } from "./field";
import { StripThumb } from "./part-thumbs";
import { TrapezoidIcon, ConeIcon, CylinderIcon, CylPartIcon, ArcIcon } from "./shape-icons";

import type { ManualPartState } from "../hooks/use-manual-part";

/** The "Add part by dimensions" popup. */
export function ManualPartDialog({ manual }: { manual: ManualPartState }) {
  const { manualOpen, setManualOpen, mf, setMf, mfShape, mfGeo, mfTouched, mfNoHole, addManual } = manual;
  return (
    <Dialog open={manualOpen} onOpenChange={setManualOpen}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Add part by dimensions</DialogTitle>
          <DialogDescription>Type the size of the part (mm) and it is added to the list, ready to nest.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ["rect", "Rectangle", Square],
              ["triangle", "Triangle", TriangleIcon],
              ["trapezoid", "Trapezoid", TrapezoidIcon],
              ["circle", "Circle", CircleIcon],
              ["cone", "Cone", ConeIcon],
              ["cylinder", "Cylinder", CylinderIcon],
              ["cylpart", "Cylinder part", CylPartIcon],
              ["arc", "Arc", ArcIcon],
            ] as const
          ).map(([k, label, Icon]) => (
            <Button key={k} type="button" variant={mf.kind === k ? "default" : "outline"} onClick={() => setMf({ ...mf, kind: k })}>
              <Icon /> {label}
            </Button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_11.5rem]">
          <div className="space-y-3">
            {mf.kind === "rect" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Length (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.w} onChange={(e) => setMf({ ...mf, w: e.target.value })} /></Field>
                <Field label="Width (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.h} onChange={(e) => setMf({ ...mf, h: e.target.value })} /></Field>
              </div>
            )}
            {mf.kind === "triangle" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Side 1 (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.a} onChange={(e) => setMf({ ...mf, a: e.target.value })} /></Field>
                <Field label="Side 2 (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.b} onChange={(e) => setMf({ ...mf, b: e.target.value })} /></Field>
                <Field label="Angle between (°)"><Input type="number" min={0} max={180} step="any" inputMode="decimal" value={mf.angle} onChange={(e) => setMf({ ...mf, angle: e.target.value })} /></Field>
              </div>
            )}
            {mf.kind === "trapezoid" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Bottom base (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.tzA} onChange={(e) => setMf({ ...mf, tzA: e.target.value })} /></Field>
                  <Field label="Top base (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.tzB} onChange={(e) => setMf({ ...mf, tzB: e.target.value })} /></Field>
                  <Field label="Height (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.tzH} onChange={(e) => setMf({ ...mf, tzH: e.target.value })} /></Field>
                </div>
                <Field label="Sides">
                  <select className={selectCls} value={mf.tzRight ? "right" : "sym"} onChange={(e) => setMf({ ...mf, tzRight: e.target.value === "right" })}>
                    <option value="sym">Symmetric (both sides lean the same)</option>
                    <option value="right">Right-angled (left side at 90°)</option>
                  </select>
                </Field>
              </>
            )}
            {mf.kind === "circle" && (
              <Field label="Diameter (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.d} onChange={(e) => setMf({ ...mf, d: e.target.value })} /></Field>
            )}

            {mf.kind === "cone" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Bottom Ø (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.coneD1} onChange={(e) => setMf({ ...mf, coneD1: e.target.value })} /></Field>
                  <Field label="Top Ø (mm)"><Input type="number" min={0} step="any" inputMode="decimal" placeholder="0 = pointed" value={mf.coneD2} onChange={(e) => setMf({ ...mf, coneD2: e.target.value })} /></Field>
                  <Field label="Height (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.coneH} onChange={(e) => setMf({ ...mf, coneH: e.target.value })} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">The cone is added <b>flattened</b> (unrolled): a circle sector, or a ring sector if the top Ø is more than 0.</p>
              </>
            )}

            {mf.kind === "cylinder" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Diameter Ø (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.cylD} onChange={(e) => setMf({ ...mf, cylD: e.target.value })} /></Field>
                  <Field label="Height (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.cylH} onChange={(e) => setMf({ ...mf, cylH: e.target.value })} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">The cylinder is added <b>flattened</b> (unrolled): a rectangle π × Ø long. Type the mean (neutral-line) Ø if the thickness matters.</p>
              </>
            )}
            {mf.kind === "cylpart" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Radius R (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus value={mf.cpR} onChange={(e) => setMf({ ...mf, cpR: e.target.value })} /></Field>
                  <Field label={mf.cpCut ? "Height – left end (mm)" : "Height (mm)"}><Input type="number" min={0} step="any" inputMode="decimal" value={mf.cpH} onChange={(e) => setMf({ ...mf, cpH: e.target.value })} /></Field>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={mf.cpCut} onCheckedChange={(v) => setMf({ ...mf, cpCut: v === true, cpBy: v !== true && mf.cpBy === "slope" ? "chord" : mf.cpBy })} />
                  Cut off at an angle (one end taller than the other)
                </label>
                {mf.cpCut && (
                  <Field label="Height – right end (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.cpH2} onChange={(e) => setMf({ ...mf, cpH2: e.target.value })} /></Field>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Field label="The piece is given by">
                    <select className={selectCls} value={mf.cpBy} onChange={(e) => setMf({ ...mf, cpBy: e.target.value as ManualForm["cpBy"] })}>
                      <option value="chord">Chord length (straight across)</option>
                      <option value="arc">Arc length (along the curve)</option>
                      <option value="angle">Angle around the cylinder (°)</option>
                      {mf.cpCut && <option value="slope">Cut angle in the flat pattern (°)</option>}
                    </select>
                  </Field>
                  <Field label={mf.cpBy === "angle" ? "Angle (°)" : mf.cpBy === "slope" ? "Cut angle (°)" : mf.cpBy === "arc" ? "Arc length (mm)" : "Chord (mm)"}>
                    <Input type="number" min={0} step="any" inputMode="decimal" value={mf.cpV} onChange={(e) => setMf({ ...mf, cpV: e.target.value })} />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">A rolled plate, added <b>flattened</b>: a rectangle (arc length) × height{mf.cpCut ? ", or a right trapezoid when it is cut off at an angle" : ""}. Type the mean (neutral-line) R if the thickness matters.</p>
              </>
            )}
            {mf.kind === "arc" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Inner radius (mm)"><Input type="number" min={0} step="any" inputMode="decimal" autoFocus placeholder="0 = pie slice" value={mf.arcR} onChange={(e) => setMf({ ...mf, arcR: e.target.value })} /></Field>
                  <Field label="Strip width (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.arcW} onChange={(e) => setMf({ ...mf, arcW: e.target.value })} /></Field>
                  <Field label="Angle (°)"><Input type="number" min={0} max={359.99} step="any" inputMode="decimal" value={mf.arcAngle} onChange={(e) => setMf({ ...mf, arcAngle: e.target.value })} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">A curved strip (ring sector). The width is measured along the radius and the ends are cut along the radius.</p>
              </>
            )}

            {!mfNoHole && (
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={mf.hasHole} onCheckedChange={(v) => setMf({ ...mf, hasHole: v === true })} />
                Has a round hole{mf.kind === "triangle" || mf.kind === "trapezoid" ? " (in the middle of the shape)" : " (in the middle)"}
              </label>
              {mf.hasHole && (
                <Field label="Hole diameter (mm)">
                  <Input type="number" min={0} step="any" inputMode="decimal" value={mf.hole} onChange={(e) => setMf({ ...mf, hole: e.target.value })} />
                </Field>
              )}
            </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <Field label="Thickness (mm)"><Input type="number" min={0} step="any" inputMode="decimal" value={mf.th} onChange={(e) => setMf({ ...mf, th: e.target.value })} /></Field>
              <Field label="Material"><Input type="text" placeholder="e.g. S235" value={mf.material} onChange={(e) => setMf({ ...mf, material: e.target.value })} /></Field>
              <Field label="Quantity"><Input type="number" min={1} step={1} value={mf.qty} onChange={(e) => setMf({ ...mf, qty: e.target.value })} /></Field>
            </div>
            <Field label="Name (optional)">
              <Input type="text" placeholder={"error" in mfGeo ? "e.g. Base plate" : manualPartName(mfShape)} value={mf.name} onChange={(e) => setMf({ ...mf, name: e.target.value })} />
            </Field>
          </div>

          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-border bg-secondary/30 p-2">
            {"error" in mfGeo ? (
              <p className={`text-center text-xs ${mfTouched ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>
                {mfTouched ? mfGeo.error : "The part is drawn here as you type."}
              </p>
            ) : (
              <>
                <StripThumb g={{ ...mfGeo, id: 3, sn: 0, name: "", qty: 1, th: 0, material: "" }} w={168} h={112} />
                <p className="text-center text-xs text-muted-foreground">
                  {mfGeo.w.toFixed(1)} × {mfGeo.h.toFixed(1)} mm
                  <br />
                  area {Math.round(mfGeo.area)} mm²
                  {mfShape.kind === "arc" && (
                    <>
                      <br />
                      outer R {Math.round((mfShape.r + mfShape.w) * 100) / 100} · mid arc {Math.round(((mfShape.r + mfShape.w / 2) * mfShape.angle * Math.PI) / 180 * 100) / 100} mm
                    </>
                  )}
                  {mfShape.kind === "cylpart" && (() => {
                    const f = cylPartFlat(mfShape);
                    const r2 = (n: number) => Math.round(n * 100) / 100;
                    return "error" in f ? null : (
                      <>
                        <br />
                        {r2(f.info.angle)}° · arc {r2(f.info.arc)} · chord {r2(f.info.chord)} · rise {r2(f.info.rise)}
                      </>
                    );
                  })()}
                  {mfShape.kind === "cylinder" && (
                    <>
                      <br />
                      π × Ø = {Math.round(Math.PI * mfShape.d * 100) / 100} mm
                    </>
                  )}
                  {mfShape.kind === "cone" && (() => {
                    const f = coneFlat(mfShape.d1, mfShape.d2, mfShape.h);
                    return "error" in f ? null : (
                      <>
                        <br />
                        flat: R {(Math.round(f.R * 100) / 100)}{f.r > 0 ? ` / r ${(Math.round(f.r * 100) / 100)}` : ""} · {(Math.round(f.angle * 100) / 100)}°
                      </>
                    );
                  })()}
                </p>
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => setManualOpen(false)}>Cancel</Button>
          <Button variant="outline" disabled={"error" in mfGeo} onClick={() => void addManual(true)} title="Add this part and keep the window open for the next one">
            Add &amp; add another
          </Button>
          <Button disabled={"error" in mfGeo} onClick={() => void addManual(false)}>
            <Plus /> Add part
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
