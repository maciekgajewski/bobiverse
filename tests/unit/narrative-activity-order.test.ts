import { describe, expect, it } from "vitest";
import { isKnownAtCeiling } from "../../src/narrative/ceiling";
import {
  chapterSoftCeiling,
  collectNarrativeActivity,
  generateNarrativeWorld,
  meaningfulNarrativeDateOptions,
  orderNarrativeActivity,
  preparedNarrativeChapters,
  type NarrativeActivity,
} from "../../src/narrative/model";
import { narrativeCorpus } from "../../src/narrative/runtime";

// Reference implementation: a faithful reimplementation of the
// pre-BOB-20261114-JD5VFR activity ordering at c8ce3cc, with helpers renamed
// (repeated scan, dates re-parsed on every comparison), so the topological
// sort can be checked against it on the real corpus. Not a literal copy.
const referenceDatePattern =
  /^(?<year>[1-9][0-9]{3})(?:-(?<month>0[1-9]|1[0-2])(?:-(?<day>0[1-9]|[12][0-9]|3[01]))?)?(?:\.(?<suffix>0|[1-9][0-9]*))?$/;

interface ReferenceDate {
  year: number;
  month: number | null;
  day: number | null;
  suffix: bigint;
  precision: "year" | "month" | "day";
}

function referenceIsLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function referenceDaysInMonth(year: number, month: number): number {
  return [
    31,
    referenceIsLeapYear(year) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1]!;
}

function referenceParseDate(value: string): ReferenceDate {
  const match = referenceDatePattern.exec(value);
  if (!match?.groups) throw new Error(`Invalid narrative date: ${value}.`);
  const year = Number(match.groups.year);
  const month = match.groups.month ? Number(match.groups.month) : null;
  const day = match.groups.day ? Number(match.groups.day) : null;
  if (day !== null && month !== null && day > referenceDaysInMonth(year, month))
    throw new Error(`Invalid Gregorian narrative date: ${value}.`);
  return {
    year,
    month,
    day,
    suffix: BigInt(match.groups.suffix ?? "0"),
    precision: day !== null ? "day" : month !== null ? "month" : "year",
  };
}

function referenceRange(date: ReferenceDate): [number, number] {
  const start =
    Date.UTC(date.year, (date.month ?? 1) - 1, date.day ?? 1) / 86400000;
  if (date.precision === "day") return [start, start];
  if (date.precision === "month")
    return [
      start,
      Date.UTC(
        date.year,
        date.month! - 1,
        referenceDaysInMonth(date.year, date.month!),
      ) / 86400000,
    ];
  return [start, Date.UTC(date.year, 11, 31) / 86400000];
}

function referenceCompareDates(left: string, right: string): number | null {
  const leftDate = referenceParseDate(left);
  const rightDate = referenceParseDate(right);
  const [leftStart, leftEnd] = referenceRange(leftDate);
  const [rightStart, rightEnd] = referenceRange(rightDate);
  if (leftEnd < rightStart) return -1;
  if (rightEnd < leftStart) return 1;
  if (leftDate.precision !== rightDate.precision || leftStart !== rightStart)
    return null;
  return leftDate.suffix < rightDate.suffix
    ? -1
    : leftDate.suffix > rightDate.suffix
      ? 1
      : 0;
}

function referenceCompareChapters(left: string, right: string): number {
  const [leftBook, leftChapter] = left.split(".").map(Number);
  const [rightBook, rightChapter] = right.split(".").map(Number);
  return leftBook! - rightBook! || leftChapter! - rightChapter!;
}

function referenceCompareMoments(
  left: { date: string; sourceChapter: string },
  right: { date: string; sourceChapter: string },
): number | null {
  const dateOrdering = referenceCompareDates(left.date, right.date);
  return dateOrdering !== null && dateOrdering !== 0
    ? dateOrdering
    : referenceCompareChapters(left.sourceChapter, right.sourceChapter);
}

