"use client";
import { isNestable, nestKindOf } from "@/features/nesting/part-routing";
import * as React from "react";
import {
  Pencil, Trash2, MoreVertical, History, Plus, Upload, FileCheck2, FileX2, Loader2, Download, TriangleAlert, Layers, FileUp,
  FileSpreadsheet, ListTree, Target, ClipboardList, Eye, ChevronDown, Bolt, Ruler,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTakeoffProject } from "./project-context";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { showUndoToast } from "./undo-delete";
import { useImportMode } from "@/features/nesting/import-mode-dialog";
import { ActivityDialog } from "./activity-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { toast } from "sonner";
import { PART_LIST_FILE_ACCEPT, partListFileKind } from "./part-list-file";
import { EXCEL_TEMPLATE_URL } from "./excel-import-dialog";
import { PartForm } from "./part-form";
import { DxfImportDialog } from "./dxf-import-dialog";
import { CsvImportDialog } from "./csv-import-dialog";
import { ExcelImportDialog } from "./excel-import-dialog";
import { GroupSelectedDialog, type GroupKind } from "./group-selected-dialog";
import { ACCESSORIES_DRAWING, ACCESSORIES_DRAWING_TITLE, BLANK_CSV_TEMPLATE } from "./parts-csv";
import { SCOPE_KINDS, type ImportPlan, type ImportScope, type PartKind } from "./import-scope";
import { PartTable } from "./part-table";
import { PartTableToolbar } from "./part-table-toolbar";
import { PartDetailsPanel } from "./part-details-panel";
import { usePersistentState } from "./use-persistent-state";
import { filtersActive, type PartFilters } from "./part-filters";
import {
  COLUMNS, ROWS_STEP, TABS, defaultVisibleColumns, nextSort, progressLabel, sortRows, splitByTab, totalsOf, visibleColumns,
  type Lookups, type PartListRow, type SortState, type TabId,
} from "./part-table-model";
import type { GroupingsData } from "@/server/services/part-grouping.service";
import type { PartType, TakeoffDrawingRow, TakeoffPartRow } from "./types";

const TAB_ICON: Record<TabId, React.ComponentType<{ className?: string }>> = { "2D": Layers, "1D": Ruler, ACC: Bolt };
const NEW_PART_TYPE: Record<TabId, PartType> = { "2D": "PLATE", "1D": "HOT_ROLLED", ACC: "ACCESSORY" };

type DrawingPick = { id: string; drawingNumber: string; title: string };

