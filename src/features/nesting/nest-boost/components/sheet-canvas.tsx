"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { angleClick } from "../angle-feedback";
import { SheetLotBadge } from "../sheet-strip";
import {
cancelGroupDrag,drawSheet,
inGhost,
itemsInRect,moveGroup,
moveTo,rotateGroupSnap,
rotateSnap,bbox,
sides,
isDetent,path,startGroupDrag,transferGroup,
startPick,transfer,
snText,type Group,
type Item,type MultiSel,type Pt,
type Sel,type Settings,
type Sheet
} from "../engine";

export interface SheetCanvasProps {
  /** Current material / thickness of a part (from the parts list). */
  lotOf?: (g: Group) => { material: string; th: number };
  sheet: Sheet;
  index: number;
  S: Settings;
  width: number;
  selRef: React.MutableRefObject<Sel | null>;
  version: number;
  /** Index of the sheet the picked-up part is currently over (null = nothing held). */
  heldIdx: number | null;
  /** True while the mouse button is still down after pressing a part in the list (press-hold-drop). */
  dragRef: React.MutableRefObject<boolean>;
  /** Parts selected with a selection box (CAD style); they are moved together. */
  multiRef: React.MutableRefObject<MultiSel | null>;
  /** Lets touch screens use the selection box too (a finger drag normally scrolls the page). */
  selectMode: boolean;
  /** True when the sheet is shown full screen: the parent box is then the scroll container while zoomed. */
  fullscreen?: boolean;
  onChange: () => void;
}

export type Gesture =
  | { kind: "box"; start: Pt; add: boolean; sx: number; sy: number }
  | { kind: "move"; sx: number; sy: number };

/** Angle readout for the part (or carried block) being held on this sheet, or null. */
export function angleBadge(sheet: Sheet, sel: Sel | null, ms: MultiSel | null): { deg: number; x: number; y: number; snap: boolean } | null {
  let items: Item[] = [];
  if (sel && sheet.items.includes(sel.it)) items = [sel.it];
  else if (!sel && ms?.carry && ms.drag && ms.sh === sheet) items = ms.items;
  if (!items.length) return null;
  const bs = items.map((it) => bbox(sides(it).o));
  const deg = items[0].rot;
  return {
    deg,
    x: (Math.min(...bs.map((q) => q[0])) + Math.max(...bs.map((q) => q[2]))) / 2,
    y: Math.max(...bs.map((q) => q[3])),
    snap: isDetent(deg),
  };
}

export const MIN_ZOOM = 1;

export const MAX_ZOOM = 12;

/** Upper bound for the canvas back-buffer so huge zoom levels can never exhaust GPU / canvas memory. */
export const MAX_SIDE_PX = 16000;

export const MAX_AREA_PX = 28e6;

