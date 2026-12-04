import { describe, expect, it } from "vitest";
import {
  chapterPartNumber,
  generateNarrativeWorld,
  narrativeSchemaErrors,
  prepareNarrativeCorpus,
  projectNarrativeChapterDetail,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// BOB-20261204-6ZZE3V: optional per-book parts in books.json. Fictional data.

function withParts(parts: unknown, chapterCount?: number): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  corpus.books = {
    books: {
      "1": {
        title: "Fixture volume",
        ...(chapterCount ? { chapter_count: chapterCount } : {}),
        parts,
      },
    },
  };
  return corpus;
}

const twoParts = [
  { number: 1, first_chapter: 1 },
  { number: 2, first_chapter: 3 },
];

describe("books.json parts", () => {
  it("schema accepts ordered parts and rejects malformed ones", () => {
    const books = (parts: unknown) =>
      narrativeSchemaErrors("books_source", {
        books: { "1": { title: "Fixture", parts } },
      });
    expect(books(twoParts)).toEqual([]);
    expect(books([])).not.toEqual([]);
    expect(books([{ number: 0, first_chapter: 1 }])).not.toEqual([]);
    expect(books([{ number: 1 }])).not.toEqual([]);
    expect(books([{ number: 1, first_chapter: 1, title: "x" }])).not.toEqual(
      [],
    );
  });

  it("finds the part of a chapter and null without parts", () => {
    const books = withParts(twoParts).books.books as Record<string, unknown>;
    expect(chapterPartNumber(books, "1.1")).toBe(1);
    expect(chapterPartNumber(books, "1.2")).toBe(1);
    expect(chapterPartNumber(books, "1.3")).toBe(2);
    expect(chapterPartNumber(books, "1.40")).toBe(2);
    expect(chapterPartNumber(books, "2.1")).toBeNull();
    expect(chapterPartNumber({ "1": { title: "No parts" } }, "1.1")).toBeNull();
    expect(
      chapterPartNumber(
        { "1": { title: "Late", parts: [{ number: 2, first_chapter: 5 }] } },
        "1.1",
      ),
    ).toBeNull();
  });

  it("validation requires increasing parts within chapter_count", () => {
    expect(() => validateNarrativeCorpus(withParts(twoParts, 3))).not.toThrow();
    expect(() =>
      validateNarrativeCorpus(withParts([...twoParts].reverse())),
    ).toThrow(/parts must increase/);
    expect(() =>
      validateNarrativeCorpus(
        withParts([
          { number: 1, first_chapter: 1 },
          { number: 2, first_chapter: 1 },
        ]),
      ),
    ).toThrow(/parts must increase/);
    expect(() =>
      validateNarrativeCorpus(
        withParts([
          { number: 1, first_chapter: 1 },
          { number: 1, first_chapter: 3 },
        ]),
      ),
    ).toThrow(/parts must increase/);
    expect(() =>
      validateNarrativeCorpus(
        withParts(
          [
            { number: 1, first_chapter: 1 },
            { number: 2, first_chapter: 9 },
          ],
          3,
        ),
      ),
    ).toThrow(/past its 3 chapters/);
  });

  it("chapter details carry the part, and none when the book has none", () => {
    const prepared = prepareNarrativeCorpus(withParts(twoParts));
    const detail = (chapter: string) =>
      projectNarrativeChapterDetail(
        prepared,
        chapter,
        generateNarrativeWorld(prepared, chapter),
      ).partNumber;
    expect(detail("1.1")).toBe(1);
    expect(detail("1.3")).toBe(2);
    const plain = prepareNarrativeCorpus(createNarrativeFixtureCorpus());
    expect(
      projectNarrativeChapterDetail(
        plain,
        "1.1",
        generateNarrativeWorld(plain, "1.1"),
      ).partNumber,
    ).toBeNull();
  });
});
