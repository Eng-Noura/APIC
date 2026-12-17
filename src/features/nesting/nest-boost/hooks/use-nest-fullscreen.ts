"use client";

import * as React from "react";
import {
type MultiSel,type Sel
} from "../engine";

/** Full screen view of one sheet (keys, sizing, page scroll lock) and which sheet stays open after leaving it. */
export function useNestFullscreen({ sheetCount, selRef, multiRef }: {
  sheetCount: number;
  /** While a part or a selection is in hand, the keys belong to it. */
  selRef: React.RefObject<Sel | null>;
  multiRef: React.RefObject<MultiSel | null>;
}) {
  // Fullscreen: one sheet at a time fills the window (index into result.sheets, null = normal page)
  const [fsIdx, setFsIdx] = React.useState<number | null>(null);
  const fsBoxRef = React.useRef<HTMLDivElement | null>(null);
  const [fsWidth, setFsWidth] = React.useState(1000);
  const fs = fsIdx !== null && fsIdx < sheetCount ? fsIdx : null; // a deleted sheet closes it
  const [activeSheet, setActiveSheet] = React.useState(0);
  React.useEffect(() => {
    if (fs !== null) setActiveSheet(fs); // leaving fullscreen on another sheet keeps that sheet open
  }, [fs]);

  React.useEffect(() => {
    if (fs === null) return;
    const el = fsBoxRef.current;
    if (!el) return;
    const upd = () => setFsWidth(Math.max(300, el.clientWidth));
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // the page behind must not scroll
    // Esc leaves fullscreen only when it isn't already cancelling a held part / selection
    const onKey = (e: KeyboardEvent) => {
      if (selRef.current || multiRef.current) return; // then the keys belong to the held part / selection
      // typing in a field (sheet number, new sheet, cut size ...): Esc belongs to the field, not to full screen
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select")) return;
      if (e.key === "Escape") {
        setFsIdx(null);
        return;
      }
      // arrows switch between sheets (only when nothing is held or selected, so nudging parts still works)
      const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
      if (!step || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select")) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      e.preventDefault();
      setFsIdx((c) => (c === null ? c : Math.min(sheetCount - 1, Math.max(0, c + step))));
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      ro.disconnect();
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [fs, sheetCount, selRef, multiRef]);

  return { fs, setFsIdx, fsBoxRef, fsWidth, activeSheet, setActiveSheet };
}
