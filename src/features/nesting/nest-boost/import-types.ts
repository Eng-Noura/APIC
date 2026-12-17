import {
splitNestLoops,parseDXF,type Group
} from "./engine";

/** One line of the "what will be added" popup that opens after choosing DXF files. */
export type ImportPreviewRow = { g: Group; file: string; status: "new" | "merged"; add: number };

/** Thickness / material / quantity typed for one new row of the review popup (strings, as typed; "" = keep what was read from the file). */
export type ImportEdit = { th: string; material: string; qty: string };

/** A nest DXF that was read and is waiting for the person to confirm its thickness and material. */
export type PendingNest = {
  f: File;
  r: ReturnType<typeof parseDXF>;
  nest: ReturnType<typeof splitNestLoops>;
  th: string;
  material: string;
};

export type ImportPreview = {
  scale: number;
  files: { f: File; r: ReturnType<typeof parseDXF> }[];
  rows: ImportPreviewRow[];
};
