"use client";
// The one way to add a part to the Part List: the same "Add part by dimensions" dialog the 2D nest uses (pick a shape, type its
// size in mm, see it drawn), plus every field the old "Add Item" form had (Item No., Side, Paint, Pos. no., Remark, the area
// formula, cut-outs and the equation preview). The Item No. is automatic (next free number; an edited part keeps its own). The same window also edits a part. 1D (section / pipe) and Accessories use the same window with their own fields.
import * as React from "react";
import { Circle as CircleIcon, Loader2, Lock, Pencil, Plus, Sigma, Square, Triangle as TriangleIcon } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildDefaultAreaFormula, computeTakeoffPart, explainTakeoffPart } from "@/server/calc/takeoff";
import { loopsToDxf } from "@/server/calc/dxf-out";
import { buildManualShape, manualPartName, type ManualShape } from "@/features/nesting/nest-boost/engine";
import { shapeToPart, type ShapeName } from "./parts-excel";
import { useSteelSections } from "./use-steel-sections";
import { isRodProfile } from "@/features/nesting/part-routing";
import { areaPerMeterOf, weightPerMeterOf } from "@/features/nesting/report/profile-weight";
import type { PartSide, PartType, TakeoffPartRow } from "./types";

type Tab = "2D" | "1D" | "ACC";
type ShapeInput = Parameters<typeof shapeToPart>[2];

const iconCls = "h-4 w-4";
const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={iconCls} aria-hidden="true">{children}</svg>
);
const TrapezoidIcon = () => <Svg><path d="M7 5h10l4 14H3z" /></Svg>;
const ConeIcon = () => <Svg><path d="M12 3 4 18" /><path d="M12 3l8 15" /><ellipse cx="12" cy="18" rx="8" ry="3" /></Svg>;
const CylinderIcon = () => <Svg><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /></Svg>;
const CylPartIcon = () => <Svg><path d="M5 6c4-2 10-2 14 0v12c-4-2-10-2-14 0z" /><path d="M5 6c4 2 10 2 14 0" /></Svg>;
const ArcIcon = () => <Svg><path d="M2.5 15C6 7 18 7 21.5 15l-4 1.5C15 12 9 12 6.5 16.5z" /></Svg>;

const SHAPE_BUTTONS: [ShapeName, React.ReactNode][] = [
  ["Rectangle", <Square key="r" className={iconCls} />],
  ["Triangle", <TriangleIcon key="t" className={iconCls} />],
  ["Trapezoid", <TrapezoidIcon key="z" />],
  ["Circle", <CircleIcon key="c" className={iconCls} />],
  ["Cone", <ConeIcon key="o" />],
  ["Cylinder", <CylinderIcon key="y" />],
  ["Cylinder part", <CylPartIcon key="p" />],
  ["Arc", <ArcIcon key="a" />],
];

interface F {
  itemNo: string; description: string; material: string; qty: string; side: PartSide; paintSides: "1" | "2"; posNo: string; remark: string;
  thk: string;
  // 2D shapes (mm)
  shape: ShapeName | "Custom"; // "Custom" = a stored plate whose area formula is not a plain shape: its formula is kept
  length: string; width: string; a: string; b: string; angle: string; d1: string; d2: string; height: string; height2: string; radius: string;
  cpBy: "Chord" | "Arc" | "Angle" | "Slope"; cpCut: boolean; cpValue: string;
  hasHole: boolean; hole: string; cutouts: string;
  /** Rectangle only: cut it as a flat bar (1D) instead of nesting it on a sheet. */
  asBar: boolean;
  // 1D
  kind1d: "HOT_ROLLED" | "PIPE";
  profile: string; hrLength: string; kgPerM: string; paintPerM: string;
  od: string; pipeLength: string;
  // accessory
  unit: string; unitWeight: string;
}

const emptyForm = (itemNo: number, shape: F["shape"] = "Rectangle", kind1d: F["kind1d"] = "HOT_ROLLED"): F => ({
  itemNo: String(itemNo), description: "", material: "", qty: "1", side: "EXTERNAL", paintSides: "2", posNo: "", remark: "", thk: "",
  shape, length: "", width: "", a: "", b: "", angle: "90", d1: "", d2: "", height: "", height2: "", radius: "",
  cpBy: "Chord", cpCut: false, cpValue: "", hasHole: false, hole: "", cutouts: "", asBar: false,
  kind1d, profile: "", hrLength: "", kgPerM: "", paintPerM: "", od: "", pipeLength: "", unit: "pcs", unitWeight: "",
});

