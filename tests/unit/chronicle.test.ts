import { describe, expect, it } from "vitest";
import { journeyIndex, travelHistoriesFor } from "../../src/narrative/journeys";
import {
  chronicleEntries,
  chronicleView,
  type ChronicleEntry,
} from "../../src/narrative/chronicle";
import {
  generateNarrativeWorld,
  narrativeSchemaErrors,
  prepareNarrativeCorpus,
  preparedNarrativeChapters,
  type NarrativeRecord,
} from "../../src/narrative/model";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// Synthetic, fictional records only: no book text (AGENTS.md).

const alex = "character:fixture-alex";
const kai = "character:fixture-kai";
const human = "species:fixture-human";
const drive = "technology:fixture-drive";
const guild = "organization:fixture-guild";
const ship = "vessel:fixture-ship";
const eridani = "location:fixture-eridani";
const eden = "location:fixture-eden";
const landing = "event:fixture-landing";
const memorial = "event:fixture-memorial";
const moon = "location:fixture-eden-moon";
const survey = "event:fixture-moon-survey";

function chapter(
  id: string,
  date: string,
  location: string,
  extra: NarrativeRecord = {},
): NarrativeRecord {
  return {
    chapter: id,
    title: `Fixture chapter ${id}`,
    summary: "A fictional chapter for Chronicle tests.",
    date,
    location_id: location,
    ...extra,
  };
}

function fixtureChapters(): NarrativeRecord[] {
  return [
    chapter("1.1", "2200-01", "location:earth", {
      introducing: [
        { id: human, name: "Fixture human" },
        {
          id: alex,
          name: "Fixture Alex",
          species_id: human,
          current_state: "Awake in a fixture lab.",
        },
        { id: drive, name: "Fixture drive", description: "A test drive." },
        { id: guild, name: "Fixture guild", description: "A test guild." },
      ],
      appearances: [{ character_id: alex, role: "lead" }],
    }),
    chapter("1.2", "2200-03", "location:earth", {
      introducing: [
        {
          id: kai,
          name: "Fixture Kai",
          species_id: human,
          parent_id: alex,
          current_state: "Newly made.",
        },
        {
          id: eridani,
          name: "Fixture Eridani",
          kind: "star_system",
          astronomy_object_id: "stellar-system-005582",
        },
      ],
      updates: [{ entity_id: drive, description: "A rewritten test drive." }],
      appearances: [
        { character_id: alex, role: "lead" },
        { character_id: kai, role: "other" },
      ],
      mentions: [guild],
    }),
    chapter("1.3", "2200-06", eridani, {
      introducing: [
        {
          id: eden,
          name: "Fixture Eden",
          kind: "planet",
          parent_location_id: eridani,
          parent_relation: "orbits",
          colony_of: [human],
        },
        { id: ship, name: "Fixture ship", description: "A test vessel." },
        {
          id: landing,
          name: "Fixture landing",
          description: "A test event.",
          date: "2200-05",
          location_id: eden,
          participant_ids: [alex],
        },
      ],
      updates: [
        {
          entity_id: drive,
          milestone: "Version 2 rolled out",
          description: "The second test drive.",
        },
      ],
      appearances: [
        { character_id: alex, role: "lead", location_id: eden },
        { character_id: kai, role: "other", location_id: "location:earth" },
      ],
      mentions: [guild],
    }),
    chapter("1.4", "2200-08", "location:earth", {
      introducing: [
        {
          id: memorial,
          name: "Fixture memorial",
          description: "An undated test event.",
          location_id: "location:earth",
          participant_ids: [kai],
        },
      ],
      updates: [
        // Back-dated: it belongs between 1.1 and 1.2 in story time.
        {
          entity_id: alex,
          effective_date: "2200-02",
          current_state: "Remembered as restless.",
        },
        { entity_id: kai, name: "Fixture Kai Prime" },
      ],
      appearances: [
        { character_id: kai, role: "lead" },
        // A stop at the star, not the system: no visitor entry (D7), but a
        // cross-system move from Fixture Eridani.
        { character_id: alex, role: "other", location_id: "location:sol" },
      ],
      mentions: [drive, ship],
    }),
    chapter("1.5", "2200-10", "location:earth", {
      introducing: [
        {
          id: moon,
          name: "Fixture Eden moon",
          kind: "moon",
          parent_location_id: eden,
          parent_relation: "orbits",
        },
        {
          id: survey,
          name: "Fixture moon survey",
          description: "A test event on a moon.",
          date: "2200-09",
          location_id: moon,
          participant_ids: [kai],
        },
      ],
      updates: [
        { entity_id: kai, current_state: "Beyond Read through." },
        // Later event writes: a new participant and a date.
        { entity_id: landing, participant_ids: [alex, kai] },
        { entity_id: memorial, date: "2200-07" },
      ],
      appearances: [{ character_id: kai, role: "lead" }],
    }),
  ];
}

