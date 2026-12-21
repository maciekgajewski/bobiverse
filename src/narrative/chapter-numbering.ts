// BOB-20261206-C74S5X & BOB-20261221-75X684: part.chapter notation for books
// split into parts.
//
// Chapter IDs stay continuous ("4.35"); a book's optional `parts` in
// `books.json` say where each part starts. Wherever the app names a chapter
// to the reader, this module is the one place that turns an ID into the
// reader-facing label: "Chapter 1.12" for a book without parts, and
// "Book 4 · Chapter 2.1" (with part.chapter notation "2.1") for Book 4's
// chapter 4.35. It is pure and has no imports, so the narrative model, the
// view helpers and the components can all use it.

/** One part of a book: its number and the continuous chapter it starts at. */
export interface BookPart {
  number: number;
  firstChapter: number;
}

/** Book number ("4") to its parts in order; a book without parts is absent. */
export type ChapterNumbering = ReadonlyMap<string, readonly BookPart[]>;

/** No book has parts: every label keeps its book-wide form. */
export const NO_PARTS: ChapterNumbering = new Map();

/** A chapter's place in its part, e.g. 4.35 is chapter 1 of part 2. */
export interface PartPosition {
  part: number;
  /** 1-based chapter number within the part. */
  chapter: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** "<part>.<part-local chapter>", e.g. "2.1" for part 2, chapter 1. */
function partChapterText(position: PartPosition): string {
  return `${position.part}.${position.chapter}`;
}

/**
 * Builds the numbering from the `books` map of `books.json` (book number to
 * entry). Malformed parts are skipped; `narrative:validate` rejects them.
 */
export function chapterNumberingFromBooks(books: unknown): ChapterNumbering {
  const numbering = new Map<string, readonly BookPart[]>();
  if (!isRecord(books)) return numbering;
  for (const [book, entry] of Object.entries(books)) {
    if (!isRecord(entry) || !Array.isArray(entry.parts)) continue;
    const parts: BookPart[] = [];
    for (const candidate of entry.parts as unknown[]) {
      if (
        isRecord(candidate) &&
        typeof candidate.number === "number" &&
        typeof candidate.first_chapter === "number"
      )
        parts.push({
          number: candidate.number,
          firstChapter: candidate.first_chapter,
        });
    }
    if (parts.length > 0) numbering.set(book, parts);
  }
  return numbering;
}

/**
 * The part and part-local chapter number of a canonical chapter ID, or null
 * when its book records no parts or the chapter precedes the first part.
 */
export function chapterPartPosition(
  numbering: ChapterNumbering,
  chapter: string,
): PartPosition | null {
  const [book, local] = chapter.split(".");
  const parts = numbering.get(book!);
  if (!parts) return null;
  const localNumber = Number(local);
  let found: BookPart | null = null;
  for (const part of parts) if (part.firstChapter <= localNumber) found = part;
  return found
    ? { part: found.number, chapter: localNumber - found.firstChapter + 1 }
    : null;
}

/**
 * The text after the word "Chapter": the book-wide reference ("1.12") for a
 * book without parts, or the part.chapter number ("2.1") otherwise.
 */
export function chapterNumberText(
  numbering: ChapterNumbering,
  chapter: string,
): string {
  const position = chapterPartPosition(numbering, chapter);
  return position ? partChapterText(position) : chapter;
}

/**
 * "Chapter 1.12", or "Book 4 · Chapter 2.1" for a chapter in a part. Naming
 * the book keeps "2.1" (Book 4, Part 2, Chapter 1) distinct from Book 2's
 * "Chapter 2.1" wherever the book is not already shown nearby.
 */
export function chapterLabel(
  numbering: ChapterNumbering,
  chapter: string,
): string {
  const position = chapterPartPosition(numbering, chapter);
  return position
    ? `Book ${chapter.split(".")[0]} · Chapter ${partChapterText(position)}`
    : `Chapter ${chapter}`;
}

/**
 * Labels for several chapters after "Revealed in" or "revealed in": one
 * label, or "Chapters 1.12, 1.13" when no chapter is in a part. With a part
 * the word "Chapters" would read wrongly, so the full labels are listed.
 */
export function chaptersLabel(
  numbering: ChapterNumbering,
  chapters: readonly string[],
): string {
  if (chapters.length === 1) return chapterLabel(numbering, chapters[0]!);
  if (chapters.some((chapter) => chapterPartPosition(numbering, chapter)))
    return chapters
      .map((chapter) => chapterLabel(numbering, chapter))
      .join(", ");
  return `Chapters ${chapters.join(", ")}`;
}

/**
 * The chapter's number within its book as the book shows it: part.chapter
 * ("2.1" for 4.35) when the book has parts, otherwise the continuous local
 * number ("12" for 1.12).
 */
export function bookChapterNumberText(
  numbering: ChapterNumbering,
  chapter: string,
): string {
  const position = chapterPartPosition(numbering, chapter);
  return position ? partChapterText(position) : chapter.split(".")[1]!;
}

/**
 * Compact chapter label: "Ch 12" for a book without parts, "Ch 2.1" for a
 * chapter in a part. Used where space is tight and the book is named nearby.
 */
export function chapterShortLabel(
  numbering: ChapterNumbering,
  chapter: string,
): string {
  return `Ch ${bookChapterNumberText(numbering, chapter)}`;
}

/**
 * "Chapter 12" within a named book, or "Chapter 2.1" for a chapter in a part.
 * For labels that already say which book ("Book 4, Chapter 2.1").
 */
export function bookChapterLabel(
  numbering: ChapterNumbering,
  chapter: string,
): string {
  return `Chapter ${bookChapterNumberText(numbering, chapter)}`;
}

/**
 * Maciej, 6 December 2026: the Read-through chapter list may show parts and
 * part-local numbers for every chapter, read or not ("the list of chapters
 * is barely a spoiler"). Unread titles stay hidden. Locked timeline entries
 * and unread chapter links do not use this flag; they keep the plain ID.
 */
export const REVEAL_PARTS_PAST_READ_THROUGH = true;

function chapterAtOrBefore(
  chapter: string,
  readThrough: string | null,
): boolean {
  if (!chapter || !readThrough) return false;
  const [aBook, aLocal] = chapter.split(".").map(Number);
  const [bBook, bLocal] = readThrough.split(".").map(Number);
  return aBook! < bBook! || (aBook === bBook && aLocal! <= bLocal!);
}

/**
 * The numbering to use when labelling `chapter` in a control that also lists
 * unread chapters (the Read-through picker and the native Read-through
 * select). With the default (Maciej, 6 December 2026) this is always
 * `numbering`. Pass `revealPastReadThrough: false` only in tests that cover
 * the earlier, rejected rule.
 */
export function numberingForReveal(
  numbering: ChapterNumbering,
  chapter: string,
  readThrough: string | null,
  revealPastReadThrough = REVEAL_PARTS_PAST_READ_THROUGH,
): ChapterNumbering {
  return revealPastReadThrough || chapterAtOrBefore(chapter, readThrough)
    ? numbering
    : NO_PARTS;
}
