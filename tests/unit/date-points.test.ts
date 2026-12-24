import { describe, expect, it } from "vitest";
import { narrativeCorpus } from "../../src/narrative/runtime";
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
  datePointKey,
  deriveDatePoints,
  eventsAtDatePoint,
} from "../../src/narrative/date-points";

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
  });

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