export function SheetCanvas({ sheet, index, S, width, selRef, version, heldIdx, dragRef, multiRef, selectMode, fullscreen, lotOf, onChange }: SheetCanvasProps) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // --- hover readout + measure tool ---------------------------------------------------------------
  type HoverInfo = { sn: string; name: string; mat: string; th: number; w: number; h: number; rot: number; area: number };
  const [hover, setHover] = React.useState<HoverInfo | null>(null);
  const [measureOn, setMeasureOn] = React.useState(false);
  const measureRef = React.useRef<{ a: Pt; b: Pt; done: boolean } | null>(null);
  const lastHover = React.useRef(0);
  const overRef = React.useRef(false);

  // --- zoom (Alt + wheel) -------------------------------------------------------
  const [zoom, setZoomState] = React.useState(1);
  const zoomRef = React.useRef(1);
  const cssW = width * zoom; // size on screen, in CSS px
  // a sheet cut from another size (a leftover, a size for this thickness) is drawn at its own stock size
  const stockW = sheet.stockW ?? S.W;
  const stockH = sheet.stockH ?? S.H;
  const cssH = Math.ceil(stockH * (width / stockW)) * zoom;
  // Render at (at least) 2x the screen pixels so lines and text stay sharp, even on 1x monitors and when
  // zoomed; capped so the back-buffer stays within what browsers can allocate.
  const devDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const ratio = Math.max(
    0.5,
    Math.min(Math.max(devDpr, 2), MAX_SIDE_PX / cssW, MAX_SIDE_PX / cssH, Math.sqrt(MAX_AREA_PX / (cssW * cssH))),
  );
  const k = (cssW / stockW) * ratio; // back-buffer pixels per mm
  const h = Math.ceil(stockH * k);
  const bufW = Math.round(cssW * ratio);
  const getScroller = React.useCallback(
    () => (fullscreen ? scrollRef.current?.parentElement?.parentElement : scrollRef.current) ?? null,
    [fullscreen],
  );
  const setZoomAt = React.useCallback(
    (next: number, cx?: number, cy?: number) => {
      const cv = ref.current;
      const sc = getScroller();
      const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
      const oz = zoomRef.current;
      if (!cv || !sc || Math.abs(nz - oz) < 1e-4) return;
      const r = cv.getBoundingClientRect();
      const sr = sc.getBoundingClientRect();
      // keep the point under the cursor (default: centre of the visible area) fixed on screen
      const px = cx ?? sr.left + sc.clientWidth / 2;
      const py = cy ?? sr.top + sc.clientHeight / 2;
      const fx = (px - r.left) / r.width;
      const fy = (py - r.top) / r.height;
      const offX = r.left - sr.left + sc.scrollLeft;
      const offY = r.top - sr.top + sc.scrollTop;
      zoomRef.current = nz;
      flushSync(() => setZoomState(nz));
      const ratioNew = nz / oz;
      sc.scrollLeft = offX + fx * r.width * ratioNew - (px - sr.left);
      sc.scrollTop = offY + fy * r.height * ratioNew - (py - sr.top);
    },
    [getScroller],
  );
  const resetZoom = React.useCallback(() => {
    zoomRef.current = 1;
    setZoomState(1);
    const sc = getScroller();
    if (sc) {
      sc.scrollLeft = 0;
      sc.scrollTop = 0;
    }
  }, [getScroller]);
  const holdingHere = heldIdx === index;
  const raf = React.useRef(0);
  React.useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const boxRef = React.useRef<{ x0: number; y0: number; x1: number; y1: number; cross: boolean } | null>(null);
  const gesture = React.useRef<Gesture | null>(null);
  const lastWheel = React.useRef(0);

  const paint = React.useCallback(() => {
    const cv = ref.current;
    if (!cv) return;
    const ms = multiRef.current;
    drawSheet(sheet, cv, k, S, selRef.current?.it ?? null, !!selRef.current?.bad, {
      sel: ms && ms.sh === sheet ? new Set(ms.items) : null,
      selBad: !!ms?.drag?.bad,
      box: boxRef.current,
      angle: angleBadge(sheet, selRef.current, ms),
      dpr: ratio,
      measure: measureRef.current,
    });
  }, [sheet, k, S, selRef, multiRef, ratio]);

  // layout effect: the resized back-buffer is repainted before the browser shows it (no blank flash while zooming)
  React.useLayoutEffect(() => {
    paint();
  }, [paint, h, bufW, version]);

  // Keyboard (only while the pointer is over this sheet): M = measure tool on/off, Ctrl+0 = reset zoom
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!overRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "m" || e.key === "M") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setMeasureOn((v) => !v);
        measureRef.current = null;
        setHover(null);
        requestAnimationFrame(paint);
      } else if (e.key === "0" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paint, resetZoom]);

  // Esc while drawing a selection box cancels the box
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && measureRef.current) {
        measureRef.current = null;
        paint();
        return;
      }
      if (e.key !== "Escape" || gesture.current?.kind !== "box") return;
      gesture.current = null;
      boxRef.current = null;
      paint();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paint]);

  // wheel must be a non-passive native listener so it can preventDefault()
  React.useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      if (e.altKey) {
        // Alt + wheel zooms the sheet, not the page
        e.preventDefault();
        const rawDy = e.deltaY || e.deltaX;
        const dy = e.deltaMode === 1 ? rawDy * 33 : rawDy;
        setZoomAt(zoomRef.current * Math.exp(-dy * 0.002), e.clientX, e.clientY);
        return;
      }
      const cm = multiRef.current;
      if (!selRef.current && cm?.carry && cm.drag) {
        // carrying a block: the wheel turns the whole block (5° per notch, Shift = 1°)
        e.preventDefault();
        const t = performance.now();
        if (t - lastWheel.current < 30) return;
        lastWheel.current = t;
        if (rotateGroupSnap(cm, S, ((e.deltaY || e.deltaX) > 0 ? 1 : -1) * (e.shiftKey ? 1 : 5))) angleClick(cm.items[0].rot);
        onChange();
        return;
      }
      const s = selRef.current;
      if (!s) return;
      e.preventDefault();
      const t = performance.now();
      if (t - (s.lw || 0) < 30) return;
      s.lw = t;
      // free rotation: 5° per notch, hold Shift for 1° fine steps (Shift+wheel may arrive as deltaX)
      const dy = e.deltaY || e.deltaX;
      if (rotateSnap(s, S, (dy > 0 ? 1 : -1) * (e.shiftKey ? 1 : 5))) angleClick(s.it.rot);
      onChange();
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }, [S, selRef, multiRef, onChange, setZoomAt]);

  // middle mouse button drags the zoomed sheet around
  const panStart = React.useRef<{ x: number; y: number; l: number; t: number } | null>(null);

  const mm = (e: { clientX: number; clientY: number }): Pt => {
    const cv = ref.current as HTMLCanvasElement;
    const r = cv.getBoundingClientRect();
    const px = ((e.clientX - r.left) * cv.width) / r.width;
    const py = ((e.clientY - r.top) * cv.height) / r.height;
    return [px / k, (cv.height - py) / k];
  };

  /** Top-most part under the point (mm), or null. */
  const partAt = (m: Pt): Item | null => {
    const cv = ref.current;
    const c = cv?.getContext("2d");
    if (!cv || !c) return null;
    c.setTransform(k, 0, 0, -k, 0, cv.height);
    for (let j = sheet.items.length - 1; j >= 0; j--) {
      const it = sheet.items[j];
      if (c.isPointInPath(path(it.g, it.rot, it.x, it.y), m[0] * k, cv.height - m[1] * k, "evenodd")) return it;
    }
    return null;
  };

  /** Point for the measure tool: snaps to the nearest part-box corner / edge middle within ~10 screen px. */
  const snapPt = (m: Pt): Pt => {
    const tol = 10 / (cssW / stockW);
    let best: Pt = m;
    let bd = tol;
    for (const it of sheet.items) {
      const b = bbox(sides(it).o);
      const xs = [b[0], (b[0] + b[2]) / 2, b[2]];
      const ys = [b[1], (b[1] + b[3]) / 2, b[3]];
      for (const x of xs) for (const y of ys) {
        const d = Math.hypot(x - m[0], y - m[1]);
        if (d < bd) { bd = d; best = [x, y]; }
      }
    }
    return best;
  };

  const endGesture = (e: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    const gs = gesture.current;
    if (!gs) return false;
    gesture.current = null;
    ref.current?.releasePointerCapture?.(e.pointerId);
    if (gs.kind === "move") {
      const ms = multiRef.current;
      if (ms) {
        if (cancelled) cancelGroupDrag(ms);
        ms.drag = undefined;
        if (!ms.carry) ms.home = undefined;
      }
      onChange();
      return true;
    }
    boxRef.current = null;
    if (cancelled) {
      paint();
      return true;
    }
    const m = mm(e);
    const dragged = Math.hypot(e.clientX - gs.sx, e.clientY - gs.sy) >= 4;
    const prev = multiRef.current;
    if (!dragged) {
      if (!gs.add) multiRef.current = null; // a plain click on empty space clears the selection
    } else {
      // left → right = window (fully inside only), right → left = crossing (anything touched)
      const found = itemsInRect(sheet, [gs.start[0], gs.start[1], m[0], m[1]], m[0] < gs.start[0]);
      const keep = gs.add && prev && prev.sh === sheet ? prev.items : [];
      const items = Array.from(new Set([...keep, ...found]));
      multiRef.current = items.length ? { sh: sheet, idx: index, items } : null;
    }
    onChange();
    return true;
  };

  return (
    <div className="relative">
    <div
      ref={scrollRef}
      className={fullscreen ? undefined : "overflow-auto [scrollbar-gutter:stable]"}
      style={fullscreen ? undefined : { maxHeight: "80vh" }}
    >
      <canvas
        ref={ref}
        width={bufW}
        height={h}
        data-sheet-index={index}
        className="block max-w-none select-none rounded border border-border bg-card"
        style={{
          width: cssW,
          height: cssH,
          touchAction: holdingHere || selectMode ? "none" : "auto",
          cursor: measureOn ? "crosshair" : heldIdx !== null ? "move" : "default",
        }}
        onAuxClick={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button === 1) {
            const sc = getScroller();
            if (!sc) return;
            e.preventDefault();
            panStart.current = { x: e.clientX, y: e.clientY, l: sc.scrollLeft, t: sc.scrollTop };
            const move = (ev: PointerEvent) => {
              const p = panStart.current;
              if (!p) return;
              sc.scrollLeft = p.l - (ev.clientX - p.x);
              sc.scrollTop = p.t - (ev.clientY - p.y);
            };
            const up = () => {
              panStart.current = null;
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
            return;
          }
          if (measureOn && e.button === 0) {
            const m = snapPt(mm(e));
            const cur = measureRef.current;
            measureRef.current = !cur || cur.done ? { a: m, b: m, done: false } : { a: cur.a, b: m, done: true };
            paint();
            return;
          }
          // nothing held: press on a part = select it and drag (moves the whole selection); press on empty space = selection box
          if (e.button !== 0 || selRef.current || dragRef.current || multiRef.current?.carry) return;
          if (e.pointerType === "touch" && !selectMode) return;
          const m = mm(e);
          const it = partAt(m);
          const cur = multiRef.current && multiRef.current.sh === sheet ? multiRef.current : null;
          if (it) {
            if (e.shiftKey) {
              // Shift+click adds / removes one part without moving anything
              const items = cur ? (cur.items.includes(it) ? cur.items.filter((x) => x !== it) : [...cur.items, it]) : [it];
              multiRef.current = items.length ? { sh: sheet, idx: index, items } : null;
              onChange();
              return;
            }
            if (!cur || !cur.items.includes(it)) multiRef.current = { sh: sheet, idx: index, items: [it] };
            const ms = multiRef.current as MultiSel;
            startGroupDrag(ms, S, m);
            gesture.current = { kind: "move", sx: e.clientX, sy: e.clientY };
          } else {
            gesture.current = { kind: "box", start: m, add: e.shiftKey, sx: e.clientX, sy: e.clientY };
            boxRef.current = { x0: m[0], y0: m[1], x1: m[0], y1: m[1], cross: false };
          }
          e.currentTarget.setPointerCapture?.(e.pointerId);
          onChange();
        }}
        onPointerCancel={(e) => {
          endGesture(e, true);
        }}
        onPointerUp={(e) => {
          if (endGesture(e, false)) return;
          // press on a part in the list, keep the button down, release over the sheet = drop it here
          const s = selRef.current;
          if (!dragRef.current || !s || !s.fresh || s.idx !== index || s.bad) return;
          dragRef.current = false;
          selRef.current = null;
          onChange();
        }}
        onDoubleClick={(e) => {
          if (measureOn) return;
          const cv = ref.current;
          const c = cv?.getContext("2d");
          if (!cv || !c) return;
          const m = mm(e);
          c.setTransform(k, 0, 0, -k, 0, cv.height);
          for (let j = sheet.items.length - 1; j >= 0; j--) {
            const it = sheet.items[j];
            if (c.isPointInPath(path(it.g, it.rot, it.x, it.y), m[0] * k, cv.height - m[1] * k, "evenodd")) {
              const ms = multiRef.current;
              if (ms && ms.sh === sheet && ms.items.length > 1 && ms.items.includes(it)) {
                // double-click on a selected part with several selected: pick up ALL of them together
                gesture.current = null;
                ms.carry = true;
                ms.home = { sh: ms.sh, pos: ms.items.map((q) => [q.x, q.y] as Pt), rot: ms.items.map((q) => q.rot) };
                startGroupDrag(ms, S, m);
                onChange();
                return;
              }
              multiRef.current = null; // one part in hand replaces any box selection
              selRef.current = startPick(sheet, index, it, m);
              onChange();
              return;
            }
          }
        }}
        onPointerEnter={() => { overRef.current = true; }}
        onPointerLeave={() => { overRef.current = false; setHover(null); }}
        onPointerMove={(e) => {
          if (measureOn) {
            const cur = measureRef.current;
            if (cur && !cur.done) {
              measureRef.current = { a: cur.a, b: snapPt(mm(e)), done: false };
              paint();
            }
            return;
          }
          if (!gesture.current && !selRef.current && !multiRef.current?.carry) {
            const t = performance.now();
            if (t - lastHover.current > 40) {
              lastHover.current = t;
              const it = partAt(mm(e));
              if (!it) setHover(null);
              else {
                const b = bbox(sides(it).o);
                const f = lotOf ? lotOf(it.g) : { material: it.g.material || "", th: it.g.th || 0 };
                const next = { sn: snText(it.g), name: it.g.name, mat: f.material || "", th: f.th || 0, w: b[2] - b[0], h: b[3] - b[1], rot: it.rot, area: it.g.area };
                setHover((p) => (p && p.sn === next.sn && p.mat === next.mat && p.th === next.th && Math.abs(p.w - next.w) < 1e-6 && Math.abs(p.h - next.h) < 1e-6 && p.rot === next.rot ? p : next));
              }
            }
          } else setHover(null);
          const gs = gesture.current;
          if (gs) {
            const m = mm(e);
            if (gs.kind === "box") {
              boxRef.current = { x0: gs.start[0], y0: gs.start[1], x1: m[0], y1: m[1], cross: m[0] < gs.start[0] };
              paint(); // rubber band only: no need to re-render the page
            } else {
              const ms = multiRef.current;
              if (ms?.drag) {
                moveGroup(ms, S, m[0] - ms.drag.pm[0], m[1] - ms.drag.pm[1]);
                if (!raf.current) {
                  raf.current = requestAnimationFrame(() => {
                    raf.current = 0;
                    onChange();
                  });
                }
              }
            }
            return;
          }
          const cm = multiRef.current;
          if (cm?.carry && cm.drag && cm.sh !== sheet) {
            // pointer is over another sheet: the whole group jumps there if it fits (same thickness/material)
            if (transferGroup(cm, S, sheet, index, mm(e))) onChange();
            return;
          }
          if (cm?.carry && cm.drag && cm.sh === sheet) {
            const m = mm(e);
            moveGroup(cm, S, m[0] - cm.drag.pm[0], m[1] - cm.drag.pm[1]);
            if (!raf.current) {
              raf.current = requestAnimationFrame(() => {
                raf.current = 0;
                onChange();
              });
            }
            return;
          }
          const s = selRef.current;
          if (!s) return;
          const m = mm(e);
          if (s.idx !== index && !transfer(s, S, sheet, index, m)) return;
          s.pm = m;
          moveTo(s, S, m[0] - s.off[0], m[1] - s.off[1]);
          // redraw at most once per frame so dragging stays smooth
          if (!raf.current) {
            raf.current = requestAnimationFrame(() => {
              raf.current = 0;
              onChange();
            });
          }
        }}
        onClick={(e) => {
          const cm = multiRef.current;
          if (cm?.carry && cm.sh === sheet) {
            // click = drop the carried group where it is; refused while it is red (rotated into no room)
            if (cm.drag?.bad) return;
            cm.carry = false;
            cm.drag = undefined;
            cm.home = undefined;
            onChange();
            return;
          }
          const s = selRef.current;
          if (!s) return;
          if (s.bad) return; // red = overlapping: move to a free spot (or Esc) first
          // a part still floating outside every sheet drops in only if there is room at the click
          if (inGhost(s) && !transfer(s, S, sheet, index, mm(e))) return;
          if (s.idx === index) {
            const m = mm(e);
            moveTo(s, S, m[0] - s.off[0], m[1] - s.off[1]);
          }
          selRef.current = null;
          onChange();
        }}
      />
    </div>
    <div className="sticky bottom-0 z-10 flex h-5 items-center gap-3 bg-card/90 px-1 text-[11px] tabular-nums text-muted-foreground">
      {measureOn ? (
        <span>Measure (M to exit): click a start point, then an end point. Esc clears.</span>
      ) : hover ? (
        <>
          <span className="font-semibold text-foreground">#{hover.sn}</span>
          <span className="truncate">{hover.name}</span>
          <SheetLotBadge material={hover.mat} th={hover.th} />
          <span>{hover.w.toFixed(1)} × {hover.h.toFixed(1)} mm</span>
          {hover.rot % 360 !== 0 && <span>rot {Math.round(hover.rot * 10) / 10}°</span>}
          <span>area {Math.round(hover.area).toLocaleString()} mm²</span>
        </>
      ) : (
        <span className="opacity-60">Hover a part to see its size · Alt+scroll zoom · M measure</span>
      )}
    </div>
    </div>
  );
}
