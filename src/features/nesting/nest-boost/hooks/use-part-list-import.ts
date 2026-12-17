"use client";

import * as React from "react";
import { useImportMode } from "../../import-mode-dialog";
import { toast } from "sonner";
import type { TakeoffDrawingRow } from "@/features/takeoff/types";
import { type Counters, type Group } from "../engine";
import { collectPartListPlates } from "../part-list-plates";

/** Plates coming from the Part List: on request, one by one from its tab, and automatically while this tool is open. */
export function usePartListImport({
  projectId, active, units, nestingQueue, clearNestingQueue, askImportMode, autosaveRef,
  groupsRef, counters: countersRef, importedIds: importedIdsRef, removedIds, setChecked, setG, setMsg, clearResults,
}: {
  projectId: string;
  active: boolean;
  units: string;
  nestingQueue: string[];
  clearNestingQueue: () => void;
  askImportMode: ReturnType<typeof useImportMode>["ask"];
  autosaveRef: React.RefObject<{ isLoaded: () => boolean } | null>;
  groupsRef: React.RefObject<Group[]>;
  counters: React.RefObject<Counters>;
  importedIds: React.RefObject<Set<string>>;
  removedIds: React.RefObject<number[]>;
  setChecked: (ids: Set<number>) => void;
  setG: (g: Group[]) => void;
  setMsg: (text: string) => void;
  clearResults: () => void;
}) {
  const [importing, setImporting] = React.useState(false);

  /**
   * Pulls the DXF + quantity + thickness of parts straight from Standard
   * Calculations. `onlyIds` = parts sent one by one; omitted = every part in
   * the project that has a valid DXF.
   */
  const importFromProject = React.useCallback(
    async (onlyIds?: string[], auto = false) => {
      if (!projectId) {
        if (!auto) toast.error("Select a project first");
        return;
      }
      // auto = the Part List's new plates come in by themselves: nothing is asked, replaced or announced unless something was added
      if (!auto) setImporting(true);
      try {
        const res = await fetch(`/api/takeoff/drawings?projectId=${projectId}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to load the parts list");
        const drawings: TakeoffDrawingRow[] = await res.json();
        const wanted = onlyIds ? new Set(onlyIds) : null;
        const mode = auto ? "add" : await askImportMode(groupsRef.current.length);
        if (mode === null) return;
        const replace = mode === "replace";
        // on "replace" the new list is built on the side and only swapped in when something was actually imported
        const seen = replace ? new Set<string>() : importedIdsRef.current;
        const cnt = replace ? { id: countersRef.current.id, sn: 0 } : countersRef.current;

        const { groups: gs, text, ok, skipped } = await collectPartListPlates(drawings, {
          wanted, seen, cnt, units, groups: replace ? [] : groupsRef.current,
        });
        if (ok && replace) {
          removedIds.current.push(...groupsRef.current.map((x) => x.id));
          countersRef.current = cnt;
          importedIdsRef.current = seen;
          setChecked(new Set());
        }
        if (ok || !replace) setG(gs);
        if (ok) clearResults();
        if (auto) {
          if (ok) toast.success(`${ok} plate(s) added from the Part List`, { description: "The nesting result was cleared — run the nest again." });
          return;
        }
        setMsg((text + (skipped.length ? `\nSkipped:\n${skipped.join("\n")}` : "")).trim() || "Nothing to import.");
        if (ok) toast.success(`Imported ${ok} part(s) from Part List`);
        else toast.warning("No parts were imported");
      } catch (err) {
        if (!auto) toast.error(err instanceof Error ? err.message : "Import failed");
      } finally {
        if (!auto) setImporting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId, units, askImportMode],
  );

  // Parts sent one-by-one from the Part List tab.
  React.useEffect(() => {
    if (!nestingQueue.length || !projectId) return;
    const ids = nestingQueue;
    clearNestingQueue();
    importFromProject(ids);
  }, [nestingQueue, projectId, clearNestingQueue, importFromProject]);

  // Part List -> 2D nest, automatic: every plate of the Part List that can be nested (a valid DXF, or a plain Length x Width
  // rectangle — the DXF is only needed for complex shapes) comes in by itself. Waits for the saved nest to be loaded first, so
  // nothing is added twice; runs when this tab becomes visible, when the browser tab returns, and every 15 s.
  const autoAddBusy = React.useRef(false);
  const autoAddAt = React.useRef(0);
  const autoAddRef = React.useRef<(force?: boolean) => void>(() => {});
  React.useEffect(() => { autoAddRef.current = (force = false) => {
    if (!active || !projectId || autoAddBusy.current || !autosaveRef.current?.isLoaded() || document.visibilityState !== "visible") return;
    if (!force && Date.now() - autoAddAt.current < 15000) return;
    autoAddBusy.current = true;
    autoAddAt.current = Date.now();
    void importFromProject(undefined, true).finally(() => { autoAddBusy.current = false; });
  }; });
  React.useEffect(() => {
    if (!active) return;
    const tick = () => autoAddRef.current(false);
    const onBack = () => autoAddRef.current(true);
    const id = setInterval(tick, 3000);
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); };
  }, [active, projectId]);

  return { importing, importFromProject };
}
