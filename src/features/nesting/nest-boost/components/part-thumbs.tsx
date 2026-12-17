"use client";

import * as React from "react";
import {
partColor,
path,type Group
} from "../engine";

export function PartThumb({ g }: { g: Group }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext("2d");
    if (!cv || !c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, 60, 40);
    const k = Math.min(56 / g.w, 36 / g.h);
    c.setTransform(k, 0, 0, -k, 2, 38);
    c.fillStyle = partColor(g);
    c.fill(path(g, 0, 0, 0), "evenodd");
  }, [g]);
  return <canvas ref={ref} width={60} height={40} />;
}

/** Larger part picture for the TruTops-style strip (sharp on high-DPI screens). */
export function StripThumb({ g, w = 112, h = 76 }: { g: Group; w?: number; h?: number }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext("2d");
    if (!cv || !c) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    const pad = 4;
    const k = Math.min((w - pad * 2) / (g.w || 1), (h - pad * 2) / (g.h || 1)) * dpr;
    const ox = (cv.width - g.w * k) / 2;
    const oy = (cv.height + g.h * k) / 2;
    c.setTransform(k, 0, 0, -k, ox, oy);
    const P = path(g, 0, 0, 0);
    c.fillStyle = partColor(g);
    c.fill(P, "evenodd");
    c.lineWidth = 1.2 / k;
    c.strokeStyle = "rgba(0,0,0,0.55)";
    c.stroke(P);
  }, [g, w, h]);
  return <canvas ref={ref} style={{ width: w, height: h }} />;
}
