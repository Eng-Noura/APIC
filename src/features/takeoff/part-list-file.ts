/**
 * The Part List is one thing that can come as an Excel file (the template: plates, sections, pipes, accessories) or as a CSV.
 * One "Part List" entry in the Import menu takes either; the file itself says which reader is used.
 */
export type PartListFileKind = "excel" | "csv";

export function partListFileKind(fileName: string): PartListFileKind | null {
  const n = fileName.trim().toLowerCase();
  if (n.endsWith(".xlsx") || n.endsWith(".xlsm")) return "excel";
  if (n.endsWith(".csv") || n.endsWith(".txt")) return "csv";
  return null;
}

/** For the file picker of the Import menu. */
export const PART_LIST_FILE_ACCEPT = ".xlsx,.xlsm,.csv,.txt,text/csv";
