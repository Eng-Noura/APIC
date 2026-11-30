"use client";
import * as React from "react";
import { Plus } from "lucide-react";
import { partColor, path, sheetStats, type Settings, type Sheet } from "./engine";

/** True while the element is (nearly) on screen. A sheet strip can hold a hundred cards; only the visible ones are drawn. */
function useOnScreen(ref: React.RefObject<Element | null>): boolean {
  const [seen, setSeen] = React.useState(typeof IntersectionObserver === "undefined");
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((e) => setSeen(e.some((x) => x.isIntersecting)), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return seen;
}

/** Small picture of a whole sheet with its parts (for the TruTops-style sheet strip). */
export const SheetThumb = React.memo(function SheetThumb({ sheet, S, version, w = 200, h = 64 }: { sheet: Sheet; S: Settings; version: number; w?: number; h?: number }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const onScreen = useOnScreen(ref);
  React.useEffect(() => {
    if (!onScreen) return; // off screen: nothing is drawn (it is drawn when it scrolls into view)
    const cv = ref.current;
    const c = cv?.getContext("2d");
    if (!cv || !c) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    // setting width / height throws the pixels away and reallocates the canvas: only do it when the size really changed
    if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
    if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr);
    const SW = sheet.W ?? S.W;
    const SH = sheet.H ?? S.H;
    const k = Math.min((w - 2) / SW, (h - 2) / SH) * dpr;
    const ox = (cv.width - SW * k) / 2;
    const oy = (cv.height + SH * k) / 2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(k, 0, 0, -k, ox, oy);
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, SW, SH);
    for (const it of sheet.items) {
      const P = path(it.g, it.rot, it.x, it.y);
      c.fillStyle = partColor(it.g);
      c.fill(P, "evenodd");
      c.lineWidth = 0.8 / k;
      c.strokeStyle = "rgba(0,0,0,0.45)";
      c.stroke(P);
    }
    c.lineWidth = 1 / k;
    c.strokeStyle = "rgba(100,116,139,0.9)";
    c.strokeRect(0, 0, SW, SH);
  }, [sheet, S, version, w, h, onScreen]);
  return <canvas ref={ref} style={{ width: w, height: h }} />;
});

/** Material + thickness of a sheet as a clear label (amber when one of them is not set yet). */
export function SheetLotBadge({ material, th, className = "" }: { material?: string; th?: number; className?: string }) {
  const m = (material ?? "").trim();
  const missing = !m || !th;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
        missing ? "border-amber-400/70 bg-amber-100/60 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" : "border-primary/40 bg-primary/10 text-primary"
      } ${className}`}
      title={`Material: ${m || "not set"} • Thickness: ${th ? `${th} mm` : "not set"}`}
    >
      <span>{m || "no material"}</span>
      <span aria-hidden>·</span>
      <span className="tabular-nums">{th ? `${th} mm` : "? mm"}</span>
    </span>
  );
}

/** One card of the strip. Memoised: while a nest is being optimised the page updates many times a second, and a card whose
 *  sheet did not change must not recount its parts or redraw its picture each time. */
const StripCard = React.memo(function StripCard({ sheet: sh, index: i, S, version, on, onSelect }: {
  sheet: Sheet; index: number; S: Settings; version: number; on: boolean; onSelect?: (i: number) => void;
}) {
  const st = React.useMemo(() => sheetStats(sh, S), [sh, S, version]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button
      type="button" onClick={() => onSelect?.(i)}
      title={`Sheet ${i + 1} — ${st.parts} parts, utilization ${st.utilization.toFixed(1)}%`}
      className={`flex w-[216px] shrink-0 flex-col gap-1 rounded-md border p-1.5 text-left text-xs transition-colors ${
        on ? "border-primary bg-primary/10 ring-2 ring-primary" : "border-border bg-card hover:bg-muted"
      }`}
    >
      <span className="flex items-center justify-between gap-1 font-semibold">
        <span>Sheet {i + 1}</span>
        <span className="tabular-nums font-normal text-muted-foreground">{st.utilization.toFixed(1)}%</span>
      </span>
      <SheetLotBadge material={sh.material} th={sh.th} className="max-w-full self-start" />
      <span className="flex justify-center rounded border border-border/60 bg-white">
        <SheetThumb sheet={sh} S={S} version={version} />
      </span>
      <span className="truncate text-muted-foreground">
        {Math.round(sh.W ?? S.W)} × {Math.round(sh.H ?? S.H)} • {st.parts} parts
      </span>
    </button>
  );
});

/**
 * TruTops-style sheet strip: one small card per sheet (picture, name, utilisation); click a card to open that
 * sheet below. The last tile adds a new empty sheet.
 */
export function SheetStrip({
  sheets, S, version, active, onSelect, onAdd, canAdd,
}: {
  sheets: Sheet[];
  S: Settings;
  version: number;
  active: number;
  onSelect?: (i: number) => void;
  /** Omit to hide the "New sheet" tile (read-only strips, e.g. in the saved nests list). */
  onAdd?: () => void;
  canAdd?: boolean;
}) {
  return (
    <div className="mb-3 flex gap-2 overflow-x-auto rounded-lg border border-border bg-muted/30 p-2 [scrollbar-gutter:stable]">
      {sheets.map((sh, i) => (
        <StripCard key={i} sheet={sh} index={i} S={S} version={version} on={i === active} onSelect={onSelect} />
      ))}
      {onAdd && (
      <button
        type="button" onClick={onAdd} disabled={!canAdd}
        className="flex w-[120px] shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-card text-xs text-muted-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        title="Add an empty sheet"
      >
        <Plus className="h-4 w-4" /> New sheet
      </button>
      )}
    </div>
  );
}