function prepared() {
  const corpus = createNarrativeFixtureCorpus();
  corpus.chapters = fixtureChapters();
  corpus.knownAstronomyObjectIds = [
    ...corpus.knownAstronomyObjectIds,
    "stellar-system-005582",
  ];
  return prepareNarrativeCorpus(corpus);
}

const corpus = prepared();

function lines(entries: readonly ChronicleEntry[]): string[] {
  return entries.map(
    (entry) =>
      `${entry.sourceChapter ?? "-"} ${entry.date ?? "-"} ${entry.segments
        .map((segment) =>
          "text" in segment ? segment.text : `[${segment.name}]`,
        )
        .join("")}`,
  );
}

function at(readThrough: string, entityId: string): string[] {
  return lines(chronicleEntries(corpus, readThrough, entityId));
}

describe("chronicleEntries: all seven entity types", () => {
  it("character: introduction, state, back-dated state, lineage, event, placed by chapter (D3)", () => {
    expect(at("1.4", alex)).toEqual([
      "1.1 2200-01 Introduced at [Earth]",
      "1.4 2200-02 State",
      "1.2 2200-03 Child: [Fixture Kai Prime]",
      "1.3 2200-05 Takes part in [Fixture landing] at [Fixture Eden]",
    ]);
    const alexEntries = chronicleEntries(corpus, "1.4", alex);
    expect(alexEntries[0]!.detail).toBe("Awake in a fixture lab.");
    expect(alexEntries[1]!.detail).toBe("Remembered as restless.");
  });

  it("character: lineage, rename and undated event on the child", () => {
    expect(at("1.4", kai)).toEqual([
      "1.2 2200-03 Introduced at [Earth]",
      "1.2 2200-03 Child of [Fixture Alex]",
      "1.4 2200-08 Takes part in [Fixture memorial] at [Earth]",
      "1.4 2200-08 Renamed to Fixture Kai Prime at [Earth]",
    ]);
  });

  it("does not add a duplicate lineage entry when an update restates parent_id", () => {
    const raw = createNarrativeFixtureCorpus();
    raw.chapters = fixtureChapters();
    raw.knownAstronomyObjectIds = [
      ...raw.knownAstronomyObjectIds,
      "stellar-system-005582",
    ];
    const chapter = raw.chapters.find((entry) => entry.chapter === "1.3")!;
    const existing = (chapter.updates as Record<string, unknown>[]) ?? [];
    chapter.updates = [...existing, { entity_id: kai, parent_id: alex }];
    const restated = prepareNarrativeCorpus(raw);
    const childOf = (id: string) =>
      lines(chronicleEntries(restated, "1.4", id)).filter((line) =>
        /Child of|Child:/.test(line),
      );
    expect(childOf(kai)).toEqual(["1.2 2200-03 Child of [Fixture Alex]"]);
    expect(childOf(alex).filter((line) => /Child:/.test(line))).toEqual([
      "1.2 2200-03 Child: [Fixture Kai Prime]",
    ]);
  });

  it("species: introduction and settlement", () => {
    expect(at("1.4", human)).toEqual([
      "1.1 2200-01 Introduced",
      "1.3 2200-06 Settles [Fixture Eden]",
    ]);
  });

  it("technology: only inception and milestones (D1), no mentions or rewrites", () => {
    const entries = chronicleEntries(corpus, "1.4", drive);
    expect(lines(entries)).toEqual([
      "1.1 2200-01 Inception",
      "1.3 2200-06 Major update",
    ]);
    expect(entries.map((entry) => entry.kind)).toEqual([
      "introduced",
      "milestone",
    ]);
    expect(entries[1]!.detail).toBe("Version 2 rolled out");
  });

  it("organization: one entry per chapter mention (D6)", () => {
    expect(at("1.4", guild)).toEqual([
      "1.1 2200-01 Introduced",
      "1.2 2200-03 Mentioned",
      "1.3 2200-06 Mentioned",
    ]);
  });

  it("vessel: introduction and mention", () => {
    expect(at("1.4", ship)).toEqual([
      "1.3 2200-06 Introduced",
      "1.4 2200-08 Mentioned",
    ]);
  });

  it("event: occurrence with place and participants, undated takes its chapter date", () => {
    expect(at("1.4", landing)).toEqual([
      "1.3 2200-05 Takes place at [Fixture Eden] with [Fixture Alex]",
    ]);
    const [undated] = chronicleEntries(corpus, "1.4", memorial);
    expect(undated!.date).toBe("2200-08");
    expect(undated!.datedByChapter).toBe(true);
  });

  it("location: zero-state entities are known before the books", () => {
    const [first] = chronicleEntries(corpus, "1.4", "location:earth");
    expect(first).toMatchObject({
      kind: "before_books",
      date: null,
      sourceChapter: null,
    });
  });
});

