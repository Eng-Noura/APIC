"use client";
import * as React from "react";
import { useImportMode } from "../import-mode-dialog";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Circle as CircleIcon, Copy, Download, Eye, FolderInput, Gauge, Info, Layers, Loader2, Maximize2, Minimize2, MoreVertical, PackageCheck, Plus, Recycle, Redo2, RotateCcw, Save, Scissors, Shapes, SlidersHorizontal, Trash2, TriangleAlert, Undo2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useTakeoffProject } from "@/features/takeoff/project-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { register2D } from "../report/report-store";
import type { Report2DInput } from "../report/report-2d";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { setAngleFeedback } from "./angle-feedback";
import { canRedo, canUndo, record, redo, resetHistory, undo, type NestHistory } from "./history";
import { cloneResult, SavedNestsCard, type NestCfg, type SavedNest } from "./saved-nests";
import { SheetLotBadge, SheetStrip } from "./sheet-strip";
import { PartDetailsDialog } from "./part-details-dialog";
import { remnantLines } from "./remnants";
import { buildMaterialRequests, toMaterialPayload, type MaterialRequestLine, type RequestUnit } from "./material-requests";
import { EmptyPanel, KpiTile, PaneTabs, Panel, stepStates, WorkflowStepper, WorkspaceHeader, type WorkflowStep } from "../ui/workspace-ui";
import { classifyAll, type FitResult } from "../segmentation/fit";
import { SegmentDialog } from "../segmentation/segment-dialog";
import { childrenOf, commitSegmentation, expandRemoval, patchGroup, removeSegmentation } from "../segmentation/commit";
import type { Plan } from "../segmentation/planner";
import { decodeSnapshot, encodeSnapshot } from "./persist";
import { AutosaveBadge, useNestingAutosave } from "../use-nesting-autosave";
import { PresenceBanner, useNestPresence } from "../use-nest-presence";
import { OptimizeProgress } from "./optimize-progress";
import {
resizeGroup,buildDxf,
cancelGroupDrag,
cancelPick,
drawSheet,
inGhost,leftOf,
makeSettings,
fitSheetToParts,moveTo,
newSheet,
nudgeGroup,
rotateGroup,separateGroup,placedCounts,
problemMessages,
resizeSheet,
rotate,
regap,runOptimize,
canContinueOn,
sheetStats,
startGroupDrag,
startNew,syncUnplaced,snText,
type Counters,
type Group,isExact,
type MultiSel,
type OptResult,
type Pt,
type Sel,type Settings
} from "./engine";
import { copyGroup } from "./duplicate";
import { lotSettingsOf, syncSheetLots } from "./nest-helpers";
import { selectCls, Field } from "./components/field";
import { SheetSourcesPanel } from "./components/sheet-sources-panel";
import { PartThumb } from "./components/part-thumbs";
import { UnFilter, EMPTY_UNFILTER, UnplacedStrip } from "./components/unplaced-strip";
import { GhostPart } from "./components/ghost-part";
import { SheetCanvas } from "./components/sheet-canvas";
import { SheetJump, FsAddSheet } from "./components/fullscreen-controls";
import { CutSizeInput, DimInput, GapInputs } from "./components/number-inputs";
import { importRowCls, ImportRowBody } from "./components/import-row";
import { ResultSection } from "./components/result-section";
import { useNestFullscreen } from "./hooks/use-nest-fullscreen";
import { useManualPart } from "./hooks/use-manual-part";
import { useNestImport } from "./hooks/use-nest-import";
import { usePartListImport } from "./hooks/use-part-list-import";
import { NestThicknessDialog } from "./components/nest-thickness-dialog";
import { ImportReviewDialog } from "./components/import-review-dialog";
import { ManualPartDialog } from "./components/manual-part-dialog";

const DEFAULT_MSG =
  "SolidWorks: export the flat pattern / drawing to DXF (File → Save As → DXF). .sldprt can't be read directly.";

