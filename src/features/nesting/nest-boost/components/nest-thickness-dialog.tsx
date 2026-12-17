"use client";

import { Plus, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "./field";

import type { NestImportState } from "../hooks/use-nest-import";

/** Asks thickness and material for a nest DXF before it is imported. */
export function NestThicknessDialog({ fileImport }: { fileImport: NestImportState }) {
  const { pendingNest, setPendingNest, confirmNestImport } = fileImport;
  return (
    <Dialog open={!!pendingNest} onOpenChange={(o) => !o && setPendingNest(null)}>
      <DialogContent className="max-w-md">
        {pendingNest && (() => {
          const pn = pendingNest;
          const nParts = pn.nest.sheets.reduce((n, sh) => n + sh.parts.length, 0);
          const thNum = Number(pn.th.replace(",", ".")) || 0;
          return (
            <>
              <DialogHeader>
                <DialogTitle>Import nest — thickness &amp; material</DialogTitle>
                <DialogDescription>
                  {pn.f.name}: {pn.nest.sheets.length} sheet(s) with {nParts} part(s). Quantities come from how many times each part is placed on the sheets.
                  Every part and sheet of this file gets the thickness and material below.
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Thickness (mm)">
                  <Input type="number" min={0} step="any" autoFocus placeholder="e.g. 8" value={pn.th} onChange={(e) => setPendingNest({ ...pn, th: e.target.value })} />
                </Field>
                <Field label="Material">
                  <Input type="text" placeholder="e.g. S235" value={pn.material} onChange={(e) => setPendingNest({ ...pn, material: e.target.value })} />
                </Field>
              </div>
              {!thNum && (
                <p className="flex items-start gap-1.5 text-xs text-amber-700">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>No thickness found in the file (no “thk: n” note or “8mm” in its name). You can leave it empty and set it in the parts list later.</span>
                </p>
              )}
              <DialogFooter>
                <Button variant="secondary" onClick={() => setPendingNest(null)}>Cancel</Button>
                <Button onClick={() => void confirmNestImport()}><Plus /> Import nest</Button>
              </DialogFooter>
            </>
          );
        })()}
      </DialogContent>
    </Dialog>
  );
}
