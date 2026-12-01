import { describe, expect, it } from "vitest";
import {
  characterTravelLegs,
  characterTravelStops,
  generateNarrativeWorld,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type CharacterTravelStop,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import {
  ARC_BOW_FRACTION,
  travelRouteGeometry,
} from "../../src/domain/travel-path";
import { travelRouteNote } from "../../src/narrative/travel-route-copy";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

/*
 * ADR-0037 / BOB-20261130-9YB0TV. A deliberately fictional corpus: Alex flies
 * Sol -> Alpha on a wide arc that bows away from Delta, sets out from Alpha
 * for Beta, turns midway toward Gamma, then flies Gamma -> Beta via Delta.
 */
const ALEX = "character:fixture-alex";
type Record_ = Record<string, unknown>;

function star(id: string, name: string): Record_ {
  return {
    id: `location:${id}`,
    name,
    kind: "star_system",
    astronomy_object_id: id,
  };
}

function corpusWithJourney(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  const first = corpus.chapters[0]!;
  (first.introducing as Record_[]).push(
    star("alpha", "Alpha"),
    star("beta", "Beta"),
    star("gamma", "Gamma"),
    star("delta", "Delta"),
  );
  const chapter = (
    number: number,
    date: string,
    location: string,
    extra: Record_ = {},
    route?: Record_,
  ): Record_ => ({
    chapter: `1.${number}`,
    title: `Fixture leg ${number}`,
    summary: "A fictional traveller moves between invented fixture stars.",
    date,
    location_id: location,
    appearances: [
      { character_id: ALEX, role: "lead", ...(route ? { route } : {}) },
    ],
    ...extra,
  });
  corpus.chapters = [
    first,
    chapter(
      2,
      "2201",
      "location:alpha",
      {},
      {
        shape: "arc",
        bow: "wide",
        bow_away_from_location_id: "location:delta",
      },
    ),
    chapter(3, "2202", "location:fixture-journey", {
      introducing: [
        {
          id: "location:fixture-journey",
          name: "Fixture journey",
          kind: "transit",
          map_status: "unmapped",
          origin_location_id: "location:alpha",
          destination_location_id: "location:beta",
        },
      ],
    }),
    chapter(4, "2203", "location:fixture-journey", {
      updates: [
        {
          entity_id: "location:fixture-journey",
          destination_location_id: "location:gamma",
          course_change: { turn: "midway" },
        },
      ],
    }),
    chapter(
      5,
      "2204",
      "location:gamma",
      {},
      {
        transit_location_id: "location:fixture-journey",
      },
    ),
    chapter(
      6,
      "2205",
      "location:beta",
      {},
      {
        shape: "via",
        via_location_ids: ["location:delta"],
      },
    ),
  ];
  corpus.knownAstronomyObjectIds = [
    ...corpus.knownAstronomyObjectIds,
    "alpha",
    "beta",
    "gamma",
    "delta",
  ];
  return corpus;
}

function legsAt(
  corpus: NarrativeCorpus,
  readThrough: string,
  softCeiling?: string,
) {
  const prepared = prepareNarrativeCorpus(corpus);
  const world = generateNarrativeWorld(prepared, readThrough, softCeiling);
  const stops = characterTravelStops(prepared, world, ALEX);
  return { stops, legs: characterTravelLegs(stops), world };
}

describe("ADR-0037 non-linear travel paths", () => {
  it("validates the fictional journey", () => {
    expect(() => validateNarrativeCorpus(corpusWithJourney())).not.toThrow();
  });

  it("projects an arc, a course change and a via path once read", () => {
    const { legs } = legsAt(corpusWithJourney(), "1.6");
    expect(legs).toEqual([
      expect.objectContaining({
        from_astronomy_system_id: "sol",
        to_astronomy_system_id: "alpha",
        path: {
          kind: "arc",
          bow: "wide",
          side: "away",
          reference_location_id: "location:delta",
          reference_astronomy_system_id: "delta",
        },
      }),
      expect.objectContaining({
        from_astronomy_system_id: "alpha",
        to_astronomy_system_id: "gamma",
        path: {
          kind: "course_change",
          abandoned_location_id: "location:beta",
          abandoned_astronomy_system_id: "beta",
          turn: "midway",
        },
      }),
      expect.objectContaining({
        from_astronomy_system_id: "gamma",
        to_astronomy_system_id: "beta",
        path: {
          kind: "via",
          via_location_ids: ["location:delta"],
          via_astronomy_system_ids: ["delta"],
        },
      }),
    ]);
    expect(legs.some((leg) => leg.in_transit)).toBe(false);
  });

  it("before the course-change chapter is read, shows only the heading to the old destination", () => {
    const { legs, stops, world } = legsAt(corpusWithJourney(), "1.3");
    const inTransit = legs.filter((leg) => leg.in_transit);
    expect(inTransit).toEqual([
      expect.objectContaining({
        from_astronomy_system_id: "alpha",
        to_astronomy_system_id: "beta",
      }),
    ]);
    expect(inTransit[0]).not.toHaveProperty("path");
    expect(JSON.stringify(legs)).not.toContain("gamma");
    const entities = new Map(world.entities.map((e) => [e.id, e]));
    expect(travelRouteNote(stops.at(-1)!, entities)).toBe("In transit to Beta");
  });

  it("never reveals the turn at any soft ceiling while the change is unread", () => {
    for (const soft of [undefined, "2201", "2202"]) {
      const { legs } = legsAt(corpusWithJourney(), "1.3", soft);
      expect(JSON.stringify(legs)).not.toContain('"kind":"course_change"');
      expect(JSON.stringify(legs)).not.toContain("gamma");
    }
  });

  it("once read, shows the old heading before the change date and the turn at or after it", () => {
    const before = legsAt(corpusWithJourney(), "1.4", "2202");
    expect(before.legs.filter((leg) => leg.in_transit)).toEqual([
      expect.objectContaining({ to_astronomy_system_id: "beta" }),
    ]);
    expect(JSON.stringify(before.legs)).not.toContain("gamma");

    const after = legsAt(corpusWithJourney(), "1.4", "2203");
    const inTransit = after.legs.filter((leg) => leg.in_transit);
    expect(inTransit).toEqual([
      expect.objectContaining({
        from_astronomy_system_id: "alpha",
        to_astronomy_system_id: "gamma",
        path: expect.objectContaining({
          kind: "course_change",
          abandoned_astronomy_system_id: "beta",
        }),
      }),
    ]);
    const entities = new Map(after.world.entities.map((e) => [e.id, e]));
    expect(travelRouteNote(after.stops.at(-1)!, entities)).toBe(
      "In transit to Gamma; changed course from Beta",
    );
  });

  it("draws the arrival solid only when it is known at the soft ceiling", () => {
    const pending = legsAt(corpusWithJourney(), "1.5", "2203");
    expect(pending.legs.at(-1)).toMatchObject({ in_transit: true });
    const arrived = legsAt(corpusWithJourney(), "1.5", "2204");
    expect(arrived.legs.at(-1)).toMatchObject({
      from_astronomy_system_id: "alpha",
      to_astronomy_system_id: "gamma",
      path: { kind: "course_change" },
    });
    expect(arrived.legs.at(-1)).not.toHaveProperty("in_transit");
    expect(travelRouteNote(arrived.stops.at(-1)!, new Map())).toBe(
      "Changed course mid-flight",
    );
  });

  it("leaves data without a route exactly as before", () => {
    const corpus = corpusWithJourney();
    for (const chapter of corpus.chapters)
      for (const appearance of (chapter.appearances ?? []) as Record_[])
        delete appearance.route;
    const { stops } = legsAt(corpus, "1.2");
    expect(stops.every((stop) => !("route" in stop))).toBe(true);
    expect(characterTravelLegs(stops)).toEqual([
      {
        from_astronomy_system_id: "sol",
        to_astronomy_system_id: "alpha",
        arrival: stops[1],
      },
    ]);
  });

  it("straightens a path whose reference coincides with an endpoint", () => {
    const stop = (
      chapter: string,
      system: string,
      extra: Partial<CharacterTravelStop> = {},
    ): CharacterTravelStop => ({
      location_id: `location:${system}`,
      source_chapter: chapter,
      effective_date: `220${chapter.slice(2)}`,
      appearance_index: 0,
      astronomy_system_id: system,
      ...extra,
    });
    const legs = characterTravelLegs([
      stop("1.1", "sol"),
      stop("1.2", "alpha", {
        route: {
          kind: "arc",
          bow: "slight",
          side: "toward",
          reference_location_id: "location:sol",
          reference_astronomy_system_id: "sol",
        },
      }),
    ]);
    expect(legs).toHaveLength(1);
    expect(legs[0]).not.toHaveProperty("path");
  });

  describe("semantic validation", () => {
    const expectInvalid = (
      edit: (corpus: NarrativeCorpus) => void,
      message: string | RegExp,
    ) => {
      const corpus = corpusWithJourney();
      edit(corpus);
      expect(() => validateNarrativeCorpus(corpus)).toThrow(message);
    };
    const route = (corpus: NarrativeCorpus, chapter: number) =>
      (corpus.chapters[chapter - 1]!.appearances as Record_[])[0]!
        .route as Record_;
    const update = (corpus: NarrativeCorpus) =>
      (corpus.chapters[3]!.updates as Record_[])[0]!;

    it("rejects an arc without its bow token (schema)", () => {
      expectInvalid((corpus) => delete route(corpus, 2).bow, /route|bow/);
    });

    it("rejects coordinates or unknown route fields (schema)", () => {
      expectInvalid((corpus) => {
        route(corpus, 2).offset = [1, 2, 3];
      }, /offset|additional/);
    });

    it("rejects an unavailable reference", () => {
      expectInvalid((corpus) => {
        route(corpus, 2).bow_away_from_location_id = "location:nowhere";
      }, "route references unavailable location location:nowhere");
    });

    it("rejects a reference to the arrival", () => {
      expectInvalid((corpus) => {
        route(corpus, 6).via_location_ids = ["location:beta"];
      }, "must not be the arrival location location:beta");
    });

    it("rejects a reference in an unmapped place", () => {
      expectInvalid((corpus) => {
        route(corpus, 6).via_location_ids = ["location:fixture-journey"];
      }, "not transit location location:fixture-journey");
    });

    it("rejects a course change on a non-transit location", () => {
      expectInvalid((corpus) => {
        corpus.chapters[3]!.updates = [
          {
            entity_id: "location:alpha",
            name: "Alpha renamed",
            course_change: { turn: "early" },
            destination_location_id: "location:gamma",
          },
        ];
      }, /course_change|destination_location_id/);
    });

    it("rejects a course change without a new destination", () => {
      expectInvalid((corpus) => {
        update(corpus).destination_location_id = "location:beta";
      }, "a course change must name a new destination_location_id");
    });

    it("rejects a second course change on one journey", () => {
      expectInvalid((corpus) => {
        corpus.chapters[4]!.updates = [
          {
            entity_id: "location:fixture-journey",
            destination_location_id: "location:delta",
            course_change: { turn: "late" },
          },
        ];
        route(corpus, 5).transit_location_id = "location:fixture-journey";
      }, "already changed course");
    });

    it("rejects a journey's end away from its destination", () => {
      expectInvalid((corpus) => {
        corpus.chapters[4]!.location_id = "location:delta";
      }, "the arrival must be in the journey's destination system");
    });

    it("rejects transit_location_id naming a non-transit location", () => {
      expectInvalid((corpus) => {
        route(corpus, 5).transit_location_id = "location:alpha";
      }, "location:alpha is not a transit location");
    });
  });
});

describe("ADR-0037 schematic geometry", () => {
  const sol = { x: 0, y: 0, z: 0 };
  const alpha = { x: 10, y: 0, z: 0 };
  const positions: Record<string, { x: number; y: number; z: number }> = {
    delta: { x: 5, y: 0, z: 4 },
    beta: { x: 0, y: 0, z: 10 },
  };
  const at = (id: string) => positions[id];

  it("keeps a straight leg as two points", () => {
    expect(travelRouteGeometry(sol, alpha, undefined, at).points).toEqual([
      [0, 0, 0],
      [10, 0, 0],
    ]);
  });

  it("bows an arc by its token fraction, away from or toward the reference", () => {
    const away = travelRouteGeometry(
      sol,
      alpha,
      {
        kind: "arc",
        bow: "wide",
        side: "away",
        reference_location_id: "location:delta",
        reference_astronomy_system_id: "delta",
      },
      at,
    ).points;
    expect(away[0]).toEqual([0, 0, 0]);
    expect(away.at(-1)![0]).toBeCloseTo(10);
    const middle = away[Math.floor(away.length / 2)]!;
    // A quadratic Bézier's midpoint is half the control offset from the chord.
    expect(middle[2]).toBeCloseTo(-0.5 * ARC_BOW_FRACTION.wide * 10);
    const toward = travelRouteGeometry(
      sol,
      alpha,
      {
        kind: "arc",
        bow: "slight",
        side: "toward",
        reference_location_id: "location:delta",
        reference_astronomy_system_id: "delta",
      },
      at,
    ).points;
    expect(toward[Math.floor(toward.length / 2)]![2]).toBeCloseTo(
      0.5 * ARC_BOW_FRACTION.slight * 10,
    );
  });

  it("bows toward galactic north when the reference is collinear", () => {
    const points = travelRouteGeometry(
      sol,
      alpha,
      {
        kind: "arc",
        bow: "slight",
        side: "toward",
        reference_location_id: "location:far",
        reference_astronomy_system_id: "far",
      },
      () => ({ x: 20, y: 0, z: 0 }),
    ).points;
    expect(points[Math.floor(points.length / 2)]![1]).toBeGreaterThan(0);
  });

  it("passes a via path through its mapped points", () => {
    const points = travelRouteGeometry(
      sol,
      alpha,
      {
        kind: "via",
        via_location_ids: ["location:delta"],
        via_astronomy_system_ids: ["delta"],
      },
      at,
    ).points;
    const middle = points[Math.floor(points.length / 2)]!;
    expect(middle[0]).toBeCloseTo(5);
    expect(middle[2]).toBeCloseTo(4);
  });

  it("draws a course change from the turn on the old heading", () => {
    const geometry = travelRouteGeometry(
      sol,
      alpha,
      {
        kind: "course_change",
        abandoned_location_id: "location:beta",
        abandoned_astronomy_system_id: "beta",
        turn: "early",
      },
      at,
    );
    expect(geometry.turnPoint).toEqual([0, 0, 3]);
    expect(geometry.points[0]).toEqual([0, 0, 0]);
    expect(geometry.points[1]).toEqual([0, 0, 3]);
    expect(geometry.points.at(-1)![0]).toBeCloseTo(10);
    expect(geometry.abandoned).toEqual([
      [0, 0, 3],
      [0, 0, 10],
    ]);
  });

  it("falls back to a straight line when a reference has no position", () => {
    expect(
      travelRouteGeometry(
        sol,
        alpha,
        {
          kind: "via",
          via_location_ids: ["location:x"],
          via_astronomy_system_ids: ["x"],
        },
        () => undefined,
      ).points,
    ).toHaveLength(2);
  });
});
