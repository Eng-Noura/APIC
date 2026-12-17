"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Sheet cut-size field: you can type a whole number freely; it is applied (and clamped to what the parts need /
 * the stock sheet size) only on Enter or when the field loses focus. Esc cancels.
 */
export function CutSizeInput({ value, max, onCommit }: { value: number; max: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const commit = () => {
    const v = Number(draft);
    setDraft(null);
    if (draft !== null && Number.isFinite(v) && v > 0 && Math.round(v) !== value) onCommit(v);
  };
  return (
    <Input
      type="number"
      min={1}
      max={max}
      className="h-7 w-20"
      title={`Smaller than the stock sheet (max ${max}) and not smaller than the parts need. Press Enter to apply.`}
      value={draft ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        else if (e.key === "Escape") {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/**
 * Length / width field of a part: type freely, the new size is applied on Enter or when the field loses focus
 * (so half-typed numbers never rescale the part). Esc cancels.
 */
export function DimInput({ value, onCommit, label, className = "" }: { value: number; onCommit: (v: number) => void; label: string; className?: string }) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = String(Math.round(value * 100) / 100);
  const commit = () => {
    const v = Number(draft);
    const d = draft;
    setDraft(null);
    if (d !== null && d.trim() !== "" && Number.isFinite(v) && v > 0 && Math.abs(v - value) >= 0.005) onCommit(v);
  };
  return (
    <Input
      type="number"
      min={0}
      step="any"
      aria-label={label}
      title={`${label} (mm) — press Enter to apply`}
      className={`h-8 w-full min-w-16 md:w-24 ${className}`}
      value={draft ?? shown}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        else if (e.key === "Escape") {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/** Edge margin + part spacing fields of the manual nesting bar. Applied with Enter, on leaving the field, or with the button. */
export function GapInputs({ mg, gp, disabled, onApply }: { mg: string; gp: string; disabled?: boolean; onApply: (mg: string, gp: string) => void }) {
  const [m, setM] = React.useState(mg);
  const [g, setG] = React.useState(gp);
  React.useEffect(() => setM(mg), [mg]);
  React.useEffect(() => setG(gp), [gp]);
  const dirty = m !== mg || g !== gp;
  const key = (e: React.KeyboardEvent) => { if (e.key === "Enter") onApply(m, g); };
  return (
    <span className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-0.5" title="Gaps used by manual nesting: parts can't be placed closer than these">
      <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
        Edge margin
        <Input type="number" min={0} disabled={disabled} className="h-7 w-16 px-1.5 text-xs" value={m} onChange={(e) => setM(e.target.value)} onKeyDown={key} />
      </label>
      <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
        Gap
        <Input type="number" min={0} disabled={disabled} className="h-7 w-16 px-1.5 text-xs" value={g} onChange={(e) => setG(e.target.value)} onKeyDown={key} />
      </label>
      <span className="text-[11px] text-muted-foreground">mm</span>
      {dirty && (
        <Button size="sm" className="h-7" disabled={disabled} onClick={() => onApply(m, g)}>Apply</Button>
      )}
    </span>
  );
}