function referenceTieOrder(
  left: NarrativeActivity,
  right: NarrativeActivity,
): number {
  return (
    referenceCompareChapters(left.source_chapter, right.source_chapter) ||
    (left.effective_date ?? "").localeCompare(right.effective_date ?? "") ||
    left.entity_id.localeCompare(right.entity_id)
  );
}

function referencePrecedes(
  left: NarrativeActivity,
  right: NarrativeActivity,
): boolean {
  if (!left.effective_date || !right.effective_date) return false;
  const ordering = referenceCompareMoments(
    { date: left.effective_date, sourceChapter: left.source_chapter },
    { date: right.effective_date, sourceChapter: right.source_chapter },
  );
  return ordering !== null && ordering < 0;
}

// The predicate is pure, so the corpus test memoizes it per record pair to
// keep the cubic scan affordable; the scan itself is unchanged.
type Precedes = (left: NarrativeActivity, right: NarrativeActivity) => boolean;

function memoizedReferencePrecedes(): Precedes {
  const capacity = 4096;
  const indexes = new Map<string, number>();
  const recordIndexes = new WeakMap<NarrativeActivity, number>();
  // 0: not computed, 1: false, 2: true.
  const results = new Uint8Array(capacity * capacity);
  const indexOf = (record: NarrativeActivity) => {
    let index = recordIndexes.get(record);
    if (index === undefined) {
      const key = activityKey(record);
      index = indexes.get(key);
      if (index === undefined) {
        index = indexes.size;
        if (index >= capacity) throw new Error("Reference memo is full.");
        indexes.set(key, index);
      }
      recordIndexes.set(record, index);
    }
    return index;
  };
  return (left, right) => {
    const pair = indexOf(left) * capacity + indexOf(right);
    if (results[pair] === 0)
      results[pair] = referencePrecedes(left, right) ? 2 : 1;
    return results[pair] === 2;
  };
}

function referenceOrderRepeatedScan(
  records: NarrativeActivity[],
  precedes: Precedes = referencePrecedes,
): NarrativeActivity[] {
  const remaining = [...records];
  const ordered: NarrativeActivity[] = [];
  while (remaining.length > 0) {
    const available = remaining
      .filter(
        (candidate) =>
          !remaining.some(
            (other) => other !== candidate && precedes(other, candidate),
          ),
      )
      .sort(referenceTieOrder);
    const next = available[0];
    if (!next) {
      throw new Error("Narrative activity ordering contains a cycle.");
    }
    ordered.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return ordered;
}

// Equivalent incremental form of the repeated scan: at every step the
// available set is the remaining records with no predecessor still
// remaining, and the same tie-order minimum is picked. Edge construction
// is O(n²) precedes queries instead of a cubic rescan of the remainder.
function referenceOrder(
  records: NarrativeActivity[],
  precedes: Precedes = referencePrecedes,
): NarrativeActivity[] {
  const count = records.length;
  if (count === 0) return [];
  const indegree = new Int32Array(count);
  const successors: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < count; i += 1) {
    const left = records[i]!;
    for (let j = 0; j < count; j += 1) {
      if (i === j) continue;
      if (precedes(left, records[j]!)) {
        indegree[j] += 1;
        successors[i]!.push(j);
      }
    }
  }
  // Same pick as the rescan (tie-order minimum, lower index on an exact
  // tie) but the ready set is maintained incrementally so each prefix is
  // not an O(n²) rescan of the remainder.
  const ready: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (indegree[i] === 0) ready.push(i);
  }
  const ordered: NarrativeActivity[] = [];
  while (ordered.length < count) {
    if (ready.length === 0) {
      throw new Error("Narrative activity ordering contains a cycle.");
    }
    let best = 0;
    for (let i = 1; i < ready.length; i += 1) {
      const ordering = referenceTieOrder(
        records[ready[i]!]!,
        records[ready[best]!]!,
      );
      if (ordering < 0 || (ordering === 0 && ready[i]! < ready[best]!))
        best = i;
    }
    const next = ready.splice(best, 1)[0]!;
    ordered.push(records[next]!);
    for (const successor of successors[next]!) {
      indegree[successor] -= 1;
      if (indegree[successor] === 0) ready.push(successor);
    }
  }
  return ordered;
}

