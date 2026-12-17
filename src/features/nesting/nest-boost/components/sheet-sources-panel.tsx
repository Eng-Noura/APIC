"use client";

import * as React from "react";
import { Boxes, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { type LotCfg, type NestCfg } from "../saved-nests";
import {
type SheetSource2D
} from "../engine";
import { sameTxt } from "../nest-helpers";
import { selectCls } from "./field";

export function LotSizes({
  title, rows, onAdd, onUpdate, onRemove, hint, own, onOwn, defaults,
}: {
  title: string;
  rows: SheetSource2D[];
  /** Adds one size; returns an error text or null. */
  onAdd: (W: number, H: number, qty: string) => string | null;
  onUpdate: (id: number, patch: Partial<SheetSource2D>) => void;
  onRemove: (id: number) => void;
  hint?: string;
  /** This thickness's own settings (hidden until opened); leave out where they do not apply. */
  own?: LotCfg;
  onOwn?: (patch: LotCfg) => void;
  /** The nest's settings, shown as the placeholder of an empty field. */
  defaults?: { mg: string; gp: string; ro: string; tm: string };
}) {
  const [len, setLen] = React.useState("");
  const [wid, setWid] = React.useState("");
  const [qty, setQty] = React.useState("");
  const [err, setErr] = React.useState("");
  const submit = () => {
    if (!len.trim() && !wid.trim()) return;
    const e = onAdd(Number(len), Number(wid), qty);
    setErr(e ?? "");
    if (!e) {
      setLen("");
      setWid("");
    }
  };
  const hasOwn = !!own && Object.values(own).some((v) => v !== undefined && v !== "");
  return (
    <div className="space-y-1.5 rounded-md border border-border p-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium">{title}</div>
        {rows.length === 0 && <span className="text-[11px] text-muted-foreground">{hint ?? "uses the default sheet"}</span>}
      </div>
      {rows.length > 0 && (
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="p-1 font-medium">Length</th>
              <th className="p-1 font-medium">Width</th>
              <th className="p-1 font-medium">Qty</th>
              <th className="p-1" />
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id} className="border-t border-border">
                <td className="p-1"><Input type="number" min={0} className="h-8 w-20" value={x.W > 0 ? x.W : ""} onChange={(e) => onUpdate(x.id, { W: Number(e.target.value) || 0 })} /></td>
                <td className="p-1"><Input type="number" min={0} className="h-8 w-20" value={x.H > 0 ? x.H : ""} onChange={(e) => onUpdate(x.id, { H: Number(e.target.value) || 0 })} /></td>
                <td className="p-1"><Input type="number" min={0} className="h-8 w-16" placeholder="∞" value={x.qty ?? ""} onChange={(e) => onUpdate(x.id, { qty: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                <td className="p-1 text-right">
                  <Button variant="ghost" size="sm" className="text-destructive" aria-label="Remove sheet size" onClick={() => onRemove(x.id)}>
                    <Trash2 />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <label className="space-y-1">Sheet length (mm)
          <Input type="number" min={0} className="h-8 w-24" placeholder="3000" value={len} onChange={(e) => setLen(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        </label>
        <label className="space-y-1">Sheet width (mm)
          <Input type="number" min={0} className="h-8 w-24" placeholder="1500" value={wid} onChange={(e) => setWid(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        </label>
        <label className="space-y-1">Qty each
          <Input type="number" min={1} className="h-8 w-16" placeholder="∞" value={qty} onChange={(e) => setQty(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        </label>
        <Button size="sm" onClick={submit}><Plus /> Add</Button>
      </div>
      {err && <p className="text-xs text-destructive">{err}</p>}
      {own && onOwn && defaults && (
        <details className="rounded-md bg-muted/30 px-2 py-1 text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            Settings for this thickness{hasOwn ? " — own values set" : " — same as the nest"}
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="space-y-1 text-muted-foreground">Edge margin (mm)
              <Input type="number" min={0} className="h-8" placeholder={defaults.mg} value={own.mg ?? ""} onChange={(e) => onOwn({ mg: e.target.value })} />
            </label>
            <label className="space-y-1 text-muted-foreground">Part spacing (mm)
              <Input type="number" min={0} className="h-8" placeholder={defaults.gp} value={own.gp ?? ""} onChange={(e) => onOwn({ gp: e.target.value })} />
            </label>
            <label className="space-y-1 text-muted-foreground">Rotation
              <select className={selectCls} value={own.ro ?? ""} onChange={(e) => onOwn({ ro: e.target.value })}>
                <option value="">Same as the nest</option>
                <option value="0">None</option>
                <option value="1">0° / 180°</option>
                <option value="2">90° steps</option>
                <option value="3">45° steps</option>
                <option value="4">15° steps (slower)</option>
              </select>
            </label>
            <label className="space-y-1 text-muted-foreground">Optimize time (s)
              <Input type="number" min={1} className="h-8" placeholder={`auto (${defaults.tm} s shared)`} value={own.tm ?? ""} onChange={(e) => onOwn({ tm: e.target.value })} />
            </label>
            {hasOwn && (
              <button type="button" className="col-span-2 text-left text-[11px] text-muted-foreground underline" onClick={() => onOwn({ mg: "", gp: "", ro: "", tm: "" })}>
                Clear — use the nest settings
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * The sheet sizes, per thickness / material: every thickness of the parts list gets its own block with as many sizes as
 * you like (3000x1500, 2400x1200 …), each with an optional quantity (leftovers). Sizes with a quantity are used first,
 * then sizes with no quantity (as many as needed). A thickness with no size here uses the default sheet below.
 */
export function SheetSourcesPanel({
  cfg, setCfg, lots,
}: {
  cfg: NestCfg;
  setCfg: (c: NestCfg) => void;
  lots: { key: string; th: number; material: string }[];
}) {
  const sources = cfg.sources ?? [];
  const [form, setForm] = React.useState({ th: "", material: "" });
  const [msg, setMsg] = React.useState("");
  const [stockBusy, setStockBusy] = React.useState(false);
  const set = (next: SheetSource2D[]) => setCfg({ ...cfg, sources: next });
  const update = (id: number, patch: Partial<SheetSource2D>) => set(sources.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id: number) => set(sources.filter((y) => y.id !== id));

  /** Adds one sheet size for a thickness / material (a size already there only gains quantity). Returns an error text or null. */
  const addSize = (th: number, material: string, W: number, H: number, qtyText: string): string | null => {
    const qty = qtyText.trim() === "" ? null : Number(qtyText);
    if (!(W > 0) || !(H > 0)) return "Enter the sheet length and width (mm).";
    if (qty !== null && !(qty > 0)) return "Quantity must be 1 or more (leave empty for as many as needed).";
    let next = sources.slice();
    const id = Math.max(0, ...next.map((x) => x.id)) + 1;
    const same = next.findIndex((x) => x.th === th && sameTxt(x.material, material) && x.W === W && x.H === H);
    if (same >= 0) next[same] = { ...next[same], qty: next[same].qty === null || qty === null ? null : next[same].qty! + qty };
    else next = [...next, { id, th, material, W, H, qty }];
    set(next);
    return null;
  };
  const setOwn = (key: string, patch: LotCfg) => setCfg({ ...cfg, lots: { ...(cfg.lots ?? {}), [key]: { ...(cfg.lots?.[key] ?? {}), ...patch } } });
  const defaults = { mg: cfg.mg, gp: cfg.gp, ro: cfg.ro, tm: cfg.tm };

  const ths = [...new Set(lots.map((l) => l.th).filter((t) => t > 0))];
  const mats = [...new Set(lots.map((l) => l.material).filter(Boolean))];
  const inLot = (x: SheetSource2D, l: { th: number; material: string }) => x.th === l.th && sameTxt(x.material, l.material);
  const others = sources.filter((x) => !lots.some((l) => inLot(x, l)));

  /** The sheets and remnants of the company stock (thicknesses of this nest only) become sizes with their quantity. */
  const fromStock = async () => {
    setStockBusy(true);
    try {
      const res = await fetch("/api/stock");
      if (!res.ok) throw new Error(res.status === 403 ? "You do not have access to the stock." : "Could not load the stock.");
      const rows = (await res.json()) as { thicknessMm: number; material: string; widthMm: number; heightMm: number; qty: number }[];
      const wanted = rows.filter((r) => r.qty > 0 && (!ths.length || ths.includes(r.thicknessMm)));
      let next = sources.slice();
      let id = Math.max(0, ...next.map((x) => x.id));
      for (const r of wanted) {
        const same = next.findIndex((x) => x.th === r.thicknessMm && sameTxt(x.material, r.material) && x.W === r.widthMm && x.H === r.heightMm);
        if (same >= 0) next[same] = { ...next[same], qty: next[same].qty === null ? null : next[same].qty! + r.qty };
        else next = [...next, { id: ++id, th: r.thicknessMm, material: r.material, W: r.widthMm, H: r.heightMm, qty: r.qty }];
      }
      set(next);
      setMsg(wanted.length ? `Added ${wanted.length} size${wanted.length === 1 ? "" : "s"} from the stock. Quantities are not reserved: take them in Procurement › Stock once the nest is cut.` : "No sheets or remnants in stock for these thicknesses.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not load the stock.");
    } finally {
      setStockBusy(false);
    }
  };

  return (
    <div className="col-span-2 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium">Sheet sizes by thickness</div>
        <Button size="sm" variant="outline" onClick={() => void fromStock()} disabled={stockBusy} title="Use the sheets and remnants you hold in stock">
          {stockBusy ? <Loader2 className="animate-spin" /> : <Boxes />} Add from stock
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Each thickness can have its own sheet size, and more than one size. Sizes with a quantity (leftovers) are used first, then sizes with no
        quantity (as many as needed). A thickness with no size here uses the default sheet below.
      </p>
      {lots.length === 0 && <p className="text-[11px] text-muted-foreground">Import parts to see their thicknesses here, or add a thickness below.</p>}
      {lots.map((l) => (
        <LotSizes
          key={l.key}
          title={`${l.material ? `${l.material} • ` : ""}${l.th ? `${l.th} mm` : "thickness ?"}`}
          rows={sources.filter((x) => inLot(x, l))}
          onAdd={(W, H, q) => addSize(l.th, l.material, W, H, q)}
          onUpdate={update}
          onRemove={remove}
          own={cfg.lots?.[l.key] ?? {}}
          onOwn={(patch) => setOwn(l.key, patch)}
          defaults={defaults}
        />
      ))}
      {others.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-border p-2">
          <div className="text-xs font-medium">Other sizes (any thickness / not in the parts list)</div>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="p-1 font-medium">Thk (mm)</th>
                <th className="p-1 font-medium">Material</th>
                <th className="p-1 font-medium">Length</th>
                <th className="p-1 font-medium">Width</th>
                <th className="p-1 font-medium">Qty</th>
                <th className="p-1" />
              </tr>
            </thead>
            <tbody>
              {others.map((x) => (
                <tr key={x.id} className="border-t border-border">
                  <td className="p-1"><Input type="number" min={0} step="any" className="h-8 w-16" placeholder="any" value={x.th > 0 ? x.th : ""} onChange={(e) => update(x.id, { th: Number(e.target.value) || 0 })} /></td>
                  <td className="p-1"><Input type="text" className="h-8 w-20" placeholder="any" value={x.material} onChange={(e) => update(x.id, { material: e.target.value })} /></td>
                  <td className="p-1"><Input type="number" min={0} className="h-8 w-20" value={x.W > 0 ? x.W : ""} onChange={(e) => update(x.id, { W: Number(e.target.value) || 0 })} /></td>
                  <td className="p-1"><Input type="number" min={0} className="h-8 w-20" value={x.H > 0 ? x.H : ""} onChange={(e) => update(x.id, { H: Number(e.target.value) || 0 })} /></td>
                  <td className="p-1"><Input type="number" min={0} className="h-8 w-16" placeholder="∞" value={x.qty ?? ""} onChange={(e) => update(x.id, { qty: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                  <td className="p-1 text-right">
                    <Button variant="ghost" size="sm" className="text-destructive" aria-label="Remove sheet size" onClick={() => remove(x.id)}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="rounded-md border border-dashed border-border p-2 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Add a size for another thickness / material</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="space-y-1">Thickness
            <Input type="number" min={0} step="any" list="sheet-src-th" className="h-8 w-20" placeholder="any" value={form.th} onChange={(e) => setForm((f) => ({ ...f, th: e.target.value }))} />
          </label>
          <label className="space-y-1">Material
            <Input type="text" list="sheet-src-mat" className="h-8 w-24" placeholder="any" value={form.material} onChange={(e) => setForm((f) => ({ ...f, material: e.target.value }))} />
          </label>
        </div>
        <div className="mt-2">
          <LotSizes
            title={`${form.material.trim() ? `${form.material.trim()} • ` : ""}${Number(form.th) > 0 ? `${Number(form.th)} mm` : "any thickness"}`}
            rows={[]}
            hint="type the size below"
            onAdd={(W, H, q) => addSize(Number(form.th) || 0, form.material.trim(), W, H, q)}
            onUpdate={update}
            onRemove={remove}
          />
        </div>
      </details>
      <datalist id="sheet-src-th">{ths.map((t) => <option key={t} value={t} />)}</datalist>
      <datalist id="sheet-src-mat">{mats.map((m) => <option key={m} value={m} />)}</datalist>
      {msg && <p className="text-xs text-destructive">{msg}</p>}
      {sources.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Checkbox checked={cfg.fallback !== false} onCheckedChange={(v) => setCfg({ ...cfg, fallback: v === true })} />
          When these run out (or a part does not fit them), continue on the default sheet
        </label>
      )}
    </div>
  );
}
