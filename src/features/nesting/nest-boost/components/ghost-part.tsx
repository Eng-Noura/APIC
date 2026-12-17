"use client";

import * as React from "react";
import {
partColor,
path,rotBox,type Sel
} from "../engine";

/** Small picture of the part that follows the cursor while it is held but not over a sheet yet. */
export function GhostPart({ selRef, version, init }: { selRef: React.MutableRefObject<Sel | null>; version: number; init: { x: number; y: number } }) {
  const box = React.useRef<HTMLDivElement>(null);
  const cv = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const put = (x: number, y: number) => {
      el.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
    };
    put(init.x, init.y);
    const mv = (e: PointerEvent) => put(e.clientX, e.clientY);
    window.addEventListener("pointermove", mv);
    return () => window.removeEventListener("pointermove", mv);
  }, [init]);
  React.useEffect(() => {
    const c = cv.current?.getContext("2d");
    const it = selRef.current?.it;
    if (!cv.current || !c || !it) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, 96, 72);
    const rb = rotBox(it.g, it.rot);
    const k = Math.min(90 / rb.w, 66 / rb.h);
    c.setTransform(k, 0, 0, -k, 3, 69);
    c.globalAlpha = 0.85;
    c.fillStyle = partColor(it.g);
    c.fill(path(it.g, it.rot, 0, 0), "evenodd");
  }, [selRef, version]);
  return (
    <div ref={box} className="pointer-events-none fixed left-0 top-0 z-50 rounded border border-primary/50 bg-card/80 shadow-lg">
      <canvas ref={cv} width={96} height={72} />
    </div>
  );
}
