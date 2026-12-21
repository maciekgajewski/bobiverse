import { describe, expect, it } from "vitest";
import books from "../../data/narrative/books.json";
import {
  NO_PARTS,
  bookChapterLabel,
  bookChapterNumberText,
  chapterLabel,
  chapterNumberText,
  chapterNumberingFromBooks,
  chapterPartPosition,
  chapterShortLabel,
  chaptersLabel,
  numberingForReveal,
  REVEAL_PARTS_PAST_READ_THROUGH,
} from "../../src/narrative/chapter-numbering";
import {
  asOfPickerSubtitle,
  asOfPillValue,
  revealedInLabel,
} from "../../src/narrative/as-of-view";
import { inspectorBreadcrumbTrail } from "../../src/narrative/breadcrumb";
import { journeyTooltip } from "../../src/narrative/journey-copy";
import {
  chapterSoftCeiling,
  generateNarrativeWorld,
  narrativeSoftCeilingLabel,
} from "../../src/narrative/model";
import {
  chapterDisplayTitle,
  chapterHeading,
  chapterReferenceLabel,
  chapterTimelineLabel,
  compactReadThroughLabel,
  readThroughLabel,
  visibleChapterTitle,
  type ReaderProgress,
} from "../../src/narrative/progress";
import { narrativeChapters } from "../../src/narrative/runtime";
import { asOfCorpus } from "../fixtures/narrative-as-of";

// BOB-20261206-C74S5X: part-local chapter numbers. Chapter IDs stay
// continuous; only the reader-facing label changes, and only for books whose
// `books.json` entry lists `parts`.

// Fixture: Book 4 as in books.json (parts start at 1 and 35, ten chapters in
// part 2 for these tests), plus an unparted Book 1 and a fixture Book 5 whose
// first part starts late (4.1 .. before the first part has no part).
const numbering = chapterNumberingFromBooks({
  "1": { title: "Unparted", chapter_count: 61 },
  "4": {
    title: "Parted",
    parts: [
      { number: 1, first_chapter: 1 },
      { number: 2, first_chapter: 35 },
    ],
  },
  "5": { title: "Late part", parts: [{ number: 1, first_chapter: 3 }] },
});

describe("chapterNumberingFromBooks", () => {
  it("lists only books with well-formed parts", () => {
    expect([...numbering.keys()]).toEqual(["4", "5"]);
    expect(chapterNumberingFromBooks(null)).toEqual(new Map());
    expect(
      chapterNumberingFromBooks({
        "4": { parts: [{ number: "1", first_chapter: 1 }, { number: 2 }] },
        "6": { parts: [] },
      }),
    ).toEqual(new Map());
  });

  it("reads the real books.json", () => {
    const real = chapterNumberingFromBooks(books.books);
    expect([...real.keys()]).toEqual(["4"]);
    expect(real.get("4")).toEqual([
      { number: 1, firstChapter: 1 },
      { number: 2, firstChapter: 35 },
    ]);
  });
});

describe("chapterPartPosition", () => {
  it("numbers the first and last chapter of each part", () => {
    expect(chapterPartPosition(numbering, "4.1")).toEqual({
      part: 1,
      chapter: 1,
    });
    expect(chapterPartPosition(numbering, "4.34")).toEqual({
      part: 1,
      chapter: 34,
    });
    expect(chapterPartPosition(numbering, "4.35")).toEqual({
      part: 2,
      chapter: 1,
    });
    expect(chapterPartPosition(numbering, "4.44")).toEqual({
      part: 2,
      chapter: 10,
    });
  });

  it("is null for a book without parts and before the first part", () => {
    expect(chapterPartPosition(numbering, "1.12")).toBeNull();
    expect(chapterPartPosition(numbering, "2.5")).toBeNull();
    expect(chapterPartPosition(numbering, "5.2")).toBeNull();
    expect(chapterPartPosition(numbering, "5.3")).toEqual({
      part: 1,
      chapter: 1,
    });
    expect(chapterPartPosition(NO_PARTS, "4.35")).toBeNull();
  });
});

