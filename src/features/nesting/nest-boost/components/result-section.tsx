"use client";

import * as React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

/** A titled block of the results with a header that collapses / expands it (open by default). */
export function ResultSection({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true);
  return (
    <section className="mt-4 overflow-hidden rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-muted/40 px-3 py-2 text-left text-sm font-semibold hover:bg-muted/60"
      >
        {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
        {title}
        {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
        <span className="ml-auto text-[11px] font-normal text-muted-foreground">{open ? "Collapse" : "Expand"}</span>
      </button>
      {open && <div className="p-3">{children}</div>}
    </section>
  );
}