/** A button that adds / imports into a drawing: straight away when the project has one drawing, otherwise it asks which. */
function DrawingMenu({
  label, icon, drawings, onPick, variant = "outline", items,
}: {
  label: string;
  icon: React.ReactNode;
  drawings: DrawingPick[];
  onPick?: (drawingId: string) => void;
  variant?: "outline" | "default";
  /** menu with several kinds of action (Import DXF / Import CSV), each asking for the drawing when there are several */
  items?: { label: string; icon: React.ReactNode; onPick: (drawingId: string) => void }[];
}) {
  if (!items && drawings.length === 1 && onPick) {
    return <Button variant={variant} onClick={() => onPick(drawings[0].id)}>{icon} {label}</Button>;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} disabled={drawings.length === 0}>{icon} {label} <ChevronDown className="h-3.5 w-3.5 opacity-70" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] min-w-[16rem] overflow-y-auto">
        {items
          ? items.map((it, i) => (
              <React.Fragment key={it.label}>
                {i > 0 && <DropdownMenuSeparator />}
                {drawings.length === 1 ? (
                  <DropdownMenuItem onSelect={() => it.onPick(drawings[0].id)}>{it.icon} {it.label}</DropdownMenuItem>
                ) : (
                  <>
                    <DropdownMenuLabel>{it.label} into…</DropdownMenuLabel>
                    {drawings.map((d) => <DropdownMenuItem key={d.id} onSelect={() => it.onPick(d.id)}>{it.icon} {d.drawingNumber} — {d.title}</DropdownMenuItem>)}
                  </>
                )}
              </React.Fragment>
            ))
          : (
            <>
              <DropdownMenuLabel>Add to drawing</DropdownMenuLabel>
              {drawings.map((d) => <DropdownMenuItem key={d.id} onSelect={() => onPick?.(d.id)}>{d.drawingNumber} — {d.title}</DropdownMenuItem>)}
            </>
          )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PartsGrid({
  projectId, drawings, filteredDrawings, filters, onFiltersChange, canCreate, canDelete, onChanged, groupings = null, onGroupingsChanged, header,
}: {
  projectId: string;
  /** every drawing of the project, unfiltered (counts, where Add / Import write to) */
  drawings: TakeoffDrawingRow[];
  /** the same drawings with only the parts that pass each table's filters */
  filteredDrawings: TakeoffDrawingRow[];
  filters: Record<TabId, PartFilters>;
  onFiltersChange: (tab: TabId, f: PartFilters) => void;
  canCreate: boolean;
  canDelete: boolean;
  onChanged: () => void;
  /** the project's assemblies / scopes / work orders — used for the three group columns and the "Group as…" buttons */
  groupings?: GroupingsData | null;
  onGroupingsChanged?: () => void;
  /** top row of the card: the title and the project-level buttons */
  header?: React.ReactNode;
}) {
  // ---------------------------------------------------------------- which table, columns, sort, how many rows are loaded
  const [tabByProject, setTabByProject] = usePersistentState<Record<string, TabId>>("steelflow.partlist.tab", {});
  const [columnsByTab, setColumnsByTab] = usePersistentState<Partial<Record<TabId, string[]>>>("steelflow.partlist.columns", {});
  const [sortByTab, setSortByTab] = React.useState<Record<TabId, SortState>>({ "2D": null, "1D": null, ACC: null });
  const [shownByTab, setShownByTab] = React.useState<Record<TabId, number>>({ "2D": ROWS_STEP, "1D": ROWS_STEP, ACC: ROWS_STEP });

  const all = React.useMemo(() => splitByTab(drawings), [drawings]);
  const matching = React.useMemo(() => splitByTab(filteredDrawings), [filteredDrawings]);
  const byId = React.useMemo(() => new Map([...all["2D"], ...all["1D"], ...all.ACC].map((r) => [r.part.id, r])), [all]);

  // the table that was open last time in this project; first time: the first table that has parts
  const saved = tabByProject[projectId];
  const tab: TabId = saved && TABS.some((t) => t.id === saved) ? saved : (TABS.find((t) => all[t.id].length > 0)?.id ?? "2D");

  const look = React.useMemo<Lookups>(() => ({
    asm: new Map((groupings?.assemblies ?? []).map((a) => [a.id, a])),
    scope: new Map((groupings?.scopes ?? []).map((s) => [s.id, s])),
    wo: new Map((groupings?.workOrders ?? []).map((w) => [w.id, w])),
  }), [groupings]);

  const rows = React.useMemo(() => sortRows(matching[tab], sortByTab[tab], look), [matching, tab, sortByTab, look]);
  const shown = Math.min(shownByTab[tab], rows.length);
  const loadedRows = React.useMemo(() => rows.slice(0, shown), [rows, shown]);
  const columns = visibleColumns(tab, columnsByTab[tab]);
  const visibleIds = new Set(columns.map((c) => c.id));
  const tabFiltered = filtersActive(filters[tab]);

  // ---------------------------------------------------------------- selection (only what is in the open table counts)
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const selectedIds = React.useMemo(() => rows.filter((r) => selected.has(r.part.id)).map((r) => r.part.id), [rows, selected]);
  const allSelected: boolean | "indeterminate" = rows.length > 0 && selectedIds.length === rows.length ? true : selectedIds.length > 0 ? "indeterminate" : false;
  function toggleOne(id: string, on: boolean) {
    setSelected((prev) => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; });
  }
  function toggleAll(on: boolean) {
    setSelected((prev) => { const next = new Set(prev); for (const r of rows) { if (on) next.add(r.part.id); else next.delete(r.part.id); } return next; });
  }

  // ---------------------------------------------------------------- details panel
  const [detail, setDetail] = React.useState<{ id: string | null; open: boolean }>({ id: null, open: false });
  const detailRow = detail.id ? byId.get(detail.id) ?? null : null;
  const panelOpen = detail.open && !!detailRow;
  const closeDetail = React.useCallback(() => setDetail((d) => (d.open ? { ...d, open: false } : d)), []);
  React.useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role='dialog'], [role='menu']")) closeDetail(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen, closeDetail]);

  function changeTab(next: TabId) {
    setTabByProject((m) => ({ ...m, [projectId]: next }));
    closeDetail();
  }

  // ---------------------------------------------------------------- dialogs
  const [groupKind, setGroupKind] = React.useState<GroupKind>("assembly");
  const [groupOpen, setGroupOpen] = React.useState(false);
  const openGroup = (k: GroupKind) => { setGroupKind(k); setGroupOpen(true); };
  const [form, setForm] = React.useState<{ open: boolean; editing: TakeoffPartRow | null; drawingId: string }>({ open: false, editing: null, drawingId: "" });
  const [importOpen, setImportOpen] = React.useState<"dxf" | "csv" | "excel" | null>(null);
  // "Part List — Excel or CSV": one file picker, the file type decides which reader opens
  const partListInput = React.useRef<HTMLInputElement | null>(null);
  const downloadCsvTemplate = () => {
    const url = URL.createObjectURL(new Blob([BLANK_CSV_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "part-list-template.csv"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const takePartListFile = (f: File) => {
    const kind = partListFileKind(f.name);
    if (!kind) { toast.error("Choose an Excel (.xlsx) or CSV (.csv) file."); return; }
    setPendingFile(f);
    setImportOpen(kind);
  };
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = React.useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = React.useState(false);
  const [historyPart, setHistoryPart] = React.useState<{ id: string; description: string } | null>(null);
  const [uploadingId, setUploadingId] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const uploadTargetId = React.useRef<string | null>(null);

  const drawingList: DrawingPick[] = drawings.map((d) => ({ id: d.id, drawingNumber: d.drawingNumber, title: d.title }));
  const drawingById = React.useMemo(() => new Map(drawings.map((d) => [d.id, d])), [drawings]);
  const importMode = useImportMode();
  /** The drawing each kind of part goes to (made when the import starts, if the project has none yet). */
  const DRAWING_OF: Record<PartKind, { no: string; title: string }> = {
    "2D": { no: "NESTING", title: "Parts from 2D Nesting" },
    "1D": { no: "NESTING-1D", title: "Parts from 1D Nesting" },
    ACC: { no: ACCESSORIES_DRAWING, title: ACCESSORIES_DRAWING_TITLE },
  };
  const KIND_NAME: Record<PartKind, string> = { "2D": "2D plates", "1D": "1D sections & pipes", ACC: "accessories" };

  /**
   * Pressing Import in the DXF / Excel / CSV dialog. When the Part List already has parts of the kinds being imported it asks
   * "replace or add?" (Replace deletes them with an Undo, like the bulk delete); then it finds or makes the drawing for each
   * kind (NESTING, NESTING-1D, ACCESSORIES) and hands back where each new part goes, with item numbers continuing in each.
   */
  const prepareImport = async (scope: ImportScope | "2d"): Promise<ImportPlan | null> => {
    const kinds: PartKind[] = scope === "2d" ? ["2D"] : SCOPE_KINDS[scope];
    const existing = kinds.flatMap((k) => all[k]);
    const mode = await importMode.ask(existing.length, `part(s) (${kinds.map((k) => KIND_NAME[k]).join(" + ")})`);
    if (mode === null) return null;
    const gone = new Set<string>();
    if (mode === "replace" && existing.length) {
      const results = await Promise.all(
        existing.map((r) =>
          fetch(`/api/takeoff/parts/${r.part.id}`, { method: "DELETE" })
            .then(async (res) => (res.ok ? ((await res.json().catch(() => ({}))) as { undoId?: string | null }).undoId ?? "" : null))
            .catch(() => null),
        ),
      );
      const failed = results.filter((x) => x === null).length;
      if (failed) {
        toast.error(`${failed} of ${existing.length} existing part(s) could not be deleted — nothing was imported`);
        onChanged();
        return null;
      }
      existing.forEach((r) => gone.add(r.part.id));
      showUndoToast(`${existing.length} existing part(s) replaced`, projectId, results.filter((x): x is string => !!x), onChanged);
    }
    const slots = new Map<PartKind, { id: string; next: number }>();
    for (const k of kinds) {
      const want = DRAWING_OF[k];
      let d = drawings.find((x) => x.drawingNumber.trim().toLowerCase() === want.no.toLowerCase());
      let id = d?.id;
      if (!id) {
        const res = await fetch("/api/takeoff/drawings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId, drawingNumber: want.no, title: want.title, weightFromDwg: null }),
        }).catch(() => null);
        const made = res?.ok ? ((await res.json().catch(() => null)) as { id?: string } | null) : null;
        if (!made?.id) {
          toast.error(`Could not create the "${want.no}" drawing for these parts`);
          return null;
        }
        id = made.id;
      }
      const maxNo = (d?.parts ?? []).filter((p) => !gone.has(p.id)).reduce((m, p) => Math.max(m, p.itemNo), 0);
      slots.set(k, { id, next: maxNo + 1 });
    }
    return { target: (kind) => { const c = slots.get(kind)!; return { drawingId: c.id, nextItemNo: () => c.next++ }; } };
  };
  const nextItemNoOf = (drawingId: string) => (drawingById.get(drawingId)?.parts.reduce((max, p) => Math.max(max, p.itemNo), 0) ?? 0) + 1;

  const openAdd = (drawingId: string) => setForm({ open: true, editing: null, drawingId });
  const openEdit = (row: PartListRow) => setForm({ open: true, editing: row.part, drawingId: row.drawingId });

  async function handleDelete() {
    if (!deletingId) return;
    setDeleteLoading(true);
    const res = await fetch(`/api/takeoff/parts/${deletingId}`, { method: "DELETE" });
    setDeleteLoading(false);
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: string } | null;
      toast.error(typeof j?.error === "string" ? j.error : "Failed to delete item");
      return;
    }
    const { undoId } = (await res.json().catch(() => ({}))) as { undoId?: string | null };
    showUndoToast("Item deleted", projectId, undoId ? [undoId] : [], onChanged);
    setDeletingId(null);
    onChanged();
  }

  async function handleBulkDelete() {
    setBulkDeleteLoading(true);
    const ids = [...selectedIds];
    const results = await Promise.all(
      ids.map((id) =>
        fetch(`/api/takeoff/parts/${id}`, { method: "DELETE" })
          .then(async (r) => (r.ok ? ((await r.json().catch(() => ({}))) as { undoId?: string | null }).undoId ?? "" : null))
          .catch(() => null),
      ),
    );
    setBulkDeleteLoading(false);
    const failed = results.filter((r) => r === null).length;
    const undoIds = results.filter((r): r is string => !!r);
    if (failed) toast.error(`${failed} of ${ids.length} item(s) could not be deleted`);
    if (ids.length - failed > 0) showUndoToast(`${ids.length - failed} item(s) deleted`, projectId, undoIds, onChanged);
    setBulkDeleteOpen(false);
    setSelected(new Set());
    onChanged();
  }

  function triggerUpload(partId: string) {
    uploadTargetId.current = partId;
    fileInputRef.current?.click();
  }

  async function handleFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const partId = uploadTargetId.current;
    e.target.value = "";
    if (!file || !partId) return;
    setUploadingId(partId);
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(`/api/takeoff/parts/${partId}/dxf`, { method: "POST", body });
    setUploadingId(null);
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      toast.error(j?.error ?? "Failed to upload DXF");
      return;
    }
    const dxf = await res.json();
    if (dxf.valid) {
      toast.success("DXF uploaded and validated");
      if (dxf.unitsWarning) toast.warning(dxf.unitsWarning, { duration: 10000 });
    } else {
      toast.error(dxf.errorMessage ?? "DXF uploaded but invalid");
    }
    onChanged();
  }

  async function handleRemoveDxf(partId: string) {
    setUploadingId(partId);
    const res = await fetch(`/api/takeoff/parts/${partId}/dxf`, { method: "DELETE" });
    setUploadingId(null);
    if (!res.ok) { toast.error("Failed to remove DXF"); return; }
    toast.success("DXF removed");
    onChanged();
  }

  const router = useRouter();
  const { queueForNesting } = useTakeoffProject();
  // Plates go to the 2D tool (need a valid DXF); every other type goes to 1D.
  function sendToNesting(ids: string[]) {
    const chosen = ids.map((id) => byId.get(id)?.part).filter((p): p is TakeoffPartRow => !!p && isNestable(p));
    const ids2D = chosen.filter((p) => nestKindOf(p.partType) === "2D").map((p) => p.id);
    const ids1D = chosen.filter((p) => nestKindOf(p.partType) === "1D").map((p) => p.id);
    if (ids2D.length) queueForNesting(ids2D, "2D");
    if (ids1D.length) queueForNesting(ids1D, "1D");
    toast.success(
      [ids2D.length && `${ids2D.length} plate(s) → 2D`, ids1D.length && `${ids1D.length} part(s) → 1D`].filter(Boolean).join(", ") || "Nothing to send",
    );
    // only bars / pipes / profiles were sent: open the 1D workspace, otherwise the 2D one
    router.push(ids1D.length && !ids2D.length ? "/takeoff/nesting?view=1d" : "/takeoff/nesting");
  }
  const nestableHere = rows.filter((r) => isNestable(r.part)).map((r) => r.part.id);
  const selectedNestable = selectedIds.filter((id) => { const p = byId.get(id)?.part; return !!p && isNestable(p); });

  const totals = totalsOf(rows);
  const noun = TABS.find((t) => t.id === tab)?.noun ?? "parts";

  // ---------------------------------------------------------------- cells that need the handlers above
  function renderSlot(colId: "dxf" | "actions", row: PartListRow): React.ReactNode {
    const part = row.part;
    if (colId === "actions") {
      return (
        <div className="flex items-center justify-end gap-1">
          {canCreate && (
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(row)} title="Edit item" aria-label={`Edit item ${part.itemNo}`}>
              <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          )}
          {/* delete lives in a menu, away from the edit button (one click on the wrong icon can no longer delete) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="h-8 w-8" title="More actions" aria-label="More actions">
                <MoreVertical className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setDetail({ id: part.id, open: true })}><Eye className="h-3.5 w-3.5" /> View details &amp; equation</DropdownMenuItem>
              {canCreate && <DropdownMenuItem onSelect={() => openEdit(row)}><Pencil className="h-3.5 w-3.5" /> Edit item</DropdownMenuItem>}
              {isNestable(part) && (
                <DropdownMenuItem onSelect={() => sendToNesting([part.id])}><Layers className="h-3.5 w-3.5" /> Send to Nesting</DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setHistoryPart({ id: part.id, description: part.description })}>
                <History className="h-3.5 w-3.5" /> History — who changed it
              </DropdownMenuItem>
              {canDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeletingId(part.id)}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete item…
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    }
    // DXF column (plates)
    if (uploadingId === part.id) return <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin text-muted-foreground" />;
    if (part.dxf) {
      return (
        <div className="flex items-center justify-center gap-1.5">
          <a href={part.dxf.filePath} download={part.dxf.fileName} title={`Download ${part.dxf.fileName}`} className="flex items-center justify-center text-muted-foreground hover:text-foreground">
            <Download className="h-3.5 w-3.5" />
          </a>
          {part.dxf.valid && part.qty > 0 ? (
            <button type="button" title="Send this part to 2D Nesting" className="flex items-center justify-center text-muted-foreground hover:text-primary" onClick={() => sendToNesting([part.id])}>
              <Layers className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            className="flex items-center gap-1 text-xs"
            title={part.dxf.valid
              ? `${part.dxf.fileName} — ${part.dxf.areaSqm?.toFixed(3) ?? "?"} m², ${part.dxf.bboxWidthMm?.toFixed(0)}×${part.dxf.bboxHeightMm?.toFixed(0)} mm${part.dxf.holeCount ? `, ${part.dxf.holeCount} hole(s)` : ""} — click to remove`
              : `${part.dxf.fileName} — ${part.dxf.errorMessage ?? "Invalid"} — click to re-upload`}
            onClick={() => (part.dxf?.valid ? handleRemoveDxf(part.id) : triggerUpload(part.id))}
          >
            {part.dxf.valid ? <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" /> : <FileX2 className="h-3.5 w-3.5 text-destructive" />}
          </button>
          {part.dxf.valid && part.dxf.unitsWarning ? <span title={part.dxf.unitsWarning}><TriangleAlert className="h-3.5 w-3.5 text-amber-500" /></span> : null}
        </div>
      );
    }
    return canCreate ? (
      <button type="button" title="Upload DXF" className="mx-auto flex items-center justify-center text-muted-foreground hover:text-foreground" onClick={() => triggerUpload(part.id)}>
        <Upload className="h-3.5 w-3.5" />
      </button>
    ) : <span className="text-muted-foreground/50">—</span>;
  }


  return (
    <div>
      <div className="rounded-xl border border-border bg-card">
        {header && <div className="border-b border-border px-4 py-4 sm:px-5">{header}</div>}

        <div className="space-y-4 px-4 py-4 sm:px-5">
          <Tabs value={tab} onValueChange={(v) => changeTab(v as TabId)}>
            <TabsList className="grid h-auto w-full grid-cols-1 gap-1 rounded-xl p-1 sm:grid-cols-3">
              {TABS.map((t) => {
                const Icon = TAB_ICON[t.id];
                return (
                  <TabsTrigger
                    key={t.id}
                    value={t.id}
                    className="group justify-start gap-3 rounded-lg px-4 py-2.5 text-left data-[state=active]:text-primary data-[state=active]:ring-1 data-[state=active]:ring-primary/40"
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-tight">{t.title}</span>
                      <span className="block truncate text-xs font-normal text-muted-foreground">{t.subtitle}</span>
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground group-data-[state=active]:bg-primary/10 group-data-[state=active]:text-primary" aria-label={`${all[t.id].length} parts`}>{all[t.id].length}</span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          <PartTableToolbar
            tab={tab}
            filters={filters[tab]}
            onFilters={(f) => onFiltersChange(tab, f)}
            groupings={groupings}
            drawings={drawingList}
            columns={COLUMNS[tab]}
            visibleIds={visibleIds}
            onToggleColumn={(id, on) => setColumnsByTab((m) => {
              const cur = new Set(m[tab] ?? defaultVisibleColumns(tab));
              if (on) cur.add(id); else cur.delete(id);
              return { ...m, [tab]: [...cur] };
            })}
            onResetColumns={() => setColumnsByTab((m) => ({ ...m, [tab]: defaultVisibleColumns(tab) }))}
            trailing={canCreate ? (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline"><FileUp className="h-4 w-4" /> Import <ChevronDown className="h-3.5 w-3.5 opacity-70" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[18rem]">
                    <DropdownMenuItem onSelect={() => setImportOpen("dxf")}><FileUp className="h-3.5 w-3.5" /> DXF files — plates (2D Nesting)</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => partListInput.current?.click()}>
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span className="flex flex-col">
                        <span>Part List — Excel or CSV</span>
                        <span className="text-xs text-muted-foreground">The same Part List: the .xlsx template or a .csv</span>
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Templates</DropdownMenuLabel>
                    <DropdownMenuItem asChild>
                      <a href={EXCEL_TEMPLATE_URL} download="SteelFlow_Part_List_Template.xlsx"><Download className="h-3.5 w-3.5" /> Download Part List template (Excel)</a>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={downloadCsvTemplate}><Download className="h-3.5 w-3.5" /> Download Part List template (CSV)</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <DrawingMenu label="Add Part" variant="default" icon={<Plus className="h-4 w-4" />} drawings={drawingList} onPick={openAdd} />
              </>
            ) : undefined}
          />

          <PartTable
            tab={tab}
            columns={columns}
            rows={loadedRows}
            sort={sortByTab[tab]}
            onSort={(colId) => setSortByTab((s) => ({ ...s, [tab]: nextSort(s[tab], colId) }))}
            selected={selected}
            onToggleRow={toggleOne}
            onToggleAll={toggleAll}
            allSelected={allSelected}
            activeId={panelOpen ? detail.id : null}
            onOpen={(row) => setDetail({ id: row.part.id, open: true })}
            look={look}
            renderSlot={renderSlot}
            emptyText={tabFiltered ? "No parts match the filters of this table." : `No ${noun} yet — use Add Part or Import to add some.`}
          />

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
              <span aria-live="polite">
                {progressLabel(shown, rows.length)}
                {tabFiltered && rows.length < all[tab].length ? ` · filtered from ${all[tab].length}` : ""}
              </span>
              {shown < rows.length && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setShownByTab((s) => ({ ...s, [tab]: s[tab] + ROWS_STEP }))}>Show more</Button>
                  <Button size="sm" variant="ghost" onClick={() => setShownByTab((s) => ({ ...s, [tab]: rows.length }))}>Show all {rows.length}</Button>
                </>
              )}
              {tab !== "ACC" && (
                <Button size="sm" variant="ghost" disabled={!nestableHere.length} onClick={() => sendToNesting(nestableHere)} title="Send every nestable part of this table — plates (with a valid DXF) to 2D, everything else to 1D">
                  <Layers className="h-3.5 w-3.5" /> Send all to Nesting ({nestableHere.length})
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              {tab !== "ACC" && <span>Total Area: <span className="font-semibold text-foreground">{totals.areaSqm.toFixed(3)} m²</span></span>}
              {tab !== "ACC" && <span>Paint Area: <span className="font-semibold text-foreground">{totals.paintSqm.toFixed(3)} m²</span></span>}
              <span>Total Weight: <span className="font-semibold text-primary">{totals.weightKg.toFixed(1)} kg</span></span>
            </div>
          </div>
        </div>
      </div>

      {selectedIds.length > 0 && (
        // Floating bar pinned to the bottom of the window, so the actions are always in reach however long the list is
        <div role="toolbar" aria-label="Actions for the selected parts" className="fixed bottom-4 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-xl animate-in fade-in slide-in-from-bottom-4">
          <span className="font-medium">{selectedIds.length} selected</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={!selectedNestable.length}
            onClick={() => sendToNesting(selectedNestable)}
            title="Send the selected parts to Nesting — plates (with a valid DXF) go to 2D, everything else goes to 1D"
          >
            <Layers className="h-3.5 w-3.5" /> Send selected to Nesting
          </Button>
          {canCreate && (
            <>
              <span className="ml-1 text-muted-foreground">Group as:</span>
              <Button size="sm" variant="secondary" onClick={() => openGroup("assembly")} title="Put the selected parts in an assembly"><ListTree className="h-3.5 w-3.5" /> Assembly</Button>
              <Button size="sm" variant="secondary" onClick={() => openGroup("scope")} title="Put the selected parts in a scope"><Target className="h-3.5 w-3.5" /> Scope</Button>
              <Button size="sm" variant="secondary" onClick={() => openGroup("workOrder")} title="Put the selected parts in a work order"><ClipboardList className="h-3.5 w-3.5" /> Work Order</Button>
            </>
          )}
          {canDelete && (
            <Button size="sm" variant="outline" className="text-destructive" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete selected
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => toggleAll(false)}>Clear</Button>
        </div>
      )}

      <PartDetailsPanel
        open={panelOpen}
        onClose={closeDetail}
        row={detailRow}
        look={look}
        canCreate={canCreate}
        canDelete={canDelete}
        nestable={!!detailRow && isNestable(detailRow.part)}
        uploading={!!detailRow && uploadingId === detailRow.part.id}
        onEdit={openEdit}
        onDelete={(r) => setDeletingId(r.part.id)}
        onHistory={(r) => setHistoryPart({ id: r.part.id, description: r.part.description })}
        onSendToNesting={(r) => sendToNesting([r.part.id])}
        onUploadDxf={(r) => triggerUpload(r.part.id)}
        onRemoveDxf={(r) => handleRemoveDxf(r.part.id)}
      />

      {importMode.dialog}

      <input ref={fileInputRef} type="file" accept=".dxf" className="hidden" onChange={handleFileChosen} />

      {canCreate && (
        <>
          <input ref={partListInput} type="file" accept={PART_LIST_FILE_ACCEPT} className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) takePartListFile(f); e.target.value = ""; }} />
          <DxfImportDialog open={importOpen === "dxf"} onOpenChange={(v) => !v && setImportOpen(null)} onImported={onChanged} prepareImport={prepareImport} />
          <CsvImportDialog open={importOpen === "csv"} onOpenChange={(v) => !v && setImportOpen(null)} onImported={onChanged} prepareImport={prepareImport} initialFile={pendingFile} onInitialFileTaken={() => setPendingFile(null)} />
          <ExcelImportDialog
            open={importOpen === "excel"}
            initialFile={pendingFile}
            onInitialFileTaken={() => setPendingFile(null)}
            onOpenChange={(v) => !v && setImportOpen(null)}
            projectId={projectId}
            groupings={groupings}
            onImported={() => { onChanged(); onGroupingsChanged?.(); }}
            prepareImport={prepareImport}
          />
        </>
      )}

      {canCreate && form.drawingId && (
        <PartForm
          open={form.open}
          onOpenChange={(v) => setForm((s) => ({ ...s, open: v }))}
          drawingId={form.drawingId}
          editing={form.editing}
          nextItemNo={nextItemNoOf(form.drawingId)}
          defaultPartType={NEW_PART_TYPE[tab]}
          onSaved={onChanged}
        />
      )}

      {historyPart && (
        <ActivityDialog open onOpenChange={(v) => !v && setHistoryPart(null)} projectId={projectId} partId={historyPart.id} title={`History — ${historyPart.description}`} />
      )}

      <ConfirmDialog
        open={!!deletingId}
        onOpenChange={(v) => !v && setDeletingId(null)}
        title="Delete this item?"
        items={deletingId ? [byId.get(deletingId)?.part.description ?? ""] : undefined}
        description="It is removed from the drawing and from the 2D / 1D nest it is in. You can undo it right after, or restore it from the Trash for 30 days."
        confirmLabel="Delete"
        loading={deleteLoading}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${selectedIds.length} item(s)?`}
        items={selectedIds.map((id) => byId.get(id)?.part.description ?? "")}
        requireText={selectedIds.length > 5 ? "DELETE" : undefined}
        description="They are removed from the drawing and from the 2D / 1D nests they are in. You can undo it right after, or restore them from the Trash for 30 days."
        confirmLabel={`Delete ${selectedIds.length} item(s)`}
        loading={bulkDeleteLoading}
        onConfirm={handleBulkDelete}
      />

      {canCreate && (
        <GroupSelectedDialog
          open={groupOpen}
          onOpenChange={setGroupOpen}
          kind={groupKind}
          projectId={projectId}
          partIds={selectedIds}
          data={groupings}
          onDone={() => { setSelected(new Set()); onChanged(); onGroupingsChanged?.(); }}
        />
      )}
    </div>
  );
}
