"use client";
import * as React from "react";
import { Download, FileCheck2, FileX2, History, Layers, Loader2, Pencil, Sigma, Trash2, TriangleAlert, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { explainTakeoffPart } from "@/server/calc/takeoff";
import { GroupChip, StatusChip, TypeChip, groupLabels, sideLabel } from "./part-table";
import { accessoryUnit, accessoryUnitWeightKg, lengthM, tabOf, type Lookups, type PartListRow } from "./part-table-model";
import type { TakeoffPartRow } from "./types";

const num = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const f3 = (v: number | null | undefined) => num(v).toFixed(3);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border px-5 py-4">
      <h4 className="text-xs font-semibold text-muted-foreground">{title}</h4>
      {children}
    </section>
  );
}

const dash = <span className="text-muted-foreground/50">—</span>;

/** The part drawn to scale from its own numbers (nothing invented): a plate as a rectangle, a bar as a bar. */
function Sketch({ part }: { part: TakeoffPartRow }) {
  const g = (part.geometry ?? {}) as Record<string, unknown>;
  const W = 300;
  const H = 120;
  if (part.partType === "PLATE") {
    const bw = part.dxf?.valid && part.dxf.bboxWidthMm ? part.dxf.bboxWidthMm / 1000 : num(g.width);
    const bh = part.dxf?.valid && part.dxf.bboxHeightMm ? part.dxf.bboxHeightMm / 1000 : num(g.length);
    if (bw <= 0 || bh <= 0) return null;
    const k = Math.min((W - 80) / bw, (H - 40) / bh);
    const w = bw * k;
    const h = bh * k;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Plate ${bw} by ${bh} metres`} className="h-28 w-full text-primary">
        <rect x={(W - w) / 2} y={(H - h) / 2} width={w} height={h} rx="2" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.5" />
        <text x={W / 2} y={(H - h) / 2 - 6} textAnchor="middle" className="fill-muted-foreground" fontSize="10">{+bw.toFixed(3)} m</text>
        <text x={(W + w) / 2 + 8} y={H / 2 + 3} className="fill-muted-foreground" fontSize="10">{+bh.toFixed(3)} m</text>
      </svg>
    );
  }
  const len = lengthM(part);
  if (len) {
    return (
      <svg viewBox={`0 0 ${W} 60`} role="img" aria-label={`Bar ${len} metres long`} className="h-16 w-full text-amber-600">
        <rect x="20" y="20" width={W - 40} height="14" rx="2" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.5" />
        <text x={W / 2} y="14" textAnchor="middle" className="fill-muted-foreground" fontSize="10">{String(g.profile ?? "").trim() ? `${String(g.profile)} · ` : ""}{len} m</text>
      </svg>
    );
  }
  return null;
}

function Dimensions({ part }: { part: TakeoffPartRow }) {
  const g = (part.geometry ?? {}) as Record<string, unknown>;
  switch (part.partType) {
    case "PLATE":
      return (
        <>
          <Field label="Width (m)">{num(g.width) || dash}</Field>
          <Field label="Length (m)">{num(g.length) || dash}</Field>
          {g.cutoffFormula ? <Field label="Cut-out">{String(g.cutoffFormula)}</Field> : null}
        </>
      );
    case "HOT_ROLLED":
      return (
        <>
          <Field label="Profile">{String(g.profile ?? "").trim() || dash}</Field>
          <Field label="Length (m)">{lengthM(part) ?? dash}</Field>
          <Field label="Weight per metre (kg/m)">{num(g.weightPerMeter) || dash}</Field>
          {g.paintAreaPerMeter != null ? <Field label="Paint area per metre (m²/m)">{num(g.paintAreaPerMeter)}</Field> : null}
        </>
      );
    case "PIPE":
      return (
        <>
          <Field label="Outer diameter (m)">{num(g.od) || dash}</Field>
          <Field label="Length (m)">{lengthM(part) ?? dash}</Field>
        </>
      );
    case "CONE":
      return (
        <>
          <Field label="D1 (m)">{num(g.d1) || dash}</Field>
          <Field label="D2 (m)">{num(g.d2) || dash}</Field>
          <Field label="Height (m)">{num(g.height) || dash}</Field>
        </>
      );
    default:
      return (
        <>
          <Field label="Unit">{accessoryUnit(part)}</Field>
          <Field label="Unit weight (kg)">{accessoryUnitWeightKg(part) ?? dash}</Field>
        </>
      );
  }
}

export function PartDetailsPanel({
  open, onClose, row, look, canCreate, canDelete, nestable, uploading, onEdit, onDelete, onHistory, onSendToNesting, onUploadDxf, onRemoveDxf,
}: {
  open: boolean;
  onClose: () => void;
  row: PartListRow | null;
  look: Lookups;
  canCreate: boolean;
  canDelete: boolean;
  /** the part can be sent to 2D / 1D Nesting */
  nestable: boolean;
  uploading: boolean;
  onEdit: (row: PartListRow) => void;
  onDelete: (row: PartListRow) => void;
  onHistory: (row: PartListRow) => void;
  onSendToNesting: (row: PartListRow) => void;
  onUploadDxf: (row: PartListRow) => void;
  onRemoveDxf: (row: PartListRow) => void;
}) {
  const part = row?.part ?? null;
  const tab = part ? tabOf(part) : "2D";
  const explanation = React.useMemo(
    () => part
      ? explainTakeoffPart({ partType: part.partType, geometry: part.geometry, qty: part.qty, thicknessMm: part.thicknessMm, paintSides: part.paintSides, areaFormula: part.areaFormula, buyWeightKg: part.buyWeightKg })
      : null,
    [part],
  );
  const groups = row ? groupLabels(row, look) : null;
  const showsArea = !!part && part.partType !== "ACCESSORY" && part.partType !== "HOT_ROLLED";
  const dxf = part?.dxf ?? null;

  return (
    <aside
      role="complementary"
      aria-label="Part details"
      data-part-details={open ? "open" : "closed"}
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "fixed bottom-3 right-3 top-[4.75rem] z-40 flex w-[24rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl",
        "transition-[transform,opacity,visibility] duration-300 ease-out motion-reduce:transition-none",
        open ? "visible translate-x-0 opacity-100" : "invisible translate-x-[calc(100%+1.5rem)] opacity-0",
      )}
    >
      <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h3 className="text-sm font-semibold text-foreground">Part Details</h3>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose} title="Close (Esc)" aria-label="Close part details">
          <X className="h-4 w-4" />
        </Button>
      </header>

      {row && part && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="space-y-3 px-5 py-4">
              <Sketch part={part} />
              <div className="space-y-2">
                <h4 className="break-words text-base font-semibold leading-snug text-foreground">{part.description}</h4>
                <div className="flex flex-wrap items-center gap-2">
                  <TypeChip row={row} />
                  <StatusChip row={row} />
                  <span className="text-xs text-muted-foreground">Item {part.itemNo} · {row.drawingNumber}</span>
                </div>
              </div>
            </div>

            <Section title="Material & size">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Field label={tab === "ACC" ? "Standard / Specification" : "Material grade"}>{part.material || dash}</Field>
                {part.partType !== "ACCESSORY" && part.partType !== "HOT_ROLLED" && <Field label="Thickness (mm)">{part.thicknessMm ?? dash}</Field>}
                <Dimensions part={part} />
                {dxf?.valid && dxf.bboxWidthMm && dxf.bboxHeightMm ? <Field label="DXF bounding box (mm)">{dxf.bboxWidthMm.toFixed(0)} × {dxf.bboxHeightMm.toFixed(0)}</Field> : null}
              </dl>
            </Section>

            <Section title="Quantity & weight">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Field label="Quantity">{part.qty}</Field>
                <Field label="Quantity per assembly">{part.qtyPerAssembly}</Field>
                <Field label={tab === "ACC" ? "Total weight (kg)" : "Weight (kg)"}><span className="text-primary">{num(part.weightKg).toFixed(1)}</span></Field>
                {part.buyWeightKg != null && <Field label="Buy weight (kg)">{num(part.buyWeightKg).toFixed(1)}</Field>}
                {part.scrapKg != null && <Field label="Scrap (kg)"><span className="text-amber-600">{num(part.scrapKg).toFixed(1)}{part.scrapPct != null ? ` (${num(part.scrapPct).toFixed(1)}%)` : ""}</span></Field>}
                {part.partType !== "ACCESSORY" && <Field label="Side">{sideLabel(part.side)}</Field>}
                {part.partType !== "ACCESSORY" && <Field label="Paint">{part.paintSides === 1 ? "1 side" : "2 sides"}</Field>}
                {showsArea && <Field label="Total area (m²)">{f3(part.totalArea)}</Field>}
                {part.partType !== "ACCESSORY" && <Field label="Paint area (m²)">{f3(part.paintAreaSqm)}</Field>}
              </dl>
            </Section>

            <Section title="Assembly, scope & work order">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Field label="Assembly"><GroupChip text={groups?.assembly?.text ?? null} title={groups?.assembly?.title} /></Field>
                <Field label="Scope"><GroupChip text={groups?.scope?.text ?? null} title={groups?.scope?.title} /></Field>
                <Field label="Work order"><GroupChip text={groups?.workOrder?.text ?? null} title={groups?.workOrder?.title} /></Field>
                <Field label="Drawing">{row.drawingNumber}</Field>
                {part.posNo ? <Field label="Pos No">{part.posNo}</Field> : null}
                {part.remark ? <Field label="Remark">{part.remark}</Field> : null}
              </dl>
            </Section>

            {(tab === "2D" || dxf) && (
              <Section title="Related DXF">
                {dxf ? (
                  <div className="space-y-2 text-sm">
                    <p className="flex items-center gap-2 font-medium">
                      {dxf.valid ? <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <FileX2 className="h-4 w-4 shrink-0 text-destructive" />}
                      <span className="break-all">{dxf.fileName}</span>
                    </p>
                    {dxf.valid ? (
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                        <Field label="Area (m²)">{dxf.areaSqm != null ? dxf.areaSqm.toFixed(3) : dash}</Field>
                        <Field label="Units">{dxf.unitsDetected ?? dash}</Field>
                        <Field label="Outer contours">{dxf.outerContourCount ?? dash}</Field>
                        <Field label="Holes">{dxf.holeCount ?? dash}</Field>
                      </dl>
                    ) : (
                      <p className="text-destructive">{dxf.errorMessage ?? "The DXF file is not valid"}</p>
                    )}
                    {dxf.valid && dxf.unitsWarning && (
                      <p className="flex items-start gap-1.5 text-xs text-amber-700"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {dxf.unitsWarning}</p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button asChild size="sm" variant="outline">
                        <a href={dxf.filePath} download={dxf.fileName}><Download className="h-3.5 w-3.5" /> Download DXF</a>
                      </Button>
                      {canCreate && (
                        <Button size="sm" variant="outline" disabled={uploading} onClick={() => (dxf.valid ? onRemoveDxf(row) : onUploadDxf(row))}>
                          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : dxf.valid ? <X className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                          {dxf.valid ? "Remove DXF" : "Upload again"}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-sm text-muted-foreground">
                    <p>No DXF file is attached to this plate.</p>
                    {canCreate && (
                      <Button size="sm" variant="outline" disabled={uploading} onClick={() => onUploadDxf(row)}>
                        {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload DXF
                      </Button>
                    )}
                  </div>
                )}
              </Section>
            )}

            {explanation && explanation.lines.length > 0 && (
              <Section title="How it is calculated">
                <div className="space-y-2.5 text-xs">
                  {explanation.lines.map((line) => (
                    <div key={line.label}>
                      <div className="flex items-center gap-1.5 text-muted-foreground"><Sigma className="h-3 w-3" /> {line.label}</div>
                      <div className="mt-0.5 break-words font-mono text-foreground">
                        {line.formula} <span className="text-muted-foreground">=</span> <span className="font-semibold">{line.result}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </div>

          <footer className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-5 py-3">
            {canCreate && <Button size="sm" onClick={() => onEdit(row)}><Pencil className="h-3.5 w-3.5" /> Edit item</Button>}
            {nestable && (
              <Button size="sm" variant="outline" onClick={() => onSendToNesting(row)} title={tab === "2D" ? "Send this plate to 2D Nesting" : "Send this part to 1D Nesting"}>
                <Layers className="h-3.5 w-3.5" /> Send to Nesting
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => onHistory(row)}><History className="h-3.5 w-3.5" /> History</Button>
            {canDelete && (
              <Button size="sm" variant="outline" className="ml-auto text-destructive" onClick={() => onDelete(row)}><Trash2 className="h-3.5 w-3.5" /> Delete…</Button>
            )}
          </footer>
        </>
      )}
    </aside>
  );
}
