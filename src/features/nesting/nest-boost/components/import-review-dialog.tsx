"use client";

import { Plus, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { snText } from "../engine";
import { ImportPreviewRow, ImportEdit } from "../import-types";
import { PartThumb } from "./part-thumbs";

import type { NestImportState } from "../hooks/use-nest-import";

/** "Review before adding": every part found in the chosen DXF files, editable before it is added. */
export function ImportReviewDialog({ fileImport }: { fileImport: NestImportState }) {
  const { pendingImport, setPendingImport, importEdits, setImportEdits, importBulk, setImportBulk, confirmImport } = fileImport;
  return (
    <Dialog open={!!pendingImport} onOpenChange={(o) => !o && setPendingImport(null)}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-4xl p-4 sm:p-6">
        {pendingImport && (() => {
          const pi = pendingImport;
          const newRows = pi.rows.filter((x) => x.status === "new").length;
          const mergedRows = pi.rows.length - newRows;
          const pieces = pi.rows.reduce((n, x) => n + x.add, 0);
          const bad = pi.files.filter((x) => x.r.unclosed.length);
          const badCount = bad.reduce((n, x) => n + x.r.unclosed.length, 0);
          const empty = pi.files.filter((x) => !x.r.loops.length && !x.r.unclosed.length);
          const isNew = (x: ImportPreviewRow) => x.status === "new";
          const editOf = (x: ImportPreviewRow): ImportEdit => importEdits[x.g.id] ?? { th: "", material: "", qty: "" };
          const setEdit = (x: ImportPreviewRow, patch: Partial<ImportEdit>) =>
            setImportEdits((cur) => ({ ...cur, [x.g.id]: { ...(cur[x.g.id] ?? { th: "", material: "", qty: "" }), ...patch } }));
          const effTh = (x: ImportPreviewRow) => (isNew(x) && editOf(x).th.trim() !== "" ? Number(editOf(x).th.replace(",", ".")) || 0 : x.g.th);
          const noTh = pi.rows.filter((x) => !effTh(x)).length;
          const newOnly = pi.rows.filter(isNew);
          const applyBulk = () =>
            setImportEdits((cur) => {
              const next = { ...cur };
              for (const x of newOnly) {
                const e = next[x.g.id] ?? { th: "", material: "", qty: "" };
                next[x.g.id] = {
                  th: importBulk.th.trim() !== "" ? importBulk.th : e.th,
                  material: importBulk.material.trim() !== "" ? importBulk.material : e.material,
                  qty: importBulk.qty.trim() !== "" ? importBulk.qty : e.qty,
                };
              }
              return next;
            });
          return (
            <>
              <DialogHeader>
                <DialogTitle>Review before adding</DialogTitle>
                <DialogDescription>
                  {pi.files.length} file(s) · {newRows} new part(s)
                  {mergedRows > 0 && <> · {mergedRows} added to an existing row</>} · {pieces} piece(s) in total. Nothing is added until you press “Add”.
                </DialogDescription>
              </DialogHeader>

              {(badCount > 0 || empty.length > 0 || noTh > 0) && (
                <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
                  {bad.map((x) => (
                    <p key={x.f.name} className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span><b>{x.f.name}</b>: {x.r.unclosed.length} contour(s) will NOT be imported — the outline has a gap (close it in AutoCAD with JOIN / PEDIT and import again).</span>
                    </p>
                  ))}
                  {empty.map((x) => (
                    <p key={x.f.name} className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span><b>{x.f.name}</b>: no usable contour found in this file.</span>
                    </p>
                  ))}
                  {noTh > 0 && (
                    <p className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{noTh} part(s) have no thickness yet — type it in the “Thick” column below (or in the list after adding).</span>
                    </p>
                  )}
                </div>
              )}

              {newOnly.length > 0 && (
                <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-muted/30 p-2 text-xs">
                  <span className="basis-full text-muted-foreground">Set for all {newOnly.length} new part(s) at once (leave a box empty to keep what was read from the file):</span>
                  <label className="space-y-1">Thickness (mm)
                    <Input type="number" min={0} step="any" className="h-8 w-24" placeholder="e.g. 8" value={importBulk.th} onChange={(e) => setImportBulk({ ...importBulk, th: e.target.value })} />
                  </label>
                  <label className="space-y-1">Material
                    <Input type="text" className="h-8 w-28" placeholder="e.g. S235" value={importBulk.material} onChange={(e) => setImportBulk({ ...importBulk, material: e.target.value })} />
                  </label>
                  <label className="space-y-1">Quantity
                    <Input type="number" min={1} step={1} className="h-8 w-20" placeholder="e.g. 4" value={importBulk.qty} onChange={(e) => setImportBulk({ ...importBulk, qty: e.target.value })} />
                  </label>
                  <Button type="button" size="sm" variant="secondary" disabled={!importBulk.th.trim() && !importBulk.material.trim() && !importBulk.qty.trim()} onClick={applyBulk}>Apply to all</Button>
                </div>
              )}

              {pi.rows.length > 0 ? (
                <div className="max-h-[50vh] overflow-auto rounded-lg border border-border">
                  <table className="w-full border-collapse text-xs">
                    <thead className="sticky top-0 bg-card text-left text-muted-foreground shadow-[0_1px_0_0_var(--border,#e5e7eb)]">
                      <tr>
                        <th className="p-2">#</th>
                        <th className="p-2" />
                        <th className="p-2">File</th>
                        <th className="p-2">Size (mm)</th>
                        <th className="hidden p-2 sm:table-cell">Area</th>
                        <th className="hidden p-2 sm:table-cell">Holes</th>
                        <th className="p-2">Thick (mm)</th>
                        <th className="p-2">Material</th>
                        <th className="p-2">Qty</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pi.rows.map((x, i) => (
                        <tr key={i} className="border-t border-border">
                          <td className="p-2 text-muted-foreground">{i + 1}</td>
                          <td className="p-1"><PartThumb g={x.g} /></td>
                          <td className="max-w-32 break-all p-2 sm:max-w-none">{x.file}</td>
                          <td className="p-2 whitespace-nowrap">{x.g.w.toFixed(1)} × {x.g.h.toFixed(1)}</td>
                          <td className="hidden p-2 sm:table-cell">{Math.round(x.g.area)}</td>
                          <td className="hidden p-2 sm:table-cell">{x.g.holes.length}</td>
                          {isNew(x) ? (
                            <>
                              <td className="p-1">
                                <Input type="number" min={0} step="any" className={`h-8 w-20 ${effTh(x) ? "" : "border-amber-400"}`} placeholder="?" value={editOf(x).th !== "" ? editOf(x).th : x.g.th || ""} onChange={(e) => setEdit(x, { th: e.target.value })} />
                              </td>
                              <td className="p-1">
                                <Input type="text" className="h-8 w-24" placeholder="any" value={editOf(x).material} onChange={(e) => setEdit(x, { material: e.target.value })} />
                              </td>
                              <td className="p-1">
                                <Input type="number" min={1} step={1} className="h-8 w-16 tabular-nums" value={editOf(x).qty !== "" ? editOf(x).qty : x.add} onChange={(e) => setEdit(x, { qty: e.target.value })} />
                              </td>
                            </>
                          ) : (
                            <>
                              <td className={`p-2 ${x.g.th ? "" : "font-semibold text-amber-600"}`}>{x.g.th || "?"}</td>
                              <td className="p-2">{x.g.material || "—"}</td>
                              <td className="p-2 font-semibold tabular-nums">+{x.add}</td>
                            </>
                          )}
                          <td className="p-2 whitespace-nowrap">
                            {x.status === "new" ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">New part</span>
                            ) : (
                              <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800" title="Same shape, thickness and material already in the list: its quantity goes up">
                                Adds to #{snText(x.g)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Nothing to add from these files.</p>
              )}

              <DialogFooter>
                <Button variant="secondary" onClick={() => setPendingImport(null)}>Cancel</Button>
                <Button disabled={!pi.rows.length} onClick={() => void confirmImport()}>
                  <Plus /> Add {pieces > 0 ? `${pi.rows.length} part(s)` : ""}
                </Button>
              </DialogFooter>
            </>
          );
        })()}
      </DialogContent>
    </Dialog>
  );
}
