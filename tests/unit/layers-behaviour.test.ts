import { describe, expect, it } from "vitest";
import {
  emptyReaderProgress,
  mapLayerOn,
  normalizeMapLayerState,
  setMapLayer,
} from "../../src/narrative/progress";
import { legendKinds } from "../../src/playback/label-legend-kinds";
import type { NarrativeSystemStatus } from "../../src/narrative/map";

describe("map layer persistence", () => {
  it("stores false only for default-on layers and true only for default-off layers", () => {
    let progress = emptyReaderProgress();
    progress = setMapLayer(progress, "starNames", false);
    progress = setMapLayer(progress, "starLabels", false);
    progress = setMapLayer(progress, "playbackControls", false);
    progress = setMapLayer(progress, "labelIconLegend", true);
    progress = setMapLayer(progress, "bobTravels", true);
    expect(progress.mapLayers).toEqual({
      bobTravels: true,
      starNames: false,
      starLabels: false,
      playbackControls: false,
      labelIconLegend: true,
    });
    progress = setMapLayer(progress, "starNames", true);
    expect(progress.mapLayers?.starNames).toBeUndefined();
    expect(mapLayerOn(progress.mapLayers, "starNames")).toBe(true);
    progress = setMapLayer(progress, "labelIconLegend", false);
    expect(progress.mapLayers?.labelIconLegend).toBeUndefined();
    expect(mapLayerOn(progress.mapLayers, "labelIconLegend")).toBe(false);
  });

  it("loads older saved states with default-on layers on and the legend off", () => {
    expect(normalizeMapLayerState({ bobTravels: true })).toEqual({
      bobTravels: true,
    });
    expect(mapLayerOn(undefined, "starNames")).toBe(true);
    expect(mapLayerOn(undefined, "starLabels")).toBe(true);
    expect(mapLayerOn(undefined, "playbackControls")).toBe(true);
    expect(mapLayerOn(undefined, "labelIconLegend")).toBe(false);
    expect(
      normalizeMapLayerState({
        starNames: false,
        labelIconLegend: true,
        starLabels: true,
      }),
    ).toEqual({ starNames: false, labelIconLegend: true });
  });
});

describe("label icon legend kinds", () => {
  const species = new Map([
    [
      "species:human",
      {
        styleId: "human",
        iconPath: "/h.svg",
        colour: "#fff",
        displayName: "Human",
      },
    ],
  ]);

  it("lists only kinds present on known labels", () => {
    const statuses = new Map<string, NarrativeSystemStatus>([
      [
        "known",
        {
          pairs: [{ speciesId: "species:human", role: "colony" }],
          overflowCount: 0,
          possibleColonyTarget: false,
          neutralProminentInstallation: false,
        },
      ],
      [
        "unknown",
        {
          pairs: [{ speciesId: "species:human", role: "abandoned_homeworld" }],
          overflowCount: 0,
          possibleColonyTarget: true,
          neutralProminentInstallation: true,
        },
      ],
    ]);
    const kinds = legendKinds(statuses, new Set(["known"]), species);
    expect(kinds.map((kind) => kind.name)).toEqual(["Human colony"]);
  });

  it("excludes icon kinds from stars not yet revealed by playback discovery", () => {
    const statuses = new Map<string, NarrativeSystemStatus>([
      [
        "early",
        {
          pairs: [{ speciesId: "species:human", role: "colony" }],
          overflowCount: 0,
          possibleColonyTarget: false,
          neutralProminentInstallation: false,
        },
      ],
      [
        "later",
        {
          pairs: [{ speciesId: "species:human", role: "abandoned_homeworld" }],
          overflowCount: 0,
          possibleColonyTarget: true,
          neutralProminentInstallation: true,
        },
      ],
    ]);
    // Before "later" reaches its discovery position, only "early" is known.
    const before = legendKinds(statuses, new Set(["early"]), species);
    expect(before.map((kind) => kind.name)).toEqual(["Human colony"]);
    // Once "later" is revealed, its kinds appear.
    const after = legendKinds(statuses, new Set(["early", "later"]), species);
    expect(after.map((kind) => kind.name)).toEqual([
      "Human colony",
      "Human abandoned homeworld",
      "Prominent installation",
      "Possible colony target",
    ]);
  });
});
