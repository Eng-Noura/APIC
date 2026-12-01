"use client";
import * as React from "react";
import { Plus, Trash2, History, Undo2, Redo2, Ruler, FolderKanban, PackagePlus, RefreshCw, FileSpreadsheet, FileText, ListTree, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DrawingForm } from "./drawing-form";
import { NestingImportDialog } from "./nesting-import-dialog";
import { Nesting1DImportDialog } from "./nesting-import-1d-dialog";
import { PartsGrid } from "./parts-grid";
import { BoqPanel } from "./boq-panel";
import { DrawingsPanel } from "./drawings-panel";
import { TrashDialog } from "./trash-dialog";
import { ActivityDialog } from "./activity-dialog";
import { useUndoRedo } from "./use-undo-redo";
import { useProjectLock } from "./project-lock";
import { GroupingsPanel } from "./groupings-panel";
import type { GroupingsData } from "@/server/services/part-grouping.service";
import { sideAreas } from "./side-areas";
import { buildExportModel, buildWorkbook, describeTabFilters, toCsv } from "./parts-export";
import { TABS, TAB_IDS, tabOf, type TabId } from "./part-table-model";
import { assemblyScope, dropStaleFilters, emptyFilters, filtersActive as hasActiveFilters, matchesFilters, type PartFilters } from "./part-filters";
import { autoImportNestParts, autoImportNestPieces } from "./nest-auto-import";
import { ACCESSORIES_DRAWING, ACCESSORIES_DRAWING_TITLE } from "./parts-csv";
import { useTakeoffProject } from "./project-context";
import type { TakeoffDrawingRow } from "./types";
import { toast } from "sonner";

