// Turns an .xlsx file into plain sheet data for parseExcelParts (parts-excel.ts). Runs in the browser (exceljs is loaded on demand,
// like the Part List export) and in tests.
import type { ExcelCell, ExcelSheetData } from "./parts-excel";

type Raw = unknown;

/** One cell as a plain value: a formula gives the result Excel stored; a formula without a stored result gives "#NOVALUE". */
function plain(v: Raw): ExcelCell {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return null;
  const o = v as { formula?: string; sharedFormula?: string; result?: Raw; richText?: { text: string }[]; text?: string; error?: string };
  if (o.error) return o.error;
  if (o.richText) return o.richText.map((t) => t.text).join("");
  if (o.formula !== undefined || o.sharedFormula !== undefined) {
    if (o.result === undefined || o.result === null) return "#NOVALUE";
    if (typeof o.result === "object" && (o.result as { error?: string }).error) return (o.result as { error: string }).error;
    return plain(o.result);
  }
  if (typeof o.text === "string") return o.text; // hyperlink cell
  return null;
}

export async function readExcelSheets(data: ArrayBuffer | Uint8Array): Promise<ExcelSheetData[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  // exceljs types want a Buffer; an ArrayBuffer works at run time
  await wb.xlsx.load(data as unknown as ArrayBuffer);
  return wb.worksheets.map((ws) => {
    const rows: ExcelCell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: ExcelCell[] = [];
      // Only cells that hold a value are visited. A sheet can claim all 16384 columns (a whole-row style or validation, e.g. A1:XFD301):
      // asking for every column of every row took minutes and froze the page, with nothing to read in those cells.
      row.eachCell({ includeEmpty: false }, (cell, c) => { cells[c - 1] = plain(cell.value); });
      for (let i = 0; i < cells.length; i++) cells[i] ??= null;
      rows[n - 1] = cells;
    });
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    return { name: ws.name, rows };
  });
}
