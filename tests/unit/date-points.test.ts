import { describe, expect, it } from "vitest";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  prepareNarrativeCorpus,
  type NarrativeCorpus,
  type NarrativeRecord,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";
import {
  compareNarrativeChapters,
  generateNarrativeWorld,
  meaningfulNarrativeDateOptions,
  preparedNarrativeChapters,
} from "../../src/narrative/model";
import {
  changesAtDatePoint,
  chaptersAtDatePoint,
  datePointForDate,
  datePointForDateLink,
  datePointKey,
  deriveDatePoints,
  eventsAtDatePoint,
} from "../../src/narrative/date-points";
import { nearestUnclippedScroll } from "../../src/narrative/date-point-scroll";

// ADR-0044 date points, checked against the canonical corpus. Assertions use
// dates, keys and counts only, never narrative text.
const corpus = narrativeCorpus!;
const chapters = preparedNarrativeChapters(corpus).map((chapter) =>
  String(chapter.chapter),
);
const pointsAt = (readThrough: string) =>
  deriveDatePoints(meaningfulNarrativeDateOptions(corpus, readThrough));
const worldAt = (readThrough: string, date: string) =>
  generateNarrativeWorld(corpus, { readThrough, softCeiling: date });

describe("date points (ADR-0044)", () => {
  it("groups day dates into their month and keeps the year-only date apart", () => {
    const points = deriveDatePoints([
      { date: "2016", source_chapters: ["1.1"] },
      { date: "2133-06-24", source_chapters: ["1.2"] },
      { date: "2133-06-25", source_chapters: ["1.3"] },
      { date: "2133-08", source_chapters: ["1.4"] },
      { date: "2133-08-17", source_chapters: ["1.5"] },
    ]);
    expect(points.map((point) => point.key)).toEqual([
      "2016",
      "2133-06",
      "2133-08",
    ]);
    expect(points[0]).toMatchObject({ precision: "year", label: "2016" });
    expect(points[1]).toMatchObject({
      precision: "month",
      label: "June 2133",
      includesDays: true,
      dates: ["2133-06-24", "2133-06-25"],
      ceilingDate: "2133-06-25",
      sourceChapters: ["1.2", "1.3"],
    });
    // The month value ends after any day inside it, so it is the ceiling.
    expect(points[2]!.ceilingDate).toBe("2133-08");
    expect(datePointKey("2133-08-17")).toBe("2133-08");
    expect(datePointForDate(points, "2133-06-24")?.key).toBe("2133-06");
    expect(datePointForDate(points, null)).toBeNull();
  });

  it("orders points by story time, a year-only point before that year's months", () => {
    const points = deriveDatePoints([
      { date: "2134-01", source_chapters: [] },
      { date: "2133", source_chapters: [] },
      { date: "2133-02", source_chapters: [] },
    ]);
    expect(points.map((point) => point.key)).toEqual([
      "2133",
      "2133-02",
      "2134-01",
    ]);
  });

  it("never shows a date point that only a chapter after Read through carries", () => {
    let previous = new Set<string>();
    for (const readThrough of chapters) {
      const options = meaningfulNarrativeDateOptions(corpus, readThrough);
      const points = pointsAt(readThrough);
      const keys = new Set(points.map((point) => point.key));
      // Every point comes from a meaningful date up to Read through ...
      const optionKeys = new Set(options.map(({ date }) => datePointKey(date)));
      for (const key of keys) expect(optionKeys.has(key)).toBe(true);
      // ... every such date is on a point, and points only ever grow.
      for (const key of optionKeys) expect(keys.has(key)).toBe(true);
      for (const key of previous) expect(keys.has(key)).toBe(true);
      for (const point of points) {
        for (const source of point.sourceChapters)
          expect(
            compareNarrativeChapters(source, readThrough),
          ).toBeLessThanOrEqual(0);
        expect(options.some(({ date }) => date === point.ceilingDate)).toBe(
          true,
        );
      }
      previous = keys;
    }
  }, 120_000);

  it("lists on a card only chapters, events and changes from chapters up to Read through", () => {
    const sample = chapters.filter((_, index) => index % 7 === 0);
    for (const readThrough of sample) {
      const points = pointsAt(readThrough);
      const world = worldAt(readThrough, points.at(-1)!.ceilingDate);
      const read = new Set(
        chapters.filter(
          (chapter) => compareNarrativeChapters(chapter, readThrough) <= 0,
        ),
      );
      for (const point of points) {
        for (const chapter of chaptersAtDatePoint(corpus, readThrough, point))
          expect(read.has(chapter)).toBe(true);
        for (const change of changesAtDatePoint(
          corpus,
          world,
          readThrough,
          point,
        )) {
          expect(read.has(change.sourceChapter)).toBe(true);
          // Description text is never shown, only a fixed phrase.
          for (const summary of change.summaries)
            expect(summary.length).toBeGreaterThan(0);
        }
        for (const event of eventsAtDatePoint(
          corpus,
          world,
          readThrough,
          point,
        ))
          expect(event.id.startsWith("event:")).toBe(true);
      }
    }
  }, 30_000);

  it("shows the same events at a point whatever date is As of", () => {
    const readThrough = chapters.at(-1)!;
    const points = pointsAt(readThrough);
    const late = worldAt(readThrough, points.at(-1)!.ceilingDate);
    const early = worldAt(readThrough, points[0]!.ceilingDate);
    const differing = points.filter(
      (point) =>
        eventsAtDatePoint(corpus, late, readThrough, point)
          .map((event) => event.id)
          .join() !==
        eventsAtDatePoint(corpus, early, readThrough, point)
          .map((event) => event.id)
          .join(),
    );
    expect(differing.map((point) => point.key)).toEqual([]);
  });
});

