"use client";
import * as React from "react";
import { useSteelSections } from "./use-steel-sections";
import { ImportScopeSelect, inScope, type ImportScope, type PrepareImport } from "./import-scope";
import { Download, FileSpreadsheet, Loader2, X, CircleCheck, CircleAlert, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { GroupingsData } from "@/server/services/part-grouping.service";
import { parseExcelParts, previewWeightKg, setsForAssembly, type ExcelRow } from "./parts-excel";
import { readExcelSheets } from "./parts-excel-reader";
import { useTakeoffProject } from "./project-context";
import { describeSend, sendImportedToNesting, type ImportedPart } from "./send-imported-to-nesting";

export const EXCEL_TEMPLATE_URL = "/templates/SteelFlow_Part_List_Template.xlsx";

interface Row extends ExcelRow {
  key: string;
  status: "idle" | "importing" | "done" | "error";
  error?: string;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> | null; error?: string }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) return { ok: false, data: null, error: "Network error" };
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok) return { ok: true, data };
  const err = typeof data?.error === "string" ? data.error : "Could not save this row";
  return { ok: false, data, error: err };
}

export function ExcelImportDialog({
  open, onOpenChange, projectId, groupings, onImported, prepareImport, initialFile, onInitialFileTaken,
}: {
  /** a file already chosen in the Import menu */
  initialFile?: File | null;
  onInitialFileTaken?: () => void;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectId: string;
  /** Called when Import is pressed: asks "replace or add?" when needed and says which drawing each kind of part goes to. null = cancelled. */
  prepareImport: PrepareImport;
  /** the project's assemblies / scopes / work orders: rows are matched to them by name, missing ones are created */
  groupings: GroupingsData | null;
  onImported: () => void;
}) {
  const [scope, setScope] = React.useState<ImportScope>("all");
  const { queueForNesting } = useTakeoffProject();
  const sections = useSteelSections();
  const [rows, setRows] = React.useState<Row[]>([]);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [fileName, setFileName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const reset = () => { setRows([]); setWarnings([]); setFileName(""); };
  const close = (v: boolean) => { if (busy) return; if (!v) reset(); onOpenChange(v); };

  const patch = (key: string, p: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));

  // the file picked in the Import menu ("Part List - Excel or CSV") is read as soon as this dialog is open
  React.useEffect(() => {
    if (open && initialFile) { void addFile(initialFile); onInitialFileTaken?.(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  async function addFile(file: File) {
    if (!/\.xlsx$/i.test(file.name)) { toast.error("Please choose an .xlsx file (the SteelFlow template)"); return; }
    setReading(true);
    try {
      const res = parseExcelParts(await readExcelSheets(await file.arrayBuffer()), (p) => sections.find(p));
      setRows(res.rows.map((r, i) => ({ ...r, key: `x${i}`, status: "idle" as const })));
      setWarnings(res.warnings);
      setFileName(file.name);
    } catch {
      toast.error("Could not read this file. Is it a valid .xlsx?");
    } finally { setReading(false); }
  }

  // ------------------------------------------------------------------------------------------ what is going to happen
  const existingAsm = (code: string) => groupings?.assemblies.find((a) => same(a.code, code)) ?? null;
  const setsOf = (code: string) => existingAsm(code)?.qty ?? setsForAssembly(rows, code);
  // total quantity = Qty / set x Sets. A row with no Assembly name still uses its own Sets (it was ignored before, so such a row came in as Qty / set only).
  const totalQty = (r: Row) => r.qtyPerSet * (r.assembly ? setsOf(r.assembly) : (r.sets ?? 1));

  const ready = rows.filter((r) => r.status !== "done" && !r.problem && inScope(scope, r.kind));
  const newAssemblies = [...new Set(ready.filter((r) => r.assembly && !existingAsm(r.assembly)).map((r) => r.assembly.toLowerCase()))];
  const keptAssemblies = [...new Set(ready.filter((r) => r.assembly).map((r) => r.assembly))].filter((c) => {
    const a = existingAsm(c);
    return a && a.qty !== setsForAssembly(rows, c) && rows.some((r) => same(r.assembly, c) && r.sets !== null);
  });
  const totalWeight = ready.reduce((s, r) => s + previewWeightKg(r, totalQty(r)), 0);
  const problems = rows.filter((r) => r.problem && r.status !== "done").length;

  async function runImport() {
    const plan = await prepareImport(scope);
    if (!plan) return;
    setBusy(true);
    let ok = 0, failed = 0;
    const asmId = new Map<string, string>();
    const savedIds: { scope: Map<string, string[]>; workOrder: Map<string, string[]> } = { scope: new Map(), workOrder: new Map() };
    const saved: ImportedPart[] = []; // what was just created: it goes on to the 2D / 1D nests below

    // 1) the assemblies the sheet names (an existing one is kept as it is)
    for (const code of new Set(ready.filter((r) => r.assembly).map((r) => r.assembly))) {
      const have = existingAsm(code);
      if (have) { asmId.set(code.toLowerCase(), have.id); continue; }
      const res = await post("/api/part-groups", { projectId, code: code.trim(), name: code.trim(), qty: setsForAssembly(rows, code) });
      if (res.ok && typeof res.data?.id === "string") asmId.set(code.toLowerCase(), res.data.id);
    }

    // 2) the parts, one by one (each one is its own step in the Activity)
    for (const r of ready) {
      patch(r.key, { status: "importing", error: undefined });
      const gid = r.assembly ? asmId.get(r.assembly.toLowerCase()) : undefined;
      if (r.assembly && !gid) { failed++; patch(r.key, { status: "error", error: `Could not create the assembly "${r.assembly}"` }); continue; }
      const body = r.body!;
      const target = plan.target(r.kind);
      const res = await post("/api/takeoff/parts", {
        drawingId: target.drawingId, itemNo: target.nextItemNo(), description: r.description, material: body.material, side: body.side, paintSides: body.paintSides,
        qty: totalQty(r), buyWeightKg: null, partType: body.partType, thicknessMm: body.thicknessMm, geometry: body.geometry,
        areaFormula: body.areaFormula, remark: r.remark || null,
        ...(gid ? { groupId: gid, qtyPerAssembly: r.qtyPerSet } : {}), ...(r.pos ? { posNo: r.pos } : {}),
      });
      if (res.ok) {
        ok++; patch(r.key, { status: "done" });
        const id = res.data?.id;
        if (typeof id === "string") {
          saved.push({ id, description: r.description, partType: body.partType, geometry: body.geometry, areaFormula: body.areaFormula });
          if (r.scope) savedIds.scope.set(r.scope, [...(savedIds.scope.get(r.scope) ?? []), id]);
          if (r.workOrder) savedIds.workOrder.set(r.workOrder, [...(savedIds.workOrder.get(r.workOrder) ?? []), id]);
        }
      } else { failed++; patch(r.key, { status: "error", error: res.error }); }
    }

    // 3) scopes and work orders: find by name (a work order also by code) or create, then put the new parts in
    let groupingFailed = 0;
    for (const kind of ["scope", "workOrder"] as const) {
      for (const [name, partIds] of savedIds[kind]) {
        const found = kind === "scope"
          ? groupings?.scopes.find((s) => same(s.description, name))?.id
          : groupings?.workOrders.find((w) => same(w.code, name) || same(w.name, name))?.id;
        let targetId = found;
        if (!targetId) {
          const made = await post("/api/part-groupings", kind === "scope" ? { kind, projectId, description: name } : { kind, projectId, name });
          if (made.ok && typeof made.data?.id === "string") targetId = made.data.id;
        }
        if (!targetId) { groupingFailed++; continue; }
        const res = await post("/api/part-groupings/assign", { projectId, kind, targetId, partIds });
        if (!res.ok) groupingFailed++;
      }
    }

    // 4) the same parts into the nests: sections / pipes -> 1D, plain plates (DXF rectangle made from Length x Width) -> 2D
    let sendNote = "";
    if (saved.length) {
      try { sendNote = describeSend(await sendImportedToNesting(saved, queueForNesting)); }
      catch { sendNote = "Could not send the parts to Nesting - use Send all to Nesting in each table"; }
    }

    setBusy(false);
    if (ok) { toast.success(`${ok} part(s) imported`, sendNote ? { description: sendNote, duration: 9000 } : undefined); onImported(); }
    if (groupingFailed) toast.error("Some parts could not be put into their Scope / Work Order - set those in the table");
    if (failed) toast.error(`${failed} row(s) could not be saved - see the list`);
    else if (ok) { reset(); onOpenChange(false); }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>Import parts from Excel</DialogTitle>
          <DialogDescription>
            Download the template, fill the sheet you need (2D Parts, 1D Parts, Accessories), save it in Excel and upload it here. Nothing is saved until you press Import.
          </DialogDescription>
        </DialogHeader>

        <ImportScopeSelect value={scope} onChange={setScope} allowAll disabled={busy} />

        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <a href={EXCEL_TEMPLATE_URL} download="SteelFlow_Part_List_Template.xlsx"><Download className="h-4 w-4" /> Download Excel template</a>
          </Button>
          <span className="text-xs text-muted-foreground">Sizes in mm. In 2D Parts pick the Shape (Rectangle, Triangle, Trapezoid, Circle, Cone, Cylinder, Cylinder part, Arc) and fill the columns that stay open.</span>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) void addFile(f); }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed px-4 py-5 text-sm text-muted-foreground transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"}`}
        >
          {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {fileName ? `${fileName} - drop or click to choose another file` : "Drop the filled .xlsx here, or click to choose"}
        </div>
        <input ref={inputRef} type="file" accept=".xlsx" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void addFile(f); e.target.value = ""; }} />

        {warnings.length > 0 && (
          <div className="space-y-0.5 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            {warnings.map((w, i) => <div key={i} className="flex gap-1.5"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</div>)}
          </div>
        )}
        {keptAssemblies.length > 0 && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            Already in this project, so their Sets stay as they are: {keptAssemblies.map((c) => `${c} (${existingAsm(c)!.qty})`).join(", ")}.
          </div>
        )}
        {newAssemblies.length > 0 && (
          <div className="text-xs text-muted-foreground">{newAssemblies.length} new assembl{newAssemblies.length === 1 ? "y" : "ies"} will be created from the Assembly and Sets columns.</div>
        )}

        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/20 text-left text-xs text-muted-foreground">
                  <th className="px-2 py-1.5 font-medium">Sheet / row</th>
                  <th className="px-2 py-1.5 font-medium">Assembly</th>
                  <th className="px-2 py-1.5 font-medium">POS</th>
                  <th className="px-2 py-1.5 font-medium">Description</th>
                  <th className="px-2 py-1.5 font-medium">Shape / type</th>
                  <th className="px-2 py-1.5 text-right font-medium">Qty / set</th>
                  <th className="px-2 py-1.5 text-right font-medium">Total qty</th>
                  <th className="px-2 py-1.5 text-right font-medium">Weight (kg)</th>
                  <th className="px-2 py-1.5 font-medium">Scope / Work order</th>
                  <th className="w-8 px-1 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const wt = !r.problem && r.status !== "done" ? previewWeightKg(r, totalQty(r)) : null;
                  const locked = r.status === "done" || r.status === "importing";
                  return (
                    <React.Fragment key={r.key}>
                      <tr className={`border-b border-border align-top ${r.status === "done" ? "bg-emerald-500/5 opacity-70" : r.problem ? "bg-destructive/5" : !inScope(scope, r.kind) ? "opacity-40" : ""}`}>
                        <td className="whitespace-nowrap px-2 py-1.5 text-xs text-muted-foreground">{r.sheet} · {r.row}</td>
                        <td className="px-2 py-1.5">{r.assembly || "-"}</td>
                        <td className="px-2 py-1.5">{r.pos || "-"}</td>
                        <td className="min-w-[180px] px-2 py-1.5">{r.description || "-"}</td>
                        <td className="px-2 py-1.5">{r.label || "-"}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{r.qtyPerSet || "-"}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{r.problem ? "-" : totalQty(r)}</td>
                        <td className="px-2 py-1.5 text-right text-xs font-medium tabular-nums">{wt === null ? "-" : wt.toFixed(r.kind === "ACC" ? 3 : 1)}</td>
                        <td className="px-2 py-1.5 text-xs text-muted-foreground">{[r.scope, r.workOrder].filter(Boolean).join(" / ") || "-"}</td>
                        <td className="px-1 py-1.5 text-center">
                          {r.status === "importing" ? <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" />
                            : r.status === "done" ? <CircleCheck className="mx-auto h-4 w-4 text-emerald-600" />
                            : r.status === "error" ? <span title={r.error}><CircleAlert className="mx-auto h-4 w-4 text-destructive" /></span>
                            : !busy ? <button type="button" title="Leave this row out" onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))} className="text-muted-foreground hover:text-destructive"><X className="h-4 w-4" /></button>
                            : null}
                        </td>
                      </tr>
                      {(r.status === "error" || r.problem) && !locked && (
                        <tr className="border-b border-border">
                          <td colSpan={10} className="px-2 pb-1.5 text-xs text-destructive">{r.sheet} row {r.row}: {r.status === "error" ? r.error : r.problem}</td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {fileName && rows.length === 0 && warnings.length === 0 && (
          <div className="text-sm text-muted-foreground">No parts were found in this file. Fill at least the Description, Shape / Type and Qty / set columns.</div>
        )}

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {rows.length > 0 ? `${ready.length} of ${rows.length} ready · ${totalWeight.toFixed(1)} kg${problems ? ` · ${problems} with a problem (fix them in Excel and upload again, or leave them out)` : ""}` : "No file yet"}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => close(false)}>Close</Button>
            <Button disabled={busy || ready.length === 0} onClick={runImport}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              Import {ready.length > 0 ? `${ready.length} part(s)` : ""}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
