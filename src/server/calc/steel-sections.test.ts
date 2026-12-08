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
});
