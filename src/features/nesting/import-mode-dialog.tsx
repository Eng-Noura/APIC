"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type ImportMode = "replace" | "add";

/**
 * "Replace what is there, or add to it?" — asked before an import when there is already something in the list.
 * `ask(existing, noun)` resolves to the choice, or null when the person cancels. With nothing there yet it
 * answers "add" at once, without showing the dialog.
 */
export function useImportMode() {
  const resolver = React.useRef<((m: ImportMode | null) => void) | null>(null);
  const [state, setState] = React.useState<{ existing: number; noun: string } | null>(null);

  const ask = React.useCallback((existing: number, noun = "part row(s)") => {
    if (existing <= 0) return Promise.resolve<ImportMode | null>("add");
    resolver.current?.(null); // a dialog still open from an earlier import counts as cancelled
    return new Promise<ImportMode | null>((resolve) => {
      resolver.current = resolve;
      setState({ existing, noun });
    });
  }, []);

  const answer = (m: ImportMode | null) => {
    resolver.current?.(m);
    resolver.current = null;
    setState(null);
  };

  const dialog = (
    <Dialog open={state !== null} onOpenChange={(o) => { if (!o) answer(null); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Import into a list that already has data</DialogTitle>
          <DialogDescription>
            There {state?.existing === 1 ? "is" : "are"} already {state?.existing} {state?.noun} here. Replace them with the imported ones, or add the imported ones to them?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => answer(null)}>Cancel</Button>
          <Button variant="destructive" onClick={() => answer("replace")}>Replace existing</Button>
          <Button onClick={() => answer("add")}>Add to existing</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { ask, dialog };
}