const tabOfType = (t: PartType): Tab => (t === "PLATE" || t === "CONE" ? "2D" : t === "ACCESSORY" ? "ACC" : "1D");
const mmStr = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(Number((v * 1000).toPrecision(10))) : "");
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** The form filled from a stored part (sizes are stored in metres, the form uses mm). */
function fromPart(part: TakeoffPartRow): { f: F; override: string | null } {
  const g = (part.geometry ?? {}) as Record<string, unknown>;
  const f = emptyForm(part.itemNo);
  f.description = part.description; f.material = part.material ?? ""; f.qty = String(part.qty); f.side = part.side;
  f.paintSides = part.paintSides === 1 ? "1" : "2"; f.posNo = part.posNo ?? ""; f.remark = part.remark ?? "";
  f.thk = part.thicknessMm != null ? String(part.thicknessMm) : "";
  let override: string | null = null;
  const customFormula = () => {
    const stored = (part.areaFormula ?? "").trim();
    if (stored && stored !== buildDefaultAreaFormula(part.partType, part.geometry).trim()) override = part.areaFormula;
  };
  if (part.partType === "PLATE") {
    f.length = mmStr(g.length); f.width = mmStr(g.width); f.cutouts = str(g.cutoffFormula); f.asBar = g.nestAs === "1D";
    customFormula();
    f.shape = override !== null ? "Custom" : "Rectangle";
  } else if (part.partType === "CONE") {
    f.shape = "Cone"; f.d1 = mmStr(g.d1); f.d2 = mmStr(g.d2); f.height = mmStr(g.height);
    customFormula();
  } else if (part.partType === "PIPE") {
    f.kind1d = "PIPE"; f.od = mmStr(g.od); f.pipeLength = mmStr(g.length);
  } else if (part.partType === "HOT_ROLLED") {
    f.profile = str(g.profile); f.hrLength = mmStr(g.length); f.kgPerM = str(g.weightPerMeter); f.paintPerM = str(g.paintAreaPerMeter);
  } else {
    f.unit = str(g.unit) || "pcs"; f.unitWeight = str(g.unitWeightKg);
  }
  return { f, override };
}

