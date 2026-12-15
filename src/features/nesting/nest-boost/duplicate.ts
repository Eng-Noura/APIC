import type { Group } from "./engine";

/**
 * A copy of a part for "Duplicate": from then on it is a part of its own, so changing one never changes the other.
 * - no `partId`: the copy is not linked to the original's Part List part (the link keeps name / thickness / material / qty "one thing", so edits would cross over);
 * - its own name (" (copy)", " (copy 2)" ...), unique among `names`, because Part List parts are told apart by name;
 * - its own outline arrays: sizes / shapes are never shared by reference with the original.
 */
export function copyGroup(src: Group, id: number, sn: number, names: Iterable<string>): Group {
  const taken = new Set([...names].map((n) => n.trim().toLowerCase()));
  const base = src.name.replace(/\s*\(copy(?: \d+)?\)\s*$/i, "");
  let name = `${base} (copy)`;
  for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${base} (copy ${k})`;
  const copy: Group = {
    ...src,
    id,
    sn,
    name,
    outer: src.outer.map((p) => [p[0], p[1]] as typeof p),
    holes: src.holes.map((h) => h.map((p) => [p[0], p[1]] as typeof p)),
    ...(src.extra ? { extra: src.extra.map((h) => h.map((p) => [p[0], p[1]] as typeof p)) } : {}),
    ...(src.shape ? { shape: { ...src.shape } } : {}),
  };
  delete copy.partId;
  delete copy.seg;
  return copy;
}