it("lists exact events and change summaries at each Read through, without a later description", () => {
  const marker = "MARKER-FUTURE-DESCRIPTION-7Q";
  const fixture = createNarrativeFixtureCorpus() as NarrativeCorpus & {
    chapters: NarrativeRecord[];
  };
  fixture.chapters = [
    {
      chapter: "1.1",
      title: "Fixture March",
      summary: "A fictional character and event are introduced.",
      date: "2200-03",
      location_id: "location:earth",
      introducing: [
        { id: "species:fixture-human", name: "Fixture human" },
        {
          id: "character:fixture-alex",
          name: "Fixture Alex",
          species_id: "species:fixture-human",
          current_state: "initial state",
        },
        {
          id: "event:fixture-march",
          name: "Fixture March event",
          date: "2200-03-04",
          description: "A fictional event in March.",
          location_id: "location:earth",
        },
      ],
      appearances: [{ character_id: "character:fixture-alex", role: "lead" }],
    },
    {
      chapter: "1.2",
      title: "Fixture March again",
      summary: "A fictional later chapter revisits an earlier month.",
      date: "2200-03-20",
      location_id: "location:earth",
      appearances: [{ character_id: "character:fixture-alex", role: "lead" }],
      updates: [
        {
          entity_id: "character:fixture-alex",
          current_state: "March state",
        },
      ],
    },
    {
      chapter: "1.3",
      title: "Fixture April",
      summary: "A fictional later chapter introduces another event.",
      date: "2200-04",
      location_id: "location:earth",
      introducing: [
        {
          id: "event:fixture-april",
          name: "Fixture April event",
          date: "2200-04",
          description: "A fictional event in April.",
          location_id: "location:earth",
        },
      ],
      appearances: [{ character_id: "character:fixture-alex", role: "lead" }],
      updates: [
        {
          entity_id: "character:fixture-alex",
          current_state: "April state",
        },
      ],
    },
    {
      chapter: "1.4",
      title: "Fixture later March",
      summary: "A fictional later chapter revisits the earlier month.",
      date: "2200-03",
      location_id: "location:earth",
      appearances: [{ character_id: "character:fixture-alex", role: "lead" }],
      updates: [
        {
          entity_id: "character:fixture-alex",
          description: marker,
          current_state: "Later March state",
        },
      ],
    },
  ];
  const prepared = prepareNarrativeCorpus(fixture);
  const ids = ["1.1", "1.2", "1.3", "1.4"];
  const dump = (readThrough: string) => {
    const options = meaningfulNarrativeDateOptions(prepared, readThrough);
    const points = deriveDatePoints(options);
    const world = generateNarrativeWorld(prepared, {
      readThrough,
      softCeiling: points.at(-1)!.ceilingDate,
    });
    return points.map((point) => ({
      key: point.key,
      chapters: chaptersAtDatePoint(prepared, readThrough, point),
      events: eventsAtDatePoint(prepared, world, readThrough, point).map(
        (event) => event.id,
      ),
      changes: changesAtDatePoint(prepared, world, readThrough, point).map(
        (change) => ({
          id: change.entityId,
          summaries: change.summaries,
          chapter: change.sourceChapter,
        }),
      ),
    }));
  };
  const alex = (
    summaries: string[],
    chapter: string,
  ): { id: string; summaries: string[]; chapter: string } => ({
    id: "character:fixture-alex",
    summaries,
    chapter,
  });
  const expected: Record<string, ReturnType<typeof dump>> = {
    "1.1": [
      {
        key: "2200-03",
        chapters: ["1.1"],
        events: ["event:fixture-march"],
        changes: [],
      },
    ],
    "1.2": [
      {
        key: "2200-03",
        chapters: ["1.1", "1.2"],
        events: ["event:fixture-march"],
        changes: [alex(["March state"], "1.2")],
      },
    ],
    "1.3": [
      {
        key: "2200-03",
        chapters: ["1.1", "1.2"],
        events: ["event:fixture-march"],
        changes: [alex(["March state"], "1.2")],
      },
      {
        key: "2200-04",
        chapters: ["1.3"],
        events: ["event:fixture-april"],
        changes: [alex(["April state"], "1.3")],
      },
    ],
    "1.4": [
      {
        key: "2200-03",
        chapters: ["1.1", "1.2", "1.4"],
        events: ["event:fixture-march"],
        changes: [
          alex(
            ["March state", "Later March state", "Description updated"],
            "1.2",
          ),
        ],
      },
      {
        key: "2200-04",
        chapters: ["1.3"],
        events: ["event:fixture-april"],
        changes: [alex(["April state"], "1.3")],
      },
    ],
  };
  for (const readThrough of ids) {
    const actual = dump(readThrough);
    expect(actual).toEqual(expected[readThrough]);
    expect(JSON.stringify(actual)).not.toContain(marker);
  }
});

