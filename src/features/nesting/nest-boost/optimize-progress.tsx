"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Pop-up in the middle of the page while a nest is being optimised: spinner, percentage, what is happening, and Stop.
 * `fraction` is 0..1 and only ever goes up (it never jumps back when a new lot starts). The page behind cannot be used
 * until the run is over, so nothing can be changed under the optimiser's hands.
 */
export function OptimizeProgress({ open, fraction, status, onStop, title = "Optimizing the nest…" }: { open: boolean; fraction: number; status: string; onStop: () => void; title?: string }) {
  const [shown, setShown] = React.useState(0);
  const [stopping, setStopping] = React.useState(false);

  React.useEffect(() => {
    if (!open) { setShown(0); setStopping(false); return; }
    setShown((p) => Math.max(p, Math.min(1, fraction)));
  }, [open, fraction]);

  if (!open || typeof document === "undefined") return null;
  const pct = Math.min(99, Math.floor(shown * 100)); // 100% is the moment the pop-up closes
  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={title.replace(/…$/, "")}>
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center shadow-2xl">
        <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
        <div>
          <p className="text-lg font-semibold">{stopping ? "Stopping…" : title}</p>
          <p className="mt-1 text-4xl font-bold tabular-nums text-primary">{pct}%</p>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
        <p className="min-h-[2.5rem] break-words text-xs text-muted-foreground">
          {stopping ? "Finishing the part being placed and keeping the best result found so far." : status || "Preparing…"}
        </p>
        <Button variant="secondary" autoFocus disabled={stopping} onClick={() => { setStopping(true); onStop(); }}>
          Stop and keep the best result so far
        </Button>
      </div>
    </div>,
    document.body,
  );
}
