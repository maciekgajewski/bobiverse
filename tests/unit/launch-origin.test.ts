import { describe, expect, it } from "vitest";
import {
  bobExplorationCorridors,
  isBobCharacter,
} from "../../src/narrative/map-layers";
import { journeyIndex, travelHistoriesFor } from "../../src/narrative/journeys";
import {
  characterTravelLegs,
  generateNarrativeWorld,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  ORIGINAL,
  corpusWithBobs,
  type Record_,
} from "../fixtures/bob-exploration";

// Launch origins (`origin_location_id`): a character first seen on arrival
// gets the leg that brought them there, with no invented earlier stop.

const BOB_C = "character:fixture-bob-c";

function corpusWithLaunch(
  origin: Record_ = { origin_location_id: "location:alpha" },
): NarrativeCorpus {
  const corpus = corpusWithBobs();
  const third = corpus.chapters[2]!;
  (third.introducing as Record_[] | undefined) ??= [];
  (third.introducing as Record_[]).push({
    id: BOB_C,
    name: "Fixture Bob C",
    replicant_of: ORIGINAL,
  });
  (third.appearances as Record_[]).push({
    character_id: BOB_C,
    role: "other",
    location_id: "location:beta",
    ...origin,
  });
  return corpus;
}

const bobCIndex = (corpus: NarrativeCorpus) =>
  (corpus.chapters[2]!.appearances as Record_[]).findIndex(
    (appearance) => appearance.character_id === BOB_C,
  );

function at(corpus: NarrativeCorpus, readThrough: string, soft?: string) {
  const prepared = prepareNarrativeCorpus(corpus);
  const world = generateNarrativeWorld(prepared, readThrough, soft);
  const histories = travelHistoriesFor(prepared, world);
  return { world, histories, journeys: journeyIndex(world, histories) };
}

describe("origin_location_id validation", () => {
  it("accepts an origin on the earliest appearance", () => {
    expect(() => validateNarrativeCorpus(corpusWithLaunch())).not.toThrow();
  });

  it("rejects an unknown location", () => {
    expect(() =>
      validateNarrativeCorpus(
        corpusWithLaunch({ origin_location_id: "location:nowhere" }),
      ),
    ).toThrow(/location:nowhere/);
  });

  it("rejects an origin equal to the appearance's location", () => {
    expect(() =>
      validateNarrativeCorpus(
        corpusWithLaunch({ origin_location_id: "location:beta" }),
      ),
    ).toThrow(/origin_location_id: the origin must differ/);
  });

  it("rejects an origin on a later appearance", () => {
    const corpus = corpusWithBobs();
    // Bob A first appears in 1.1; his 1.3 appearance is not his earliest.
    (corpus.chapters[2]!.appearances as Record_[])[0]!.origin_location_id =
      "location:gamma";
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      /origin_location_id: an origin belongs on character:fixture-bob-a's earliest appearance only/,
    );
  });

  it("rejects an origin that is not in a mapped star system", () => {
    const corpus = corpusWithLaunch({
      origin_location_id: "location:fixture-unmapped",
    });
    (corpus.chapters[0]!.introducing as Record_[]).push({
      id: "location:fixture-unmapped",
      name: "Fixture unmapped place",
      kind: "star_system",
      map_status: "unmapped",
    });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      /origin_location_id: an origin and its arrival need different mapped systems/,
    );
  });
});

