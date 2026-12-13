import { describe, expect, it } from "vitest";
import { can } from "./permissions";

describe("who may delete in the Part List and Nesting", () => {
  it("everyone who can work in them can also delete (a deleted part stays in the Trash for 30 days)", () => {
    for (const role of ["ADMIN", "MANAGER", "ENGINEER"] as const) {
      expect(can(role, "takeoff.delete")).toBe(true);
      expect(can(role, "nesting.delete")).toBe(true);
    }
  });
  it("a viewer, who cannot even add or edit, still cannot delete", () => {
    expect(can("VIEWER", "takeoff.delete")).toBe(false);
    expect(can("VIEWER", "nesting.delete")).toBe(false);
    expect(can(null, "takeoff.delete")).toBe(false);
  });
  it("other delete rules are untouched", () => {
    expect(can("ENGINEER", "customers.delete")).toBe(false);
    expect(can("ENGINEER", "documents.delete")).toBe(false);
  });
});