describe("D7: star systems versus planets", () => {
  it("a star system lists arrivals, departures and events, never routine visits", () => {
    expect(at("1.4", eridani)).toEqual([
      "1.2 2200-03 Introduced",
      "1.3 2200-05 Event: [Fixture landing] on [Fixture Eden]",
      "1.3 2200-06 [Fixture Alex] arrives from [Solar System]",
      "1.4 2200-08 [Fixture Alex] leaves for [Solar System]",
    ]);
    expect(at("1.4", "location:solar-system")).toEqual([
      "- - Known before the books",
      "1.3 2200-06 [Fixture Alex] leaves for [Fixture Eridani]",
      "1.4 2200-08 Event: [Fixture memorial] on [Earth]",
      "1.4 2200-08 [Fixture Alex] arrives from [Fixture Eridani]",
    ]);
  });

  it("a star lists no routine visits either", () => {
    // Fixture chapter 1.4 has an appearance at location:sol (the star).
    expect(
      chronicleEntries(corpus, "1.4", "location:sol").map((e) => e.kind),
    ).toEqual(["before_books"]);
  });

  it("a planet keeps its per-chapter visitor list, events and settlement", () => {
    expect(at("1.4", eden)).toEqual([
      "1.3 2200-05 Event: [Fixture landing]",
      "1.3 2200-06 Introduced",
      "1.3 2200-06 Settled by [Fixture human]",
      "1.3 2200-06 Visited by [Fixture Alex]",
    ]);
    const earth = at("1.4", "location:earth");
    expect(earth).toContain(
      "1.2 2200-03 Visited by [Fixture Alex], [Fixture Kai Prime]",
    );
    expect(earth).toContain("1.4 2200-08 Event: [Fixture memorial]");
  });
});