describe("numberingForReveal", () => {
  it("is option B by default: every chapter gets part-local numbers", () => {
    expect(REVEAL_PARTS_PAST_READ_THROUGH).toBe(true);
    expect(numberingForReveal(numbering, "4.35", "4.35")).toBe(numbering);
    expect(numberingForReveal(numbering, "4.36", "4.35")).toBe(numbering);
    expect(numberingForReveal(numbering, "4.35", null)).toBe(numbering);
    expect(numberingForReveal(numbering, "4.35", "")).toBe(numbering);
    expect(
      chapterLabel(numberingForReveal(numbering, "4.36", "4.35"), "4.36"),
    ).toBe("Book 4 · Chapter 2.2");
  });

  it("can still hide parts past Read through when the flag is forced off", () => {
    expect(numberingForReveal(numbering, "4.36", "4.35", false)).toBe(NO_PARTS);
    expect(
      chapterLabel(
        numberingForReveal(numbering, "4.36", "4.35", false),
        "4.36",
      ),
    ).toBe("Chapter 4.36");
  });
});

describe("shared chapter labels", () => {
  it("keeps the book-wide form for a book without parts", () => {
    expect(chapterLabel(numbering, "1.12")).toBe("Chapter 1.12");
    expect(chapterNumberText(numbering, "1.12")).toBe("1.12");
    expect(bookChapterNumberText(numbering, "1.12")).toBe("12");
    expect(bookChapterLabel(numbering, "1.12")).toBe("Chapter 12");
    expect(chapterShortLabel(numbering, "1.12")).toBe("Ch 12");
    expect(chaptersLabel(numbering, ["1.12", "1.13"])).toBe(
      "Chapters 1.12, 1.13",
    );
    expect(chaptersLabel(numbering, ["1.12"])).toBe("Chapter 1.12");
  });

  it("shows the part and part-local number for a chapter in a part", () => {
    expect(chapterLabel(numbering, "4.35")).toBe("Book 4 · Chapter 2.1");
    expect(chapterLabel(numbering, "4.34")).toBe("Book 4 · Chapter 1.34");
    expect(chapterNumberText(numbering, "4.35")).toBe("2.1");
    expect(bookChapterNumberText(numbering, "4.35")).toBe("2.1");
    expect(bookChapterLabel(numbering, "4.35")).toBe("Chapter 2.1");
    expect(chapterShortLabel(numbering, "4.35")).toBe("Ch 2.1");
    expect(chaptersLabel(numbering, ["4.34", "4.35"])).toBe(
      "Book 4 · Chapter 1.34, Book 4 · Chapter 2.1",
    );
    // Mixed books still name every chapter in its own form.
    expect(chaptersLabel(numbering, ["1.2", "4.36"])).toBe(
      "Chapter 1.2, Book 4 · Chapter 2.2",
    );
  });

  it("labels Read through, compactly and in full", () => {
    expect(readThroughLabel("1.43", numbering)).toBe("Book 1 · Chapter 43");
    expect(readThroughLabel("4.35", numbering)).toBe("Book 4 · Chapter 2.1");
    expect(readThroughLabel("", numbering)).toBe("Pre-book zero state");
    expect(compactReadThroughLabel("1.43", numbering)).toBe("1 · Ch 43");
    expect(compactReadThroughLabel("4.35", numbering)).toBe("4 · Ch 2.1");
    expect(compactReadThroughLabel("", numbering)).toBe("Pre-book");
    // Without parts nothing changes, with or without the argument.
    expect(readThroughLabel("4.35")).toBe("Book 4 · Chapter 35");
    expect(compactReadThroughLabel("4.35", NO_PARTS)).toBe("4 · Ch 35");
  });

  it("builds chapter references, headings and timeline labels", () => {
    expect(chapterReferenceLabel("4.35", "Escape", numbering)).toBe(
      "Book 4 · Chapter 2.1 · Escape",
    );
    expect(chapterReferenceLabel("4.35", null, numbering)).toBe(
      "Book 4 · Chapter 2.1",
    );
    expect(chapterReferenceLabel("2.3", "Title", numbering)).toBe(
      "Chapter 2.3 · Title",
    );
    // The stored continuous prefix is stripped; the heading is the bare title.
    const titled = { chapter: "4.35", title: "35 - Escape" };
    expect(chapterDisplayTitle(titled)).toBe("Escape");
    expect(chapterHeading(titled, numbering)).toBe("Escape");
    // An untitled chapter in a part never shows its continuous number.
    const untitled = { chapter: "4.35", title: "35" };
    expect(chapterHeading(untitled, numbering)).toBe("2.1");
    expect(chapterHeading(untitled, NO_PARTS)).toBe("35");
    expect(chapterTimelineLabel(titled, numbering)).toBe("4 · Ch 2.1 — Escape");
    expect(chapterTimelineLabel(untitled, numbering)).toBe("4 · Ch 2.1");
    expect(chapterTimelineLabel(titled, NO_PARTS)).toBe("4.35 — Escape");
    expect(
      chapterTimelineLabel({ chapter: "1.3", title: "3 - Three" }, numbering),
    ).toBe("3 — Three");
    expect(
      chapterTimelineLabel({ chapter: "2.5", title: "5" }, numbering),
    ).toBe("2.5");
  });

  it("keeps the spoiler gate on titles for a chapter in a part", () => {
    const chapters = [
      { chapter: "4.34", title: "34 - Before" },
      { chapter: "4.35", title: "35 - Escape" },
    ];
    expect(visibleChapterTitle(chapters, "4.35", "4.34")).toBeNull();
    expect(visibleChapterTitle(chapters, "4.35", "4.35")).toBe("Escape");
    expect(visibleChapterTitle(chapters, "4.35", null)).toBeNull();
  });
});