function fmt(n: number, digits = 2) {
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function num(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export function TakeoffView({ canCreate: mayCreate, canDelete: mayDelete }: { canCreate: boolean; canDelete: boolean }) {
  // somebody else is editing this project: the Part List is for looking only (the server refuses changes too)
  const { readOnly } = useProjectLock();
  const canCreate = mayCreate && !readOnly;
  const canDelete = mayDelete && !readOnly;
  const { projects, projectId, setProjectId } = useTakeoffProject();
  const [drawings, setDrawings] = React.useState<TakeoffDrawingRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  // each of the three tables has its own search and filters
  const [rawFilters, setRawFilters] = React.useState<Record<TabId, PartFilters>>({ "2D": emptyFilters, "1D": emptyFilters, ACC: emptyFilters });

  const [drawingFormOpen, setDrawingFormOpen] = React.useState(false);
  // "Take parts from 2D Nesting": `key` changes on every opening so the popup always starts fresh
  const [nestImport, setNestImport] = React.useState({ open: false, key: 0 });
  // same for "Take parts from 1D Nesting"
  const [nestImport1D, setNestImport1D] = React.useState({ open: false, key: 0 });
  const [deletingDrawing, setDeletingDrawing] = React.useState<TakeoffDrawingRow | null>(null);
  const [trashOpen, setTrashOpen] = React.useState(false);
  const [activityOpen, setActivityOpen] = React.useState(false);
  const [deleteLoading, setDeleteLoading] = React.useState(false);

  // The project's assemblies / scopes / work orders: feeds the three group columns, the "Group as…" window and the panel.
  // Reloaded together with the drawings, so the part counts always match what is on screen.
  const [groupings, setGroupings] = React.useState<GroupingsData | null>(null);
  const loadGroupings = React.useCallback(async (pid: string) => {
    const res = await fetch(`/api/part-groupings?projectId=${pid}`).catch(() => null);
    setGroupings(res?.ok ? ((await res.json()) as GroupingsData) : null);
  }, []);

  // "Loading…" replaces the whole grid, so it is shown only the first time a project is opened. Later reloads (auto-sync,
  // coming back to the tab, after an import) refresh the data in place; otherwise the grid — and any open window inside
  // it, like the CSV import preview — would be thrown away in the middle of what the person is doing.
  const loadedFor = React.useRef("");
  const loadDrawings = React.useCallback(async (pid: string): Promise<TakeoffDrawingRow[]> => {
    if (!pid) return [];
    const first = loadedFor.current !== pid;
    if (first) setLoading(true);
    try {
      const [res] = await Promise.all([fetch(`/api/takeoff/drawings?projectId=${pid}`), loadGroupings(pid)]);
      const list: TakeoffDrawingRow[] = res.ok ? await res.json() : [];
      setDrawings(list);
      if (res.ok) loadedFor.current = pid;
      return list;
    } finally {
      if (first) setLoading(false);
    }
  }, [loadGroupings]);

  // Ctrl+Z / Ctrl+Y for everything done to parts here (your own steps; text fields keep their own undo)
  const reloadAfterUndo = React.useCallback(() => { if (projectId) void loadDrawings(projectId); }, [projectId, loadDrawings]);
  const history = useUndoRedo(projectId ?? null, canCreate, reloadAfterUndo, drawings);

  // Automatic: opening the Part List (coming back to this browser tab, or the nest being saved from another tab)
  // brings in the parts of the 2D nest AND the 1D nest that are not in the list yet, and carries quantity changes
  // between the nests and the BOQ. The "Sync with nest" button stays for a manual run.
  const autoBusy = React.useRef(false);
  // what the auto-import already told the person, so the same warning is not shown on every run
  const warned = React.useRef<Set<string>>(new Set());
  // version of each saved nest the last run saw: a cheap poll tells when one of them changed
  const seen = React.useRef<{ d2: number | null; d1: number | null }>({ d2: null, d1: null });
  const readVersions = React.useCallback(async (pid: string) => {
    const one = async (kind: "2D" | "1D") => {
      const r = await fetch(`/api/nesting/workspace?kind=${kind}&projectId=${pid}&versionOnly=1`).catch(() => null);
      return r?.ok ? (((await r.json().catch(() => null)) as { version?: number | null } | null)?.version ?? null) : null;
    };
    const [d2, d1] = await Promise.all([one("2D"), one("1D")]);
    return { d2, d1 };
  }, []);

  const autoSync = React.useCallback(async (pid: string, first: boolean) => {
    if (!pid || !canCreate || autoBusy.current) return;
    autoBusy.current = true;
    try {
      // read the versions BEFORE importing: a save that lands during the run is noticed by the next poll
      seen.current = await readVersions(pid);
      const list = await loadDrawings(pid);
      const r2 = await autoImportNestParts(pid, list);
      if (r2.imported) toast.success(`${r2.imported} part(s) added from the 2D nest`);
      if (r2.failed) toast.error(`${r2.failed} nest part(s) could not be added — use "Take parts from 2D Nesting" to see why`);
      const r1 = await autoImportNestPieces(pid);
      if (r1.imported) toast.success(`${r1.imported} part(s) added from the 1D nest`);
      if (r1.failed) toast.error(`${r1.failed} 1D nest piece(s) could not be added — use "Take parts from 1D Nesting" to see why`);
      const fresh = r1.warnings.filter((w) => !warned.current.has(w));
      if (fresh.length) {
        fresh.forEach((w) => warned.current.add(w));
        toast.warning(`${fresh.length} piece(s) of the 1D nest were not added`, {
          description: fresh.slice(0, 4).map((w) => `• ${w}`).join("\n") + (fresh.length > 4 ? `\n• … and ${fresh.length - 4} more — see "Take parts from 1D Nesting"` : ""),
        });
      }
      const imported = r2.imported + r1.imported;
      const res = await fetch("/api/takeoff/nest-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: pid }) }).catch(() => null);
      const r = res?.ok ? ((await res.json().catch(() => null)) as { hasNest: boolean; applied: number; pushed: number; summary: { conflict: number } } | null) : null;
      if (r?.hasNest) {
        if (r.applied) toast.success(`${r.applied} quantity change(s) taken from the nest`);
        if (r.pushed) toast.success(`${r.pushed} quantity change(s) written into the nest`);
        if (first && r.summary.conflict) toast.warning(`${r.summary.conflict} part(s) changed on both sides — press "Sync with nest" to see them`);
      }
      if (imported || r?.applied || r?.pushed) await loadDrawings(pid);
    } finally {
      autoBusy.current = false;
    }
  }, [canCreate, loadDrawings, readVersions]);

  React.useEffect(() => {
    if (!projectId) return;
    seen.current = { d2: null, d1: null };
    warned.current = new Set();
    void (canCreate ? autoSync(projectId, true) : loadDrawings(projectId));
    const onVisible = () => { if (document.visibilityState === "visible") void autoSync(projectId, false); };
    document.addEventListener("visibilitychange", onVisible);
    // While this page stays open: every 20 s ask (cheaply, versions only) whether a nest was saved since the last run —
    // a piece added to the 1D nest (or a part to the 2D nest) in another tab then comes in without reopening the page.
    const poll = canCreate
      ? setInterval(async () => {
          if (document.visibilityState !== "visible" || autoBusy.current) return;
          const now = await readVersions(projectId);
          if (now.d2 !== seen.current.d2 || now.d1 !== seen.current.d1) void autoSync(projectId, false);
        }, 20000)
      : null;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (poll) clearInterval(poll);
    };
  }, [projectId, canCreate, autoSync, loadDrawings, readVersions]);

  const selectedProject = projects.find((p) => p.id === projectId);

  const [syncing, setSyncing] = React.useState(false);
  // Pulls quantity changes made in the 2D nest into the BOQ; everything that needs a decision is listed, not guessed.
  async function syncWithNest() {
    setSyncing(true);
    const res = await fetch("/api/takeoff/nest-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId }) }).catch(() => null);
    setSyncing(false);
    if (!res?.ok) { toast.error("Could not sync with the nest"); return; }
    const r = (await res.json()) as { hasNest: boolean; applied: number; pushed: number; summary: { boq_changed: number; conflict: number; orphan: number; unlinked: number }; items: { status: string; label: string; reason?: string }[] };
    if (!r.hasNest) { toast.info("This project has no saved nest yet (2D or 1D)"); return; }
    if (r.applied || r.pushed) loadDrawings(projectId);
    const issues = r.items.filter((i) => i.status === "conflict" || i.status === "orphan" || i.status === "boq_changed");
    const lines = [
      r.summary.conflict ? `${r.summary.conflict} conflict(s) need a decision` : "",
      r.summary.boq_changed ? `${r.summary.boq_changed} changed in the BOQ but not yet in the nest` : "",
      r.summary.orphan ? `${r.summary.orphan} no longer in the nest` : "",
      r.summary.unlinked ? `${r.summary.unlinked} nest part(s) / piece(s) not in the BOQ yet` : "",
    ].filter(Boolean);
    const detail = [...lines, ...issues.slice(0, 4).map((i) => `• ${i.label}: ${i.reason ?? i.status}`)].join("\n");
    const moved = [r.applied ? `${r.applied} quantity change(s) taken from the nest` : "", r.pushed ? `${r.pushed} written into the nest` : ""].filter(Boolean).join(" · ");
    if (moved) toast.success(moved, { description: detail || undefined });
    else if (lines.length) toast.warning("Nest and BOQ are not fully in step", { description: detail });
    else toast.success("Nest and BOQ are in step");
  }

  const [addingAcc, setAddingAcc] = React.useState(false);
  // Creates the ACCESSORIES section (bolts, nuts, washers...), the same kind of section as NESTING / NESTING-1D.
  async function addAccessoriesSection() {
    if (!projectId) return;
    setAddingAcc(true);
    const res = await fetch("/api/takeoff/drawings", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, drawingNumber: ACCESSORIES_DRAWING, title: ACCESSORIES_DRAWING_TITLE, weightFromDwg: null }),
    }).catch(() => null);
    setAddingAcc(false);
    if (!res?.ok) { toast.error("Could not create the Accessories section"); return; }
    toast.success("Accessories section added: use Import CSV or Add Item inside it");
    loadDrawings(projectId);
  }

  async function handleDeleteDrawing() {
    if (!deletingDrawing) return;
    setDeleteLoading(true);
    const res = await fetch(`/api/takeoff/drawings/${deletingDrawing.id}`, { method: "DELETE" });
    setDeleteLoading(false);
    if (!res.ok) { toast.error("Failed to delete drawing"); return; }
    toast.success("Drawing deleted");
    setDeletingDrawing(null);
    loadDrawings(projectId);
  }

  // a filter on an assembly / scope / work order / drawing that was deleted meanwhile counts as "All"
  const filters = React.useMemo(
    () => Object.fromEntries(TAB_IDS.map((t) => [t, dropStaleFilters(rawFilters[t], groupings, drawings)])) as Record<TabId, PartFilters>,
    [rawFilters, groupings, drawings],
  );
  const filtersActive = TAB_IDS.some((t) => hasActiveFilters(filters[t]));

  // Filtered view of every drawing: each part is judged by the filters of the table it belongs to, so the totals above the
  // tables are those of exactly what is visible: no filter = every part, a filter = only the matching parts.
  const filteredDrawings = React.useMemo(() => {
    if (!filtersActive) return drawings;
    const asmIds = Object.fromEntries(TAB_IDS.map((t) => [t, assemblyScope(filters[t], groupings?.assemblies ?? [])])) as Record<TabId, Set<string> | null>;
    return drawings.map((d) => ({ ...d, parts: d.parts.filter((p) => { const t = tabOf(p); return matchesFilters(p, filters[t], asmIds[t], d.id); }) }));
  }, [drawings, filters, filtersActive, groupings]);

  const allVisibleParts = React.useMemo(
    () => filteredDrawings.flatMap((d) => d.parts),
    [filteredDrawings],
  );

  const totalPartCount = drawings.reduce((n, d) => n + d.parts.length, 0);
  const grandTotalWeight = allVisibleParts.reduce((s, p) => s + num(p.weightKg), 0);
  const grandTotalArea = allVisibleParts.reduce((s, p) => s + num(p.totalArea), 0);
  const { internalSqm: grandInternalArea, externalSqm: grandExternalArea } = sideAreas(allVisibleParts);

  // Export of what is on screen: every assembly with its parts (follows the filters above)
  const [exporting, setExporting] = React.useState(false);
  function saveBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async function exportParts(kind: "xlsx" | "csv") {
    if (allVisibleParts.length === 0 || exporting) return;
    setExporting(true);
    try {
      const model = buildExportModel(filteredDrawings, groupings);
      const day = new Date().toISOString().slice(0, 10);
      const base = `PartList_${(selectedProject?.number ?? "project").replace(/[^\w.-]+/g, "_")}${filtersActive ? "_filtered" : ""}_${day}`;
      if (kind === "csv") {
        saveBlob(new Blob([toCsv(model)], { type: "text/csv;charset=utf-8" }), `${base}.csv`);
      } else {
        const ExcelJS = (await import("exceljs")).default;
        const wb = buildWorkbook(ExcelJS, model, {
          title: `Part List — ${selectedProject ? `${selectedProject.number} ${selectedProject.name}` : "project"}`,
          filter: describeTabFilters(TABS.map((t) => ({ label: t.title, filters: filters[t.id] })), groupings, drawings),
          date: day,
        });
        const buf = await wb.xlsx.writeBuffer();
        saveBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${base}.xlsx`);
      }
    } catch {
      toast.error("Could not create the export file");
    } finally {
      setExporting(false);
    }
  }

  // the project-level buttons (unchanged: they work on the whole project, not on one table)
  const actions = canCreate ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" onClick={syncWithNest} disabled={!projectId || syncing} title="Bring quantity changes made in the 2D and 1D nests into this list and show what still differs">
        <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} /> Sync with nest
      </Button>
      <Button
        variant="outline"
        onClick={() => setNestImport((n) => ({ open: true, key: n.key + 1 }))}
        disabled={!projectId}
        title="Turn the parts of a nest (this project's, or one from your history) into plates of this project"
      >
        <PackagePlus className="h-4 w-4" /> Take parts from 2D Nesting
      </Button>
      <Button
        variant="outline"
        onClick={() => setNestImport1D((n) => ({ open: true, key: n.key + 1 }))}
        disabled={!projectId}
        title="Turn the pieces of a 1D nest (this project's, or one from your history) into profile / pipe parts of this project"
      >
        <PackagePlus className="h-4 w-4" /> Take parts from 1D Nesting
      </Button>
      <Button variant="outline" size="icon" onClick={history.undo} disabled={!history.peek.undo || history.working} aria-label="Undo"
        title={history.peek.undo ? `Undo: ${history.peek.undo.label} (Ctrl+Z)` : "Nothing to undo"}>
        <Undo2 className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="icon" onClick={history.redo} disabled={!history.peek.redo || history.working} aria-label="Redo"
        title={history.peek.redo ? `Redo: ${history.peek.redo.label} (Ctrl+Y)` : "Nothing to redo"}>
        <Redo2 className="h-4 w-4" />
      </Button>
      <Button variant="outline" onClick={() => setActivityOpen(true)} disabled={!projectId} title="Who added, changed or deleted what in this Part List, and when">
        <History className="h-4 w-4" /> Activity
      </Button>
      <Button variant="outline" onClick={() => setTrashOpen(true)} disabled={!projectId} title="Deleted parts are kept for 30 days — restore one from here">
        <Trash2 className="h-4 w-4" /> Trash
      </Button>
      {!drawings.some((d) => d.drawingNumber === ACCESSORIES_DRAWING) && (
        <Button
          variant="outline"
          onClick={addAccessoriesSection}
          disabled={!projectId || addingAcc}
          title="Create the ACCESSORIES section for bolts, nuts, washers and other bought-out items (like NESTING and NESTING-1D)"
        >
          <Plus className="h-4 w-4" /> Add Accessories section
        </Button>
      )}
      <Button variant="outline" onClick={() => setDrawingFormOpen(true)} disabled={!projectId}>
        <Plus className="h-4 w-4" /> Add Drawing
      </Button>
    </div>
  ) : null;

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const stat = (label: string, value: React.ReactNode) => (
    <div className="min-w-[7rem]">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-base font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      {!projectId ? (
        <EmptyState icon={<FolderKanban className="h-5 w-5" />} title="No project selected" description="Choose a project above to see its material take-off data." />
      ) : loading ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">Loading…</div>
      ) : drawings.length === 0 ? (
        <>
          {actions}
          <EmptyState
            icon={<Ruler className="h-5 w-5" />}
            title="No drawings yet"
            description={`Add the first fabrication drawing for ${selectedProject?.number ?? "this project"} to start entering parts.`}
            action={canCreate ? <Button onClick={() => setDrawingFormOpen(true)}><Plus className="h-4 w-4" /> Add Drawing</Button> : undefined}
          />
        </>
      ) : (
        <>
          {/* what the three tables hold together (follows each table's filters; no filter = every part) */}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border border-border bg-card px-5 py-4">
            {stat("Total Parts", <>{allVisibleParts.length}{filtersActive ? <span className="text-sm font-normal text-muted-foreground"> of {totalPartCount}</span> : null}</>)}
            {stat("Total Weight", <span className="text-primary">{fmt(grandTotalWeight, 1)} kg</span>)}
            {stat("Total Area", <>{fmt(grandTotalArea, 3)} m²</>)}
            {stat("Total External", <>{fmt(grandExternalArea, 3)} m²</>)}
            {stat("Total Internal", <>{fmt(grandInternalArea, 3)} m²</>)}
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" disabled={exporting || allVisibleParts.length === 0} onClick={() => exportParts("xlsx")} title={filtersActive ? "Export the filtered parts, grouped by assembly, to Excel" : "Export all parts, grouped by assembly, to Excel"}>
                <FileSpreadsheet className="h-3.5 w-3.5 text-green-600" /> Excel
              </Button>
              <Button size="sm" variant="outline" disabled={exporting || allVisibleParts.length === 0} onClick={() => exportParts("csv")} title={filtersActive ? "Export the filtered parts to CSV (one row per part)" : "Export all parts to CSV (one row per part)"}>
                <FileText className="h-3.5 w-3.5" /> CSV
              </Button>
            </span>
          </div>

          <PartsGrid
            projectId={projectId}
            drawings={drawings}
            filteredDrawings={filteredDrawings}
            filters={filters}
            onFiltersChange={(tab, f) => setRawFilters((cur) => ({ ...cur, [tab]: f }))}
            canCreate={canCreate}
            canDelete={canDelete}
            onChanged={() => loadDrawings(projectId)}
            groupings={groupings}
            onGroupingsChanged={() => void loadGroupings(projectId)}
            header={
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">Part List</h2>
                  <p className="text-sm text-muted-foreground">Manage and organize all parts in your project</p>
                </div>
                {actions}
              </div>
            }
          />

          <DrawingsPanel drawings={drawings} canDelete={canDelete} onDelete={setDeletingDrawing} />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><ListTree className="h-5 w-5" /></span>
                <div>
                  <p className="text-sm font-semibold">Assemblies</p>
                  <p className="text-sm text-muted-foreground">{groupings ? `${groupings.assemblies.length} assembl${groupings.assemblies.length === 1 ? "y" : "ies"}` : "—"}</p>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => scrollTo("part-list-assemblies")}>View all</Button>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Target className="h-5 w-5" /></span>
                <div>
                  <p className="text-sm font-semibold">Scopes &amp; Work Orders</p>
                  <p className="text-sm text-muted-foreground">{groupings ? `${groupings.scopes.length} scope${groupings.scopes.length === 1 ? "" : "s"} · ${groupings.workOrders.length} work order${groupings.workOrders.length === 1 ? "" : "s"}` : "—"}</p>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => scrollTo("part-list-groupings")}>View all</Button>
            </div>
          </div>
        </>
      )}

      {projectId && drawings.length > 0 && (
        <div id="part-list-assemblies" className="scroll-mt-20">
          <BoqPanel projectId={projectId} drawings={drawings} canCreate={canCreate} canDelete={canDelete} refreshKey={drawings} onChanged={() => loadDrawings(projectId)} />
        </div>
      )}

      {projectId && drawings.length > 0 && (
        <div id="part-list-groupings" className="scroll-mt-20">
          <GroupingsPanel projectId={projectId} data={groupings} canCreate={canCreate} canDelete={canDelete} onChanged={() => { void loadGroupings(projectId); loadDrawings(projectId); }} />
        </div>
      )}

      {projectId && canCreate && (
        <NestingImportDialog
          key={nestImport.key}
          open={nestImport.open}
          onOpenChange={(v) => setNestImport((n) => ({ ...n, open: v }))}
          projectId={projectId}
          drawings={drawings}
          onImported={() => loadDrawings(projectId)}
        />
      )}

      {projectId && canCreate && (
        <Nesting1DImportDialog
          key={`1d-${nestImport1D.key}`}
          open={nestImport1D.open}
          onOpenChange={(v) => setNestImport1D((n) => ({ ...n, open: v }))}
          projectId={projectId}
          drawings={drawings}
          onImported={() => loadDrawings(projectId)}
        />
      )}

      {projectId && (
        <DrawingForm
          open={drawingFormOpen}
          onOpenChange={setDrawingFormOpen}
          projectId={projectId}
          onSaved={() => loadDrawings(projectId)}
        />
      )}

      {projectId && <ActivityDialog open={activityOpen} onOpenChange={setActivityOpen} projectId={projectId} />}
      {projectId && <TrashDialog open={trashOpen} onOpenChange={setTrashOpen} projectId={projectId} onRestored={() => loadDrawings(projectId)} />}

      <ConfirmDialog
        open={!!deletingDrawing}
        onOpenChange={(v) => !v && setDeletingDrawing(null)}
        title={`Delete drawing "${deletingDrawing?.drawingNumber ?? ""}"?`}
        items={deletingDrawing?.parts.map((p) => p.description)}
        requireText={deletingDrawing?.drawingNumber}
        description={`This will remove "${deletingDrawing?.drawingNumber}" and all its parts, also from the 2D / 1D nests they are in. Unlike a single part, a deleted drawing is NOT kept in the Trash — this cannot be undone.`}
        confirmLabel="Delete"
        loading={deleteLoading}
        onConfirm={handleDeleteDrawing}
      />
    </div>
  );
}
