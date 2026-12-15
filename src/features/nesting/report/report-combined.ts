import ExcelJS from "exceljs";
import { addNestedBarsSheet, notes1D, rawRows1D, type Report1DInput } from "./report-1d";
import { addNestedPlatesSheet, notes2D, rawRows2D, type Report2DInput } from "./report-2d";
import { workbookToBlob } from "./excel-common";
import { addRawMaterialSheet, type RawRow } from "./raw-material";
import { accessoryRows, addAccessoriesPartList, addPlatesPartList, addSectionsPartList, profileMaps, type PartListInput } from "./part-list-tabs";

export interface CombinedInput {
  projectName?: string;
  /** The project's Part List (drawings + assemblies / scopes / work orders). Without it the three Part List tabs say so. */
  partList?: PartListInput | null;
  /** Plates (2D) — omit if nothing was nested in 2D. */
  d2?: Report2DInput | null;
  /** Bars / pipes / profiles (1D) — omit if nothing was nested in 1D. */
  d1?: Report1DInput | null;
}

/** The seven tabs of the project report, in this order. */
export const REPORT_TABS = [
  "Part list - Plates (2D)",
  "Part list - Sections & pipes",
  "Accessories",
  "Overview",
  "Scrap & cost",
  "Data - nested plates",
  "Data - nested bars",
] as const;

/** Tab colours, as in the approved Scrap & Cost design: dark = overview, red = scrap & cost, blue = plates (2D), green = bars (1D). */
export const TAB_COLORS: Record<(typeof REPORT_TABS)[number], string> = {
  "Part list - Plates (2D)": "FF2E75B6",
  "Part list - Sections & pipes": "FF548235",
  "Accessories": "FF7F7F7F",
  "Overview": "FF333F4F",
  "Scrap & cost": "FFC00000",
  "Data - nested plates": "FF2E75B6",
  "Data - nested bars": "FF548235",
};

/**
 * THE report of the project, one workbook, seven tabs:
 * Part List (plates · sections & pipes · accessories) → Overview (what to buy, accessories, primary scrap and what is really lost) → Scrap & cost → data of the nested plates → data of the nested bars.
 */
export async function buildReportCombined(input: CombinedInput): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const name = input.projectName;
  const list: PartListInput = input.partList ?? { drawings: [], lists: null };

  addPlatesPartList(wb, list, name);
  // weights and areas of the bars: the Part List's own kg/m and paint area per metre win over the built-in tables
  const maps = profileMaps(input.partList);
  addSectionsPartList(wb, list, name, input.d1?.pieces ?? [], { weightPerMeter: { ...maps.weightPerMeter, ...input.d1?.weightPerMeter }, areaPerMeter: { ...maps.areaPerMeter, ...input.d1?.areaPerMeter } });
  addAccessoriesPartList(wb, list, name);

  const raw: RawRow[] = [];
  const notes: string[] = [];
  if (input.d2) { raw.push(...rawRows2D(input.d2.result, input.d2.S)); notes.push(...notes2D(input.d2.result)); }
  if (input.d1) {
    const wpm = { ...maps.weightPerMeter, ...input.d1.weightPerMeter };
    const apm = { ...maps.areaPerMeter, ...input.d1.areaPerMeter };
    raw.push(...rawRows1D(input.d1.result, input.d1.S, wpm, input.d1.sources, apm));
    notes.push(...notes1D(input.d1.result));
  }
  addRawMaterialSheet(wb, "Overview", raw, { projectName: name, title: "Overview", notes, accessories: accessoryRows(input.partList) }, "needed");
  addRawMaterialSheet(wb, "Scrap & cost", raw, { projectName: name, title: "Scrap & cost" }, "cost");
  addNestedPlatesSheet(wb, "Data - nested plates", input.d2 ? { ...input.d2, projectName: name ?? input.d2.projectName } : null);
  addNestedBarsSheet(wb, "Data - nested bars", raw, name);
  for (const ws of wb.worksheets) {
    const color = TAB_COLORS[ws.name as keyof typeof TAB_COLORS];
    if (color) ws.properties.tabColor = { argb: color };
  }
  return workbookToBlob(wb);
}
