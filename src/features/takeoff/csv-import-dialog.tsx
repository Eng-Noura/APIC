"use client";
import * as React from "react";
import { ImportScopeSelect, inScope, kindOfPartType, type ImportScope, type PrepareImport } from "./import-scope";
import { useSteelSections } from "./use-steel-sections";
import { useTakeoffProject } from "./project-context";
import { describeSend, sendImportedToNesting, type ImportedPart } from "./send-imported-to-nesting";
import { Download, FileSpreadsheet, Loader2, X, CircleCheck, CircleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { computeTakeoffPart } from "@/server/calc/takeoff";
import {
  parseTakeoffCsv, csvRowProblem, csvRowToPayload, TAKEOFF_CSV_TEMPLATE, ACCESSORY_CSV_TEMPLATE,
  type CsvPartRow, type CsvPartType,
} from "./parts-csv";

interface Row extends CsvPartRow {
  key: string;
  status: "idle" | "importing" | "done" | "error";
  error?: string;
}

const TYPE_LABEL: Record<CsvPartType, string> = { HOT_ROLLED: "Hot Rolled", PIPE: "Pipe", ACCESSORY: "Accessory" };

function weightOf(r: Row, unit: "mm" | "m"): number {
  if (csvRowProblem(r)) return 0;
  const p = csvRowToPayload(r, "", 0, unit);
  if (p.partType === "ACCESSORY") return (p.geometry.unitWeightKg ?? 0) * p.qty;
  return computeTakeoffPart({
    partType: p.partType,
    geometry: p.geometry as Record<string, unknown>,
    qty: p.qty,
    thicknessMm: p.thicknessMm,
    paintSides: p.paintSides,
    areaFormula: null,
  }).weightKg;
}

export function CsvImportDialog({
  open, onOpenChange, onImported, prepareImport, initialFile, onInitialFileTaken,
}: {
  /** a file already chosen in the Import menu */
  initialFile?: File | null;
  onInitialFileTaken?: () => void;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImported: () => void;
  /** Called when Import is pressed: asks "replace or add?" when needed and says which drawing each kind of part goes to. null = cancelled. */
  prepareImport: PrepareImport;
}) {
  const [scope, setScope] = React.useState<ImportScope>("1d+acc");
  const { queueForNesting } = useTakeoffProject();
  const sections = useSteelSections();
  const [rows, setRows] = React.useState<Row[]>([]);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [unit, setUnit] = React.useState<"mm" | "m">("mm");
  const [busy, setBusy] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const counter = React.useRef(0);
  const [all, setAll] = React.useState({ type: "HOT_ROLLED" as CsvPartType, side: "EXTERNAL" as Row["side"], paint: "2" as Row["paintSides"], material: "" });

  React.useEffect(() => { if (!open) { setRows([]); setErrors([]); setBusy(false); } }, [open]);

  function patch(key: string, p: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));
  }

  // the file picked in the Import menu ("Part List - Excel or CSV") is read as soon as this dialog is open
  React.useEffect(() => {
    if (open && initialFile) { void addFile(initialFile); onInitialFileTaken?.(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  async function addFile(file: File) {
    if (!/\.(csv|txt)$/i.test(file.name)) { toast.error("Please choose a .csv file"); return; }
    const parsed = parseTakeoffCsv(await file.text(), { defaultAccessory: scope === "acc" });
    // a hot-rolled row without kg/m takes it from the section library (by its profile name)
    const filled = parsed.rows.map((r) => {
      if (r.partType !== "HOT_ROLLED" || r.weightPerMeter.trim() !== "") return r;
      const hit = sections.find(r.profile);
      return hit ? { ...r, weightPerMeter: String(hit.weightPerMeter) } : r;
    });
    setRows((prev) => [...prev, ...filled.map((r) => ({ ...r, key: `c${++counter.current}`, status: "idle" as const }))]);
    setErrors((prev) => [...prev, ...parsed.errors]);
    setUnit(parsed.lengthUnit);
  }

  function applyAll(p: Partial<typeof all>) {
    const next = { ...all, ...p };
    setAll(next);
    setRows((prev) => prev.map((r) => {
      if (r.status === "done") return r;
      const u: Partial<Row> = {};
      if (p.type !== undefined) u.partType = next.type;
      if (p.side !== undefined) u.side = next.side;
      if (p.paint !== undefined) u.paintSides = next.paint;
      if (p.material !== undefined && next.material.trim()) u.material = next.material;
      return { ...r, ...u };
    }));
  }

  function downloadTemplate(accessories = false) {
    const url = URL.createObjectURL(new Blob([accessories ? ACCESSORY_CSV_TEMPLATE : TAKEOFF_CSV_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = accessories ? "accessories-template.csv" : "parts-template.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  const problems = rows.map((r) => (r.status === "done" ? null : csvRowProblem(r)));
  const importable = rows.filter((r, i) => r.status !== "done" && problems[i] === null && inScope(scope, kindOfPartType(r.partType)));
  const totalWeight = rows.reduce((s, r, i) => s + (r.status !== "done" && problems[i] === null && inScope(scope, kindOfPartType(r.partType)) ? weightOf(r, unit) : 0), 0);

  async function runImport() {
    const plan = await prepareImport(scope);
    if (!plan) return;
    setBusy(true);
    let ok = 0, failed = 0;
    const saved: ImportedPart[] = [];
    for (const r of importable) {
      const target = plan.target(kindOfPartType(r.partType));
      patch(r.key, { status: "importing", error: undefined });
      const payload = csvRowToPayload(r, target.drawingId, target.nextItemNo(), unit);
      const res = await fetch("/api/takeoff/parts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => null);
      if (res?.ok) {
        ok++; patch(r.key, { status: "done" });
        const made = (await res.json().catch(() => null)) as { id?: string } | null;
        if (typeof made?.id === "string") saved.push({ id: made.id, description: r.description, partType: payload.partType, geometry: payload.geometry as Record<string, unknown>, areaFormula: null });
      }
      else { failed++; patch(r.key, { status: "error", error: "Could not save this row" }); }
    }
    // the same parts into the nests: sections / pipes -> 1D Nesting
    let sendNote = "";
    if (saved.length) {
      try { sendNote = describeSend(await sendImportedToNesting(saved, queueForNesting)); }
      catch { sendNote = "Could not send the parts to Nesting - use Send all to Nesting in the table"; }
    }
    setBusy(false);
    if (ok) { toast.success(`${ok} part(s) imported`, sendNote ? { description: sendNote, duration: 9000 } : undefined); onImported(); }
    if (failed) toast.error(`${failed} row(s) could not be saved — see the list`);
    else if (ok) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>Import parts from CSV</DialogTitle>
          <DialogDescription>
            For hot-rolled sections, pipes and accessories (bolts, nuts, washers). Needs a qty column, plus length for sections and pipes; accessories use unit and unit_weight_kg instead of length. Unknown columns are ignored. Plates come from DXF files.
          </DialogDescription>
        </DialogHeader>

        <ImportScopeSelect value={scope} onChange={setScope} allowAll={false} disabled={busy} />

        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) void addFile(f); }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed px-4 py-5 text-sm text-muted-foreground transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"}`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Drop a CSV here, or click to choose
        </div>
        <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void addFile(f); e.target.value = ""; }} />
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <button type="button" onClick={() => downloadTemplate(false)} className="flex w-fit items-center gap-1.5 text-xs text-primary hover:underline">
            <Download className="h-3.5 w-3.5" /> Download CSV template
          </button>
          <button type="button" onClick={() => downloadTemplate(true)} className="flex w-fit items-center gap-1.5 text-xs text-primary hover:underline">
            <Download className="h-3.5 w-3.5" /> Accessories template
          </button>
        </div>

        {errors.length > 0 && (
          <div className="space-y-0.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {errors.slice(0, 8).map((e, i) => <div key={i}>{e}</div>)}
            {errors.length > 8 && <div>… and {errors.length - 8} more</div>}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-5">
          <div className="space-y-1.5">
            <Label className="text-xs">Type (all)</Label>
            <Select value={all.type} onValueChange={(v) => applyAll({ type: v as CsvPartType })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(TYPE_LABEL) as CsvPartType[]).map((t) => <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Side (all)</Label>
            <Select value={all.side} onValueChange={(v) => applyAll({ side: v as Row["side"] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="EXTERNAL">External</SelectItem><SelectItem value="INTERNAL">Internal</SelectItem><SelectItem value="BOTH">Both</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Paint (all)</Label>
            <Select value={all.paint} onValueChange={(v) => applyAll({ paint: v as Row["paintSides"] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="1">1 side</SelectItem><SelectItem value="2">2 sides</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Material (all)</Label>
            <Input value={all.material} onChange={(e) => applyAll({ material: e.target.value })} placeholder="e.g. S235" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Length unit in file</Label>
            <Select value={unit} onValueChange={(v) => setUnit(v as "mm" | "m")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="mm">mm</SelectItem><SelectItem value="m">m</SelectItem></SelectContent>
            </Select>
          </div>
        </div>

        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/20 text-left text-xs text-muted-foreground">
                  <th className="px-2 py-1.5 font-medium">Description</th>
                  <th className="px-2 py-1.5 font-medium">Type</th>
                  <th className="px-2 py-1.5 font-medium">Profile</th>
                  <th className="w-24 px-2 py-1.5 font-medium">Length ({unit})</th>
                  <th className="w-16 px-2 py-1.5 font-medium">Qty</th>
                  <th className="w-20 px-2 py-1.5 font-medium">kg/m</th>
                  <th className="w-20 px-2 py-1.5 font-medium">OD (mm)</th>
                  <th className="w-20 px-2 py-1.5 font-medium">Thk (mm)</th>
                  <th className="w-20 px-2 py-1.5 font-medium">Unit</th>
                  <th className="w-24 px-2 py-1.5 font-medium">Unit wt (kg)</th>
                  <th className="px-2 py-1.5 font-medium">Material</th>
                  <th className="px-2 py-1.5 font-medium">Side</th>
                  <th className="px-2 py-1.5 font-medium">Paint</th>
                  <th className="px-2 py-1.5 text-right font-medium">Weight (kg)</th>
                  <th className="w-8 px-1 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const locked = r.status === "done" || r.status === "importing";
                  const hr = r.partType === "HOT_ROLLED";
                  const acc = r.partType === "ACCESSORY";
                  const cell = (k: keyof CsvPartRow, w: string, disabled = false, type = "text") => (
                    <Input disabled={locked || disabled} type={type} value={r[k]} onChange={(e) => patch(r.key, { [k]: e.target.value } as Partial<Row>)} className={`h-8 ${w}`} />
                  );
                  return (
                    <React.Fragment key={r.key}>
                      <tr className={`border-b border-border align-top ${r.status === "done" ? "bg-emerald-500/5 opacity-70" : !inScope(scope, kindOfPartType(r.partType)) ? "opacity-40" : ""}`}>
                        <td className="min-w-[160px] px-2 py-1.5">{cell("description", "")}</td>
                        <td className="px-2 py-1.5">
                          <Select disabled={locked} value={r.partType} onValueChange={(v) => patch(r.key, { partType: v as CsvPartType })}>
                            <SelectTrigger className="h-8 w-[110px]"><SelectValue /></SelectTrigger>
                            <SelectContent>{(Object.keys(TYPE_LABEL) as CsvPartType[]).map((t) => <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
                          </Select>
                        </td>
                        <td className="px-2 py-1.5">{cell("profile", "w-[110px]", !hr)}</td>
                        <td className="px-2 py-1.5">{cell("length", "", acc, "number")}</td>
                        <td className="px-2 py-1.5">{cell("qty", "", false, "number")}</td>
                        <td className="px-2 py-1.5">{cell("weightPerMeter", "", !hr || acc, "number")}</td>
                        <td className="px-2 py-1.5">{cell("od", "", hr || acc, "number")}</td>
                        <td className="px-2 py-1.5">{cell("thickness", "", hr || acc, "number")}</td>
                        <td className="px-2 py-1.5">{cell("unit", "", !acc)}</td>
                        <td className="px-2 py-1.5">{cell("unitWeightKg", "", !acc, "number")}</td>
                        <td className="px-2 py-1.5">{cell("material", "w-[100px]")}</td>
                        <td className="px-2 py-1.5">
                          <Select disabled={locked} value={r.side} onValueChange={(v) => patch(r.key, { side: v as Row["side"] })}>
                            <SelectTrigger className="h-8 w-[105px]"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="EXTERNAL">External</SelectItem><SelectItem value="INTERNAL">Internal</SelectItem><SelectItem value="BOTH">Both</SelectItem></SelectContent>
                          </Select>
                        </td>
                        <td className="px-2 py-1.5">
                          <Select disabled={locked} value={r.paintSides} onValueChange={(v) => patch(r.key, { paintSides: v as Row["paintSides"] })}>
                            <SelectTrigger className="h-8 w-[95px]"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="1">1 side</SelectItem><SelectItem value="2">2 sides</SelectItem></SelectContent>
                          </Select>
                        </td>
                        <td className="px-2 py-1.5 text-right text-xs font-medium tabular-nums">{problems[i] === null && r.status !== "done" ? weightOf(r, unit).toFixed(acc ? 3 : 1) : "—"}</td>
                        <td className="px-1 py-1.5 text-center">
                          {r.status === "importing" ? <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" />
                            : r.status === "done" ? <CircleCheck className="mx-auto h-4 w-4 text-emerald-600" />
                            : r.status === "error" ? <span title={r.error}><CircleAlert className="mx-auto h-4 w-4 text-destructive" /></span>
                            : !busy ? <button type="button" title="Remove" onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))} className="text-muted-foreground hover:text-destructive"><X className="h-4 w-4" /></button>
                            : null}
                        </td>
                      </tr>
                      {(r.status === "error" || problems[i]) && !locked && (
                        <tr className="border-b border-border">
                          <td colSpan={15} className="px-2 pb-1.5 text-xs text-destructive">{r.status === "error" ? r.error : problems[i]}</td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {rows.length > 0 ? `${importable.length} of ${rows.length} ready · ${totalWeight.toFixed(1)} kg` : "No file yet"}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Close</Button>
            <Button disabled={busy || importable.length === 0} onClick={runImport}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              Import {importable.length > 0 ? `${importable.length} part(s)` : ""}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
