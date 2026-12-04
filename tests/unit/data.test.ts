import { describe, expect, it } from "vitest";
import chapter40 from "../../data/narrative/chapters/1/40.json";
import { mapDisplayConfig } from "../../src/domain/config";
import { nearbySystems, validateNearbySystems } from "../../src/domain/data";

describe("reconciled astronomy runtime data", () => {
  it("contains every generated mapped-anchor neighbourhood and its coverage proof", () => {
    expect(nearbySystems).not.toBeNull();
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    // Prior union: 271 systems. Chapter 1.40 adds the Epsilon Indi anchor;
    // its 20 ly neighbourhood contributes six previously uncovered systems.
    // Book 2 adds the Eta Cassiopeiae (2.4) and Zeta Tucanae (2.10) anchors;
    // their neighbourhoods bring the union to 337 systems.
    // Catalogue C maps six further Book 2 anchors (GJ 54, GJ 877, Gamma
    // Pavonis, Delta Pavonis, HIP 14101 / GJ 3193, and HIP 84051 / GJ 12454).
    // All 84 added systems (none removed) lie within 20 ly of at least one of
    // those six anchors, so the union is 421. Closest-new-anchor attribution
    // of the 84: GJ 54 2, GJ 877 1, Gamma Pavonis 11, Delta Pavonis 1,
    // GJ 3193 2, GJ 12454 67.
    // BE-22 maps Gamma Leporis A (1.39) to Gamma Leporis; its 20 ly
    // neighbourhood adds 29 systems (none removed, farthest 19.66 ly from the
    // anchor), so the union is 450.
    // BE-26 maps Eta Leporis (4.2) to stellar-system-002282; the anchor and
    // its 20 ly neighbourhood add 52 systems (none removed or changed,
    // farthest 19.71 ly from the anchor), so the union is 502.
    expect(nearbySystems.systems).toHaveLength(502);
    expect(nearbySystems.systems[0]?.id).toBe("sol");
    expect(nearbySystems.metadata.coverage).toEqual([
      {
        anchor_id: "sol",
        anchor_position_pc: {
          xg: 0,
          yg: 0,
          zg: 0,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 118,
        system_count: 96,
        gcns_boundary_pc: 100,
      },
      {
        // Catalogue C maps GJ 54 (2.13); one of six new 20 ly anchors.
        anchor_id: "stellar-system-000258",
        anchor_position_pc: {
          xg: 2.667260871049,
          yg: -4.594977872588,
          zg: -6.23811687559,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 102,
        system_count: 90,
        gcns_boundary_pc: 100,
      },
      {
        // BE-22 maps Gamma Leporis A (1.39) to Gamma Leporis.
        anchor_id: "stellar-system-002265",
        anchor_position_pc: {
          xg: -5.5566816,
          yg: -5.9166303,
          zg: -3.6606164,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 87,
        system_count: 79,
        gcns_boundary_pc: 100,
      },
      {
        // BE-26 maps Eta Leporis (4.2) to Eta Leporis.
        anchor_id: "stellar-system-002282",
        anchor_position_pc: {
          xg: -10.906679,
          yg: -9.072473,
          zg: -4.7389393,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 82,
        system_count: 76,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-002424",
        anchor_position_pc: {
          xg: -3.6881852,
          yg: -1.3983339,
          zg: -3.088763,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 103,
        system_count: 88,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-002480",
        anchor_position_pc: {
          xg: -6.773239,
          yg: 0.21002176,
          zg: -6.3348994,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 86,
        system_count: 82,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-003237",
        anchor_position_pc: {
          xg: -3.180905,
          yg: 4.9690967,
          zg: -0.5221664,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 89,
        system_count: 77,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-003557",
        anchor_position_pc: {
          xg: 3.2764518,
          yg: -4.7213135,
          zg: -4.7854877,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 95,
        system_count: 86,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-003706",
        anchor_position_pc: {
          xg: 3.2906902,
          yg: -4.1650043,
          zg: -6.7770967,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 108,
        system_count: 96,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-003918",
        anchor_position_pc: {
          xg: -6.0025816,
          yg: -1.9599503,
          zg: -6.537572,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 88,
        system_count: 82,
        gcns_boundary_pc: 100,
      },
      {
        // Catalogue C maps HIP 84051 / GJ 12454 (2.77).
        anchor_id: "stellar-system-004437",
        anchor_position_pc: {
          xg: 11.634194,
          yg: -5.009633,
          zg: -1.6861627,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 86,
        system_count: 73,
        gcns_boundary_pc: 100,
      },
      {
        // Catalogue C maps GJ 877 (2.30).
        anchor_id: "stellar-system-004786",
        anchor_position_pc: {
          xg: 4.435071,
          yg: -4.9264345,
          zg: -5.475878,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 102,
        system_count: 92,
        gcns_boundary_pc: 100,
      },
      {
        // Catalogue C maps Gamma Pavonis (2.60).
        anchor_id: "stellar-system-004803",
        anchor_position_pc: {
          xg: 5.9989753,
          yg: -3.7252312,
          zg: -5.9873304,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 97,
        system_count: 85,
        gcns_boundary_pc: 100,
      },
      {
        // Catalogue C maps Delta Pavonis (2.63).
        anchor_id: "stellar-system-004824",
        anchor_position_pc: {
          xg: 4.4477077,
          yg: -2.5927052,
          zg: -3.26985,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 100,
        system_count: 85,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-005413",
        anchor_position_pc: {
          xg: 0.933080756135,
          yg: -0.909224715735,
          zg: -0.015561326861,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 109,
        system_count: 87,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-005566",
        anchor_position_pc: {
          xg: -1.1127932,
          yg: -3.183702,
          zg: -5.01226,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 108,
        system_count: 91,
        gcns_boundary_pc: 100,
      },
      {
        // Catalogue C maps HIP 14101 / GJ 3193 (2.67).
        anchor_id: "stellar-system-005581",
        anchor_position_pc: {
          xg: -3.3999336,
          yg: -1.2703134,
          zg: -5.8255434,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 99,
        system_count: 90,
        gcns_boundary_pc: 100,
      },
      {
        anchor_id: "stellar-system-005582",
        anchor_position_pc: {
          xg: -2.0704846,
          yg: -0.5874979,
          zg: -2.3949034,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 103,
        system_count: 85,
        gcns_boundary_pc: 100,
      },
      {
        // Chapter 1.40 maps Epsilon Indi (stellar-system-005631); its 20 ly neighbourhood adds six systems absent from the prior 271-system fixture.
        anchor_id: "stellar-system-005631",
        anchor_position_pc: {
          xg: 2.2245862,
          yg: -0.9827543,
          zg: -2.7062633,
        },
        radius_ly: mapDisplayConfig.context_radius_ly,
        source_record_count: 95,
        system_count: 79,
        gcns_boundary_pc: 100,
      },
    ]);
  });

  it("maps Chapter 1.40 Epsilon Indi to its exact catalogue anchor", () => {
    expect(chapter40.introducing).toContainEqual(
      expect.objectContaining({
        id: "location:epsilon-indi",
        name: "Epsilon Indi",
        astronomy_object_id: "stellar-system-005631",
      }),
    );
    expect(nearbySystems?.systems).toContainEqual(
      expect.objectContaining({
        id: "stellar-system-005631",
        name: "Epsilon Indi",
      }),
    );
  });

  it("uses the one owned context-radius configuration", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    expect(nearbySystems.metadata.configuration.context_radius_ly).toBe(
      mapDisplayConfig.context_radius_ly,
    );
  });

  it("rejects altered render coordinates rather than treating scene values as truth", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    const altered = structuredClone(nearbySystems);
    altered.systems[1]!.render_position.x += 0.1;
    expect(() => validateNearbySystems(altered)).toThrow(
      "Render mapping mismatch",
    );
  });

  it("requires provenance from every active catalogue", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    const altered = structuredClone(nearbySystems);
    altered.metadata.sources.cns5.acknowledgement = "";
    expect(() => validateNearbySystems(altered)).toThrow();
  });

  it("keeps a source-backed Barnard distance fixture stable", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    const barnard = nearbySystems.systems.find(
      (system) => system.name === "Barnard's Star",
    );
    expect(barnard?.distance_from_sol_pc).toBeCloseTo(1.83800015242, 10);
    expect(barnard?.components[0]?.gaia_source_id).toBe("4472832130942575872");
  });

  it("keeps reviewed multiple components in one stellar-system node", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    const alpha = nearbySystems.systems.find(
      (system) => system.name === "Alpha Centauri",
    );
    expect(alpha?.components.map((component) => component.designation)).toEqual(
      ["Alpha Centauri A", "Alpha Centauri B", "Proxima Centauri"],
    );
  });

  it("rejects component astrometry inconsistent with its reviewed system", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    const altered = structuredClone(nearbySystems);
    const groombridge = altered.systems.find(
      (system) => system.name === "Groombridge 34",
    );
    if (!groombridge) throw new Error("Groombridge 34 fixture is missing");
    groombridge.components[0]!.icrs.parallax_mas = 47;
    expect(() => validateNearbySystems(altered)).toThrow(
      "Component distance mismatch",
    );
  });

  it("retains nullable enrichment and explicit approximate visual cues", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    for (const system of nearbySystems.systems.slice(1)) {
      for (const component of system.components) {
        expect(component.visual.marker_radius).toBeGreaterThan(0);
        expect(component.visual.derivation).toMatch(
          /^(Gaia DR3|Reviewed WDS|Kirkpatrick et al. 2024)/,
        );
        expect(component.visual.derivation).toMatch(/approximate|fixed bands/);
      }
    }
    expect(nearbySystems.systems[0]?.components).toMatchObject([
      {
        id: "stellar-component-sol",
        gaia_source_id: null,
        visual: { color_family: "yellow", marker_radius: 0.09 },
      },
    ]);
  });

  it("presents reviewed ultracool dwarfs as dim selectable substellar objects", () => {
    if (!nearbySystems) throw new Error("Fixture dataset failed validation");
    const brownDwarfs = nearbySystems.systems
      .flatMap((system) => system.components)
      .filter((component) => component.object_class === "brown_dwarf");
    expect(brownDwarfs).toHaveLength(10);
    expect(
      brownDwarfs.every(
        (component) =>
          component.visual.marker_radius === 0.05 &&
          component.visual.intensity === 0.25 &&
          component.visual.pick_radius >= 0.09 &&
          component.visual.color_family.startsWith("infrared-"),
      ),
    ).toBe(true);

    const wise0855 = nearbySystems.systems.find(
      (system) => system.name === "WISE 0855-0714",
    );
    expect(wise0855?.alternates).toEqual(
      expect.arrayContaining(["GJ 11286", "WISEA J085510.74-071442.5"]),
    );
    expect(wise0855?.components[0]?.c20pc_enrichment).toMatchObject({
      gaia_id: null,
      hip_id: null,
      pmjid: null,
      effective_temperature_k: 250,
      effective_temperature_error_k: 50,
      object_class: "brown_dwarf",
    });

    const hd155876 = nearbySystems.systems.find(
      (system) => system.name === "HD 155876",
    );
    expect(hd155876?.alternates).toEqual(
      expect.arrayContaining([
        "HIP 84140",
        "PM J17121+4539",
        "PM J17121+4539E",
        "PM J17121+4539W",
      ]),
    );
    expect(hd155876?.components[0]?.c20pc_enrichment).toMatchObject({
      gaia_id: null,
      hip_id: "HIP 84140",
      pmjid: "PM J17121+4539,PM J17121+4539E,PM J17121+4539W",
    });
  });
});