const nOrNull = (v: string): number | null => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const nOrNaN = (v: string) => (v.trim() === "" ? NaN : Number(v));
const m = (mm: number) => mm / 1000;

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-xs text-muted-foreground ${className}`}>
      {label}
      {children}
    </label>
  );
}
const NumInput = ({ value, onChange, placeholder, autoFocus, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; disabled?: boolean }) => (
  <Input type="number" min={0} step="any" inputMode="decimal" value={value} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
);

type Built = { body: { partType: PartType; thicknessMm: number | null; geometry: Record<string, unknown>; areaFormula: string | null }; name: string } | { problem: string };

function shapeInput(f: F): ShapeInput {
  const cut = f.cpCut;
  return {
    length: nOrNull(f.length), width: nOrNull(f.width), d1: nOrNull(f.d1), d2: nOrNull(f.d2), a: nOrNull(f.a), b: nOrNull(f.b),
    height: nOrNull(f.height), height2: cut ? nOrNull(f.height2) : null, radius: nOrNull(f.radius), angle: nOrNull(f.angle),
    definedBy: f.cpBy === "Slope" && !cut ? "Chord" : f.cpBy, value: nOrNull(f.cpValue), rightTrap: false,
    hole: f.hasHole ? nOrNull(f.hole) : null, cutouts: nOrNull(f.cutouts), areaOverride: null,
  };
}

/** The shape drawn in the side panel (only the outline: sizes in mm). */
function toManual(f: F): ManualShape {
  const hole = f.hasHole ? nOrNaN(f.hole) : 0;
  switch (f.shape) {
    case "Custom": return { kind: "rect", w: nOrNaN(f.length), h: nOrNaN(f.width) };
    case "Rectangle": return { kind: "rect", w: nOrNaN(f.length), h: nOrNaN(f.width), hole };
    case "Triangle": return { kind: "triangle", a: nOrNaN(f.a), b: nOrNaN(f.b), angle: nOrNaN(f.angle), hole };
    case "Trapezoid": return { kind: "trapezoid", a: nOrNaN(f.a), b: nOrNaN(f.b), h: nOrNaN(f.height), hole };
    case "Circle": return { kind: "circle", d: nOrNaN(f.d1), hole };
    case "Cone": return { kind: "cone", d1: nOrNaN(f.d1), d2: f.d2.trim() === "" ? 0 : nOrNaN(f.d2), h: nOrNaN(f.height) };
    case "Cylinder": return { kind: "cylinder", d: nOrNaN(f.d1), h: nOrNaN(f.height) };
    case "Cylinder part":
      return { kind: "cylpart", r: nOrNaN(f.radius), h: nOrNaN(f.height), ...(f.cpCut ? { h2: nOrNaN(f.height2) } : {}), by: !f.cpCut && f.cpBy === "Slope" ? "chord" : (f.cpBy.toLowerCase() as "chord" | "arc" | "angle" | "slope"), v: nOrNaN(f.cpValue) };
    case "Arc": return { kind: "arc", r: f.radius.trim() === "" ? 0 : nOrNaN(f.radius), w: nOrNaN(f.width), angle: nOrNaN(f.angle) };
  }
}

function build(f: F, tab: Tab): Built {
  const qty = Number(f.qty);
  if (!(qty >= 1)) return { problem: "Quantity must be 1 or more." };
  if (tab === "2D") {
    const cutRaw = f.cutouts.trim();
    const cutIsFormula = cutRaw !== "" && !Number.isFinite(Number(cutRaw)); // e.g. PI()*0.15^2
    let name: string = f.shape;
    try { name = manualPartName(toManual(f)); } catch { /* keep the shape name */ }
    name = `${name}${nOrNull(f.thk) ? ` x ${f.thk}` : ""}`;
    if (f.shape === "Custom") {
      const thk = nOrNull(f.thk), len = nOrNull(f.length), wid = nOrNull(f.width);
      if (!(thk && thk > 0)) return { problem: "Thk missing" };
      if (!(len && len > 0 && wid && wid > 0)) return { problem: "Enter the length and the width (mm)." };
      return { body: { partType: "PLATE", thicknessMm: thk, geometry: { width: m(wid), length: m(len), cutoffFormula: cutRaw || null }, areaFormula: null }, name };
    }
    if (cutIsFormula && f.shape !== "Rectangle") return { problem: "Type the cut-outs as a number (m²) — a formula works for a Rectangle only." };
    const r = shapeToPart(f.shape, nOrNull(f.thk), shapeInput(f));
    if (r.problem !== undefined) return { problem: r.problem };
    if (cutIsFormula) {
      const have = (r.body.geometry.cutoffFormula as string | null) || "";
      r.body.geometry = { ...r.body.geometry, cutoffFormula: [have, cutRaw].filter(Boolean).join("+") };
    }
    if (f.shape === "Rectangle" && f.asBar) {
      if (f.hasHole) return { problem: "A flat bar has no hole — untick \"Cut as bar\" or remove the hole." };
      r.body.geometry = { ...r.body.geometry, nestAs: "1D" };
    }
    return { body: r.body, name };
  }
  if (tab === "1D") {
    if (f.kind1d === "HOT_ROLLED") {
      const len = nOrNull(f.hrLength), kg = nOrNull(f.kgPerM);
      if (!f.profile.trim()) return { problem: "Enter the profile (e.g. IPE 120)." };
      if (!(len && len > 0)) return { problem: "Enter the cut length in mm." };
      if (!(kg && kg > 0)) return { problem: "Enter the weight per metre (kg/m)." };
      const paint = nOrNull(f.paintPerM);
      return { body: { partType: "HOT_ROLLED", thicknessMm: null, geometry: { profile: f.profile.trim(), length: m(len), weightPerMeter: kg, paintAreaPerMeter: paint && paint > 0 ? paint : null }, areaFormula: null }, name: f.profile.trim() };
    }
    const od = nOrNull(f.od), len = nOrNull(f.pipeLength), thk = nOrNull(f.thk);
    if (!(od && od > 0)) return { problem: "Enter the outer diameter (mm)." };
    if (!(thk && thk > 0)) return { problem: "Enter the wall thickness (mm)." };
    if (!(len && len > 0)) return { problem: "Enter the pipe length (mm)." };
    return { body: { partType: "PIPE", thicknessMm: thk, geometry: { od: m(od), length: m(len) }, areaFormula: null }, name: `Pipe Ø${od}x${thk}` };
  }
  if (!f.unit.trim()) return { problem: "Enter the unit (pcs, m, set…)." };
  const uw = nOrNull(f.unitWeight);
  return { body: { partType: "ACCESSORY", thicknessMm: null, geometry: { unit: f.unit.trim(), unitWeightKg: uw && uw > 0 ? uw : null }, areaFormula: null }, name: "" };
}

export function AddPartDialog({
  open, onOpenChange, drawingId, nextItemNo, tab: tabProp, editing = null, onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  drawingId: string;
  nextItemNo: number;
  /** the Part List table a new part is added from (an edited part keeps its own kind) */
  tab: Tab;
  /** a part to change: the same window opens filled in, and Save changes updates it */
  editing?: TakeoffPartRow | null;
  onSaved: () => void;
}) {
  const tab: Tab = editing ? tabOfType(editing.partType) : tabProp;
  const [f, setF] = React.useState<F>(() => emptyForm(nextItemNo));
  const [busy, setBusy] = React.useState(false);
  const [showEq, setShowEq] = React.useState(false);
  const [formulaOverride, setFormulaOverride] = React.useState<string | null>(null);
  const [formulaUnlocked, setFormulaUnlocked] = React.useState(false);
  const sections = useSteelSections();
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((p) => ({ ...p, [k]: v }));

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      const r = fromPart(editing);
      setF(r.f);
      setFormulaOverride(r.override);
    } else {
      setF(emptyForm(nextItemNo));
      setFormulaOverride(null);
    }
    setShowEq(false);
    setFormulaUnlocked(false);
  }, [open, nextItemNo, tabProp, editing]);

  // a typed profile that is in the section library fills in its weight (and paint area)
  function setProfile(value: string) {
    const hit = sections.find(value);
    // a rod ("Ø20", "25x25") is not in the section library: its weight and paint area follow from its size
    const rodKg = !hit && isRodProfile(value) ? weightPerMeterOf("BAR", value) : null;
    const rodPaint = rodKg ? areaPerMeterOf("BAR", value) : null;
    const r3 = (x: number) => String(Math.round(x * 1000) / 1000);
    setF((p) => ({ ...p, profile: value, ...(hit ? { kgPerM: String(hit.weightPerMeter), paintPerM: hit.paintAreaPerMeter ? String(hit.paintAreaPerMeter) : p.paintPerM } : rodKg ? { kgPerM: r3(rodKg), paintPerM: rodPaint ? r3(rodPaint) : p.paintPerM } : {}) }));
  }

  const built = build(f, tab);
  const ok = !("problem" in built);
  const noHole = f.shape === "Custom" || f.shape === "Cone" || f.shape === "Cylinder" || f.shape === "Arc" || f.shape === "Cylinder part";
  const touched = [f.length, f.width, f.a, f.b, f.d1, f.d2, f.height, f.radius, f.cpValue, f.thk, f.profile, f.hrLength, f.od, f.pipeLength].some((v) => v.trim() !== "");

  // numbers of the equation preview
  const noSheet = tab !== "2D" && !(tab === "1D" && f.kind1d === "PIPE");
  const calcInput = ok
    ? {
        partType: built.body.partType, geometry: built.body.geometry, qty: Number(f.qty), thicknessMm: built.body.thicknessMm, paintSides: Number(f.paintSides),
        areaFormula: noSheet ? null : (formulaOverride?.trim() || built.body.areaFormula || buildDefaultAreaFormula(built.body.partType, built.body.geometry)),
        buyWeightKg: null,
      }
    : null;
  const computed = calcInput ? computeTakeoffPart(calcInput) : null;
  const explanation = calcInput ? explainTakeoffPart(calcInput) : null;
  const shownFormula = ok && !noSheet ? (formulaOverride ?? built.body.areaFormula ?? buildDefaultAreaFormula(built.body.partType, built.body.geometry)) : "";

  // outline for the side panel (2D only)
  const geo = React.useMemo(() => {
    if (tab !== "2D") return null;
    try { return buildManualShape(toManual(f)); } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, f.shape, f.length, f.width, f.a, f.b, f.angle, f.d1, f.d2, f.height, f.height2, f.radius, f.cpBy, f.cpCut, f.cpValue, f.hasHole, f.hole]);

  async function save(keepOpen: boolean) {
    if ("problem" in built) { toast.error(built.problem); return; }
    const description = f.description.trim() || built.name;
    if (!description) { toast.error("Enter a description for the accessory."); return; }
    setBusy(true);
    const res = await fetch(editing ? `/api/takeoff/parts/${editing.id}` : "/api/takeoff/parts", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        drawingId, itemNo: Number(f.itemNo) || 0, description, material: f.material.trim() || null, side: f.side, qty: Math.round(Number(f.qty)),
        paintSides: f.paintSides === "1" ? 1 : 2, buyWeightKg: editing && tab !== "ACC" ? editing.buyWeightKg : null, posNo: f.posNo.trim() || null, remark: f.remark.trim() || null,
        partType: built.body.partType, thicknessMm: built.body.thicknessMm, geometry: built.body.geometry,
        areaFormula: noSheet ? null : (formulaOverride?.trim() || built.body.areaFormula),
      }),
    }).catch(() => null);
    if (!res?.ok) { setBusy(false); toast.error(editing ? "Failed to update the part" : "Failed to add the part"); return; }
    // Shapes drawn from sizes (arc, cone, triangle, ...) are stored with their outline as a DXF, so "Send to Nesting" can nest them.
    // A plain rectangle needs none (it is nested from its size).
    let dxfFailed = false;
    if (tab === "2D" && f.shape !== "Rectangle" && f.shape !== "Custom" && geo && !("error" in geo) && geo.outer.length >= 3) {
      try {
        const saved = editing ? { id: editing.id } : ((await res.json()) as { id?: string });
        if (!saved.id) throw new Error("no id");
        const fileName = `${description.replace(/[\\/:*?"<>|]+/g, "-")}.dxf`;
        const fd = new FormData();
        fd.append("file", new File([loopsToDxf(geo.outer, geo.holes)], fileName, { type: "application/dxf" }));
        const up = await fetch(`/api/takeoff/parts/${saved.id}/dxf`, { method: "POST", body: fd });
        if (!up.ok) dxfFailed = true;
      } catch { dxfFailed = true; }
    }
    setBusy(false);
    if (dxfFailed) toast.warning("The part was saved, but its outline (DXF) could not be attached — it cannot be sent to Nesting until a DXF is added.");
    toast.success(editing ? `Part updated — ${description}` : `Part added — ${description}`);
    onSaved();
    if (keepOpen) {
      setF((p) => ({ ...emptyForm(Number(p.itemNo) + 1, p.shape, p.kind1d), thk: p.thk, material: p.material, side: p.side, paintSides: p.paintSides, unit: p.unit, qty: "1" }));
      setFormulaOverride(null);
      setFormulaUnlocked(false);
    } else onOpenChange(false);
  }

  const title = editing ? "Edit part" : tab === "2D" ? "Add part by dimensions" : tab === "1D" ? "Add section / pipe" : "Add accessory";
  const desc = editing ? "Change the size or any other field — the area, weight and paint area are worked out again." : tab === "2D" ? "Pick the shape and type its size (mm) — it is added to the Part List with its area, weight and paint area worked out."
    : tab === "1D" ? "Type the profile (or pipe) and its cut length in mm." : "A bought-out item: priced per unit, not nested.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{desc}</DialogDescription>
        </DialogHeader>

        {tab === "2D" && f.shape === "Custom" && (
          <p className="rounded-md border border-border bg-muted/30 p-2 text-xs text-muted-foreground">
            This plate has its own area formula (shown below), so it is kept as it is. Pick a shape to work its area out from sizes instead.
          </p>
        )}
        {tab === "2D" && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SHAPE_BUTTONS.map(([k, icon]) => (
              <Button key={k} type="button" variant={f.shape === k ? "default" : "outline"} onClick={() => { set("shape", k); setFormulaOverride(null); setFormulaUnlocked(false); }}>
                {icon} {k}
              </Button>
            ))}
          </div>
        )}
        {tab === "1D" && (
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant={f.kind1d === "HOT_ROLLED" ? "default" : "outline"} onClick={() => set("kind1d", "HOT_ROLLED")}>Hot rolled section</Button>
            <Button type="button" variant={f.kind1d === "PIPE" ? "default" : "outline"} onClick={() => set("kind1d", "PIPE")}>Pipe</Button>
          </div>
        )}

        <div className={`grid grid-cols-1 gap-3 ${tab === "2D" ? "sm:grid-cols-[1fr_11.5rem]" : ""}`}>
          <div className="space-y-3">
            {/* ---------------- 2D sizes ---------------- */}
            {tab === "2D" && f.shape === "Custom" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Length (mm)"><NumInput autoFocus value={f.length} onChange={(v) => set("length", v)} /></Field>
                <Field label="Width (mm)"><NumInput value={f.width} onChange={(v) => set("width", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Rectangle" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Length (mm)"><NumInput autoFocus value={f.length} onChange={(v) => set("length", v)} /></Field>
                <Field label="Width (mm)"><NumInput value={f.width} onChange={(v) => set("width", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Triangle" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Side 1 (mm)"><NumInput autoFocus value={f.a} onChange={(v) => set("a", v)} /></Field>
                <Field label="Side 2 (mm)"><NumInput value={f.b} onChange={(v) => set("b", v)} /></Field>
                <Field label="Angle between (°)"><NumInput value={f.angle} onChange={(v) => set("angle", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Trapezoid" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Bottom base (mm)"><NumInput autoFocus value={f.a} onChange={(v) => set("a", v)} /></Field>
                <Field label="Top base (mm)"><NumInput value={f.b} onChange={(v) => set("b", v)} /></Field>
                <Field label="Height (mm)"><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
              </div>
            )}
            {tab === "2D" && f.shape === "Circle" && (
              <Field label="Diameter (mm)"><NumInput autoFocus value={f.d1} onChange={(v) => set("d1", v)} /></Field>
            )}
            {tab === "2D" && f.shape === "Cone" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Bottom Ø (mm)"><NumInput autoFocus value={f.d1} onChange={(v) => set("d1", v)} /></Field>
                  <Field label="Top Ø (mm)"><NumInput placeholder="0 = pointed" value={f.d2} onChange={(v) => set("d2", v)} /></Field>
                  <Field label="Height (mm)"><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">The cone is worked out <b>flattened</b> (unrolled): a circle sector, or a ring sector if the top Ø is more than 0.</p>
              </>
            )}
            {tab === "2D" && f.shape === "Cylinder" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Diameter Ø (mm)"><NumInput autoFocus value={f.d1} onChange={(v) => set("d1", v)} /></Field>
                  <Field label="Height (mm)"><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">The cylinder is worked out <b>flattened</b>: a rectangle π × Ø long. Type the mean (neutral-line) Ø if the thickness matters.</p>
              </>
            )}
            {tab === "2D" && f.shape === "Cylinder part" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Radius R (mm)"><NumInput autoFocus value={f.radius} onChange={(v) => set("radius", v)} /></Field>
                  <Field label={f.cpCut ? "Height – left end (mm)" : "Height (mm)"}><NumInput value={f.height} onChange={(v) => set("height", v)} /></Field>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={f.cpCut} onCheckedChange={(v) => setF((p) => ({ ...p, cpCut: v === true, cpBy: v !== true && p.cpBy === "Slope" ? "Chord" : p.cpBy }))} />
                  Cut off at an angle (one end taller than the other)
                </label>
                {f.cpCut && <Field label="Height – right end (mm)"><NumInput value={f.height2} onChange={(v) => set("height2", v)} /></Field>}
                <div className="grid grid-cols-2 gap-2">
                  <Field label="The piece is given by">
                    <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={f.cpBy} onChange={(e) => set("cpBy", e.target.value as F["cpBy"])}>
                      <option value="Chord">Chord length (straight across)</option>
                      <option value="Arc">Arc length (along the curve)</option>
                      <option value="Angle">Angle around the cylinder (°)</option>
                      {f.cpCut && <option value="Slope">Cut angle in the flat pattern (°)</option>}
                    </select>
                  </Field>
                  <Field label={f.cpBy === "Angle" ? "Angle (°)" : f.cpBy === "Slope" ? "Cut angle (°)" : f.cpBy === "Arc" ? "Arc length (mm)" : "Chord (mm)"}>
                    <NumInput value={f.cpValue} onChange={(v) => set("cpValue", v)} />
                  </Field>
                </div>
              </>
            )}
            {tab === "2D" && f.shape === "Arc" && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Inner radius (mm)"><NumInput autoFocus placeholder="0 = pie slice" value={f.radius} onChange={(v) => set("radius", v)} /></Field>
                  <Field label="Strip width (mm)"><NumInput value={f.width} onChange={(v) => set("width", v)} /></Field>
                  <Field label="Angle (°)"><NumInput value={f.angle} onChange={(v) => set("angle", v)} /></Field>
                </div>
                <p className="text-xs text-muted-foreground">A curved strip (ring sector). The width is measured along the radius and the ends are cut along the radius.</p>
              </>
            )}

            {tab === "2D" && !noHole && (
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={f.hasHole} onCheckedChange={(v) => set("hasHole", v === true)} />
                  Has a round hole (in the middle)
                </label>
                {f.shape === "Rectangle" && (
                  <label className="flex items-center gap-2 text-sm" title="Length = bar length, Width x Thk = profile. It goes to 1D Nesting and is cut from stock bars.">
                    <Checkbox checked={f.asBar} onCheckedChange={(v) => set("asBar", v === true)} />
                    Cut as bar (1D) — flat bar cut to length
                  </label>
                )}
                {f.hasHole && <Field label="Hole diameter (mm)"><NumInput value={f.hole} onChange={(v) => set("hole", v)} /></Field>}
              </div>
            )}
            {tab === "2D" && (
              <Field label={`Other cut-outs, total area per piece (m²)${f.shape === "Rectangle" || f.shape === "Custom" ? " — a number or a formula, e.g. PI()*0.15^2" : ""} — optional`}>
                <Input placeholder="Leave blank if there are none" value={f.cutouts} onChange={(e) => set("cutouts", e.target.value)} />
              </Field>
            )}

            {/* ---------------- 1D ---------------- */}
            {tab === "1D" && f.kind1d === "HOT_ROLLED" && (
              <>
                <Field label="Profile">
                  <Input value={f.profile} onChange={(e) => setProfile(e.target.value)} placeholder="Pick from the list or type, e.g. IPE 120" list="add-part-section-list" autoComplete="off" autoFocus />
                  <datalist id="add-part-section-list">
                    {sections.library.map((s) => <option key={s.name} value={s.name}>{s.weightPerMeter} kg/m{s.paintAreaPerMeter ? ` · ${s.paintAreaPerMeter} m²/m` : ""}</option>)}
                  </datalist>
                </Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Length (mm)"><NumInput value={f.hrLength} onChange={(v) => set("hrLength", v)} /></Field>
                  <Field label="Weight (kg/m)"><NumInput value={f.kgPerM} onChange={(v) => set("kgPerM", v)} /></Field>
                  <Field label="Paint area (m²/m) — optional"><NumInput value={f.paintPerM} onChange={(v) => set("paintPerM", v)} /></Field>
                </div>
                {f.profile.trim() !== "" && !sections.find(f.profile) && Number(f.kgPerM) > 0 && (
                  <button
                    type="button" className="text-left text-xs text-primary hover:underline"
                    onClick={async () => {
                      const err = await sections.save(f.profile, Number(f.kgPerM), Number(f.paintPerM) > 0 ? Number(f.paintPerM) : null);
                      if (err) toast.error(err); else toast.success(`${f.profile.trim()} saved to the section library`);
                    }}
                  >
                    Not in the section library — save “{f.profile.trim()}” at {f.kgPerM} kg/m for next time
                  </button>
                )}
              </>
            )}
            {tab === "1D" && f.kind1d === "PIPE" && (
              <div className="grid grid-cols-3 gap-2">
                <Field label="Outer Ø (mm)"><NumInput autoFocus value={f.od} onChange={(v) => set("od", v)} /></Field>
                <Field label="Wall thickness (mm)"><NumInput value={f.thk} onChange={(v) => set("thk", v)} /></Field>
                <Field label="Length (mm)"><NumInput value={f.pipeLength} onChange={(v) => set("pipeLength", v)} /></Field>
              </div>
            )}

            {/* ---------------- accessory ---------------- */}
            {tab === "ACC" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Unit"><Input value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="pcs, m, set…" /></Field>
                <Field label="Unit weight (kg) — optional"><NumInput placeholder="Leave blank if unknown" value={f.unitWeight} onChange={(v) => set("unitWeight", v)} /></Field>
              </div>
            )}

            {/* ---------------- common ---------------- */}
            <div className="grid grid-cols-3 gap-2">
              {tab === "2D" && <Field label="Thickness (mm)"><NumInput value={f.thk} onChange={(v) => set("thk", v)} /></Field>}
              <Field label="Material"><Input type="text" placeholder="e.g. S235" value={f.material} onChange={(e) => set("material", e.target.value)} /></Field>
              <Field label="Quantity">
                <Input type="number" min={1} step={1} value={f.qty} disabled={!!editing?.groupId} onChange={(e) => set("qty", e.target.value)} />
                {editing?.groupId && <span className="text-[11px]">From the assembly: {editing.qtyPerAssembly} per assembly</span>}
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Side">
                <Select value={f.side} onValueChange={(v) => set("side", v as PartSide)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXTERNAL">External</SelectItem>
                    <SelectItem value="INTERNAL">Internal</SelectItem>
                    <SelectItem value="BOTH">Both</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {tab !== "ACC" && (
                <Field label="Paint">
                  <Select value={f.paintSides} onValueChange={(v) => set("paintSides", v as "1" | "2")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 side</SelectItem>
                      <SelectItem value="2">2 sides</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            <Field label={tab === "ACC" ? "Description" : "Name (optional)"}>
              <Input type="text" placeholder={tab === "ACC" ? "e.g. Bolt M20x80" : ok && built.name ? built.name : "e.g. Base plate"} value={f.description} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Pos. no. (optional)"><Input value={f.posNo} onChange={(e) => set("posNo", e.target.value)} placeholder="e.g. 12" /></Field>
              <Field label="Remark (optional)" className="col-span-2"><Input value={f.remark} onChange={(e) => set("remark", e.target.value)} placeholder="e.g. Assembly in 0518" /></Field>
            </div>

            {/* the area formula, locked until the pencil is pressed (as in the old Add Item form) */}
            {ok && !noSheet && (
              <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">Area formula (per piece, single face, in metres)</span>
                  <div className="flex items-center gap-2">
                    {formulaOverride !== null && (
                      <button type="button" className="text-[11px] text-primary underline" onClick={() => { setFormulaOverride(null); setFormulaUnlocked(false); }}>Reset to default</button>
                    )}
                    <button type="button" className={`flex h-6 w-6 items-center justify-center rounded ${formulaUnlocked ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted"}`} onClick={() => setFormulaUnlocked((v) => !v)} title={formulaUnlocked ? "Lock formula" : "Edit formula"}>
                      {formulaUnlocked ? <Lock className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <Input className="font-mono text-xs disabled:cursor-not-allowed disabled:opacity-70" value={shownFormula} disabled={!formulaUnlocked} onChange={(e) => setFormulaOverride(e.target.value)} />
                <p className="text-[11px] text-muted-foreground">{formulaUnlocked ? "Functions: PI(), sqrt(), abs() — vars: width, length, thk, qty" : "Press the pencil to edit this formula."}</p>
                {computed?.formulaError && <p className="text-xs font-medium text-destructive">{computed.formulaError}</p>}
              </div>
            )}

            <div className="rounded-md border border-border bg-primary/5 p-3">
              <button type="button" className="flex w-full items-center justify-between text-xs font-medium text-foreground" onClick={() => setShowEq((v) => !v)}>
                <span className="flex items-center gap-1.5"><Sigma className="h-3.5 w-3.5" /> Equation preview</span>
                <span className="text-muted-foreground">{showEq ? "Hide" : "Show"}</span>
              </button>
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                {tab !== "ACC" && <div><span className="text-muted-foreground">Total Area</span><div className="font-semibold tabular-nums">{computed ? computed.totalArea.toFixed(3) : "—"} m²</div></div>}
                {tab !== "ACC" && <div><span className="text-muted-foreground">Paint Area</span><div className="font-semibold tabular-nums">{computed ? computed.paintAreaSqm.toFixed(3) : "—"} m²</div></div>}
                <div><span className="text-muted-foreground">Weight</span><div className="font-semibold tabular-nums text-primary">{computed ? computed.weightKg.toFixed(1) : "—"} kg</div></div>
              </div>
              {showEq && explanation && (
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 border-t border-border pt-2 text-xs">
                  {explanation.lines.map((line) => (
                    <div key={line.label} className="min-w-[160px]">
                      <div className="text-muted-foreground">{line.label}</div>
                      <div className="font-mono text-foreground">{line.formula} <span className="text-muted-foreground">=</span> <span className="font-semibold">{line.result}</span></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {tab === "2D" && (
            <div className="flex flex-col items-center justify-center gap-2 self-start rounded-lg border border-border bg-secondary/30 p-2 sm:min-h-[16rem]">
              {geo && !("error" in geo) ? (
                <>
                  <ShapeDrawing geo={geo} />
                  <p className="text-center text-xs text-muted-foreground">
                    {geo.w.toFixed(1)} × {geo.h.toFixed(1)} mm
                    <br />
                    area {Math.round(geo.area)} mm²
                  </p>
                </>
              ) : (
                <p className={`text-center text-xs ${touched ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>
                  {touched ? ("problem" in built ? built.problem : geo && "error" in geo ? geo.error : "") : "The part is drawn here as you type."}
                </p>
              )}
            </div>
          )}
        </div>

        {touched && "problem" in built && tab !== "2D" && <p className="text-xs text-amber-700 dark:text-amber-300">{built.problem}</p>}

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          {!editing && <Button variant="outline" disabled={!ok || busy} onClick={() => void save(true)} title="Add this part and keep the window open for the next one">Add &amp; add another</Button>}
          <Button disabled={!ok || busy} onClick={() => void save(false)}>
            {busy ? <Loader2 className="animate-spin" /> : editing ? null : <Plus />} {editing ? "Save changes" : "Add part"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The outline of the part (and its hole), drawn to fit a 168 × 112 px box. */
function ShapeDrawing({ geo }: { geo: { outer: [number, number][]; holes: [number, number][][]; w: number; h: number } }) {
  const W = 168, H = 112, pad = 6;
  const all = geo.outer;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-9), (H - 2 * pad) / Math.max(maxY - minY, 1e-9));
  const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  const path = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${(ox + (p[0] - minX) * sc).toFixed(1)} ${(H - oy - (p[1] - minY) * sc).toFixed(1)}`).join(" ") + "Z";
  const d = [geo.outer, ...geo.holes].map(path).join(" ");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path d={d} fillRule="evenodd" className="fill-primary/15 stroke-primary" strokeWidth="1.5" />
    </svg>
  );
}
