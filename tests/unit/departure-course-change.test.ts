import { describe, expect, it } from "vitest";
import {
  characterTravelLegs,
  characterTravelStops,
  generateNarrativeWorld,
  narrativeSchemaErrors,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import { travelRouteNote } from "../../src/narrative/travel-route-copy";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

/*
 * ADR-0039 (Proposed, amends ADR-0037). Fictional: Alex flies Sol -> Alpha,
 * then in chapter 1.3 sets out from Alpha for Beta and turns toward Gamma in
 * that same chapter, arriving at Gamma in 1.4.
 */
const ALEX = "character:fixture-alex";
const JOURNEY = "location:fixture-journey";
type Writable = Record<string, unknown>;

function star(id: string, name: string): Writable {
  return {
    id: `location:${id}`,
    name,
    kind: "star_system",
    astronomy_object_id: id,
  };
}

function transit(extra: Writable = {}): Writable {
  return {
    id: JOURNEY,
    name: "Fixture journey",
    kind: "transit",
    map_status: "unmapped",
    origin_location_id: "location:alpha",
    destination_location_id: "location:gamma",
    initial_destination_location_id: "location:beta",
    course_change: { turn: "early" },
    ...extra,
  };
}

function corpusWith(
  journey: Writable,
  laterUpdate?: Writable,
): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  const first = corpus.chapters[0]!;
  (first.introducing as Writable[]).push(
    star("alpha", "Alpha"),
    star("beta", "Beta"),
    star("gamma", "Gamma"),
  );
  const chapter = (
    number: number,
    date: string,
    location: string,
    extra: Writable = {},
    route?: Writable,
  ): Writable => ({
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
    chapter(2, "2201", "location:alpha"),
    chapter(3, "2202", JOURNEY, { introducing: [journey] }),
    chapter(
      4,
      "2204",
      "location:gamma",
      laterUpdate ? { updates: [laterUpdate] } : {},
      { transit_location_id: JOURNEY },
    ),
  ];
  corpus.knownAstronomyObjectIds = [
    ...corpus.knownAstronomyObjectIds,
    "alpha",
    "beta",
    "gamma",
  ];
  return corpus;
}

function legsAt(corpus: NarrativeCorpus, readThrough: string) {
  const prepared = prepareNarrativeCorpus(corpus);
  const world = generateNarrativeWorld(prepared, readThrough);
  const stops = characterTravelStops(prepared, world, ALEX);
  return { stops, legs: characterTravelLegs(stops), world };
}

describe("ADR-0039 departure-chapter course change", () => {
  it("validates a transit introduced with its turn", () => {
    expect(() => validateNarrativeCorpus(corpusWith(transit()))).not.toThrow();
  });

  it("shows the turn from the departure chapter, in transit and on arrival", () => {
    const pending = legsAt(corpusWith(transit()), "1.3");
    const inTransit = pending.legs.filter((leg) => leg.in_transit);
    expect(inTransit).toEqual([
      expect.objectContaining({
        from_astronomy_system_id: "alpha",
        to_astronomy_system_id: "gamma",
        path: {
          kind: "course_change",
          abandoned_location_id: "location:beta",
          abandoned_astronomy_system_id: "beta",
          turn: "early",
        },
      }),
    ]);
    const entities = new Map(pending.world.entities.map((e) => [e.id, e]));
    expect(travelRouteNote(pending.stops.at(-1)!, entities)).toBe(
      "In transit to Gamma; changed course from Beta",
    );
    const arrived = legsAt(corpusWith(transit()), "1.4");
    expect(arrived.legs.at(-1)).toMatchObject({
      from_astronomy_system_id: "alpha",
      to_astronomy_system_id: "gamma",
      path: { kind: "course_change", abandoned_location_id: "location:beta" },
    });
  });

  it("reveals nothing about the journey before its chapter is read", () => {
    const { legs, world } = legsAt(corpusWith(transit()), "1.2");
    expect(JSON.stringify(legs)).not.toContain("gamma");
    expect(JSON.stringify(legs)).not.toContain('"kind":"course_change"');
    expect(world.entities.some((e) => e.id === JOURNEY)).toBe(false);
  });

  it("keeps the turn as journey metadata, not location properties", () => {
    const { world } = legsAt(corpusWith(transit()), "1.4");
    const journey = world.entities.find((e) => e.id === JOURNEY)!;
    expect(journey.destination_location_id).toBe("location:gamma");
    expect(journey).not.toHaveProperty("initial_destination_location_id");
    expect(journey).not.toHaveProperty("course_change");
  });

  it("is the journey's one course change", () => {
    expect(() =>
      validateNarrativeCorpus(
        corpusWith(transit(), {
          entity_id: JOURNEY,
          destination_location_id: "location:beta",
          course_change: { turn: "late" },
        }),
      ),
    ).toThrow(/already changed course/);
  });

  it("rejects an initial destination equal to the new destination or origin", () => {
    for (const initial of ["location:gamma", "location:alpha"])
      expect(() =>
        validateNarrativeCorpus(
          corpusWith(transit({ initial_destination_location_id: initial })),
        ),
      ).toThrow(/initial_destination_location_id|course change/);
  });

  it("schema pairs the two fields and allows them only on a transit", () => {
    const chapter = (record: Writable) =>
      narrativeSchemaErrors("chapter_source", {
        chapter: "1.3",
        title: "Fixture",
        summary: "Fixture summary.",
        date: "2202",
        location_id: "location:sol",
        introducing: [record],
      });
    expect(chapter(transit())).toEqual([]);
    const withoutTurn = transit();
    delete withoutTurn.course_change;
    expect(chapter(withoutTurn)).not.toEqual([]);
    const withoutInitial = transit();
    delete withoutInitial.initial_destination_location_id;
    expect(chapter(withoutInitial)).not.toEqual([]);
    expect(
      chapter({
        ...star("delta", "Delta"),
        initial_destination_location_id: "location:beta",
        course_change: { turn: "early" },
      }),
    ).not.toEqual([]);
  });

  it("leaves an ordinary transit introduction unchanged", () => {
    const plain = transit({ destination_location_id: "location:gamma" });
    delete plain.initial_destination_location_id;
    delete plain.course_change;
    const { legs } = legsAt(corpusWith(plain), "1.3");
    expect(legs.filter((leg) => leg.in_transit)).toEqual([
      expect.objectContaining({ to_astronomy_system_id: "gamma" }),
    ]);
    expect(JSON.stringify(legs)).not.toContain('"kind":"course_change"');
  });
});
