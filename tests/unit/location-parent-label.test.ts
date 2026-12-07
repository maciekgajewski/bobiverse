import { describe, expect, it } from "vitest";
import { locationParentRelationLabel } from "../../src/narrative/location-parents";

describe("locationParentRelationLabel", () => {
  it("uses the documented parent-relation vocabulary", () => {
    expect(locationParentRelationLabel("orbits")).toBe("Orbits");
    expect(locationParentRelationLabel("located_on")).toBe("Located on");
    expect(locationParentRelationLabel("contained_in")).toBe("Contained in");
    expect(locationParentRelationLabel("member_of_system")).toBe(
      "Member of system",
    );
  });

  it("falls back to Parent when the relation is missing or unknown", () => {
    expect(locationParentRelationLabel(undefined)).toBe("Parent");
    expect(locationParentRelationLabel(null)).toBe("Parent");
    expect(locationParentRelationLabel("")).toBe("Parent");
    expect(locationParentRelationLabel("orbit")).toBe("Parent");
  });
});
