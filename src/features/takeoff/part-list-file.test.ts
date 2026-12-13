import { describe, expect, it } from "vitest";
import { partListFileKind } from "./part-list-file";

describe("partListFileKind", () => {
  it("sends Excel files to the Excel reader and CSV files to the CSV reader, whatever the capitals", () => {
    expect(partListFileKind("Part_List.xlsx")).toBe("excel");
    expect(partListFileKind("PART LIST.XLSM")).toBe("excel");
    expect(partListFileKind("parts-template (2).csv")).toBe("csv");
    expect(partListFileKind("parts.TXT")).toBe("csv");
  });
  it("does not guess for anything else", () => {
    expect(partListFileKind("drawing.dxf")).toBeNull();
    expect(partListFileKind("old.xls")).toBeNull();
    expect(partListFileKind("notes")).toBeNull();
  });
});
