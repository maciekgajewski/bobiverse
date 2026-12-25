import {
  NO_PARTS,
  chapterLabel,
  chaptersLabel,
  type ChapterNumbering,
} from "./chapter-numbering";
import {
  compareNarrativeChapters,
  formatNarrativeDate,
  formatNarrativeDateShort,
} from "./model";
import {
  PRE_BOOK_LABEL,
  type NarrativeChapterSummary,
  type ReaderProgress,
} from "./progress";

// View helpers for the compact As-of pill and picker (BOB-20261202-XXR0DP).

/** The viewed state the pill and the picker header describe. */
export type AsOfView =
  | { kind: "zero" }
  | { kind: "chapter"; chapter: string; date: string }
  | { kind: "date"; date: string };

export function asOfView(progress: ReaderProgress): AsOfView {
  if (!progress.viewChapter || !progress.displayDate) return { kind: "zero" };
  return progress.mode === "date"
    ? { kind: "date", date: progress.displayDate }
    : {
        kind: "chapter",
        chapter: progress.viewChapter,
        date: progress.displayDate,
      };
}

/**
 * ADR-0044: in Date mode the pill and picker header name the date point, so
 * a day As of shows its month ("August 2133", not "17 August 2133").
 */
function monthOfDay(date: string): string {
  const match = /^([0-9]{4}-[0-9]{2})-[0-9]{2}(.*)$/.exec(date);
  return match ? `${match[1]}${match[2]}` : date;
}

/**
 * Pill value: "Chapter 1.12" (never the title), an abbreviated story date in
 * Date mode ("17 Aug 2133"), or "Pre-book" in the zero view.
 */
export function asOfPillValue(
  progress: ReaderProgress,
  numbering: ChapterNumbering = NO_PARTS,
): string {
  const view = asOfView(progress);
  return view.kind === "chapter"
    ? chapterLabel(numbering, view.chapter)
    : view.kind === "date"
      ? formatNarrativeDateShort(monthOfDay(view.date))
      : "Pre-book";
}

/** Picker subtitle: "Chapter 1.12 · 17 August 2133" or "Story date · …". */
export function asOfPickerSubtitle(
  progress: ReaderProgress,
  numbering: ChapterNumbering = NO_PARTS,
): string {
  const view = asOfView(progress);
  return view.kind === "chapter"
    ? `${chapterLabel(numbering, view.chapter)} · ${formatNarrativeDate(view.date)}`
    : view.kind === "date"
      ? `Story date · ${formatNarrativeDate(monthOfDay(view.date))}`
      : PRE_BOOK_LABEL;
}

/**
 * Chapters the As-of picker may offer: those at or before Read through, in
 * reading order. Nothing is offered before a Read through is set.
 */
export function asOfUnlockedChapters(
  chapters: readonly NarrativeChapterSummary[],
  readThrough: string | null,
): readonly NarrativeChapterSummary[] {
  if (!readThrough) return [];
  return chapters.filter(
    ({ chapter }) => compareNarrativeChapters(chapter, readThrough) <= 0,
  );
}

/**
 * "Revealed in Chapter 1.9" / "Revealed in Chapters 1.12, 1.13"; chapters in
 * a part read "Revealed in Book 4 · Chapter 2.1".
 */
export function revealedInLabel(
  sourceChapters: readonly string[],
  numbering: ChapterNumbering = NO_PARTS,
): string {
  return sourceChapters.length > 0
    ? `Revealed in ${chaptersLabel(numbering, sourceChapters)}`
    : "Reader-visible source";
}
