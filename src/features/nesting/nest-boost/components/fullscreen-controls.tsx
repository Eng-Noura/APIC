"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Full screen: type a sheet number and press Enter to jump straight to that sheet (no need to step with the arrows). */
export function SheetJump({ index, count, onGo }: { index: number; count: number; onGo: (i: number) => void }) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const commit = () => {
    const raw = draft;
    setDraft(null);
    if (raw === null || raw.trim() === "") return;
    const v = Math.round(Number(raw));
    if (!Number.isFinite(v) || v < 1 || v > count) {
      toast.warning(`There is no sheet ${raw} — this nest has sheets 1 to ${count}`);
      return;
    }
    if (v - 1 !== index) onGo(v - 1);
  };
  return (
    <span className="inline-flex items-center gap-1" title="Type a sheet number and press Enter (← / → also switch sheets)">
      Go to sheet
      <Input
        type="number" min={1} max={count} inputMode="numeric" className="h-7 w-16 px-1.5 text-center tabular-nums"
        value={draft ?? String(index + 1)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation(); // typing must not reach the sheet shortcuts
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          else if (e.key === "Escape") {
            setDraft(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      <span className="tabular-nums">/ {count}</span>
    </span>
  );
}

/** Full screen: add a new empty sheet of any material and thickness (suggestions come from the parts and sheets you have). */
export function FsAddSheet({
  materials, thicknesses, defaults, disabled, onAdd,
}: {
  materials: string[];
  thicknesses: number[];
  defaults: { material: string; th: number };
  disabled?: boolean;
  onAdd: (th: number, material: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [mat, setMat] = React.useState("");
  const [th, setTh] = React.useState("");
  const uid = React.useId();
  const start = () => {
    setMat(defaults.material);
    setTh(defaults.th ? String(defaults.th) : "");
    setOpen(true);
  };
  const submit = () => {
    const t = th.trim() === "" ? 0 : Number(th.replace(",", "."));
    if (!Number.isFinite(t) || t < 0) {
      toast.warning("Thickness must be a number in mm");
      return;
    }
    const typed = mat.trim();
    // same material in another letter case is the same material (parts and sheets are matched by exact text)
    const material = materials.find((m) => m.toLowerCase() === typed.toLowerCase()) ?? typed;
    onAdd(t, material);
    setOpen(false);
  };
  if (!open)
    return (
      <Button variant="outline" size="sm" className="h-7" disabled={disabled} onClick={start} title="Add an empty sheet of a chosen material and thickness">
        <Plus /> Add sheet
      </Button>
    );
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Enter") submit();
    else if (e.key === "Escape") setOpen(false);
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-1.5 py-0.5">
      <span className="font-semibold text-foreground">New sheet</span>
      <Input
        autoFocus list={`${uid}-mat`} placeholder="Material (e.g. S235)" className="h-7 w-36" value={mat}
        onChange={(e) => setMat(e.target.value)} onKeyDown={onKey}
      />
      <datalist id={`${uid}-mat`}>{materials.filter(Boolean).map((m) => <option key={m} value={m} />)}</datalist>
      <Input
        type="number" min={0} step="any" inputMode="decimal" list={`${uid}-th`} placeholder="mm" className="h-7 w-20" value={th}
        onChange={(e) => setTh(e.target.value)} onKeyDown={onKey}
      />
      <datalist id={`${uid}-th`}>{thicknesses.filter((t) => t > 0).map((t) => <option key={t} value={t} />)}</datalist>
      <Button size="sm" className="h-7" onClick={submit}><Plus /> Add</Button>
      <Button variant="ghost" size="sm" className="h-7" onClick={() => setOpen(false)}>Cancel</Button>
    </span>
  );
}
