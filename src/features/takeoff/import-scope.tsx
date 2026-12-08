"use client";

import * as React from "react";

/** The three kinds of part the Part List holds, one table each: plates (2D Nesting), sections & pipes (1D Nesting), accessories. */
export type PartKind = "2D" | "1D" | "ACC";
/** What a sheet import takes in: everything, only the 1D parts, only the accessories, or both of those two. */
export type ImportScope = "all" | "1d" | "acc" | "1d+acc";

export const SCOPE_KINDS: Record<ImportScope, PartKind[]> = {
  all: ["2D", "1D", "ACC"],
  "1d": ["1D"],
  acc: ["ACC"],
  "1d+acc": ["1D", "ACC"],
};

export const inScope = (scope: ImportScope, kind: PartKind) => SCOPE_KINDS[scope].includes(kind);

/** Kind of a part by its type (a CSV row is never a plate). */
export const kindOfPartType = (partType: string): PartKind =>
  partType === "ACCESSORY" ? "ACC" : partType === "PLATE" || partType === "CONE" ? "2D" : "1D";

/** Where the new parts go: one drawing per kind, found (or made) when the import starts; item numbers continue in each. */
export interface ImportPlan {
  target: (kind: PartKind) => { drawingId: string; nextItemNo: () => number };
}
export type PrepareImport = (scope: ImportScope) => Promise<ImportPlan | null>;

const LABEL: Record<ImportScope, string> = {
  all: "All parts (2D + 1D + accessories)",
  "1d": "1D only (sections & pipes)",
  acc: "Accessories only",
  "1d+acc": "1D + accessories",
};

/** "What do you want to import from this sheet?" — pills, the chosen one filled. `allowAll` is off for CSV (it has no plates). */
export function ImportScopeSelect({
  value, onChange, allowAll, disabled,
}: { value: ImportScope; onChange: (s: ImportScope) => void; allowAll: boolean; disabled?: boolean }) {
  const options: ImportScope[] = allowAll ? ["all", "1d+acc", "1d", "acc"] : ["1d+acc", "1d", "acc"];
  return (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="What to import">
      <span className="text-xs font-medium text-muted-foreground">Import</span>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          disabled={disabled}
          onClick={() => onChange(o)}
          className={`rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-50 ${value === o ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}
        >
          {o === "1d+acc" && !allowAll ? "1D + accessories (everything in the file)" : LABEL[o]}
        </button>
      ))}
    </div>
  );
}