describe("hard ceiling and ordering", () => {
  it("nothing after Read through exists; names resolve as of Read through", () => {
    expect(at("1.3", kai)).toEqual([
      "1.2 2200-03 Introduced at [Earth]",
      "1.2 2200-03 Child of [Fixture Alex]",
    ]);
    expect(at("1.3", alex)).toContain("1.2 2200-03 Child: [Fixture Kai]");
    expect(at("1.3", alex)).not.toContain("1.4 2200-02 State");
    expect(at("1.5", kai).at(-1)).toBe("1.5 2200-10 State at [Earth]");
  });

  it("excludes mentions, milestones, events, moon roll-ups and moves after Read through", () => {
    // Mention (1.4).
    expect(at("1.3", ship)).toEqual(["1.3 2200-06 Introduced"]);
    expect(at("1.4", ship)).toContain("1.4 2200-08 Mentioned");
    // Technology milestone (1.3).
    expect(at("1.2", drive)).toEqual(["1.1 2200-01 Inception"]);
    // Event (1.4): on the event, its participant and its place.
    expect(chronicleEntries(corpus, "1.3", memorial)).toEqual([]);
    expect(at("1.3", kai).join()).not.toContain("Fixture memorial");
    expect(at("1.3", "location:earth").join()).not.toContain(
      "Fixture memorial",
    );
    expect(at("1.3", "location:solar-system").join()).not.toContain(
      "Fixture memorial",
    );
    // Moon roll-up into the star system (1.5).
    expect(at("1.4", eridani).join()).not.toContain("Fixture moon survey");
    expect(at("1.5", eridani)).toContain(
      "1.5 2200-09 Event: [Fixture moon survey] on [Fixture Eden moon]",
    );
    expect(at("1.5", moon)).toContain(
      "1.5 2200-09 Event: [Fixture moon survey]",
    );
    // Cross-system move (1.4).
    expect(at("1.3", "location:solar-system").join()).not.toContain("arrives");
    expect(at("1.3", eridani).join()).not.toContain("leaves for");
  });

  it("credits an event update to the chapter that reveals it", () => {
    // A participant added in 1.5 to an event introduced in 1.3.
    expect(at("1.4", kai).join()).not.toContain("Fixture landing");
    expect(at("1.5", kai)).toContain(
      "1.5 2200-05 Takes part in [Fixture landing] at [Fixture Eden]",
    );
    expect(at("1.5", alex)).toContain(
      "1.3 2200-05 Takes part in [Fixture landing] at [Fixture Eden]",
    );
    expect(at("1.4", landing)).toEqual([
      "1.3 2200-05 Takes place at [Fixture Eden] with [Fixture Alex]",
    ]);
    expect(at("1.5", landing)).toEqual([
      "1.5 2200-05 Takes place at [Fixture Eden] with [Fixture Alex], [Fixture Kai Prime]",
    ]);
    // A date given in 1.5 to an event introduced undated in 1.4.
    expect(at("1.4", "location:earth")).toContain(
      "1.4 2200-08 Event: [Fixture memorial]",
    );
    expect(at("1.5", "location:earth")).toContain(
      "1.5 2200-07 Event: [Fixture memorial]",
    );
    const [dated] = chronicleEntries(corpus, "1.5", memorial);
    expect(dated!.datedByChapter).toBe(false);
  });

  it("orders by story date, not chapter order, and undated facts by chapter date", () => {
    const dates = chronicleEntries(corpus, "1.5", "location:earth")
      .map((entry) => entry.date)
      .filter((date): date is string => date !== null);
    expect(dates).toEqual([...dates].sort());
  });

  it("is memoized per Read through", () => {
    expect(chronicleEntries(corpus, "1.4", alex)).toBe(
      chronicleEntries(corpus, "1.4", alex),
    );
  });

  it("unknown ids have an empty Chronicle", () => {
    expect(chronicleEntries(corpus, "1.4", "character:nobody")).toEqual([]);
  });
});

describe("chronicleView (D2): entries after the viewed point", () => {
  it("splits at the soft ceiling and keeps later entries", () => {
    const world = generateNarrativeWorld(corpus, {
      readThrough: "1.4",
      softCeiling: "2200-03",
    });
    const view = chronicleView(corpus, world, alex)!;
    expect(lines(view.earlier)).toEqual([
      "1.1 2200-01 Introduced at [Earth]",
      "1.4 2200-02 State",
      "1.2 2200-03 Child: [Fixture Kai Prime]",
    ]);
    expect(lines(view.later)).toEqual([
      "1.3 2200-05 Takes part in [Fixture landing] at [Fixture Eden]",
    ]);
  });

  it("has no later entries when the soft ceiling is Read through", () => {
    const world = generateNarrativeWorld(corpus, "1.4");
    const view = chronicleView(corpus, world, alex)!;
    expect(view.later).toEqual([]);
    expect(view.earlier).toHaveLength(4);
  });
});

describe("real corpus performance (design §9)", () => {
  it("builds every card in under 10 ms each", () => {
    const real = narrativeCorpus;
    expect(real).not.toBeNull();
    const chapters = preparedNarrativeChapters(real!);
    const last = String(chapters.at(-1)!.chapter);
    const ids = new Set<string>();
    for (const item of chapters)
      for (const record of (item.introducing ?? []) as NarrativeRecord[])
        ids.add(String(record.id));
    // The one-pass index for this Read through, shared by every card.
    let started = performance.now();
    chronicleEntries(real!, last, "location:solar-system");
    const indexMs = performance.now() - started;
    let worst = 0;
    for (const id of ids) {
      started = performance.now();
      chronicleEntries(real!, last, id);
      worst = Math.max(worst, performance.now() - started);
    }
    expect(ids.size).toBeGreaterThan(100);
    expect(worst).toBeLessThan(10);
    // Generous bound for loaded CI machines; about 8 ms locally.
    expect(indexMs).toBeLessThan(250);
  });
});