export function NestBoost({ active = true }: { active?: boolean } = {}) {
  const { projectId, nestingQueue, clearNestingQueue, ensureWorkspace, consumeFresh, workspaceId, workspaceLabel } = useTakeoffProject();
  // Rows added / increased by the last import, highlighted in the parts table for a few seconds.
  const [newIds, setNewIds] = React.useState<Set<number>>(new Set());
  // Filters of the "Parts & quantities" list ("" = no filter on that column)
  const [fFile, setFFile] = React.useState("");
  const [fTh, setFTh] = React.useState("");
  const [fMat, setFMat] = React.useState("");
  const [fLeft, setFLeft] = React.useState<"" | "left" | "done">("");
  // the auto-save handle, for effects declared before it (filled once it exists, below)
  const autosaveRef = React.useRef<ReturnType<typeof useNestingAutosave> | null>(null);
  const newIdsTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Takeoff part ids already imported into this session, so pressing
  // "Import" twice never doubles the quantities.
  const importedIds = React.useRef<Set<string>>(new Set());
  // Parts removed here: the server deletes them from the Part List too (one part = one thing). Sent with the next save.
  const removedIds = React.useRef<number[]>([]);
  const removedSent = React.useRef(0);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const importMode = useImportMode();
  const groupsRef = React.useRef<Group[]>([]);
  const counters = React.useRef<Counters>({ id: 0, sn: 0 });
  const [msg, setMsg] = React.useState(DEFAULT_MSG);
  const [units, setUnits] = React.useState("1");
  const [cfg, setCfg] = React.useState<NestCfg>({
    W: "6000", H: "1500", mg: "5", gp: "5", cell: "5", ro: "2", tm: "20", pair: true, common: false, sources: [], fallback: true,
  });
  const [running, setRunning] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [progress, setProgress] = React.useState(0); // 0..1 of the run in progress (the pop-up)
  // Layout only: which tab of the left rail / of the lower panel is open (every tab stays mounted)
  const [railTab, setRailTab] = React.useState<"import" | "settings">("import");
  const [mainTab, setMainTab] = React.useState<"parts" | "saved">("parts");
  const [result, setResult] = React.useState<OptResult | null>(null);
  const [resS, setResS] = React.useState<Settings | null>(null);
  const [version, setVersion] = React.useState(0);
  const [confirmReset, setConfirmReset] = React.useState(false);
  // Multi-select in "Parts & quantities" + the "Are you sure?" for removals.
  const [checked, setChecked] = React.useState<Set<number>>(new Set());
  const [pendingRemove, setPendingRemove] = React.useState<number[] | null>(null);
  // "Details" popup of a part row (size / area / weight and how they are calculated)
  const [detailsId, setDetailsId] = React.useState<number | null>(null);
  // "Send to Materials": the sheets this nest needs (scrap included), shown for review before they are sent
  const [matLines, setMatLines] = React.useState<MaterialRequestLine[] | null>(null);
  const [matUnit, setMatUnit] = React.useState<RequestUnit>("sheet");
  const [matSending, setMatSending] = React.useState(false);
  // "Register remnants": the usable offcuts of this nest, added to the company stock
  const [remLines, setRemLines] = React.useState<ReturnType<typeof remnantLines> | null>(null);
  const [remLocation, setRemLocation] = React.useState("");
  const [remSending, setRemSending] = React.useState(false);
  // Editing a part's length / width: with "keep proportions" on, changing one changes the other too.
  const [keepRatio, setKeepRatio] = React.useState(true);
  const [pendingResize, setPendingResize] = React.useState<{ id: number; w: number; h: number } | null>(null);
  const [confirmOptimize, setConfirmOptimize] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  // What "Optimize nest" does when a nest already exists: rebuild everything, or only nest the pieces not placed yet
  const [nestMode, setNestMode] = React.useState<"scratch" | "fill" | "new">("scratch");
  const [soloFill, setSoloFill] = React.useState(true);
  // "Nest this part alone": the part + its own settings (spacing, margin, rotation ...), chosen in a popup
  const [solo, setSolo] = React.useState<{ g: Group; c: typeof cfg } | null>(null);
  const [soloOpen, setSoloOpen] = React.useState(false);
  // Part Segmentation: the oversized part whose dialog is open (preview only; nothing is changed)
  const [segGroup, setSegGroup] = React.useState<Group | null>(null);
  // Part Segmentation: the segmented original whose segmentation the person is about to undo (asks first)
  const [pendingUnseg, setPendingUnseg] = React.useState<number | null>(null);
  const [confirmSolo, setConfirmSolo] = React.useState(false);
  // ---- box selection (CAD style): parts selected together on one sheet, moved as a group
  const multiRef = React.useRef<MultiSel | null>(null);
  const [multiCount, setMultiCount] = React.useState(0);
  const [carrying, setCarrying] = React.useState(false);
  const [carryBad, setCarryBad] = React.useState(false); // carried block rotated into no room (red)
  const [angleSound, setAngleSound] = React.useState(true); // click + vibration at every 45° while rotating
  React.useEffect(() => setAngleFeedback(angleSound), [angleSound]);
  const [selectMode, setSelectMode] = React.useState(false); // touch screens: drag on a sheet = selection box
  const [pendingClear, setPendingClear] = React.useState<number | null>(null); // sheet index waiting for "Clear sheet" confirmation

  // ---- manual nesting: which material/thickness the "Add empty sheet" button uses,
  // whether the mouse button is still down after pressing a part in the list, and where to draw the floating part.
  const [lotSel, setLotSel] = React.useState("");
  // filters of the "Parts not nested yet" strip (shared by the page and the full-screen view)
  const [unF, setUnF] = React.useState<UnFilter>(EMPTY_UNFILTER);
  const dragRef = React.useRef(false);
  const [ghostPos, setGhostPos] = React.useState({ x: -999, y: -999 });
  const resultRef = React.useRef<OptResult | null>(null);
  React.useEffect(() => {
    resultRef.current = result;
  }, [result]);
  // undo / redo of hand edits; starts over whenever a new nest result appears (optimise, reset, open a saved nest)
  const histRef = React.useRef<NestHistory>(resetHistory(null));
  const [hist, setHist] = React.useState<{ res: OptResult | null; undo: boolean; redo: boolean }>({ res: null, undo: false, redo: false });
  React.useEffect(() => {
    histRef.current = resetHistory(result);
  }, [result]);
  React.useEffect(() => {
    const up = () => {
      dragRef.current = false;
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  // Saved nests (unlimited) so several attempts can be kept and compared.
  const [savedNests, setSavedNests] = React.useState<SavedNest[]>([]);
  const savedSeq = React.useRef(0);
  const [nestName, setNestName] = React.useState("");
  const [activeNestId, setActiveNestId] = React.useState<number | null>(null);

  const selRef = React.useRef<Sel | null>(null);
  const runRef = React.useRef(0);
  const stopRef = React.useRef(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(600);
  // What is currently picked up — mirrored into state so the UI can render it
  // (the live selection itself stays in selRef because it is mutated per mouse move).
  const [held, setHeld] = React.useState<{ idx: number; sn: string; name: string; mat: string; th: number; bad: boolean; fresh: boolean; ghost: boolean } | null>(null);
  /** Current material / thickness of a part (the parts list is the source; a placed copy may be older). */
  const lotOfPart = (g: Group) => {
    const f = groupsRef.current.find((x) => x.id === g.id) ?? g;
    return { material: f.material || "", th: f.th || 0 };
  };
  const bump = React.useCallback(() => {
    // nothing in hand any more: refresh what is still left to place after a manual change
    const r = resultRef.current;
    syncSheetLots(r, groupsRef.current); // the sheet's material / thickness = those of the parts on it
    // drop selected parts that are no longer on their sheet (removed, cleared, new result...)
    const ms = multiRef.current;
    if (ms) {
      if (!r || !r.sheets.includes(ms.sh)) multiRef.current = null;
      else {
        ms.items = ms.items.filter((it) => ms.sh.items.includes(it));
        ms.idx = r.sheets.indexOf(ms.sh);
        if (!ms.items.length) multiRef.current = null;
      }
    }
    setMultiCount(multiRef.current?.items.length ?? 0);
    setCarrying(!!multiRef.current?.carry);
    setCarryBad(!!multiRef.current?.drag?.bad);
    if (r?.manual && !selRef.current) syncUnplaced(r, groupsRef.current);
    // remember the nest as an undo step once it is idle again (nothing in hand, no group mid-drag)
    if (r && !selRef.current && !multiRef.current?.drag && !multiRef.current?.carry) record(histRef.current, r);
    setHist((p) => {
      const h = histRef.current;
      const u = canUndo(h);
      const rd = canRedo(h);
      return p.res === r && p.undo === u && p.redo === rd ? p : { res: r, undo: u, redo: rd };
    });
    setVersion((v) => v + 1);
    const s = selRef.current;
    const next = s
      ? { idx: s.idx, sn: snText(s.it.g), name: s.it.g.name, mat: lotOfPart(s.it.g).material, th: lotOfPart(s.it.g).th, bad: !!s.bad, fresh: !!s.fresh, ghost: inGhost(s) }
      : null;
    // keep the same object when nothing changed so mouse moves don't re-render the whole page
    setHeld((p) =>
      p && next && p.idx === next.idx && p.sn === next.sn && p.mat === next.mat && p.th === next.th && p.bad === next.bad && p.fresh === next.fresh && p.ghost === next.ghost ? p : next,
    );
  }, []);

  React.useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const upd = () => setWidth(Math.max(300, el.clientWidth));
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sheetCount = result?.sheets.length ?? 0;
  const { fs, setFsIdx, fsBoxRef, fsWidth, activeSheet, setActiveSheet } = useNestFullscreen({ sheetCount, selRef, multiRef });

  // Sheets are always shown as a TruTops-style strip of sheet pictures with only the selected sheet open below it
  // (the old "All sheets" stacked view was removed).
  const sheetView = "strip" as "stack" | "strip";
  const act = Math.min(activeSheet, Math.max(0, sheetCount - 1));
  const setG = (g: Group[]) => {
    groupsRef.current = g;
    setGroups(g);
  };

  /** Highlights the given rows of the parts table for a few seconds and scrolls to the first. */
  const flashRows = (ids: number[]) => {
    if (!ids.length) return;
    setFFile("");
    setFTh("");
    setFMat("");
    setFLeft("");
    setNewIds(new Set(ids));
    if (newIdsTimer.current) clearTimeout(newIdsTimer.current);
    newIdsTimer.current = setTimeout(() => setNewIds(new Set()), 8000);
    setTimeout(() => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(`[data-part-row="${ids[0]}"]`));
      els.find((el) => el.offsetParent !== null)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 200);
  };

  /** "Replace" on import: drops the current parts and any nest built from them, and numbers the new ones from #1 again. */
  function clearGroups() {
    removedIds.current.push(...groupsRef.current.map((x) => x.id));
    setG([]);
    setChecked(new Set());
    importedIds.current = new Set();
    counters.current = { id: counters.current.id, sn: 0 }; // ids keep growing so a removed row's id is never reused
    clearResults();
  }

  /** Drops the nesting result (and stops a running optimisation). */
  const clearResults = () => {
    runRef.current++;
    stopRef.current = true;
    selRef.current = null;
    setResult(null);
    setResS(null);
    setRunning(false);
    setStatus("");
    setActiveNestId(null);
    bump();
  };

  const fileImport = useNestImport({
    groupsRef, counters, units, cfg, setCfg, resS, resultRef, workspaceId, ensureWorkspace, askImportMode: importMode.ask,
    readSettings, manualResult, setG, setMsg, clearGroups, flashRows, bump,
  });
  const { importing, importFromProject } = usePartListImport({
    projectId, active, units, nestingQueue, clearNestingQueue, askImportMode: importMode.ask, autosaveRef,
    groupsRef, counters, importedIds, removedIds, setChecked, setG, setMsg, clearResults,
  });

  const updateGroup = (id: number, patch: Partial<Group>) => {
    // a segmented original passes quantity / thickness / material on to its pieces; a piece follows its original
    setG(patchGroup(groupsRef.current, id, patch));
    if (syncSheetLots(resultRef.current, groupsRef.current)) setVersion((v) => v + 1); // sheets follow the part's new material / thickness
    if (resultRef.current?.manual) bump(); // quantity changed: what is left to place changes too
  };

  /** Marks parts as exact (drawn exactly as they will be cut) or approximate (pricing stand-ins). Pieces follow their original. */
  const setExact = (ids: number[], v: boolean) => {
    let gs = groupsRef.current;
    for (const id of ids) gs = patchGroup(gs, id, { exact: v });
    setG(gs);
  };

  const openMaterials = () => {
    const r = resultRef.current;
    if (!r || !resS || !r.sheets.length) { toast.warning("Run or open a nest first"); return; }
    setMatLines(buildMaterialRequests(r, resS));
  };

  const openRemnants = () => {
    const r = resultRef.current;
    if (!r || !resS || !r.sheets.length) { toast.warning("Run or open a nest first"); return; }
    const lines = remnantLines(r.sheets, resS);
    if (!lines.length) { toast.info("No usable remnants on these sheets (smaller than 300 mm or too small an area)."); return; }
    setRemLines(lines);
  };

  const sendRemnants = async () => {
    if (!remLines?.length) return;
    setRemSending(true);
    try {
      const res = await fetch("/api/stock/from-nest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: projectId ?? null, location: remLocation || null, items: remLines }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : "Could not register the remnants");
      toast.success(`${body.pieces} remnant${body.pieces === 1 ? "" : "s"} added to the stock`);
      setRemLines(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not register the remnants");
    } finally {
      setRemSending(false);
    }
  };

  const sendMaterials = async () => {
    if (!projectId || !matLines?.length) return;
    setMatSending(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/materials/from-nest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: matLines.map((l) => toMaterialPayload(l, matUnit)) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : "Could not send to Materials");
      toast.success(`Sent to Materials: ${body.created} added, ${body.updated} updated`);
      setMatLines(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send to Materials");
    } finally {
      setMatSending(false);
    }
  };

  /** Adds a copy of a part right under it (same shape, size and quantity) so its thickness / material / quantity can differ. */
  const duplicatePart = (id: number) => {
    const gs = groupsRef.current;
    const i = gs.findIndex((x) => x.id === id);
    if (i < 0) return;
    if (gs[i].seg) {
      toast.info("A segmented part can't be duplicated — undo its segmentation first.");
      return;
    }
    const copy = copyGroup(gs[i], counters.current.id++, ++counters.current.sn, gs.map((x) => x.name));
    setG([...gs.slice(0, i + 1), copy, ...gs.slice(i + 1)]);
    setMsg(`Part #${snText(gs[i])} duplicated as #${copy.sn} ("${copy.name}") — it is a separate part now: set its own thickness / material / quantity.`);
  };

  /** Duplicates several parts at once (each copy goes right under its original). */
  const duplicateParts = (ids: number[]) => {
    const want = new Set(ids);
    const out: Group[] = [];
    const made: number[] = [];
    let skippedSeg = false;
    for (const x of groupsRef.current) {
      out.push(x);
      if (want.has(x.id) && x.seg) skippedSeg = true;
      else if (want.has(x.id)) {
        const copy = copyGroup(x, counters.current.id++, ++counters.current.sn, [...groupsRef.current, ...out].map((o) => o.name));
        out.push(copy);
        made.push(copy.id);
      }
    }
    if (skippedSeg) toast.info("Segmented parts and their pieces were not duplicated — undo the segmentation first.");
    if (!made.length) return;
    setG(out);
    setMsg(`${made.length} part(s) duplicated — set their own thickness / material / quantity.`);
    flashRows(made);
  };

  /** Highlights rows in the list (and brings the first one into view): shows the person what was just added / changed. */
  /** The person typed a new length or width for a part (`which` = the one they changed). */
  const sizeGroup = (g: Group, which: "w" | "h", v: number) => {
    if (g.seg) {
      toast.info("This part is segmented — undo the segmentation before changing its size.");
      return;
    }
    if (!(v > 0)) return;
    const k = v / (which === "w" ? g.w : g.h);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const w = r2(keepRatio ? g.w * k : which === "w" ? v : g.w);
    const h = r2(keepRatio ? g.h * k : which === "h" ? v : g.h);
    if (w < 1 || h < 1 || w > 1e5 || h > 1e5) {
      toast.error("The part size must be between 1 and 100000 mm.");
      return;
    }
    if (Math.abs(w - g.w) < 0.005 && Math.abs(h - g.h) < 0.005) return;
    if ((placed.get(g.id) ?? 0) > 0) setPendingResize({ id: g.id, w, h }); // it is on the sheets: ask first
    else doResize(g.id, w, h);
  };

  const doResize = (id: number, w: number, h: number) => {
    const g = groupsRef.current.find((x) => x.id === id);
    if (!g) return;
    const wasPlaced = (placed.get(id) ?? 0) > 0;
    setG(groupsRef.current.map((x) => (x.id === id ? resizeGroup(x, w, h) : x)));
    if (wasPlaced) clearResults();
    setMsg(
      `Part #${snText(g)} resized from ${g.w.toFixed(1)} × ${g.h.toFixed(1)} to ${w} × ${h} mm.` +
        (wasPlaced ? " The nest was cleared — press Optimize to re-nest." : ""),
    );
    flashRows([id]);
  };

  const manual = useManualPart({ groupsRef, counters, workspaceId, ensureWorkspace, setG, setMsg, flashRows });

  const removeParts = (requested: number[]) => {
    const { ids, blocked } = expandRemoval(groupsRef.current, requested);
    if (blocked.length) toast.info("A piece of a segmented part can't be deleted on its own — undo the segmentation of its original instead.");
    if (!ids.length) return;
    const drop = new Set(ids);
    const gone = groupsRef.current.filter((x) => drop.has(x.id));
    removedIds.current.push(...ids);
    setG(groupsRef.current.filter((x) => !drop.has(x.id)));
    setChecked(new Set());
    clearResults();
    setMsg(
      gone.length === 1
        ? `Part #${snText(gone[0])} (${gone[0].name}) removed. Press Optimize to re-nest.`
        : `${gone.length} parts removed. Press Optimize to re-nest.`,
    );
  };

  /** "Approve" in the Segment dialog: the pieces become parts of the nest, the original stays as "Segmented". */
  const approveSegmentation = (parent: Group, plan: Plan) => {
    const r = commitSegmentation({ groups: groupsRef.current, parentId: parent.id, plan, counters: counters.current });
    if (!r.ok) {
      toast.error(r.reason);
      return;
    }
    counters.current = r.counters;
    const hadPlaced = r.removedIds.some((id) => (placed.get(id) ?? 0) > 0); // pieces of an earlier version were on sheets
    setG(r.groups);
    if (hadPlaced) clearResults();
    setSegGroup(null);
    setChecked(new Set());
    setMsg(
      `Part #${snText(parent)} (${parent.name}) split into ${r.children.length} parts × ${r.parent.qty} pc. ` +
        `The original stays in the list as Segmented; nest its pieces like any other part.`,
    );
    flashRows(r.children.map((c) => c.id));
  };

  /** Downloads a zip for a segmented original: a DXF per piece, the assembly drawing and the report. */
  const exportSegments = async (parent: Group) => {
    try {
      const { exportSavedSegmentation } = await import("../segmentation/export-action");
      const r = await exportSavedSegmentation(parent);
      if (r.ok) toast.success(`${r.result.zipName}: ${r.result.pieces} piece files, the assembly drawing and the report.`);
      else toast.error(r.reason);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed.");
    }
  };

  /** Removes the pieces of a segmented original and makes it a normal part again. */
  const unsegment = (parentId: number) => {
    const parent = groupsRef.current.find((x) => x.id === parentId);
    const r = removeSegmentation(groupsRef.current, parentId);
    if (!parent || !r.removedIds.length) return;
    const hadPlaced = r.removedIds.some((id) => (placed.get(id) ?? 0) > 0);
    setG(r.groups);
    if (hadPlaced) clearResults();
    setMsg(`Segmentation of part #${snText(parent)} (${parent.name}) undone — ${r.removedIds.length} pieces removed.`);
  };

  const resetAll = () => {
    removedIds.current.push(...groupsRef.current.map((x) => x.id));
    setG([]);
    setChecked(new Set());
    importedIds.current = new Set();
    counters.current = { id: 0, sn: 0 };
    clearResults();
    setMsg(DEFAULT_MSG);
    setConfirmReset(false);
  };

  /** Sheet settings typed on the left, or null when they are invalid. */
  function readSettings(c: typeof cfg = cfg): Settings | null {
    const v = {
      W: Number(c.W), H: Number(c.H), mg: Number(c.mg), gp: Number(c.gp),
      cell: Number(c.cell), ro: Number(c.ro),
    };
    if (!(v.W > 0 && v.H > 0 && v.cell > 0 && v.mg >= 0 && v.gp >= 0)) return null;
    return makeSettings(v);
  }

  // Manual nesting works on the same result object as the optimiser: sheets/items are mutated in place, then bump().
  function manualResult(S: Settings): OptResult {
    const cur = resultRef.current;
    if (cur && resS) return cur;
    const fresh: OptResult = { sheets: [], un: [], skip: [], manual: true };
    resultRef.current = fresh;
    setResS(S);
    setResult(fresh);
    return fresh;
  }

  /**
   * Manual nesting: change the edge margin / part spacing without leaving the preview. With a nest on screen every
   * placed part is re-checked against the new values; if any would break them nothing changes.
   */
  function applyGaps(mgText: string, gpText: string) {
    const mg = Number(mgText);
    const gp = Number(gpText);
    if (!(mgText.trim() !== "" && gpText.trim() !== "" && mg >= 0 && gp >= 0)) {
      toast.error("Edge margin and part spacing must be 0 or more.");
      return;
    }
    const r = resultRef.current;
    if (!r || !resS) {
      setCfg((c) => ({ ...c, mg: String(mg), gp: String(gp) })); // no nest yet: the first placement uses these
      return;
    }
    if (selRef.current || multiRef.current?.drag || multiRef.current?.carry) {
      toast.warning("Place the part you are holding first (or press Esc)");
      return;
    }
    const out = regap(r, resS, mg, gp);
    if ("bad" in out) {
      toast.error(`${out.bad} part(s) would be too close to each other or to the edge with these values. Move them first, or use smaller values.`);
      return;
    }
    setResS(out.S);
    setCfg((c) => ({ ...c, mg: String(mg), gp: String(gp) }));
    histRef.current = resetHistory(r); // earlier undo steps belong to the old grid
    bump();
    toast.success(`Edge margin ${mg} mm, part spacing ${gp} mm applied`);
  }

  /** Adds an empty sheet of the given thickness / material; returns its index (null when it could not be added). */
  function addSheetWith(th: number, material: string): number | null {
    if (running) return null;
    const S = resS ?? readSettings();
    if (!S) {
      toast.error("Check the sheet settings (length, width, margin, spacing).");
      return null;
    }
    const res = manualResult(S);
    res.sheets.push(newSheet(th, material));
    res.manual = true;
    syncUnplaced(res, groupsRef.current);
    bump();
    return res.sheets.length - 1;
  }

  /** Adds an empty sheet for the chosen material / thickness. */
  function addSheet() {
    const lot = lots.find((l) => l.key === lotKey);
    if (!lot) return;
    addSheetWith(lot.th, lot.material);
  }

  /** Empties a sheet: every part on it goes back to the list (its "left" count goes up); the sheet itself stays. */
  function clearSheet(i: number) {
    const r = resultRef.current;
    if (!r || selRef.current || !r.sheets[i]) return; // never while holding a part
    r.sheets[i].items.length = 0;
    r.manual = true; // "not nested" is now derived from the quantities
    bump();
  }

  function deleteSheet(i: number) {
    const r = resultRef.current;
    if (!r || selRef.current || r.sheets[i]?.items.length) return; // only empty sheets, and never while holding a part
    r.sheets.splice(i, 1);
    bump();
  }

  /**
   * Press on a part in the list to take one copy in your hand. Hold the button and drop it on a sheet, or just click
   * it and click again on the sheet. It is refused when every piece of that part is already on a sheet.
   */
  function holdFromList(g: Group, e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.target as Element).releasePointerCapture?.(e.pointerId); // touch: let the sheet under the finger receive the moves
    if (running) {
      toast.warning("Optimisation is running — press Stop first");
      return;
    }
    const cur = selRef.current;
    if (cur) {
      if (!cur.fresh) {
        toast.warning("Place the part you are holding first (or press Esc)");
        return;
      }
      cancelPick(cur); // swap the copy in hand for this one
      selRef.current = null;
    }
    const left = leftOf(g, placedCounts(resultRef.current));
    if (left <= 0) {
      toast.warning(`Part #${snText(g)}: all ${g.qty} pc(s) are already on sheets`);
      bump();
      return;
    }
    const S = resS ?? readSettings();
    if (!S) {
      toast.error("Check the sheet settings (length, width, margin, spacing).");
      return;
    }
    const res = manualResult(S);
    const same = (sh: { th: number; material: string }) => (sh.th || 0) === (g.th || 0) && (sh.material || "") === (g.material || "");
    if (!res.sheets.some(same)) res.sheets.push(newSheet(g.th, g.material)); // first sheet for this material/thickness
    res.manual = true;
    multiRef.current = null; // a part in hand replaces any box selection
    selRef.current = startNew(g);
    dragRef.current = true;
    setGhostPos({ x: e.clientX, y: e.clientY });
    bump();
  }

  /** Takes the part in hand off its sheet (or drops the new copy): its piece becomes available in the list again. */
  const removeHeld = React.useCallback(() => {
    const s = selRef.current;
    if (!s) return;
    const a = s.sh.items;
    const i = a.indexOf(s.it);
    if (i >= 0) a.splice(i, 1);
    selRef.current = null;
    if (resultRef.current) resultRef.current.manual = true;
    bump();
  }, [bump]);

  /**
   * Rotates the box-selected parts as one block (90° from the button / R key, 5° per wheel notch while carrying it).
   * While carrying, rotation is never blocked (the block goes red until it is moved to a free spot). Not carrying,
   * it only turns in place when it fits; otherwise it is left as it was.
   */
  const rotateSelection = React.useCallback(
    (d: number) => {
      const ms = multiRef.current;
      if (!ms || !resS || selRef.current) return;
      if (ms.carry && ms.drag) {
        rotateGroup(ms, resS, d);
        bump();
        return;
      }
      if (ms.drag) return;
      const before = ms.items.map((q) => ({ x: q.x, y: q.y, rot: q.rot }));
      startGroupDrag(ms, resS, [0, 0]);
      rotateGroup(ms, resS, d);
      const dr = ms.drag as MultiSel["drag"]; // startGroupDrag / rotateGroup just (re)created it
      if (dr?.bad) {
        ms.items.forEach((q, i) => Object.assign(q, before[i]));
        toast.warning("No room to rotate the block here — double-click it to pick it up, rotate, and drop it in free space");
      }
      ms.drag = undefined;
      bump();
    },
    [resS, bump],
  );

  /** Takes every box-selected part off its sheet: their pieces become available in the list again. */
  const removeSelected = React.useCallback(() => {
    const m = multiRef.current;
    if (!m || m.drag) return;
    for (const it of m.items) {
      const i = m.sh.items.indexOf(it);
      if (i >= 0) m.sh.items.splice(i, 1);
    }
    multiRef.current = null;
    if (resultRef.current) resultRef.current.manual = true;
    bump();
  }, [bump]);

  async function start(only?: { groups: Group[]; c: typeof cfg; base?: OptResult | null; fillExisting?: boolean }) {
    multiRef.current = null;
    const c = only?.c ?? cfg;
    const S = readSettings(c);
    if (!S) {
      setStatus("Check the sheet settings (length, width, margin, spacing).");
      return;
    }
    setActiveNestId(null);
    const my = ++runRef.current;
    stopRef.current = false;
    selRef.current = null;
    bump();
    setRunning(true);
    setStatus("");
    setProgress(0);
    let lastProgressAt = 0;
    // The optimiser reports progress every ~40 ms; showing each one re-renders this whole page 25 times a second, which is
    // what makes a big nest feel frozen. Show at most about four a second.
    let lastStatusAt = 0;
    const res = await runOptimize(only?.groups ?? groupsRef.current, {
      S,
      pair: c.pair,
      common: c.common,
      timeSec: Number(c.tm) || 20,
      base: only?.base ?? null,
      fillExisting: only?.fillExisting,
      sources: c.sources?.filter((x) => x.W > 0 && x.H > 0),
      lotSettings: lotSettingsOf(c),
      fallbackDefault: c.fallback !== false,
      shouldStop: () => stopRef.current || my !== runRef.current,
      onBest: (r) => {
        if (my !== runRef.current) return;
        setResS(S);
        setResult(r);
      },
      onProgress: (f) => {
        const now = performance.now();
        if (my === runRef.current && (now - lastProgressAt >= 250 || f >= 1)) {
          lastProgressAt = now;
          setProgress(f);
        }
      },
      onStatus: (t) => {
        const now = performance.now();
        if (my === runRef.current && now - lastStatusAt >= 250) {
          lastStatusAt = now;
          setStatus(t);
        }
      },
    });
    if (my !== runRef.current) return;
    if (!res) setStatus(only?.base ? "All pieces are already placed — nothing left to nest." : "Nothing to nest — all quantities are 0.");
    else {
      setResS(S);
      setResult(res);
    }
    setRunning(false);
  }

  /** Is there a nest on screen whose sheet size / edge margin the next parts must keep? */
  const soloLock = !!(result && resS && result.sheets.some((x) => x.items.length));

  /** Is the popup's sheet info the same as the current nest's? Then the part is nested into that nest's free space. */
  function soloContinues(c: typeof cfg): boolean {
    const S = readSettings(c);
    return !!(S && result && resS && result.sheets.length > 0 && canContinueOn(S, resS));
  }

  /** Main "Optimize nest" button: rebuild everything, or continue the current nest with the pieces not placed yet. */
  function runMain() {
    const base = resultRef.current;
    if (hasNest && nestMode !== "scratch" && base && resS) {
      // sheet length / width / edge margin stay those of the nest; spacing, rotation, time ... come from the page
      const c = { ...cfg, W: String(resS.W), H: String(resS.H), mg: String(resS.mg) };
      void start({ groups: groupsRef.current, c, base, fillExisting: nestMode === "fill" });
      return;
    }
    if (result?.manual && result.sheets.some((x) => x.items.length)) setConfirmOptimize(true);
    else void start();
  }

  /** "Nest this part alone": continues the current nest when the sheet info matches, otherwise starts a new nest. */
  function runSolo(s: { g: Group; c: typeof cfg }, replaceOk = false) {
    const g = groupsRef.current.find((x) => x.id === s.g.id) ?? s.g;
    if (leftOf(g, placedCounts(resultRef.current)) <= 0) {
      toast.info(`All pieces of part #${snText(g)} are already placed.`);
      return;
    }
    if (soloContinues(s.c)) {
      void start({ groups: [g], c: s.c, base: resultRef.current, fillExisting: soloFill });
      return;
    }
    if (!replaceOk && result?.sheets.some((x) => x.items.length)) {
      setConfirmSolo(true);
      return;
    }
    void start({ groups: [g], c: s.c, base: null });
  }

  /** Keeps a copy of the current nest (result + settings + parts) so it can be compared with other attempts. */
  function saveNest() {
    if (!result || !resS || running) return;
    const id = ++savedSeq.current;
    const snap: SavedNest = {
      id,
      name: nestName.trim() || `Nest ${id}`,
      savedAt: Date.now(),
      cfg: { ...cfg },
      S: resS,
      result: cloneResult(result),
      groups: groupsRef.current,
    };
    setSavedNests((p) => [...p, snap]);
    setActiveNestId(id);
    setNestName("");
    toast.success(`Saved "${snap.name}"`);
  }

  function openSavedNest(n: SavedNest, sheetIdx = 0) {
    runRef.current++;
    stopRef.current = true;
    selRef.current = null;
    setRunning(false);
    setStatus("");
    setCfg({ ...n.cfg });
    setG(n.groups);
    setResS(n.S);
    setResult(cloneResult(n.result));
    setActiveNestId(n.id);
    setActiveSheet(sheetIdx); // used by the "Sheet strip" view
    bump();
    toast.success(`Opened "${n.name}" — its settings and parts were restored`);
  }

  // ---- Auto-save of the whole 2D workspace (parts, settings, result, saved nests) to the selected project.
  const autosave = useNestingAutosave({
    kind: "2D",
    workspaceId,
    active,
    consumeFresh,
    capture: () =>
      encodeSnapshot({
        cfg, units, groups: groupsRef.current, counters: counters.current, savedSeq: savedSeq.current,
        importedIds: importedIds.current, result: resultRef.current, resS, savedNests, activeNestId,
        removedIds: (removedSent.current = removedIds.current.length, [...removedIds.current]),
      }),
    onSaved: () => { removedIds.current.splice(0, removedSent.current); removedSent.current = 0; },
    restore: (data) => {
      removedIds.current = []; // what the server sent is the truth: a removal that never reached it is not carried over
      removedSent.current = 0;
      runRef.current++;
      stopRef.current = true;
      selRef.current = null;
      setRunning(false);
      setStatus("");
      const d = data ? decodeSnapshot(data) : null;
      if (!d) {
        setG([]);
        counters.current = { id: 0, sn: 0 };
        savedSeq.current = 0;
        importedIds.current = new Set();
        setSavedNests([]);
        setActiveNestId(null);
        setResult(null);
        setResS(null);
        setMsg(DEFAULT_MSG);
        bump();
        return;
      }
      setCfg({ ...d.cfg });
      setUnits(d.units);
      setG(d.groups);
      counters.current = d.counters;
      savedSeq.current = d.savedSeq;
      importedIds.current = new Set(d.importedIds);
      setSavedNests(d.savedNests);
      setActiveNestId(d.activeNestId);
      setResS(d.resS);
      setResult(d.result);
      setActiveSheet(0);
      setMsg(`Restored the saved nest of this project (${d.groups.length} part type(s)${d.result ? `, ${d.result.sheets.length} sheet(s)` : ""}).`);
      bump();
    },
    busy: () => !!selRef.current || !!multiRef.current || running,
    deps: [groups, result, resS, cfg, units, savedNests, activeNestId, version],
  });
  // who else has this nest open (and is editing it right now)
  React.useEffect(() => { autosaveRef.current = autosave; });
  const presence = useNestPresence(workspaceId, "2D", active, autosave.lastEditAt);

  function exportDxf() {
    if (!result || !resS) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buildDxf(result.sheets, resS, { bom: true, groups, sources: cfg.sources ?? [] })], { type: "application/dxf" }));
    a.download = "nested.dxf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Report input for this tool's current result (also used by the combined 1D+2D report). */
  const getReportInput = React.useCallback((): Report2DInput | null => {
    if (!result || !resS) return null;
    const S = resS;
    return {
      projectName: workspaceLabel || undefined,
      result,
      S,
      groups: groupsRef.current,
      renderSheet: (i) => {
        const sh = result.sheets[i];
        const W = sh.W ?? S.W;
        const H = sh.H ?? S.H;
        const k = Math.min(3, 3200 / W); // 2x supersampled export so printed / Excel pictures stay sharp
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(W * k));
        cv.height = Math.max(1, Math.round(H * k));
        drawSheet(sh, cv, k, S, null, false, { dpr: 2 });
        const out = document.createElement("canvas");
        out.width = cv.width;
        out.height = cv.height;
        const c = out.getContext("2d");
        if (!c) return null;
        c.fillStyle = "#fff";
        c.fillRect(0, 0, out.width, out.height);
        c.drawImage(cv, 0, 0);
        c.strokeStyle = "#475569";
        c.strokeRect(0.5, 0.5, out.width - 1, out.height - 1);
        return { dataUrl: out.toDataURL("image/png"), width: out.width, height: out.height };
      },
    };
  }, [result, resS, workspaceLabel]);

  // Lets the combined 1D+2D report button reach this tool's latest result.
  React.useEffect(() => {
    register2D(!!result && !running && result.sheets.length > 0 ? getReportInput : null);
    return () => register2D(null);
  }, [result, running, getReportInput]);

  /** Ctrl+Z / Ctrl+Y (also the buttons): step through hand edits of the nest. Not while something is in hand. */
  const stepHistory = React.useCallback(
    (dir: "undo" | "redo") => {
      const r = resultRef.current;
      if (!r || selRef.current || multiRef.current?.drag || multiRef.current?.carry) return;
      if (!(dir === "undo" ? undo : redo)(histRef.current, r)) return;
      multiRef.current = null;
      bump();
    },
    [bump],
  );

  React.useEffect(() => {
    if (!active) return; // the workspace is hidden (1D is open): Ctrl+Z / Ctrl+Y belong to the visible one
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // let text fields keep their own undo
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        stepHistory("undo");
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        stepHistory("redo");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepHistory, active]);

  // keyboard while a part is picked up
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!resS) return;
      // box-selected group (nothing in hand): Esc = deselect / cancel the move, Delete = back to list, arrows = nudge
      const ms = multiRef.current;
      if (!selRef.current && ms) {
        if (e.key === "Escape") {
          if (ms.drag) cancelGroupDrag(ms);
          multiRef.current = null;
          bump();
          return;
        }
        if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select")) return;
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          removeSelected();
          return;
        }
        if (e.key === "r" || e.key === "R") {
          rotateSelection(90);
          return;
        }
        // S while several parts are being moved together: the one under the pointer stays in hand, the rest go back
        if ((e.key === "s" || e.key === "S") && !e.ctrlKey && !e.metaKey && !e.altKey && ms.drag && ms.items.length > 1) {
          e.preventDefault();
          if (separateGroup(ms, resS)) {
            toast.info("Separated — the other part(s) went back to their last position");
            bump();
          }
          return;
        }
        const st = (e.shiftKey ? 10 : 1) * resS.cell; // parts sit on the optimiser's grid, so one step = one grid cell
        const nv: Record<string, Pt> = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] };
        if (nv[e.key] && !ms.drag) {
          e.preventDefault();
          nudgeGroup(ms, resS, nv[e.key][0], nv[e.key][1]);
          bump();
        }
        return;
      }
      const sel = selRef.current;
      if (!sel) return;
      if (e.key === "Escape") {
        cancelPick(sel);
        selRef.current = null;
        bump();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !(e.target as HTMLElement | null)?.closest?.("input,textarea,select")) {
        e.preventDefault();
        removeHeld();
        return;
      }
      const d = e.shiftKey ? 10 : 1;
      const mv: Record<string, Pt> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
      const m = mv[e.key];
      if (m) {
        e.preventDefault();
        moveTo(sel, resS, sel.it.x + m[0], sel.it.y + m[1]);
        bump();
      } else if (e.key === "r" || e.key === "R") {
        rotate(sel, resS, 90);
        bump();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resS, bump, removeHeld, removeSelected, rotateSelection]);

  const problems = result && resS ? problemMessages(result, resS) : [];
  const placed = placedCounts(result); // pieces of each part already on a sheet (recomputed on every render/bump)
  const stillToPlace = groups.map((g) => ({ g, n: leftOf(g, placed) })).filter((x) => x.n > 0);
  // Part Segmentation, phase 2: does each part fit the sheet? (read-only status, nothing is changed)
  const fitMap = React.useMemo(() => {
    const v = { W: Number(cfg.W), H: Number(cfg.H), mg: Number(cfg.mg), gp: Number(cfg.gp), cell: Number(cfg.cell), ro: Number(cfg.ro) };
    // same validity rule as readSettings(): while the sheet fields are being typed, show no status
    if (!(v.W > 0 && v.H > 0 && v.cell > 0 && v.mg >= 0 && v.gp >= 0)) return new Map<number, FitResult>();
    return classifyAll(groups, makeSettings(v));
  }, [groups, cfg.W, cfg.H, cfg.mg, cfg.gp, cfg.cell, cfg.ro]);
  const lotMap = new Map<string, { key: string; th: number; material: string; label: string }>();
  for (const g of groups) {
    const th = g.th || 0;
    const material = g.material || "";
    const key = `${th}\u0000${material}`;
    if (!lotMap.has(key)) lotMap.set(key, { key, th, material, label: `${material ? `${material} • ` : ""}${th ? `${th} mm` : "thickness ?"}` });
  }
  const lots = [...lotMap.values()].sort((a, b) => a.th - b.th || a.material.localeCompare(b.material));
  const lotKey = lots.some((l) => l.key === lotSel) ? lotSel : (lots[0]?.key ?? "");
  const canExport = !!result && !running && result.sheets.length > 0;

  // selection / held-part bar (shown in the page and, while a sheet is fullscreen, above that sheet)
  // sheet settings fields — shared by the page card and the full-screen settings popup
  const hasNest = !!(result && resS && result.sheets.some((x) => x.items.length));
  const lockSheet = hasNest && nestMode !== "scratch";
  const settingsGrid = (
    <div className="grid grid-cols-2 gap-2">
      {hasNest && (
        <div className="col-span-2 space-y-1">
          <Field label="When a nest already exists">
            <select className={selectCls} value={nestMode} onChange={(e) => setNestMode(e.target.value as "scratch" | "fill" | "new")}>
              <option value="scratch">Start from scratch (all parts, replaces the current nest)</option>
              <option value="fill">Continue: only parts not placed yet — free space of current sheets first, then new sheets</option>
              <option value="new">Continue: only parts not placed yet — on new sheets only</option>
            </select>
          </Field>
          {lockSheet && (
            <p className="text-xs text-muted-foreground">
              Sheet length, width and edge margin are locked to the current nest. Part spacing can be different for the new parts.
            </p>
          )}
        </div>
      )}
      <SheetSourcesPanel cfg={cfg} setCfg={setCfg} lots={lots} />
      <div className="col-span-2 -mb-1 text-xs font-medium">Default sheet <span className="font-normal text-muted-foreground">— for any thickness with no size above</span></div>
      <Field label="Sheet length (mm)">
        <Input type="number" disabled={lockSheet} value={lockSheet && resS ? String(resS.W) : cfg.W} onChange={(e) => setCfg({ ...cfg, W: e.target.value })} />
      </Field>
      <Field label="Sheet width (mm)">
        <Input type="number" disabled={lockSheet} value={lockSheet && resS ? String(resS.H) : cfg.H} onChange={(e) => setCfg({ ...cfg, H: e.target.value })} />
      </Field>
      <Field label="Edge margin (mm)">
        <Input type="number" disabled={lockSheet} value={lockSheet && resS ? String(resS.mg) : cfg.mg} onChange={(e) => setCfg({ ...cfg, mg: e.target.value })} />
      </Field>
      <Field label="Part spacing (mm)">
        <Input type="number" value={cfg.gp} onChange={(e) => setCfg({ ...cfg, gp: e.target.value })} />
      </Field>
      {/* <Field label="Grid cell (mm) – smaller = tighter, slower">
        <select className={selectCls} value={cfg.cell} onChange={(e) => setCfg({ ...cfg, cell: e.target.value })}>
          <option>3</option>
          <option>5</option>
          <option>8</option>
        </select>
      </Field> */}
      <Field label="Rotation">
        <select className={selectCls} value={cfg.ro} onChange={(e) => setCfg({ ...cfg, ro: e.target.value })}>
          <option value="0">None</option>
          <option value="1">0° / 180°</option>
          <option value="2">90° steps</option>
          <option value="3">45° steps</option>
          <option value="4">15° steps (slower)</option>
        </select>
      </Field>
      <Field label="Optimize time (s)">
        <Input type="number" value={cfg.tm} onChange={(e) => setCfg({ ...cfg, tm: e.target.value })} />
      </Field>
      <label className="flex items-center gap-2 self-end pb-2 text-xs text-muted-foreground">
        <Checkbox checked={cfg.pair} onCheckedChange={(v) => setCfg({ ...cfg, pair: v === true })} />
        Auto-pair triangles
      </label>
      <label className="col-span-2 flex items-center gap-2 text-xs text-muted-foreground">
        <Checkbox checked={cfg.common} onCheckedChange={(v) => setCfg({ ...cfg, common: v === true })} />
        Common cut line (no gap inside pair)
      </label>
    </div>
  );

  const actionBar = (
          <div className={`mb-2 ${result ? "min-h-[6.5rem]" : ""}`}>
          {result && !held && multiCount === 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-dashed border-border bg-muted/20 p-2 text-xs text-muted-foreground">
              <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Pick a part up on a sheet to move or rotate it, or drag a box around several parts to select them. Ctrl+Z / Ctrl+Y undo and redo.
              </span>
            </p>
          )}
          {!held && multiCount > 0 && (
            <div className="flex min-h-[6.5rem] flex-wrap content-start items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/5 p-2">
              <span className="text-xs font-medium">{multiCount} part{multiCount > 1 ? "s" : ""} selected</span>
              {!carrying && (
                <Button variant="outline" size="sm" className="text-destructive" onClick={removeSelected} title="Take the selected parts off the sheet (Delete key)">
                  <Undo2 /> Put back to list
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => rotateSelection(90)} title="Rotate the whole selection 90° as one block (R key)">
                <RotateCcw /> Rotate block 90°
              </Button>
              {carrying ? (
                <>
                  <Button
                    variant="secondary" size="sm" disabled={carryBad}
                    onClick={() => { const m = multiRef.current; if (m) { m.carry = false; m.drag = undefined; m.home = undefined; } bump(); }}
                  >
                    <Check /> Place here
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {carryBad
                      ? "The block has no room here (red) — move it to a free spot to place it, or press Esc. "
                      : "Holding the whole selection — scroll the wheel to rotate it (5° per notch, Shift = 1°, R = 90°), move over this or another sheet of the same material/thickness, click to place, Esc to cancel. "}
                    It stops at other parts, the spacing and the margin.
                  </span>
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" onClick={() => { multiRef.current = null; bump(); }}>
                    Clear selection
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Drag one of them to move the whole selection, or double-click one to pick them all up — it stops at other parts, the spacing and the margin. Press S while moving to separate them: the part under the pointer stays in hand, the rest go back.
                  </span>
                </>
              )}
            </div>
          )}
          {held && (
            <div className="flex min-h-[6.5rem] flex-wrap content-start items-center gap-2 p-2">
              <Button variant="secondary" size="sm" onClick={() => { if (resS && selRef.current) { rotate(selRef.current, resS, 90); bump(); } }}>
                <RotateCcw /> Rotate 90°
              </Button>
              <Button variant="secondary" size="sm" disabled={held.bad || held.ghost} onClick={() => { selRef.current = null; bump(); }}>
                <Check /> Done
              </Button>
              <Button variant="outline" size="sm" className="text-destructive" onClick={removeHeld} title="Take this piece off the sheets (Delete key) — it becomes available in the list again">
                <Undo2 /> {held.fresh ? "Drop it" : "Put back to list"}
              </Button>
              <span className="text-xs text-muted-foreground">
                {held.ghost
                  ? `Holding a new Part #${held.sn} (${held.name}) — move it over a sheet of the same material/thickness and click`
                  : held.bad
                    ? `Part #${held.sn} overlaps something (red) — move it to a free spot to place it, or press Esc to cancel`
                    : `Holding: Part #${held.sn} (${held.name}) — move the mouse, scroll to rotate, click to place`}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <b className="text-xs">#{held.sn} {held.name}</b>
                <SheetLotBadge material={held.mat} th={held.th} />
              </span>
            </div>
          )}
          </div>
  );

  // ---- Parts list: filter options (built from what is in the list) and the rows that pass the filters
  const fileOpts = [...new Set(groups.map((g) => g.name))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const thOpts = [...new Set(groups.map((g) => g.th))].sort((a, b) => a - b);
  const matOpts = [...new Set(groups.map((g) => g.material || ""))].sort((a, b) => a.localeCompare(b));
  // a filter whose value is no longer in the list (part removed ...) simply stops filtering
  const eFile = fileOpts.includes(fFile) ? fFile : "";
  const eTh = thOpts.some((t) => String(t) === fTh) ? fTh : "";
  const eMat = fMat === "__none__" ? (matOpts.includes("") ? fMat : "") : matOpts.includes(fMat) ? fMat : "";
  const visible = groups.filter(
    (g) =>
      (!eFile || g.name === eFile) &&
      (!eTh || String(g.th) === eTh) &&
      (!eMat || (eMat === "__none__" ? !g.material : g.material === eMat)) &&
      (!fLeft || (fLeft === "left" ? leftOf(g, placed) > 0 : leftOf(g, placed) <= 0)),
  );
  const filtersOn = !!(eFile || eTh || eMat || fLeft);
  const clearFilters = () => {
    setFFile("");
    setFTh("");
    setFMat("");
    setFLeft("");
  };
  // only the selected parts that are on screen are acted on, so a hidden row is never removed by accident
  const checkedVis = visible.filter((g) => checked.has(g.id)).map((g) => g.id);

  /** A piece of a segmented part: its quantity / thickness / material come from the original. */
  const inherited = (v: React.ReactNode) => (
    <span className="inline-block min-w-12 px-2 text-sm tabular-nums text-muted-foreground" title="Same as the original part — change it there">
      {v}
    </span>
  );
  const thInput = (g: Group) => g.seg?.role === "child" ? inherited(g.th || "—") : (
    <Input
      type="number" min={0} step="any" placeholder="mm" className="h-8 w-full min-w-16 md:w-20"
      value={g.th || ""}
      onChange={(e) => updateGroup(g.id, { th: Number(e.target.value) || 0 })}
    />
  );
  const matInput = (g: Group) => g.seg?.role === "child" ? inherited(g.material || "—") : (
    <Input
      type="text" placeholder="e.g. S235" className="h-8 w-full min-w-20 md:w-24"
      value={g.material || ""}
      onChange={(e) => updateGroup(g.id, { material: e.target.value })}
    />
  );
  const qtyInput = (g: Group) => g.seg?.role === "child" ? inherited(g.qty) : (
    <Input
      type="number" min={0} className="h-8 w-full min-w-16 md:w-20" value={g.qty}
      onChange={(e) => updateGroup(g.id, { qty: Math.max(0, Number(e.target.value) | 0) })}
    />
  );
  const leftBtn = (g: Group) => {
    const left = leftOf(g, placed);
    return (
      <button
        type="button"
        disabled={left <= 0 || running}
        onPointerDown={(e) => holdFromList(g, e)}
        title={
          left > 0
            ? "Press and hold, drag onto a sheet and release — or click, then click on the sheet"
            : "All pieces of this part are already placed"
        }
        className={`flex select-none items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium ${
          left > 0
            ? "cursor-grab border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 active:cursor-grabbing"
            : "cursor-not-allowed border-border text-muted-foreground opacity-60"
        }`}
        style={{ touchAction: "none" }}
      >
        <Plus className="h-3 w-3" /> {left} left
      </button>
    );
  };
  const openSolo = (g: Group) => {
    // start from the current nest's sheet info, so the part simply continues on those sheets
    const c0 =
      result && resS && result.sheets.length
        ? { ...cfg, W: String(resS.W), H: String(resS.H), mg: String(resS.mg), gp: String(resS.gp), cell: String(resS.cell) }
        : { ...cfg };
    setSolo({ g, c: c0 });
    setSoloOpen(true);
  };
  const exactBox = (g: Group) => (
    <Checkbox
      aria-label={`Part #${snText(g)} is exact`}
      title={isExact(g) ? "Exact: drawn as it will be cut" : "Approximate: a stand-in used for pricing"}
      checked={isExact(g)}
      onCheckedChange={(v) => setExact([g.id], v === true)}
    />
  );
  /** The "⋮" menu of a row: every action except dragging a piece out by hand (that one needs the visible button). */
  const rowMenu = (g: Group) => {
    const canNest = !running && !held && leftOf(g, placed) > 0;
    const isParent = g.seg?.role === "parent";
    const isChild = g.seg?.role === "child";
    const needsSeg = !g.seg && fitMap.get(g.id)?.status === "NEEDS_SEGMENTATION";
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 w-8 shrink-0 p-0" aria-label={`Actions for part #${snText(g)}`} title="More actions">
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={() => setDetailsId(g.id)}>
            <Info /> Details
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!canNest}
            onSelect={() => openSolo(g)}
            title="Nest only this part, with its own spacing / margin / rotation"
          >
            <Layers /> Nest this part alone
          </DropdownMenuItem>
          {needsSeg && (
            <DropdownMenuItem onSelect={() => setSegGroup(g)}>
              <Scissors /> Segment part
            </DropdownMenuItem>
          )}
          {isParent && (
            <>
              <DropdownMenuItem onSelect={() => setSegGroup(g)}>
                <Scissors /> Edit segmentation
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportSegments(g)}>
                <Download /> Export segments (DXF + report)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setPendingUnseg(g.id)}>
                <Undo2 /> Undo segmentation
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem disabled={!!g.seg} onSelect={() => duplicatePart(g.id)} title={g.seg ? "Undo the segmentation first" : undefined}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={isChild}
            title={isChild ? "Undo the segmentation of the original to remove its pieces" : undefined}
            className="text-destructive focus:text-destructive"
            onSelect={() => setPendingRemove([g.id])}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };
  const rowChecked = (g: Group) => (
    <Checkbox
      aria-label={`Select part #${snText(g)}`}
      checked={checked.has(g.id)}
      onCheckedChange={(v) =>
        setChecked((prev) => {
          const next = new Set(prev);
          if (v === true) next.add(g.id); else next.delete(g.id);
          return next;
        })
      }
    />
  );
  const rowTint = (g: Group) =>
    newIds.has(g.id) ? "bg-emerald-100 dark:bg-emerald-950/40" : checked.has(g.id) ? "bg-primary/5" : g.seg?.role === "child" ? "bg-secondary/40" : "";
  /** Status badge for parts that are not plain "fits the sheet": solo sheet, needs segmentation, unplaceable. */
  const fitBadge = (g: Group) => {
    if (g.seg?.role === "parent") {
      const n = g.seg.childIds?.length ?? 0;
      return (
        <span
          title={`Split into ${n} pieces (listed below). This original keeps its own quantity for the takeoff; only its pieces are nested.`}
          className="mt-0.5 inline-block whitespace-nowrap rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:bg-violet-950/40 dark:text-violet-200"
        >
          SEGMENTED · {n} parts
        </span>
      );
    }
    const f: FitResult | undefined = fitMap.get(g.id);
    if (!f || f.status === "READY") return null;
    const cls =
      f.status === "READY_SOLO"
        ? "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200"
        : f.status === "NEEDS_SEGMENTATION"
          ? "bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          : "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200";
    return (
      <>
        <span title={f.detail} className={`mt-0.5 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
          {f.label}
        </span>
        {f.status === "NEEDS_SEGMENTATION" && (
          <button
            type="button"
            onClick={() => setSegGroup(g)}
            className="ml-1 mt-0.5 inline-block whitespace-nowrap rounded-md border border-input bg-card px-2 py-0.5 text-[10px] font-semibold hover:bg-secondary"
          >
            Segment Part
          </button>
        )}
      </>
    );
  };

  // ---- workspace chrome (display only): workflow steps and the result numbers
  const wfCfgOk = Number(cfg.W) > 0 && Number(cfg.H) > 0;
  const wfNested = !!result && result.sheets.length > 0;
  const wfState = stepStates([groups.length > 0, groups.length > 0 && wfCfgOk, wfNested, false]);
  const wfSteps: WorkflowStep[] = [
    { label: "Import Parts", hint: groups.length ? `${groups.length} part row${groups.length === 1 ? "" : "s"}` : "DXF, dimensions or project", state: wfState[0] },
    { label: "Configure Sheet", hint: wfCfgOk ? `${cfg.W} × ${cfg.H} mm` : "Check the sheet size", state: wfState[1] },
    { label: "Nest Parts", hint: running ? "Optimizing…" : wfNested ? `${result?.sheets.length} sheet(s)` : groups.length ? "Ready to run" : "After import", state: wfState[2] },
    { label: "Review Results", hint: wfNested ? "Save and export" : "After optimization", state: wfState[3] },
  ];
  const kpi = (() => {
    if (!result || !resS || !result.sheets.length) return null;
    let usedA = 0;
    let sheetA = 0;
    let partsOn = 0;
    for (const sh of result.sheets) {
      const st = sheetStats(sh, resS);
      const w = sh.W ?? resS.W;
      const h = sh.H ?? resS.H;
      sheetA += w * h;
      usedA += (st.utilization / 100) * w * h;
      partsOn += st.parts;
    }
    const util = sheetA > 0 ? (100 * usedA) / sheetA : 0;
    return { sheets: result.sheets.length, util, waste: Math.max(0, 100 - util), parts: partsOn, left: stillToPlace.reduce((n, x) => n + x.n, 0) };
  })();

  return (
    <div className="space-y-4">
      <WorkspaceHeader
        icon={<Layers className="h-5 w-5" />}
        title="2D Nesting"
        subtitle="Optimize your parts layout on sheets, save material and reduce waste."
        actions={
          <>
            {workspaceId && <PresenceBanner others={presence} />}
            {workspaceId && <AutosaveBadge state={autosave.state} savedAt={autosave.savedAt} projectLabel={workspaceLabel} conflict={autosave.conflict} onKeepMine={autosave.keepMine} onDismiss={autosave.dismissConflict} />}
            <Button variant="outline" onClick={openRemnants} disabled={!canExport || !!held} title="Add the usable offcuts of this nest to the company stock, so later nests can use them">
              <Recycle /> Register remnants
            </Button>
            <Button variant="outline" onClick={openMaterials} disabled={!canExport || !!held || !projectId} title={projectId ? "Send the sheets this nest needs, scrap included, to the project's Materials so they can be ordered" : "Open a project first"}>
              <PackageCheck /> Send to Materials
            </Button>
            <Button variant="outline" onClick={saveNest} disabled={!canExport || !!held} title="Keep this nest so you can try another one and compare them">
              <Save /> Save nest
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button><Download /> Export <ChevronDown /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem disabled={!canExport} onSelect={() => exportDxf()}>
                  <Download /> Export DXF
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      <WorkflowStepper steps={wfSteps} />

      <div className="grid gap-4 xl:grid-cols-[minmax(320px,360px)_minmax(0,1fr)] xl:items-start">
        <aside className="min-w-0">
          <div className="rounded-xl border border-border bg-card shadow-sm">
            <PaneTabs
              value={railTab}
              onValueChange={(v) => setRailTab(v as "import" | "settings")}
              listClassName="px-2 pt-1"
              paneClassName="p-4"
              tabs={[
                {
                  id: "import",
                  label: "1 · Import parts",
                  content: (
                    <div>
          {!workspaceId && (
            <p className="mb-3 rounded-lg bg-muted/40 p-2 text-xs text-muted-foreground">No project needed — importing a DXF starts a standalone nest, saved to your history (name + date) and auto-saved. Use “Assign to project” above whenever you want to link it to a project.</p>
          )}
          <label
            className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed border-border p-5 text-center text-sm text-muted-foreground hover:bg-secondary"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              fileImport.handleFiles(Array.from(e.dataTransfer.files).filter((f) => /\.dxf$/i.test(f.name)));
            }}
          >
            <Upload className="h-5 w-5" />
            Drop DXF files here or click
            <input
              type="file"
              accept=".dxf"
              multiple
              hidden
              onChange={(e) => {
                const fs = Array.from(e.target.files ?? []);
                e.target.value = ""; // allow re-importing the same file after a reset
                fileImport.handleFiles(fs);
              }}
            />
          </label>
          <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Other ways to add parts</p>
          <div className="space-y-3">
            <label className={`${importRowCls("blue")} cursor-pointer`} title="Load a nest DXF exported from here: the parts go into the list and the sheets are rebuilt as drawn">
              <ImportRowBody tone="blue" icon={<Layers className="h-5 w-5" />} title="Import nest DXF" hint="A nest exported from here: sheets + parts" />
              <input
                type="file"
                accept=".dxf"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void fileImport.handleNestFile(f);
                }}
              />
            </label>
            <button type="button" className={importRowCls("teal")} onClick={() => manual.setManualOpen(true)} title="Type a part in: rectangle, triangle, trapezoid, circle, a flattened cone / cylinder / cylinder part or an arc strip">
              <ImportRowBody tone="teal" icon={<Shapes className="h-5 w-5" />} title="Add part by dimensions" hint="Type a rectangle, triangle, trapezoid, circle, cone, cylinder, cylinder part or arc" />
            </button>
            <button
              type="button"
              className={importRowCls("violet")}
              disabled={!projectId || importing}
              onClick={() => importFromProject()}
              title="Import every plate of the selected project that has a valid DXF, with its quantity and thickness"
            >
              <ImportRowBody
                tone="violet"
                icon={importing ? <Loader2 className="h-5 w-5 animate-spin" /> : <FolderInput className="h-5 w-5" />}
                title="Import plates from Part List"
                hint={projectId ? "Every plate of the selected project" : "Select a project above to enable this"}
              />
            </button>
          </div>
          <div className="mt-4 border-t border-border pt-3">
            <Field label="Drawing units (manual uploads only)">
              <select className={selectCls} value={units} onChange={(e) => setUnits(e.target.value)}>
                <option value="1">mm</option>
                <option value="25.4">inch</option>
              </select>
            </Field>
          </div>
          <p className="mt-2 whitespace-pre-line text-xs text-muted-foreground">{msg}</p>
                    </div>
                  ),
                },
                { id: "settings", label: "2 · Sheet & settings", content: settingsGrid },
              ]}
            />
            <div className="sticky bottom-0 z-10 space-y-2 rounded-b-xl border-t border-border bg-muted p-3">
              <div className="flex gap-2">
                <Button className="flex-1" onClick={() => runMain()} disabled={running || !groups.length}>
                  {running ? <Loader2 className="animate-spin" /> : <Layers />} Optimize nest
                </Button>
                <Button variant="secondary" onClick={() => (stopRef.current = true)} disabled={!running}>
                  Stop
                </Button>
              </div>
              <Button variant="outline" className="w-full" onClick={exportDxf} disabled={!canExport}>
                <Download /> Export DXF
              </Button>
              {status && <p className="text-xs text-muted-foreground">{status}</p>}
            </div>
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <Panel title="Nesting preview" meta={result?.sheets.length ? `${result.sheets.length} sheet(s)` : undefined}>
          <OptimizeProgress open={running} fraction={progress} status={status} onStop={() => (stopRef.current = true)} />
          {groups.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-2">
              <span className="text-xs font-semibold">Manual nesting</span>
              <select className={`${selectCls} !w-auto`} value={lotKey} onChange={(e) => setLotSel(e.target.value)} disabled={running}>
                {lots.map((l) => (
                  <option key={l.key} value={l.key}>{l.label}</option>
                ))}
              </select>
              <Button variant="secondary" size="sm" onClick={addSheet} disabled={running || !lots.length}>
                <Plus /> Add empty sheet
              </Button>
              <GapInputs
                mg={resS ? String(resS.mg) : cfg.mg}
                gp={resS ? String(resS.gp) : cfg.gp}
                disabled={running || !!held || carrying}
                onApply={applyGaps}
              />
              <Button
                variant="outline" size="sm"
                onClick={() => stepHistory("undo")}
                disabled={running || !!held || carrying || !(hist.res === result && hist.undo)}
                title="Undo the last change to the nest (Ctrl+Z)"
              >
                <Undo2 /> Undo
              </Button>
              <Button
                variant="outline" size="sm"
                onClick={() => stepHistory("redo")}
                disabled={running || !!held || carrying || !(hist.res === result && hist.redo)}
                title="Redo (Ctrl+Y or Ctrl+Shift+Z)"
              >
                <Redo2 /> Redo
              </Button>
              <Button
                variant={selectMode ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectMode((v) => !v)}
                title="Touch screens: when on, dragging on a sheet draws a selection box instead of scrolling the page"
              >
                Touch select {selectMode ? "on" : "off"}
              </Button>
              <Button
                variant={angleSound ? "default" : "outline"}
                size="sm"
                onClick={() => setAngleSound((v) => !v)}
                title="Rotation stops with a click (and a vibration on phones) at every 45° — 0, 45, 90, 135 ... — and the angle badge turns green"
              >
                Angle click {angleSound ? "on" : "off"}
              </Button>
              <span className="basis-full text-[11px] text-muted-foreground">
                Press a part in the table (&quot;Left / place by hand&quot;) and drop it on a sheet. When its count reaches 0 it can&apos;t be taken again;
                put a piece back with Delete to free it.
              </span>
            </div>
          )}
          {!!result && fs === null && stillToPlace.length > 0 && (
            <UnplacedStrip
              items={stillToPlace} running={running} onHold={holdFromList} filter={unF} onFilter={setUnF}
              activeSheet={result.sheets[act] ? { material: result.sheets[act].material || "", th: result.sheets[act].th || 0 } : null}
            />
          )}
          {/* fixed-height slot: the selection / held-part bar appears here without pushing the sheets down */}
          {actionBar}
          {result && resS && sheetView === "strip" && (
            <SheetStrip
              sheets={result.sheets} S={resS} version={version} active={act}
              onSelect={setActiveSheet}
              canAdd={!running && !!lots.length}
              onAdd={() => {
                const n = sheetCount;
                addSheet();
                setActiveSheet(n);
              }}
            />
          )}
          <div ref={boxRef} className="space-y-4">
            {!result || !resS ? (
              <EmptyPanel
                icon={<Layers />}
                title={groups.length ? "Ready to nest" : "No parts yet"}
                actions={
                  groups.length ? (
                    <Button onClick={() => runMain()} disabled={running}><Layers /> Optimize nest</Button>
                  ) : (
                    <>
                      <Button onClick={() => setRailTab("import")}><Upload /> Import DXF</Button>
                      <Button variant="outline" onClick={() => manual.setManualOpen(true)}><Shapes /> Add part by dimensions</Button>
                    </>
                  )
                }
              >
                {groups.length
                  ? "Press Optimize nest — or press a part in the table (“Left / place by hand”) and drop it on a sheet to nest it by hand."
                  : "Import DXF files, add a part by its dimensions or take the plates of a project. Then press Optimize nest — or nest the parts by hand."}
              </EmptyPanel>
            ) : (
              result.sheets.map((sh, i) => {
                if (sheetView === "strip" && fs !== i && i !== act) return null; // strip mode: only the selected sheet is open
                const st = sheetStats(sh, resS);
                const node = (
                  <div key={i} id={`nest-sheet-${i}`} className={fs === i ? "fixed inset-0 z-[45] flex h-dvh flex-col overflow-hidden bg-background p-3" : undefined}>
                    <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                        <b className="text-sm text-foreground">Sheet {i + 1}</b>
                        <SheetLotBadge material={sh.material} th={sh.th} />
                        <span>{st.parts} parts • utilization {st.utilization.toFixed(1)}%</span>
                      </span>
                      <span className="flex items-center gap-1">
                        Cut size
                        <CutSizeInput
                          value={Math.round(sh.W ?? resS.W)}
                          max={Math.round(sh.stockW ?? resS.W)}
                          onCommit={(v) => {
                            resizeSheet(sh, resS, v, sh.H ?? resS.H);
                            bump();
                          }}
                        />
                        ×
                        <CutSizeInput
                          value={Math.round(sh.H ?? resS.H)}
                          max={Math.round(sh.stockH ?? resS.H)}
                          onCommit={(v) => {
                            resizeSheet(sh, resS, sh.W ?? resS.W, v);
                            bump();
                          }}
                        />
                        mm
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <span className="text-xs text-muted-foreground">Fit to parts:</span>
                        {([
                          ["width", "Width", "Trim only the sheet width (W) down to its parts; the height stays as it is"],
                          ["height", "Height", "Trim only the sheet height (H) down to its parts; the width stays as it is"],
                          ["both", "Both", "Trim both width and height down to its parts, to cut less material / less scrap"],
                        ] as const).map(([dir, label, tip]) => (
                          <Button
                            key={dir}
                            variant="ghost" size="sm" className="h-7 px-2"
                            title={tip}
                            onClick={() => {
                              fitSheetToParts(sh, resS, dir);
                              bump();
                            }}
                          >
                            {label}
                          </Button>
                        ))}
                      </span>
                      {fs === i && (
                        <span className="inline-flex items-center gap-1">
                          <Button
                            size="sm" className="h-7"
                            disabled={running || !groups.length || !!held}
                            title="Run the optimiser (uses the settings from the page)"
                            onClick={() => runMain()}
                          >
                            {running ? <Loader2 className="animate-spin" /> : <Layers />} Optimize nest
                          </Button>
                          <Button variant="secondary" size="sm" className="h-7" disabled={!running} onClick={() => (stopRef.current = true)}>
                            Stop
                          </Button>
                          <Button variant="outline" size="sm" className="h-7" onClick={() => setSettingsOpen(true)} title="Sheet size, margin, spacing, rotation and optimize time">
                            <SlidersHorizontal /> Settings
                          </Button>
                          <Button variant="outline" size="sm" className="h-7" disabled={!canExport || !!held} onClick={saveNest} title="Keep this nest so you can try another one and compare them">
                            <Save /> Save nest
                          </Button>
                          {status && <span className="max-w-[28ch] truncate" title={status}>{status}</span>}
                        </span>
                      )}
                      {sh.items.length > 0 && (
                        <Button
                          variant="ghost" size="sm" className="h-7 text-destructive" disabled={!!held || running}
                          title="Take every part off this sheet and give them back to the list"
                          onClick={() => setPendingClear(i)}
                        >
                          <Trash2 /> Clear sheet
                        </Button>
                      )}
                      {sh.items.length === 0 && (
                        <Button variant="ghost" size="sm" className="h-7 text-destructive" disabled={!!held} onClick={() => deleteSheet(i)}>
                          <Trash2 /> Delete empty sheet
                        </Button>
                      )}
                      {(sh.W !== undefined || sh.H !== undefined) && (
                        <Button
                          variant="ghost" size="sm" className="h-7"
                          onClick={() => {
                            sh.W = undefined;
                            sh.H = undefined;
                            bump();
                          }}
                        >
                          Reset to full sheet
                        </Button>
                      )}
                      {fs === i && (
                        <span className="ml-auto inline-flex flex-wrap items-center gap-2">
                          {result.sheets.length > 1 && (
                            <SheetJump index={i} count={result.sheets.length} onGo={(n) => setFsIdx(n)} />
                          )}
                          <FsAddSheet
                            materials={[...new Set([...groups.map((g) => g.material || ""), ...result.sheets.map((x) => x.material || "")])].filter(Boolean).sort((a, b) => a.localeCompare(b))}
                            thicknesses={[...new Set([...groups.map((g) => g.th || 0), ...result.sheets.map((x) => x.th || 0)])].sort((a, b) => a - b)}
                            defaults={{ material: sh.material || "", th: sh.th || 0 }}
                            disabled={running || !!held}
                            onAdd={(th, material) => {
                              const n = addSheetWith(th, material);
                              if (n === null) return;
                              setFsIdx(n);
                              setActiveSheet(n);
                              toast.success(`Sheet ${n + 1} added — ${material || "no material"} • ${th ? `${th} mm` : "thickness ?"}`);
                              if (!groups.some((g) => (g.th || 0) === th && (g.material || "") === material))
                                toast.info("No part has this material / thickness yet — set it on a part to place it here");
                            }}
                          />
                        </span>
                      )}
                      <Button
                        variant="ghost" size="sm" className={fs === i ? "h-7" : "ml-auto h-7"}
                        title={fs === i ? "Back to the page (Esc)" : "Fill the whole window with this sheet"}
                        onClick={() => setFsIdx(fs === i ? null : i)}
                      >
                        {fs === i ? <Minimize2 /> : <Maximize2 />} {fs === i ? "Exit full screen" : "Full screen"}
                      </Button>
                    </div>
                    {fs === i && <div className="mb-2 shrink-0">{actionBar}</div>}
                    {fs === i && stillToPlace.length > 0 && (
                      <UnplacedStrip
                        items={stillToPlace} running={running} onHold={holdFromList} filter={unF} onFilter={setUnF}
                        activeSheet={{ material: sh.material || "", th: sh.th || 0 }}
                      />
                    )}
                    <div
                      ref={fs === i ? fsBoxRef : undefined}
                      className={fs === i ? "min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]" : undefined}
                    >
                      <SheetCanvas sheet={sh} index={i} S={resS} width={fs === i ? fsWidth : width} selRef={selRef} version={version} heldIdx={held ? held.idx : null} dragRef={dragRef} multiRef={multiRef} selectMode={selectMode} fullscreen={fs === i} lotOf={lotOfPart} onChange={bump} />
                    </div>
                  </div>
                );
                // fullscreen is rendered straight into <body> so no parent (sidebar, transforms, overflow) can clip or cover it
                return fs === i && typeof document !== "undefined" ? createPortal(node, document.body, `fs-${i}`) : node;
              })
            )}
          </div>
          {kpi && result && resS && (
            <>
              <ResultSection title="Results summary" hint={`${kpi.sheets} sheet(s) · ${kpi.util.toFixed(1)}% utilization`}>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiTile icon={<Layers />} label="Sheets required" value={kpi.sheets} hint={kpi.sheets === 1 ? "sheet in this nest" : "sheets in this nest"} />
                <KpiTile tone="success" icon={<Gauge />} label="Material utilization" value={`${kpi.util.toFixed(1)}%`} progress={kpi.util} />
                <KpiTile tone="violet" icon={<Recycle />} label="Waste" value={`${kpi.waste.toFixed(1)}%`} hint="unused sheet area" />
                <KpiTile tone={kpi.left > 0 ? "warning" : "primary"} icon={<PackageCheck />} label="Parts placed" value={kpi.parts} hint={kpi.left > 0 ? `${kpi.left} left to place` : "nothing left to place"} />
              </div>
              </ResultSection>
              <ResultSection title="Sheets" hint={`${result.sheets.length} sheet(s)`}>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-xs">
                  <thead className="bg-muted/40 text-left text-muted-foreground">
                    <tr>
                      <th className="p-2">Sheet</th>
                      <th className="p-2">Material</th>
                      <th className="p-2">Size (mm)</th>
                      <th className="p-2">Parts</th>
                      <th className="p-2">Utilization</th>
                      <th className="p-2">Waste</th>
                      <th className="p-2 text-right">View</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.sheets.map((sh, i) => {
                      const st = sheetStats(sh, resS);
                      return (
                        <tr key={i} className="border-t border-border">
                          <td className="p-2 font-semibold">{i + 1}</td>
                          <td className="p-2">{[sh.material, sh.th ? `${sh.th} mm` : ""].filter(Boolean).join(" • ") || "—"}</td>
                          <td className="p-2 whitespace-nowrap tabular-nums">{Math.round(sh.W ?? resS.W)} × {Math.round(sh.H ?? resS.H)}</td>
                          <td className="p-2 tabular-nums">{st.parts}</td>
                          <td className="p-2">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, st.utilization)}%` }} /></div>
                              <span className="tabular-nums">{st.utilization.toFixed(1)}%</span>
                            </div>
                          </td>
                          <td className="p-2 tabular-nums">{Math.max(0, 100 - st.utilization).toFixed(1)}%</td>
                          <td className="p-2 text-right whitespace-nowrap">
                            <Button
                              variant="ghost" size="sm" className="h-7 px-2" title="Show this sheet"
                              onClick={() => {
                                if (sheetView === "strip") setActiveSheet(i);
                                else document.getElementById(`nest-sheet-${i}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                              }}
                            >
                              <Eye /> Show
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 px-2" title="Fill the whole window with this sheet" aria-label={`Full screen sheet ${i + 1}`} onClick={() => setFsIdx(i)}>
                              <Maximize2 />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </ResultSection>
            </>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <Input
              className="h-9 w-44" placeholder="Name (optional)" value={nestName}
              onChange={(e) => setNestName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && canExport) saveNest(); }}
              disabled={!canExport}
            />
            <Button variant="secondary" onClick={saveNest} disabled={!canExport} title="Keep this nest so you can try another one and compare them">
              <Save /> Save this nest
            </Button>
          </div>
          {problems.length > 0 && (
            <div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <div className="mb-1 flex items-center gap-2 font-semibold">
                <TriangleAlert className="h-4 w-4" /> Nesting problems
              </div>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                {problems.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          </Panel>

          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <PaneTabs
              value={mainTab}
              onValueChange={(v) => setMainTab(v as "parts" | "saved")}
              collapsible
              listClassName="px-2 pt-1"
              paneClassName="p-3 sm:p-4"
              tabs={[
                {
                  id: "parts",
                  label: <>Parts &amp; quantities{groups.length > 0 && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">{groups.length}</span>}</>,
                  content: (
                    <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              <span className="sr-only">Parts &amp; quantities</span>
              {groups.length > 0 && (
                <span className="font-normal normal-case tracking-normal text-muted-foreground">
                  {filtersOn ? `${visible.length} of ${groups.length} shown` : `${groups.length} part(s)`}
                </span>
              )}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => manual.setManualOpen(true)} title="Type a part in: rectangle, triangle, trapezoid, circle, a flattened cone / cylinder / cylinder part or an arc strip">
                <Shapes /> Add part by dimensions
              </Button>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground" title="On: changing the length also changes the width (and the other way round) so the shape and its holes keep their proportions. Off: only the one you type changes.">
                <Checkbox checked={keepRatio} onCheckedChange={(v) => setKeepRatio(v === true)} />
                Keep proportions
              </label>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive"
                disabled={!groups.length}
                onClick={() => setConfirmReset(true)}
              >
                <Trash2 /> Reset all
              </Button>
            </div>
          </div>

          {checkedVis.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2 text-xs">
              <span className="font-semibold">{checkedVis.length} selected</span>
              <Button variant="outline" size="sm" className="h-8" onClick={() => duplicateParts(checkedVis)}>
                <Copy /> Duplicate
              </Button>
              <Button variant="outline" size="sm" className="h-8" onClick={() => setExact(checkedVis, true)} title="These parts are drawn exactly as they will be cut">
                <Check /> Mark exact
              </Button>
              <Button variant="outline" size="sm" className="h-8" onClick={() => setExact(checkedVis, false)} title="These parts are only an approximation used for pricing">
                <CircleIcon /> Mark approximate
              </Button>
              <Button variant="outline" size="sm" className="h-8 text-destructive" onClick={() => setPendingRemove(checkedVis)}>
                <Trash2 /> Delete selected
              </Button>
              <Button variant="ghost" size="sm" className="ml-auto h-8" onClick={() => setChecked(new Set())}>
                Clear selection
              </Button>
            </div>
          )}

          {groups.length > 0 && (
            <div className="mb-3 grid grid-cols-2 gap-2 rounded-lg border border-border bg-secondary/30 p-2 md:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] xl:items-end">
              <Field label="File">
                <select className={selectCls} value={eFile} onChange={(e) => setFFile(e.target.value)}>
                  <option value="">All files ({groups.length})</option>
                  {fileOpts.map((n) => (
                    <option key={n} value={n}>{n} ({groups.filter((g) => g.name === n).length})</option>
                  ))}
                </select>
              </Field>
              <Field label="Thickness">
                <select className={selectCls} value={eTh} onChange={(e) => setFTh(e.target.value)}>
                  <option value="">All thicknesses</option>
                  {thOpts.map((t) => (
                    <option key={t} value={String(t)}>
                      {t ? `${t} mm` : "Unknown (?)"} ({groups.filter((g) => g.th === t).length})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Material">
                <select className={selectCls} value={eMat} onChange={(e) => setFMat(e.target.value)}>
                  <option value="">All materials</option>
                  {matOpts.map((m) => (
                    <option key={m || "__none__"} value={m || "__none__"}>
                      {m || "— none —"} ({groups.filter((g) => (g.material || "") === m).length})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Remaining">
                <select className={selectCls} value={fLeft} onChange={(e) => setFLeft(e.target.value as "" | "left" | "done")}>
                  <option value="">All</option>
                  <option value="left">Has pieces left ({groups.filter((g) => leftOf(g, placed) > 0).length})</option>
                  <option value="done">Fully placed ({groups.filter((g) => leftOf(g, placed) <= 0).length})</option>
                </select>
              </Field>
              <Button variant="ghost" size="sm" className="col-span-2 h-9 md:col-span-4 xl:col-span-1" disabled={!filtersOn} onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          )}

          {groups.length > 0 && (() => {
            const nestable = groups.filter((x) => x.seg?.role !== "parent");
            const exactN = nestable.filter(isExact).length;
            const approxN = nestable.length - exactN;
            return (
              <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span><b className="text-foreground">{exactN}</b> exact</span>
                <span><b className={approxN ? "text-amber-600" : "text-foreground"}>{approxN}</b> approximate</span>
                {approxN > 0 && <span>— approximate parts are for pricing; draw them exactly (or tick Exact) before the project goes to execution.</span>}
              </p>
            );
          })()}

          {!groups.length ? (
            <p className="text-sm text-muted-foreground">No parts yet.</p>
          ) : !visible.length ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No part matches these filters.
              <div className="mt-2">
                <Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>
              </div>
            </div>
          ) : (
            <>
              {/* ---- tablet / desktop: table (secondary columns appear as the screen gets wider) ---- */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="p-1">
                        <Checkbox
                          aria-label="Select all shown parts"
                          checked={
                            visible.every((g) => checked.has(g.id))
                              ? true
                              : visible.some((g) => checked.has(g.id)) ? "indeterminate" : false
                          }
                          onCheckedChange={(v) =>
                            setChecked((prev) => {
                              const next = new Set(prev);
                              for (const g of visible) {
                                if (v === true) next.add(g.id); else next.delete(g.id);
                              }
                              return next;
                            })
                          }
                        />
                      </th>
                      <th className="p-1">#</th>
                      <th className="p-1" />
                      <th className="p-1">File</th>
                      <th className="p-1" title="Type a new length / width: the part is scaled to it (Enter to apply)">Size (mm)</th>
                      <th className="hidden p-1 2xl:table-cell">Area</th>
                      <th className="hidden p-1 2xl:table-cell">Holes</th>
                      <th className="p-1">Thick (mm)</th>
                      <th className="p-1">Material</th>
                      <th className="p-1" title="Exact = drawn exactly as it will be cut (real outline), ready for production. Unticked = an approximation used for pricing only.">Exact</th>
                      <th className="p-1">Qty</th>
                      <th className="hidden p-1 xl:table-cell">Placed</th>
                      <th className="p-1" title="Press a part's picture to take one piece and place it by hand">Left / place by hand</th>
                      <th className="p-1 text-right" title="More actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((g) => (
                      <tr key={g.id} data-part-row={g.id} className={`border-t border-border transition-colors duration-700 ${rowTint(g)}`}>
                        <td className="p-1">{rowChecked(g)}</td>
                        <td className="p-1 font-semibold">#{snText(g)}</td>
                        <td className="p-1"><PartThumb g={g} /></td>
                        <td className="max-w-40 break-all p-1">
                          {g.seg?.role === "child" && <span className="mr-1 text-muted-foreground">↳</span>}
                          {g.name}
                          <div>{fitBadge(g)}</div>
                          <div className="text-[10px] text-muted-foreground 2xl:hidden">
                            area {Math.round(g.area)} · {g.holes.length} hole(s) · placed {placed.get(g.id) ?? 0}
                          </div>
                        </td>
                        <td className="p-1 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <DimInput label={`Length of #${snText(g)}`} value={g.w} onCommit={(v) => sizeGroup(g, "w", v)} />
                            <span className="text-muted-foreground">×</span>
                            <DimInput label={`Width of #${snText(g)}`} value={g.h} onCommit={(v) => sizeGroup(g, "h", v)} />
                          </div>
                        </td>
                        <td className="hidden p-1 2xl:table-cell">{Math.round(g.area)}</td>
                        <td className="hidden p-1 2xl:table-cell">{g.holes.length}</td>
                        <td className="p-1">{thInput(g)}</td>
                        <td className="p-1">{matInput(g)}</td>
                        <td className="p-1">{exactBox(g)}</td>
                        <td className="p-1">{qtyInput(g)}</td>
                        <td className="hidden p-1 whitespace-nowrap tabular-nums xl:table-cell">{placed.get(g.id) ?? 0}</td>
                        <td className="p-1">{leftBtn(g)}</td>
                        <td className="p-1 text-right">{rowMenu(g)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* ---- phone: one card per part ---- */}
              <div className="space-y-2 md:hidden">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox
                    aria-label="Select all shown parts"
                    checked={
                      visible.every((g) => checked.has(g.id))
                        ? true
                        : visible.some((g) => checked.has(g.id)) ? "indeterminate" : false
                    }
                    onCheckedChange={(v) =>
                      setChecked((prev) => {
                        const next = new Set(prev);
                        for (const g of visible) {
                          if (v === true) next.add(g.id); else next.delete(g.id);
                        }
                        return next;
                      })
                    }
                  />
                  Select all shown
                </label>
                {visible.map((g) => (
                  <div key={g.id} data-part-row={g.id} className={`rounded-lg border border-border p-3 transition-colors duration-700 ${rowTint(g)}`}>
                    <div className="flex items-center gap-2">
                      {rowChecked(g)}
                      <span className="text-sm font-semibold">#{snText(g)}</span>
                      <PartThumb g={g} />
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="break-all font-medium">
                          {g.seg?.role === "child" && <span className="mr-1 text-muted-foreground">↳</span>}
                          {g.name}
                        </div>
                        {fitBadge(g)}
                        <div className="text-muted-foreground">
                          area {Math.round(g.area)} · {g.holes.length} hole(s)
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <Field label="Length (mm)"><DimInput label={`Length of #${snText(g)}`} value={g.w} onCommit={(v) => sizeGroup(g, "w", v)} /></Field>
                      <Field label="Width (mm)"><DimInput label={`Width of #${snText(g)}`} value={g.h} onCommit={(v) => sizeGroup(g, "h", v)} /></Field>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <Field label="Thick (mm)">{thInput(g)}</Field>
                      <Field label="Material">{matInput(g)}</Field>
                      <Field label="Qty">{qtyInput(g)}</Field>
                    </div>
                    <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">{exactBox(g)} Exact part (drawn as it will be cut)</label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">Placed {placed.get(g.id) ?? 0}</span>
                      {leftBtn(g)}
                      <div className="ml-auto">{rowMenu(g)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
                    </div>
                  ),
                },
                {
                  id: "saved",
                  label: <>Saved nests{savedNests.length > 0 && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">{savedNests.length}</span>}</>,
                  content: (
                    <SavedNestsCard
                      bare
                      nests={savedNests}
                      activeId={activeNestId}
                      onLoad={openSavedNest}
                      onDelete={(id) => {
                        setSavedNests((p) => p.filter((n) => n.id !== id));
                        setActiveNestId((a) => (a === id ? null : a));
                      }}
                      onRename={(id, name) => setSavedNests((p) => p.map((n) => (n.id === id ? { ...n, name } : n)))}
                    />
                  ),
                },
              ]}
            />
          </div>
        </div>
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Sheet &amp; settings</DialogTitle>
            <DialogDescription>Used the next time you press Optimize nest.</DialogDescription>
          </DialogHeader>
          {settingsGrid}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setSettingsOpen(false)}>Close</Button>
            <Button
              disabled={running || !groups.length || !!held}
              onClick={() => {
                setSettingsOpen(false);
                runMain();
              }}
            >
              <Layers /> Optimize nest
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ManualPartDialog manual={manual} />

      {importMode.dialog}

      <ConfirmDialog
        open={!!pendingResize}
        onOpenChange={(v) => !v && setPendingResize(null)}
        title="Resize this part?"
        description="This part is already placed on the sheets. The nesting result will be cleared and you'll need to press Optimize again."
        confirmLabel="Resize"
        onConfirm={() => {
          if (pendingResize) doResize(pendingResize.id, pendingResize.w, pendingResize.h);
          setPendingResize(null);
        }}
      />

      <Dialog open={remLines !== null} onOpenChange={(v) => !v && !remSending && setRemLines(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Register remnants</DialogTitle>
            <DialogDescription>The biggest empty rectangles left on the sheets (at least 300 mm on each side, clear of the parts and the edge margin). They are added to the company stock, so later nests can use them.</DialogDescription>
          </DialogHeader>
          {remLines && (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-left text-muted-foreground"><tr><th className="p-2">Thickness</th><th className="p-2">Material</th><th className="p-2">Size (mm)</th><th className="p-2 text-right">Pieces</th></tr></thead>
                  <tbody>
                    {remLines.map((l) => (
                      <tr key={`${l.thicknessMm}|${l.material}|${l.widthMm}|${l.heightMm}`} className="border-t border-border">
                        <td className="p-2 tabular-nums">{l.thicknessMm} mm</td><td className="p-2">{l.material || "—"}</td>
                        <td className="p-2 tabular-nums">{l.widthMm} × {l.heightMm}</td><td className="p-2 text-right font-semibold tabular-nums">{l.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <label className="block space-y-1 text-xs">Location (optional)
                <Input className="h-8" placeholder="Rack A" value={remLocation} onChange={(e) => setRemLocation(e.target.value)} />
              </label>
              <p className="text-xs text-muted-foreground">Register them after the sheets are actually cut. Sizes are rounded down, so a remnant is never bigger than the real offcut.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemLines(null)} disabled={remSending}>Cancel</Button>
            <Button onClick={() => void sendRemnants()} disabled={remSending || !remLines?.length}>{remSending ? <Loader2 className="animate-spin" /> : <Recycle />} Add to stock</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={matLines !== null} onOpenChange={(v) => !v && !matSending && setMatLines(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Send to Materials</DialogTitle>
            <DialogDescription>These are the stock sheets this nest needs, scrap included. They are added to the project&apos;s Materials list so they can be ordered. Sending again updates the same lines.</DialogDescription>
          </DialogHeader>
          {matLines && (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-left text-muted-foreground">
                    <tr><th className="p-2">Material</th><th className="p-2">Sheet (mm)</th><th className="p-2 text-right">Sheets</th><th className="p-2 text-right">Total kg</th><th className="p-2 text-right">Scrap kg</th><th className="p-2 text-right">Exact / approx</th></tr>
                  </thead>
                  <tbody>
                    {matLines.map((l) => (
                      <tr key={l.code} className="border-t border-border">
                        <td className="p-2 font-medium">{l.description}</td>
                        <td className="p-2 whitespace-nowrap tabular-nums">{l.widthMm} × {l.heightMm}</td>
                        <td className="p-2 text-right tabular-nums">{l.sheets}</td>
                        <td className="p-2 text-right tabular-nums">{l.sheetKg ?? "—"}</td>
                        <td className="p-2 text-right tabular-nums">{l.scrapKg != null ? `${l.scrapKg} (${l.scrapPct}%)` : "—"}</td>
                        <td className="p-2 text-right tabular-nums">{l.exactPieces} / <span className={l.approxPieces ? "font-semibold text-amber-600" : ""}>{l.approxPieces}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">Order quantity in:</span>
                <Button size="sm" variant={matUnit === "sheet" ? "default" : "outline"} className="h-8" onClick={() => setMatUnit("sheet")}>Sheets</Button>
                <Button size="sm" variant={matUnit === "kg" ? "default" : "outline"} className="h-8" onClick={() => setMatUnit("kg")} title="Whole sheets by weight, scrap included">Kilograms (scrap included)</Button>
              </div>
              {matLines.some((l) => l.approxPieces > 0) && (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700">
                  Some pieces are approximate shapes, so these quantities are an estimate until those parts are drawn exactly. The note on each material says so.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setMatLines(null)} disabled={matSending}>Cancel</Button>
            <Button onClick={() => void sendMaterials()} disabled={matSending || !matLines?.length}>
              {matSending ? <Loader2 className="animate-spin" /> : <PackageCheck />} Send to Materials
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {(() => {
        const dg = detailsId === null ? null : (groups.find((x) => x.id === detailsId) ?? null);
        return (
          <PartDetailsDialog
            group={dg}
            placed={dg ? (placed.get(dg.id) ?? 0) : 0}
            left={dg ? leftOf(dg, placed) : 0}
            onOpenChange={(v) => !v && setDetailsId(null)}
          />
        );
      })()}

      <ConfirmDialog
        open={!!pendingRemove}
        onOpenChange={(v) => !v && setPendingRemove(null)}
        title={
          pendingRemove && pendingRemove.length > 1
            ? `Are you sure you want to remove ${pendingRemove.length} parts?`
            : "Are you sure you want to remove this part?"
        }
        description={
          pendingRemove?.some((id) => groups.find((x) => x.id === id)?.seg?.role === "parent")
            ? "A segmented part is removed together with its pieces. It is also removed from the Part List. The nesting result will be cleared and you'll need to press Optimize again."
            : "It is also removed from the Part List. The nesting result will be cleared and you'll need to press Optimize again."
        }
        confirmLabel="Remove"
        onConfirm={() => {
          if (pendingRemove) removeParts(pendingRemove);
          setPendingRemove(null);
        }}
      />

      <ConfirmDialog
        open={pendingUnseg !== null}
        onOpenChange={(v) => !v && setPendingUnseg(null)}
        title="Undo the segmentation?"
        description={
          pendingUnseg !== null && childrenOf(groups, pendingUnseg).some((c) => (placed.get(c.id) ?? 0) > 0)
            ? "Some pieces are already on sheets, so the nesting result will be cleared. The pieces are removed and the original becomes a normal part again."
            : "The pieces are removed and the original becomes a normal part again."
        }
        confirmLabel="Undo segmentation"
        onConfirm={() => {
          if (pendingUnseg !== null) unsegment(pendingUnseg);
          setPendingUnseg(null);
        }}
      />

      {held?.ghost && <GhostPart selRef={selRef} version={version} init={ghostPos} />}

      <ConfirmDialog
        open={pendingClear !== null}
        onOpenChange={(v) => !v && setPendingClear(null)}
        title={pendingClear !== null ? `Clear sheet ${pendingClear + 1}?` : "Clear sheet?"}
        description="Every part on this sheet goes back to the list so you can nest it again. The sheet itself stays."
        confirmLabel="Clear sheet"
        onConfirm={() => {
          if (pendingClear !== null) clearSheet(pendingClear);
          setPendingClear(null);
        }}
      />

      <NestThicknessDialog fileImport={fileImport} />

      <ImportReviewDialog fileImport={fileImport} />

      <SegmentDialog
        open={!!segGroup}
        onOpenChange={(o) => !o && setSegGroup(null)}
        group={segGroup}
        nest={{ W: Number(cfg.W), H: Number(cfg.H), mg: Number(cfg.mg), ro: Number(cfg.ro), gp: Number(cfg.gp), cell: Number(cfg.cell), pair: cfg.pair, common: cfg.common }}
        onApprove={approveSegmentation}
      />

      <Dialog open={soloOpen} onOpenChange={setSoloOpen}>
        <DialogContent className="max-w-md">
          {solo && (
            <>
              <DialogHeader>
                <DialogTitle>Nest part #{snText(solo.g)} alone</DialogTitle>
                <DialogDescription>
                  {solo.g.name} — {leftOf(solo.g, placed)} pcs left to nest. Only this part is nested, using the settings below (the page settings stay as they are).
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Sheet length (mm)">
                  <Input type="number" disabled={soloLock} value={solo.c.W} onChange={(e) => setSolo({ ...solo, c: { ...solo.c, W: e.target.value } })} />
                </Field>
                <Field label="Sheet width (mm)">
                  <Input type="number" disabled={soloLock} value={solo.c.H} onChange={(e) => setSolo({ ...solo, c: { ...solo.c, H: e.target.value } })} />
                </Field>
                <Field label="Edge margin (mm)">
                  <Input type="number" disabled={soloLock} value={solo.c.mg} onChange={(e) => setSolo({ ...solo, c: { ...solo.c, mg: e.target.value } })} />
                </Field>
                <Field label="Gap between parts (mm) — 0 = none, for this part">
                  <Input type="number" min={0} value={solo.c.gp} onChange={(e) => setSolo({ ...solo, c: { ...solo.c, gp: e.target.value } })} />
                </Field>
                <Field label="Rotation">
                  <select className={selectCls} value={solo.c.ro} onChange={(e) => setSolo({ ...solo, c: { ...solo.c, ro: e.target.value } })}>
                    <option value="0">None</option>
                    <option value="1">0° / 180°</option>
                    <option value="2">90° steps</option>
                    <option value="3">45° steps</option>
                    <option value="4">15° steps (slower)</option>
                  </select>
                </Field>
                <Field label="Optimize time (s)">
                  <Input type="number" value={solo.c.tm} onChange={(e) => setSolo({ ...solo, c: { ...solo.c, tm: e.target.value } })} />
                </Field>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox checked={solo.c.pair} onCheckedChange={(v) => setSolo({ ...solo, c: { ...solo.c, pair: v === true } })} />
                  Auto-pair triangles
                </label>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox checked={solo.c.common} onCheckedChange={(v) => setSolo({ ...solo, c: { ...solo.c, common: v === true } })} />
                  Common cut line
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                {soloLock
                  ? soloFill
                    ? "Sheet size and edge margin are locked to the current nest. This part (with the gap above) goes into the free space of the sheets already nested (same material and thickness), then opens new sheets if needed."
                    : "Sheet size and edge margin are locked to the current nest. The existing sheets are left untouched; this part goes on new sheets only."
                  : "A new nest will be built for this part."}
              </p>
              {soloLock && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox checked={soloFill} onCheckedChange={(v) => setSoloFill(v === true)} />
                  Fill the free space of the existing sheets first
                </label>
              )}
              <DialogFooter>
                <Button variant="secondary" onClick={() => setSoloOpen(false)}>Cancel</Button>
                <Button
                  disabled={running || !!held}
                  onClick={() => {
                    setSoloOpen(false);
                    runSolo(solo);
                  }}
                >
                  <Layers /> {soloContinues(solo.c) ? "Add to current nest" : "Nest this part"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmSolo}
        onOpenChange={setConfirmSolo}
        title="Start a new nest?"
        description="The sheet size or edge margin you chose differ from the current nest, so this part can't share its sheets. The current nest will be replaced — save it first if you want to keep it."
        confirmLabel="Nest this part"
        onConfirm={() => {
          setConfirmSolo(false);
          if (solo) runSolo(solo, true);
        }}
      />

      <ConfirmDialog
        open={confirmOptimize}
        onOpenChange={setConfirmOptimize}
        title="Replace your manual nesting?"
        description="Optimize builds a new automatic nest and discards the parts you placed by hand. Save this nest first if you want to keep it."
        confirmLabel="Optimize"
        onConfirm={() => {
          setConfirmOptimize(false);
          start();
        }}
      />

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset all parts?"
        description="This removes every imported part (from the Part List too) and the current nesting result."
        confirmLabel="Reset all"
        onConfirm={resetAll}
      />
    </div>
  );
}