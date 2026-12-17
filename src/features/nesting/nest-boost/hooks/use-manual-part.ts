"use client";

import * as React from "react";
import { toast } from "sonner";
import {
addManualPart,
buildManualShape,snText,
type Counters,
type Group
} from "../engine";
import { ManualForm, EMPTY_MANUAL } from "../manual-form";

import { hasNoHoleOption, isManualFormTouched, toManualShape } from "../manual-form";
import { ensureHistoryEntry, type EnsureWorkspace } from "./ensure-history-entry";

/** The "Add part by dimensions" popup: the form, the live outline built from it, and adding it to the parts list. */
export function useManualPart({ groupsRef, counters, workspaceId, ensureWorkspace, setG, setMsg, flashRows }: {
  groupsRef: React.RefObject<Group[]>;
  counters: React.RefObject<Counters>;
  workspaceId: string;
  ensureWorkspace: EnsureWorkspace;
  setG: (g: Group[]) => void;
  setMsg: (text: string) => void;
  flashRows: (ids: number[]) => void;
}) {
  const [manualOpen, setManualOpen] = React.useState(false);
  const [mf, setMf] = React.useState<ManualForm>(EMPTY_MANUAL);
  const mfNoHole = hasNoHoleOption(mf);
  const mfShape = toManualShape(mf);
  const mfGeo = buildManualShape(mfShape);
  // show the "what is wrong" message only once something was typed
  const mfTouched = isManualFormTouched(mf);

  async function addManual(keepOpen: boolean) {
    if ("error" in mfGeo) {
      toast.error(mfGeo.error);
      return;
    }
    // Nothing open: the first part starts a new entry in the user's history, like an import does.
    if (!workspaceId) await ensureHistoryEntry(ensureWorkspace, "Manual parts", "this");
    const r = addManualPart(
      groupsRef.current,
      mfShape,
      { name: mf.name, th: Number(mf.th) || 0, material: mf.material, qty: Number(mf.qty) || 1 },
      counters.current,
    );
    if ("error" in r) {
      toast.error(r.error);
      return;
    }
    setG(r.groups);
    const row = r.groups.find((x) => x.id === r.id)!;
    const add = Math.max(1, Math.round(Number(mf.qty) || 1));
    setMsg(
      r.merged
        ? `${row.name}: same part already in the list (#${snText(row)}) — quantity is now ${row.qty}.`
        : `${row.name} added as part #${snText(row)} (${row.w.toFixed(1)} × ${row.h.toFixed(1)} mm, quantity ${add}).`,
    );
    toast.success(r.merged ? `Quantity of #${snText(row)} increased to ${row.qty}` : `Part #${snText(row)} added — ${row.name}`);
    flashRows([r.id]);
    if (keepOpen) setMf((f) => ({ ...f, name: "" }));
    else {
      setManualOpen(false);
      setMf(EMPTY_MANUAL);
    }
  }

  return { manualOpen, setManualOpen, mf, setMf, mfShape, mfGeo, mfTouched, mfNoHole, addManual };
}

export type ManualPartState = ReturnType<typeof useManualPart>;