describe("as-of, breadcrumb, journey and ceiling copy", () => {
  const progress = (viewChapter: string): ReaderProgress => ({
    furthestChapterRead: "4.36",
    viewChapter,
    displayDate: "2200-01-02",
    mode: "chapter",
    timelineZoom: 1,
    timelinePan: 0,
    browserGroups: {} as ReaderProgress["browserGroups"],
    characterInspectorSections: {
      overview: true,
      lineage: false,
      travelHistory: false,
    },
  });

  it("names the viewed chapter by part in the pill and picker subtitle", () => {
    expect(asOfPillValue(progress("4.35"), numbering)).toBe(
      "Book 4 · Chapter 2.1",
    );
    expect(asOfPillValue(progress("4.35"))).toBe("Chapter 4.35");
    expect(asOfPickerSubtitle(progress("4.35"), numbering)).toMatch(
      /^Book 4 · Chapter 2\.1 · /,
    );
    expect(asOfPillValue(progress("1.2"), numbering)).toBe("Chapter 1.2");
    expect(revealedInLabel(["4.35"], numbering)).toBe(
      "Revealed in Book 4 · Chapter 2.1",
    );
    expect(revealedInLabel(["1.12", "1.13"], numbering)).toBe(
      "Revealed in Chapters 1.12, 1.13",
    );
    expect(revealedInLabel([], numbering)).toBe("Reader-visible source");
  });

  it("labels a chapter selection's breadcrumb", () => {
    const world = { entities: [], activity: [], view: {} } as never;
    expect(
      inspectorBreadcrumbTrail(
        { kind: "chapter", id: "4.35" },
        world,
        [],
        numbering,
      )[0]!.label,
    ).toBe("Book 4 · Chapter 2.1");
    expect(
      inspectorBreadcrumbTrail({ kind: "chapter", id: "4.35" }, world, [])[0]!
        .label,
    ).toBe("Chapter 4.35");
  });

  it("names the soft ceiling by part in chapter view only", () => {
    const parted = chapterNumberingFromBooks({
      "1": {
        parts: [
          { number: 1, first_chapter: 1 },
          { number: 2, first_chapter: 3 },
        ],
      },
    });
    const view = (chapter: string) =>
      generateNarrativeWorld(asOfCorpus, {
        readThrough: "1.4",
        softCeiling: chapterSoftCeiling(asOfCorpus, chapter),
        chapter,
      });
    expect(narrativeSoftCeilingLabel(view("1.4"), parted)).toBe(
      "Book 1 · Chapter 2.2",
    );
    expect(narrativeSoftCeilingLabel(view("1.2"), parted)).toBe(
      "Book 1 · Chapter 1.2",
    );
    expect(narrativeSoftCeilingLabel(view("1.4"))).toBe("Chapter 1.4");
    expect(
      narrativeSoftCeilingLabel(
        generateNarrativeWorld(asOfCorpus, {
          readThrough: "1.4",
          softCeiling: "2165-03",
        }),
        parted,
      ),
    ).toBe("March 2165");
  });

  it("names the arrival chapter by part in the journey tooltip", () => {
    const journey = {
      travellers: [],
      notable: false,
      firstBobArrival: false,
      leg: {
        from_astronomy_system_id: "a",
        to_astronomy_system_id: "b",
        in_transit: false,
        arrival: { source_chapter: "4.35", effective_date: "2200-01-02" },
      },
    } as never;
    const tooltip = (n?: typeof numbering) =>
      journeyTooltip(journey, new Map(), (id) => id, "route", n).when;
    expect(tooltip(numbering)).toMatch(/^Book 4 · Chapter 2\.1 · /);
    expect(tooltip()).toMatch(/^Chapter 4\.35 · /);
  });
});

