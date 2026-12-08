"use client";

import * as React from "react";
import { buildSectionLibrary, findSection, type SectionDef } from "@/server/calc/steel-sections";

type Custom = { id: string; name: string; weightPerMeter: number; paintAreaPerMeter: number | null };

// one fetch per page load, shared by every form / dialog that needs the library
let cache: Custom[] | null = null;
let inflight: Promise<Custom[]> | null = null;
const listeners = new Set<() => void>();
const publish = (c: Custom[]) => { cache = c; listeners.forEach((l) => l()); };

async function load(): Promise<Custom[]> {
  if (!inflight) {
    inflight = fetch("/api/steel-sections")
      .then((r) => (r.ok ? (r.json() as Promise<Custom[]>) : []))
      .catch(() => [] as Custom[])
      .then((c) => { publish(c); return c; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

/** The section library (standard tables + the company's own sections), and a way to add one. */
export function useSteelSections() {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    listeners.add(bump);
    if (cache === null) void load();
    return () => { listeners.delete(bump); };
  }, []);

  const custom = cache;
  const library = React.useMemo<SectionDef[]>(
    () => buildSectionLibrary((custom ?? []).map((c) => ({ id: c.id, name: c.name, weightPerMeter: c.weightPerMeter, paintAreaPerMeter: c.paintAreaPerMeter, family: "Custom" }))),
    [custom],
  );

  return {
    library,
    loading: custom === null,
    find: (name: string) => findSection(library, name),
    /** Saves a section (a name that exists is updated). Returns an error text, or null when it worked. */
    async save(name: string, weightPerMeter: number, paintAreaPerMeter: number | null): Promise<string | null> {
      const res = await fetch("/api/steel-sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), weightPerMeter, paintAreaPerMeter }),
      }).catch(() => null);
      if (!res?.ok) {
        const j = (await res?.json().catch(() => null)) as { error?: string } | null;
        return typeof j?.error === "string" ? j.error : "Could not save the section";
      }
      await load();
      return null;
    },
    async remove(id: string): Promise<boolean> {
      const res = await fetch(`/api/steel-sections?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
      if (!res?.ok) return false;
      await load();
      return true;
    },
  };
}