describe("technology milestone field (ADR-0036)", () => {
  it("is update metadata, never a projected property", () => {
    const world = generateNarrativeWorld(corpus, "1.4");
    const technology = world.entities.find((entity) => entity.id === drive);
    expect(technology).toBeDefined();
    expect(technology).not.toHaveProperty("milestone");
  });

  it("validates the label in the schema", () => {
    const errors = (milestone: unknown) =>
      narrativeSchemaErrors("technology_update", {
        entity_id: drive,
        milestone,
        description: "The second test drive.",
      });
    expect(errors("x".repeat(80))).toEqual([]);
    expect(errors("x".repeat(81))).not.toEqual([]);
    expect(errors("")).not.toEqual([]);
    expect(errors("Version [2")).not.toEqual([]);
    expect(errors("Version 2]")).not.toEqual([]);
    expect(errors(2)).not.toEqual([]);
    expect(errors(null)).not.toEqual([]);
    // Never stands alone: the update still writes name or description.
    expect(
      narrativeSchemaErrors("technology_update", {
        entity_id: drive,
        milestone: "Version 2",
      }),
    ).not.toEqual([]);
  });

  it("is rejected on any update other than a technology update", () => {
    const withUpdate = (update: NarrativeRecord) => ({
      chapter: "1.2",
      title: "Fixture schema",
      summary: "A fictional schema-validation fixture.",
      date: "2200-03",
      location_id: "location:earth",
      updates: [update],
    });
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        withUpdate({ entity_id: alex, current_state: "Fine." }),
      ),
    ).toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        withUpdate({
          entity_id: alex,
          current_state: "Fine.",
          milestone: "Version 2",
        }),
      ),
    ).not.toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        withUpdate({
          entity_id: guild,
          description: "A renamed guild.",
          milestone: "Version 2",
        }),
      ),
    ).not.toEqual([]);
  });

  it("rejects inline links in the label when preparing the corpus", () => {
    const raw = createNarrativeFixtureCorpus();
    raw.chapters = fixtureChapters().slice(0, 2);
    raw.chapters.push(
      chapter("1.3", "2200-06", "location:earth", {
        updates: [
          {
            entity_id: drive,
            milestone: "Version [[technology:fixture-drive|2]]",
            description: "The second test drive.",
          },
        ],
      }),
    );
    raw.knownAstronomyObjectIds = [
      ...raw.knownAstronomyObjectIds,
      "stellar-system-005582",
    ];
    expect(() => prepareNarrativeCorpus(raw)).toThrow(/milestone/);
  });
});

describe("ADR-0038: arrivals and departures link their journey", () => {
  it("names the arrival stop's journey on both entries, resolvable in the same projection", () => {
    const entries = [
      ...chronicleEntries(corpus, "1.4", eridani),
      ...chronicleEntries(corpus, "1.4", "location:solar-system"),
    ].filter((entry) => entry.kind === "arrival" || entry.kind === "departure");
    expect(entries).toHaveLength(4);
    const world = generateNarrativeWorld(corpus, "1.4");
    const journeys = journeyIndex(world, travelHistoriesFor(corpus, world));
    for (const entry of entries) {
      expect(
        entry.journeyId?.startsWith(`${alex}@${entry.sourceChapter}#`),
      ).toBe(true);
      expect(journeys.has(entry.journeyId!)).toBe(true);
    }
    const arrival = entries.find(
      (entry) => entry.kind === "arrival" && entry.sourceChapter === "1.3",
    )!;
    const departure = entries.find(
      (entry) => entry.kind === "departure" && entry.sourceChapter === "1.3",
    )!;
    expect(departure.journeyId).toBe(arrival.journeyId);
    expect(
      chronicleEntries(corpus, "1.4", alex).some((entry) => entry.journeyId),
    ).toBe(false);
  });
});
