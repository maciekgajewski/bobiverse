import { describe, expect, it } from "vitest";
import {
  asOfPickerSubtitle,
  asOfPillValue,
  asOfUnlockedChapters,
  revealedInLabel,
} from "../../src/narrative/as-of-view";
import { defaultBrowserGroupState } from "../../src/narrative/browser";
import { formatNarrativeDateShort } from "../../src/narrative/model";
import type {
  NarrativeChapterSummary,
  ReaderProgress,
} from "../../src/narrative/progress";

const progress = (overrides: Partial<ReaderProgress>): ReaderProgress => ({
  furthestChapterRead: "1.27",
  viewChapter: "1.12",
  displayDate: "2133-08-17",
  mode: "chapter",
  timelineZoom: 1,
  timelinePan: 0,
  browserGroups: defaultBrowserGroupState(),
  characterInspectorSections: {
    overview: true,
    lineage: false,
    travelHistory: false,
  },
  ...overrides,
});

const summary = (chapter: string): NarrativeChapterSummary => ({
  chapter,
  title: chapter.split(".")[1]!,
  date: "2133",
  bookTitle: `Fixture ${chapter.split(".")[0]}`,
});

describe("As-of view helpers (BOB-20261202-XXR0DP)", () => {
  it("abbreviates story dates by precision", () => {
    expect(formatNarrativeDateShort("2133-08-17")).toBe("17 Aug 2133");
    expect(formatNarrativeDateShort("2144-09-30")).toBe("30 Sep 2144");
    expect(formatNarrativeDateShort("2144-08")).toBe("Aug 2144");
    expect(formatNarrativeDateShort("2016")).toBe("2016");
    expect(formatNarrativeDateShort("2133-01-05")).toBe("5 Jan 2133");
  });

  it("names the viewed chapter, never its title, a short date or Pre-book", () => {
    expect(asOfPillValue(progress({}))).toBe("Chapter 1.12");
    expect(asOfPillValue(progress({ viewChapter: "1.2" }))).toBe("Chapter 1.2");
    expect(asOfPillValue(progress({ mode: "date" }))).toBe("17 Aug 2133");
    expect(
      asOfPillValue(progress({ viewChapter: null, displayDate: null })),
    ).toBe("Pre-book");
    expect(
      asOfPillValue(
        progress({
          furthestChapterRead: null,
          viewChapter: null,
          displayDate: null,
        }),
      ),
    ).toBe("Pre-book");
    // A chapter without a display date is the zero view, as the badge.
    expect(asOfPillValue(progress({ displayDate: null }))).toBe("Pre-book");
  });

  it("describes the view in the picker header with the full date", () => {
    expect(asOfPickerSubtitle(progress({}))).toBe(
      "Chapter 1.12 · 17 August 2133",
    );
    expect(asOfPickerSubtitle(progress({ mode: "date" }))).toBe(
      "Story date · 17 August 2133",
    );
    expect(
      asOfPickerSubtitle(progress({ viewChapter: null, displayDate: null })),
    ).toBe("Pre-book zero state");
  });

  it("unlocks chapters only up to Read through, in reading order", () => {
    const chapters = ["1.1", "1.2", "1.10", "1.11", "2.1", "2.2"].map(summary);
    expect(
      asOfUnlockedChapters(chapters, "1.10").map(({ chapter }) => chapter),
    ).toEqual(["1.1", "1.2", "1.10"]);
    expect(
      asOfUnlockedChapters(chapters, "2.1").map(({ chapter }) => chapter),
    ).toEqual(["1.1", "1.2", "1.10", "1.11", "2.1"]);
    expect(asOfUnlockedChapters(chapters, null)).toEqual([]);
  });

  it("labels date sources in singular and plural", () => {
    expect(revealedInLabel(["1.9"])).toBe("Revealed in Chapter 1.9");
    expect(revealedInLabel(["1.12", "1.13"])).toBe(
      "Revealed in Chapters 1.12, 1.13",
    );
    expect(revealedInLabel([])).toBe("Reader-visible source");
  });
});