describe("real Book 4 data", () => {
  const real = chapterNumberingFromBooks(books.books);
  const book4 = narrativeChapters.filter(
    ({ chapter }) => chapter.split(".")[0] === "4",
  );

  it("numbers each part from 1, without gaps, in reading order", () => {
    expect(book4.length).toBeGreaterThan(0);
    let previous: { part: number; chapter: number } | null = null;
    for (const { chapter } of book4) {
      const position = chapterPartPosition(real, chapter)!;
      expect(position, chapter).not.toBeNull();
      const expected =
        previous && previous.part === position.part ? previous.chapter + 1 : 1;
      expect(position.chapter, chapter).toBe(expected);
      previous = position;
    }
  });

  it("never leaves a continuous number in a part-local heading", () => {
    for (const summary of book4) {
      const position = chapterPartPosition(real, summary.chapter)!;
      const heading = chapterHeading(summary, real);
      expect(heading, summary.chapter).not.toBe("");
      expect(heading, summary.chapter).not.toMatch(
        new RegExp(`^${summary.chapter.split(".")[1]}\\s*[-–—:]\\s`),
      );
      expect(chapterLabel(real, summary.chapter)).toBe(
        `Book 4 · Chapter ${position.part}.${position.chapter}`,
      );
    }
  });

  it("derives part.chapter labels for any future multi-part book from metadata", () => {
    const future = chapterNumberingFromBooks({
      "6": {
        parts: [
          { number: 1, first_chapter: 1 },
          { number: 2, first_chapter: 11 },
          { number: 3, first_chapter: 21 },
        ],
      },
    });
    expect(bookChapterNumberText(future, "6.1")).toBe("1.1");
    expect(bookChapterNumberText(future, "6.10")).toBe("1.10");
    expect(bookChapterNumberText(future, "6.11")).toBe("2.1");
    expect(bookChapterNumberText(future, "6.25")).toBe("3.5");
    expect(chapterLabel(future, "6.25")).toBe("Book 6 · Chapter 3.5");
    expect(compactReadThroughLabel("6.25", future)).toBe("6 · Ch 3.5");
    expect(
      chapterTimelineLabel({ chapter: "6.25", title: "25 - Far" }, future),
    ).toBe("6 · Ch 3.5 — Far");
  });

  it("leaves Books 1-3 unchanged", () => {
    for (const summary of narrativeChapters.filter(
      ({ chapter }) => chapter.split(".")[0] !== "4",
    ))
      expect(chapterLabel(real, summary.chapter)).toBe(
        `Chapter ${summary.chapter}`,
      );
  });
});
