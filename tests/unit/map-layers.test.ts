import { describe, expect, it } from "vitest";
import {
  characterTravelLegs,
  generateNarrativeWorld,
  prepareNarrativeCorpus,
  projectCharacterTravelHistories,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import {
  bobExplorationCorridors,
  isBobCharacter,
} from "../../src/narrative/map-layers";
import {
  emptyReaderProgress,
  isDefaultReaderProgress,
  loadReaderProgress,
  normalizeReaderProgress,
  persistReaderProgress,
  returnToZeroState,
  setBobTravelsLayer,
} from "../../src/narrative/progress";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

/*
 * PDM-33 "Bob travels" layer on a deliberately fictional corpus. Bob A and
 * Bob B (replicants of Robert Johansson) leave Sol together for Alpha; Bob A
 * explores Beta, returns to Alpha, reaches Gamma on an arc, then makes a
 * notable arced run to Beta; Bob B makes a notable straight run to Gamma.
 * Gus, who is not a Bob, reaches Gamma first.
 */
type Record_ = Record<string, unknown>;
const ORIGINAL = "character:robert-johansson";
const BOB_A = "character:fixture-bob-a";
const BOB_B = "character:fixture-bob-b";
const GUS = "character:fixture-gus";

const star = (id: string, name: string): Record_ => ({
  id: `location:${id}`,
  name,
  kind: "star_system",
  astronomy_object_id: id,
});

const appearance = (character: string, extra: Record_ = {}): Record_ => ({
  character_id: character,
  role: "lead",
  ...extra,
});

function corpusWithBobs(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  const first = corpus.chapters[0]!;
  (first.introducing as Record_[]).push(
    { id: ORIGINAL, name: "Fixture original" },
    { id: BOB_A, name: "Fixture Bob A", replicant_of: ORIGINAL },
    { id: BOB_B, name: "Fixture Bob B", replicant_of: ORIGINAL },
    { id: GUS, name: "Fixture Gus" },
    star("alpha", "Alpha"),
    star("beta", "Beta"),
    star("gamma", "Gamma"),
    star("delta", "Delta"),
  );
  first.appearances = [
    appearance(BOB_A),
    appearance(BOB_B, { role: "other" }),
    appearance(GUS, { role: "other" }),
  ];
  const chapter = (
    number: number,
    date: string,
    location: string,
    appearances: Record_[],
  ): Record_ => ({
    chapter: `1.${number}`,
    title: `Fixture exploration ${number}`,
    summary: "Fictional replicants move between invented fixture stars.",
    date,
    location_id: location,
    appearances,
  });
  corpus.chapters = [
    first,
    chapter(2, "2201", "location:alpha", [
      appearance(BOB_A),
      appearance(BOB_B, { role: "other" }),
    ]),
    chapter(3, "2202", "location:beta", [
      appearance(BOB_A),
      appearance(GUS, { role: "other", location_id: "location:gamma" }),
    ]),
    chapter(4, "2203", "location:alpha", [appearance(BOB_A)]),
    chapter(5, "2204", "location:gamma", [
      appearance(BOB_A, {
        route: {
          shape: "arc",
          bow: "slight",
          bow_away_from_location_id: "location:delta",
        },
      }),
    ]),
    chapter(6, "2205", "location:gamma", [
      appearance(BOB_B, { notable_journey: true }),
    ]),
    chapter(7, "2206", "location:beta", [
      appearance(BOB_A, {
        notable_journey: true,
        route: {
          shape: "arc",
          bow: "wide",
          bow_toward_location_id: "location:delta",
        },
      }),
    ]),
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

function corridorsAt(
  corpus: NarrativeCorpus,
  readThrough: string,
  softCeiling?: string,
) {
  const prepared = prepareNarrativeCorpus(corpus);
  const world = generateNarrativeWorld(prepared, readThrough, softCeiling);
  return bobExplorationCorridors(
    world,
    projectCharacterTravelHistories(prepared, world),
  ).map((corridor) => ({
    from: corridor.leg.from_astronomy_system_id,
    to: corridor.leg.to_astronomy_system_id,
    path: corridor.leg.path?.kind ?? "straight",
    characters: corridor.character_ids,
    first: corridor.first_arrival,
    notable: corridor.notable,
  }));
}

describe("PDM-33 Bob exploration layer", () => {
  it("validates the fictional corpus", () => {
    expect(() => validateNarrativeCorpus(corpusWithBobs())).not.toThrow();
  });

  it("recognises Bobs by ADR-0035 replicant_of, and the original himself", () => {
    expect(isBobCharacter({ id: ORIGINAL, entity_type: "character" })).toBe(
      true,
    );
    expect(
      isBobCharacter({
        id: BOB_A,
        entity_type: "character",
        replicant_of: ORIGINAL,
      }),
    ).toBe(true);
    expect(
      isBobCharacter({
        id: GUS,
        entity_type: "character",
        replicant_of: "character:someone-else",
      }),
    ).toBe(false);
  });

  it("draws first arrivals and notable journeys only, straight and curved", () => {
    expect(corridorsAt(corpusWithBobs(), "1.7")).toEqual([
      // Two Bobs arriving together on the same earliest leg: one corridor.
      {
        from: "sol",
        to: "alpha",
        path: "straight",
        characters: [BOB_A, BOB_B],
        first: true,
        notable: false,
      },
      {
        from: "alpha",
        to: "beta",
        path: "straight",
        characters: [BOB_A],
        first: true,
        notable: false,
      },
      // The first arrival keeps its ADR-0037 arc. Gus got there first, but
      // he is not a Bob.
      {
        from: "alpha",
        to: "gamma",
        path: "arc",
        characters: [BOB_A],
        first: true,
        notable: false,
      },
      // A hand-picked straight journey into an already explored system.
      {
        from: "alpha",
        to: "gamma",
        path: "straight",
        characters: [BOB_B],
        first: false,
        notable: true,
      },
      // A hand-picked curved journey.
      {
        from: "gamma",
        to: "beta",
        path: "arc",
        characters: [BOB_A],
        first: false,
        notable: true,
      },
    ]);
  });

  it("never draws a return trip to an explored system (Beta -> Alpha)", () => {
    const corridors = corridorsAt(corpusWithBobs(), "1.4");
    expect(corridors.map(({ from, to }) => `${from}>${to}`)).toEqual([
      "sol>alpha",
      "alpha>beta",
    ]);
  });

  it("respects Read through: unread arrivals and notable journeys stay hidden", () => {
    const corridors = corridorsAt(corpusWithBobs(), "1.5");
    expect(corridors.some((corridor) => corridor.notable)).toBe(false);
    expect(corridors.map(({ to }) => to)).toEqual(["alpha", "beta", "gamma"]);
    expect(corridorsAt(corpusWithBobs(), "1.1")).toEqual([]);
  });

  it("respects Viewed at: only legs known at the soft ceiling count", () => {
    const corridors = corridorsAt(corpusWithBobs(), "1.7", "2204");
    expect(corridors.some((corridor) => corridor.notable)).toBe(false);
    expect(corridors.map(({ to }) => to)).toEqual(["alpha", "beta", "gamma"]);
    expect(
      corridorsAt(corpusWithBobs(), "1.7", "2202").map(({ to }) => to),
    ).toEqual(["alpha", "beta"]);
  });

  it("uses the earliest eligible arrival when the true first one is not yet known", () => {
    // Bob B also reaches Beta, earlier in story time but later in reading.
    const corpus = corpusWithBobs();
    corpus.chapters.push({
      chapter: "1.8",
      title: "Fixture flashback",
      summary: "A fictional flashback places a replicant at an invented star.",
      date: "2201.5",
      location_id: "location:delta",
      appearances: [appearance(BOB_B)],
    });
    const before = corridorsAt(corpus, "1.7");
    expect(before.filter(({ to }) => to === "delta")).toEqual([]);
    const after = corridorsAt(corpus, "1.8", "2206");
    expect(after.filter(({ to }) => to === "delta")).toEqual([
      expect.objectContaining({ from: "alpha", characters: [BOB_B] }),
    ]);
  });

  it("never draws a later Bob arrival from a third system into an explored one, unless it is notable", () => {
    // Bob B flies Gamma -> Beta after Bob A explored Beta from Alpha.
    const later = (extra: Record_ = {}) => {
      const corpus = corpusWithBobs();
      corpus.chapters.push({
        chapter: "1.8",
        title: "Fixture second visit",
        summary: "A fictional replicant visits an invented star again.",
        date: "2207",
        location_id: "location:beta",
        appearances: [appearance(BOB_B, extra)],
      });
      return corpus;
    };
    const plain = corridorsAt(later(), "1.8");
    expect(plain).toEqual(corridorsAt(corpusWithBobs(), "1.7"));
    expect(
      plain.filter(
        ({ to, characters }) => to === "beta" && characters.includes(BOB_B),
      ),
    ).toEqual([]);
    const tagged = corridorsAt(later({ notable_journey: true }), "1.8");
    expect(tagged).toHaveLength(plain.length + 1);
    expect(tagged).toContainEqual({
      from: "gamma",
      to: "beta",
      path: "straight",
      characters: [BOB_B],
      first: false,
      notable: true,
    });
  });

  it("leaves out in-transit legs, even toward an unexplored system", () => {
    const corpus = corpusWithBobs();
    corpus.chapters.push({
      chapter: "1.8",
      title: "Fixture departure",
      summary: "A fictional replicant sets out for an invented star.",
      date: "2207",
      location_id: "location:fixture-journey",
      introducing: [
        {
          id: "location:fixture-journey",
          name: "Fixture journey",
          kind: "transit",
          map_status: "unmapped",
          origin_location_id: "location:gamma",
          destination_location_id: "location:delta",
        },
      ],
      appearances: [appearance(BOB_B)],
    });
    const prepared = prepareNarrativeCorpus(corpus);
    const world = generateNarrativeWorld(prepared, "1.8");
    const histories = projectCharacterTravelHistories(prepared, world);
    // The fixture really has an in-transit Bob leg toward Delta...
    expect(
      characterTravelLegs(histories.get(BOB_B) ?? []).filter(
        (leg) => leg.in_transit,
      ),
    ).toEqual([
      expect.objectContaining({
        from_astronomy_system_id: "gamma",
        to_astronomy_system_id: "delta",
      }),
    ]);
    // ...but the exploration layer draws nothing for it.
    const corridors = bobExplorationCorridors(world, histories);
    expect(corridors.some(({ leg }) => leg.in_transit)).toBe(false);
    expect(
      corridors.filter(
        ({ leg }) =>
          leg.to_astronomy_system_id === "delta" ||
          leg.from_astronomy_system_id === "delta",
      ),
    ).toEqual([]);
    expect(corridors).toHaveLength(corridorsAt(corpusWithBobs(), "1.7").length);
    // Even if the journey's last stop resolved inside a mapped system (as a
    // transit location parented to a star would), the in-transit leg that
    // shares that stop is never a corridor; only a completed arrival is.
    const placed = new Map(histories);
    const bobB = [...(placed.get(BOB_B) ?? [])];
    bobB[bobB.length - 1] = { ...bobB.at(-1)!, astronomy_system_id: "delta" };
    placed.set(BOB_B, bobB);
    expect(
      characterTravelLegs(bobB).filter((leg) => leg.in_transit),
    ).toHaveLength(1);
    expect(
      bobExplorationCorridors(world, placed).filter(
        ({ leg }) => leg.in_transit,
      ),
    ).toEqual([]);
  });

  it("leaves out characters who are not Bobs", () => {
    const corpus = corpusWithBobs();
    delete (corpus.chapters[0]!.introducing as Record_[]).find(
      (entity) => entity.id === BOB_B,
    )!.replicant_of;
    const corridors = corridorsAt(corpus, "1.7");
    expect(corridors.flatMap(({ characters }) => characters)).not.toContain(
      BOB_B,
    );
    expect(corridors.flatMap(({ characters }) => characters)).not.toContain(
      GUS,
    );
  });

  describe("notable_journey validation", () => {
    const expectInvalid = (
      edit: (corpus: NarrativeCorpus) => void,
      message: string | RegExp,
    ) => {
      const corpus = corpusWithBobs();
      edit(corpus);
      expect(() => validateNarrativeCorpus(corpus)).toThrow(message);
    };
    const notable = (corpus: NarrativeCorpus) =>
      (corpus.chapters[5]!.appearances as Record_[])[0]!;

    it("accepts only true (schema)", () => {
      expectInvalid((corpus) => {
        notable(corpus).notable_journey = false;
      }, /notable_journey|const/);
    });

    it("needs an arrival in a mapped system", () => {
      expectInvalid((corpus) => {
        (corpus.chapters[0]!.introducing as Record_[]).push({
          id: "location:fixture-drift",
          name: "Fixture drift",
          kind: "locale",
          map_status: "unmapped",
        });
        notable(corpus).location_id = "location:fixture-drift";
      }, "a notable journey needs an arrival in a mapped system");
    });
  });
});

describe("PDM-33 layer persistence in bobiverse.app-state.v2", () => {
  const chapters = [
    { chapter: "1.1", date: "2200", title: "", bookTitle: "Fixture" },
  ];

  it("is off by default and the default state stays default", () => {
    expect(emptyReaderProgress().mapLayers).toBeUndefined();
    expect(isDefaultReaderProgress(emptyReaderProgress())).toBe(true);
    expect(
      isDefaultReaderProgress(setBobTravelsLayer(emptyReaderProgress(), true)),
    ).toBe(false);
  });

  it("round-trips the switch through storage and drops anything but true", () => {
    window.localStorage.clear();
    persistReaderProgress(setBobTravelsLayer(emptyReaderProgress(), true));
    expect(
      JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
    ).toMatchObject({ mapLayers: { bobTravels: true } });
    expect(loadReaderProgress(chapters, []).mapLayers).toEqual({
      bobTravels: true,
    });
    persistReaderProgress(
      setBobTravelsLayer(loadReaderProgress(chapters, []), false),
    );
    expect(window.localStorage.getItem("bobiverse.app-state.v2")).toBeNull();
    for (const mapLayers of [{ bobTravels: "yes" }, [], null, 1])
      expect(
        normalizeReaderProgress({ mapLayers }, chapters, []).mapLayers,
      ).toBeUndefined();
  });

  it("keeps the layer when returning to the pre-book zero state", () => {
    const on = setBobTravelsLayer(
      { ...emptyReaderProgress(), furthestChapterRead: "1.1" },
      true,
    );
    expect(returnToZeroState(on).mapLayers).toEqual({ bobTravels: true });
    expect(returnToZeroState(on).furthestChapterRead).toBeNull();
    expect(returnToZeroState(emptyReaderProgress()).mapLayers).toBeUndefined();
    expect(returnToZeroState().mapLayers).toBeUndefined();
  });

  it("never moves either ceiling", () => {
    const progress = {
      ...emptyReaderProgress(),
      furthestChapterRead: "1.1",
      viewChapter: "1.1",
      displayDate: "2200",
    };
    const toggled = setBobTravelsLayer(progress, true);
    expect(toggled).toEqual({ ...progress, mapLayers: { bobTravels: true } });
  });
});
