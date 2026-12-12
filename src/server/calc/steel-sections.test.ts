import { describe, expect, it } from "vitest";
import { buildSectionLibrary, findSection, sectionKey, STANDARD_SECTIONS } from "./steel-sections";

describe("section library", () => {
  it("finds a section however it is typed", () => {
    const lib = buildSectionLibrary([]);
    expect(findSection(lib, "UPN 100")?.weightPerMeter).toBe(10.6);
    expect(findSection(lib, "upn100")?.name).toBe("UPN 100");
    expect(findSection(lib, "L70X70X7")?.weightPerMeter).toBe(7.38);
    expect(findSection(lib, "L 70×70×7")?.name).toBe("L 70x70x7");
    expect(findSection(lib, "HEA 400")?.weightPerMeter).toBe(125);
    expect(findSection(lib, "nothing")).toBeNull();
    expect(findSection(lib, "")).toBeNull();
  });

  it("has no duplicate keys", () => {
    const keys = STANDARD_SECTIONS.map((s) => sectionKey(s.name));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("a custom section is added, and replaces a standard one with the same name", () => {
    const lib = buildSectionLibrary([
      { name: "L75x50x6", weightPerMeter: 5.65, family: "Custom" },
      { name: "UPN100", weightPerMeter: 10.9, family: "Custom" },
    ]);
    expect(findSection(lib, "L 75x50x6")?.custom).toBe(true);
    expect(findSection(lib, "UPN 100")?.weightPerMeter).toBe(10.9);
    expect(lib.filter((s) => sectionKey(s.name) === "UPN100")).toHaveLength(1);
  });

  it("gives the surface area per metre together with the weight, so picking a section fills both", () => {
    const lib = buildSectionLibrary([]);
    const heb = findSection(lib, "HEB 160");
    expect(heb?.weightPerMeter).toBe(42.6); // the catalogue weight is kept
    expect(heb?.paintAreaPerMeter).toBeCloseTo(0.918, 2); // area from the section table
    expect(findSection(lib, "HE160B")?.name).toBe("HEB 160"); // the Eurocode way of writing it
    expect(findSection(lib, "UPN 100")?.paintAreaPerMeter).toBeCloseTo(0.388, 3) // (2h + 4b − 2tw) / 1000 from the section table;
    expect(findSection(lib, "L 100x100x10")?.paintAreaPerMeter).toBeCloseTo(0.4, 2);
    // sections the old list did not have
    expect(findSection(lib, "HEM 300")?.weightPerMeter).toBeGreaterThan(200);
    expect(findSection(lib, "L 100x50x8")?.weightPerMeter).toBeGreaterThan(8);
    const shs = findSection(lib, "SHS 100x100x5");
    expect(shs?.weightPerMeter).toBeCloseTo(14.4, 0);
    expect(findSection(lib, "CHS 60.3x3.2")?.paintAreaPerMeter).toBeCloseTo(0.1894, 3); // π × 60.3 mm
    expect(STANDARD_SECTIONS.length).toBeGreaterThan(500);
    expect(STANDARD_SECTIONS.every((x) => x.weightPerMeter > 0 && (x.paintAreaPerMeter ?? 0) > 0)).toBe(true); // every section has both
    expect(findSection(lib, "L 90x90x10")?.paintAreaPerMeter).toBeCloseTo(0.36, 3); // an angle that is not in the table: 4 × a
  });
});