describe("origin_location_id travel legs", () => {
  it("adds the initial leg at the introducing chapter, with no prior chapter", () => {
    const corpus = corpusWithLaunch();
    const { histories, journeys } = at(corpus, "1.3");
    const stops = histories.get(BOB_C)!;
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({
      source_chapter: "1.3",
      origin_location_id: "location:alpha",
      origin_astronomy_system_id: "alpha",
      astronomy_system_id: "beta",
    });
    const legs = characterTravelLegs(stops);
    expect(legs).toEqual([
      expect.objectContaining({
        from_astronomy_system_id: "alpha",
        to_astronomy_system_id: "beta",
        arrival: stops[0],
      }),
    ]);
    const journey = journeys.resolve(`${BOB_C}@1.3#${bobCIndex(corpus)}`)!;
    expect(journey.departure).toBeNull();
    expect(journey.leg.arrival.source_chapter).toBe("1.3");
  });

  it("shows nothing before the introducing chapter or its date (spoiler-safe)", () => {
    const corpus = corpusWithLaunch();
    expect(at(corpus, "1.2").histories.has(BOB_C)).toBe(false);
    expect(at(corpus, "1.3", "2201").histories.get(BOB_C) ?? []).toEqual([]);
  });

  it("does not make Bob C a first arrival where Bob A got first", () => {
    const corpus = corpusWithLaunch();
    const prepared = prepareNarrativeCorpus(corpus);
    const world = generateNarrativeWorld(prepared, "1.3");
    const corridors = bobExplorationCorridors(
      world,
      travelHistoriesFor(prepared, world),
    );
    // Bob A and Bob C both reach Beta in 1.3 from Alpha: one corridor.
    expect(
      corridors.filter(({ leg }) => leg.to_astronomy_system_id === "beta"),
    ).toEqual([
      expect.objectContaining({
        character_ids: ["character:fixture-bob-a", BOB_C],
        first_arrival: true,
      }),
    ]);
  });
});

describe("real data: Mulder and the connected exploration graph", () => {
  const corpus = narrativeCorpus!;
  const systemOf = (
    world: ReturnType<typeof generateNarrativeWorld>,
    id: string,
  ) => world.entities.find((entity) => entity.id === id)?.astronomy_object_id;

  it("Mulder's 2.4 appearance launches from Epsilon Eridani, and not before 2.4", () => {
    const before = generateNarrativeWorld(corpus, "2.3");
    expect(travelHistoriesFor(corpus, before).get("character:mulder")).toBe(
      undefined,
    );
    const world = generateNarrativeWorld(corpus, "2.4");
    const stops = travelHistoriesFor(corpus, world).get("character:mulder")!;
    expect(stops).toHaveLength(1);
    const legs = characterTravelLegs(stops);
    expect(legs).toHaveLength(1);
    expect(legs[0]).toMatchObject({
      from_astronomy_system_id: systemOf(world, "location:epsilon-eridani"),
      to_astronomy_system_id: systemOf(world, "location:eta-cassiopeiae"),
    });
    expect(legs[0]!.arrival.source_chapter).toBe("2.4");
  });

  it("at Read through 3.76 the Bob exploration graph is one component rooted at Sol", () => {
    const world = generateNarrativeWorld(corpus, "3.76");
    const histories = travelHistoriesFor(corpus, world);
    const corridors = bobExplorationCorridors(world, histories);
    const visited = new Set<string>();
    for (const bob of world.entities.filter(isBobCharacter))
      for (const stop of histories.get(bob.id) ?? [])
        if (stop.astronomy_system_id && !stop.transit)
          visited.add(stop.astronomy_system_id);
    const reached = new Set<string>(["sol"]);
    for (let grew = true; grew;) {
      grew = false;
      for (const { leg } of corridors)
        if (
          reached.has(leg.from_astronomy_system_id) &&
          !reached.has(leg.to_astronomy_system_id)
        ) {
          reached.add(leg.to_astronomy_system_id);
          grew = true;
        }
    }
    const endpoints = new Set(
      corridors.flatMap(({ leg }) => [
        leg.from_astronomy_system_id,
        leg.to_astronomy_system_id,
      ]),
    );
    expect([...endpoints].filter((system) => !reached.has(system))).toEqual([]);
    expect([...visited].filter((system) => !reached.has(system))).toEqual([]);
    expect(visited.has("sol")).toBe(true);
  });
});