const activityKey = (activity: NarrativeActivity) =>
  `${activity.entity_id}|${activity.source_chapter}|${activity.effective_date ?? ""}`;

function expectSameActivityRecords(
  actual: readonly NarrativeActivity[],
  expected: readonly NarrativeActivity[],
  message?: string,
): void {
  expect(actual, message).toHaveLength(expected.length);
  actual.forEach((record, index) => {
    expect(record, message).toBe(expected[index]);
  });
}

function activity(
  entityId: string,
  sourceChapter: string,
  effectiveDate: string | null,
): NarrativeActivity {
  return {
    entity_id: entityId,
    source_chapter: sourceChapter,
    effective_date: effectiveDate,
    reasons: ["mention"],
  } as NarrativeActivity;
}

describe("narrative activity ordering", () => {
  if (!narrativeCorpus)
    throw new Error("Canonical narrative preparation failed.");
  const corpus = narrativeCorpus;
  const chapters = preparedNarrativeChapters(corpus);
  const chapterDates = new Map(
    chapters.map((chapter) => [String(chapter.chapter), String(chapter.date)]),
  );

  it("matches the reference repeated-scan order for every chapter", () => {
    let compared = 0;
    const precedes = memoizedReferencePrecedes();
    // Full world generation (entity projection plus schema) is the expensive
    // part and is checked at the first and last chapter of each book — the
    // prefix boundaries where the visible set and soft ceiling change most.
    // Production vs reference *order* is still compared for every chapter.
    const worldCheckChapters = new Set<string>();
    for (let index = 0; index < chapters.length; index += 1) {
      const chapter = String(chapters[index]!.chapter);
      const prev =
        index > 0 ? String(chapters[index - 1]!.chapter).split(".")[0] : null;
      const next =
        index + 1 < chapters.length
          ? String(chapters[index + 1]!.chapter).split(".")[0]
          : null;
      const book = chapter.split(".")[0];
      if (prev !== book || next !== book) worldCheckChapters.add(chapter);
    }
    // collect() walks the prefix from scratch, so N prefixes would be
    // quadratic. Records are tagged with the chapter that produced them
    // and earlier prefixes do not depend on later chapters, so one full
    // collect can be filtered. A mid-corpus fresh collect guards that.
    const allCollected = collectNarrativeActivity(
      corpus.zeroState,
      chapters,
      corpus.knownAstronomyObjectIds,
    );
    const midCount = Math.min(20, chapters.length);
    const midVisible = chapters.slice(0, midCount);
    const midIds = new Set(
      midVisible.map((chapter) => String(chapter.chapter)),
    );
    expect(
      collectNarrativeActivity(
        corpus.zeroState,
        midVisible,
        corpus.knownAstronomyObjectIds,
      ).map(activityKey),
      `filter-prefix-${String(midVisible.at(-1)!.chapter)}`,
    ).toEqual(
      allCollected
        .filter((record) => midIds.has(record.source_chapter))
        .map(activityKey),
    );
    for (let index = 0; index < chapters.length; index += 1) {
      const visible = chapters.slice(0, index + 1);
      const chapter = String(visible.at(-1)!.chapter);
      const visibleIds = new Set(visible.map((entry) => String(entry.chapter)));
      const collected = allCollected.filter((record) =>
        visibleIds.has(record.source_chapter),
      );
      const reference = referenceOrder(collected, precedes);
      expectSameActivityRecords(
        orderNarrativeActivity(collected),
        reference,
        chapter,
      );
      // The world keeps the same order, cut at the chapter's soft ceiling;
      // undated activity takes its source chapter's date (rule (c)).
      if (worldCheckChapters.has(chapter)) {
        const softCeiling = chapterSoftCeiling(corpus, chapter);
        expect(
          generateNarrativeWorld(corpus, chapter).activity.map(activityKey),
          chapter,
        ).toEqual(
          reference
            .filter((record) =>
              isKnownAtCeiling(
                record.effective_date ??
                  chapterDates.get(record.source_chapter)!,
                softCeiling,
              ),
            )
            .map(activityKey),
        );
      }
      compared += 1;
    }
    expect(compared).toBe(chapters.length);
    // Local observation (piotr, isolated, Book 3 through 3.70, 208
    // chapters): 58s with one collect+world per chapter; 31.9s after
    // sharing one collect, incremental ready-set reference order, and
    // book-boundary world checks. Every chapter's production vs reference
    // order is still compared. 90s leaves headroom through about 3.76
    // under load (the Extractor timed out the previous 58s path at 90s).
  }, 90_000);

  it("ignores input order apart from exact ties", () => {
    const visible = chapters.slice(0, 20);
    const collected = collectNarrativeActivity(
      corpus.zeroState,
      visible,
      corpus.knownAstronomyObjectIds,
    );
    expect(orderNarrativeActivity([...collected].reverse())).toEqual(
      orderNarrativeActivity(collected),
    );
  });

  it("agrees with the cubic repeated-scan reference on a mid-corpus prefix", () => {
    const visible = chapters.slice(0, 20);
    const collected = collectNarrativeActivity(
      corpus.zeroState,
      visible,
      corpus.knownAstronomyObjectIds,
    );
    const precedes = memoizedReferencePrecedes();
    expectSameActivityRecords(
      referenceOrder(collected, precedes),
      referenceOrderRepeatedScan(collected, precedes),
    );
  });

  it("matches the reference with undated records mixed in", () => {
    const records = [
      activity("character:c", "1.3", "2134"),
      activity("character:b", "1.2", "2134-05-02"),
      activity("character:a", "1.1", "2134-05-01"),
      activity("character:d", "1.1", null),
      activity("character:e", "1.1", null),
    ];
    expect(orderNarrativeActivity(records).map(activityKey)).toEqual(
      referenceOrder(records).map(activityKey),
    );
    expect(referenceOrder(records).map(activityKey)).toEqual(
      referenceOrderRepeatedScan(records).map(activityKey),
    );
  });

  it("rejects a precedence cycle like the reference", () => {
    // Dated precedence can cycle across precisions: the year overlaps both
    // days, so it falls back to chapter order (after 1.1, before 1.3), while
    // the May day precedes the June day by date.
    const records = [
      activity("character:a", "1.2", "2134"),
      activity("character:b", "1.1", "2134-06-01"),
      activity("character:c", "1.3", "2134-05-01"),
    ];
    expect(() => referenceOrderRepeatedScan(records)).toThrow(
      "Narrative activity ordering contains a cycle.",
    );
    expect(() => referenceOrder(records)).toThrow(
      "Narrative activity ordering contains a cycle.",
    );
    expect(() => orderNarrativeActivity(records)).toThrow(
      "Narrative activity ordering contains a cycle.",
    );
  });

  it("shares one ordered activity list between worlds and date options", () => {
    const chapter = String(chapters.at(-1)!.chapter);
    const first = generateNarrativeWorld(corpus, chapter);
    const second = generateNarrativeWorld(corpus, chapter);
    expect(second.activity).toEqual(first.activity);
    expect(second.activity).not.toBe(first.activity);
    first.activity[0]!.reasons.push("mention");
    expect(generateNarrativeWorld(corpus, chapter).activity).toEqual(
      second.activity,
    );
    const dates = meaningfulNarrativeDateOptions(corpus, chapter).map(
      ({ date }) => date,
    );
    for (const record of second.activity) {
      if (record.effective_date) expect(dates).toContain(record.effective_date);
    }
  });
});