describe("nearestUnclippedScroll (ADR-0044 label snapping)", () => {
  // Labels every 100 px, each 60 px wide, centred in its slot.
  const labels = Array.from(
    { length: 20 },
    (_, i) => [i * 100 + 20, i * 100 + 80] as const,
  );
  const cuts = (edge: number) =>
    labels.some(([start, end]) => start < edge + 0.5 && end > edge - 0.5);

  it("leaves a position alone when neither edge cuts a label", () => {
    expect(nearestUnclippedScroll(0, 1500, 300, labels)).toBe(0);
  });

  it("moves to the nearest position where neither edge cuts a label", () => {
    for (let from = 0; from <= 1500; from += 3) {
      const target = nearestUnclippedScroll(from, 1500, 337, labels);
      expect(cuts(target) || cuts(target + 337)).toBe(false);
      expect(target).toBeGreaterThanOrEqual(0);
      expect(target).toBeLessThanOrEqual(1500);
    }
  });
});

describe("date links for year-only dates", () => {
  it("links a year-only date that is not itself a point to the earliest visible point in that year", () => {
    const last = chapters[chapters.length - 1];
    const points = pointsAt(last);
    for (const year of ["2133", "2145"]) {
      expect(datePointForDate(points, year)).toBeNull();
      const inYear = points.filter((point) => point.year === year);
      expect(inYear.length).toBeGreaterThan(0);
      expect(datePointForDateLink(points, year)?.key).toBe(inYear[0].key);
    }
  });

  it("keeps a year-only date plain when its year has no visible point", () => {
    const before = chapters.find(
      (chapter) => !pointsAt(chapter).some((point) => point.year === "2145"),
    );
    expect(before).toBeDefined();
    expect(datePointForDateLink(pointsAt(before!), "2145")).toBeNull();
  });

  it("keeps the exact point for dates that are points, and for day dates their month", () => {
    const points = pointsAt(chapters[chapters.length - 1]);
    expect(datePointForDateLink(points, "2016")?.key).toBe(
      datePointForDate(points, "2016")?.key,
    );
    const month = points.find((point) => point.key.includes("-"));
    expect(month).toBeDefined();
    expect(datePointForDateLink(points, month!.key + "-15")?.key).toBe(
      month!.key,
    );
  });
});
