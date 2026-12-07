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

function memoizedReferencePrecedes(recordCount: number): Precedes {
  const capacity = recordCount;
  const indexes = new Map<string, number>();
  const recordIndexes = new WeakMap<NarrativeActivity, number>();
  const dates: (ReferenceDate | null)[] = Array.from(
    { length: capacity },
    () => null,
  );
  const starts = new Float64Array(capacity);
  const ends = new Float64Array(capacity);
  const books = new Int32Array(capacity);
  const chapterNumbers = new Int32Array(capacity);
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
        if (record.effective_date) {
          const parsed = referenceParseDate(record.effective_date);
          dates[index] = parsed;
          const range = referenceRange(parsed);
          starts[index] = range[0];
          ends[index] = range[1];
        }
        const [book, chapterNumber] = record.source_chapter
          .split(".")
          .map(Number);
        books[index] = book!;
        chapterNumbers[index] = chapterNumber!;
      }
      recordIndexes.set(record, index);
    }
    return index;
  };
  return (left, right) => {
    const leftIndex = indexOf(left);
    const rightIndex = indexOf(right);
    const pair = leftIndex * capacity + rightIndex;
    if (results[pair] === 0) {
      const leftDate = dates[leftIndex];
      const rightDate = dates[rightIndex];
      if (!leftDate || !rightDate) {
        results[pair] = 1;
      } else {
        const leftStart = starts[leftIndex]!;
        const leftEnd = ends[leftIndex]!;
        const rightStart = starts[rightIndex]!;
        const rightEnd = ends[rightIndex]!;
        const dateOrdering =
          leftEnd < rightStart
            ? -1
            : rightEnd < leftStart
              ? 1
              : leftDate.precision !== rightDate.precision ||
                  leftStart !== rightStart
                ? null
                : leftDate.suffix < rightDate.suffix
                  ? -1
                  : leftDate.suffix > rightDate.suffix
                    ? 1
                    : 0;
        const ordering =
          dateOrdering !== null && dateOrdering !== 0
            ? dateOrdering
            : books[leftIndex]! - books[rightIndex]! ||
              chapterNumbers[leftIndex]! - chapterNumbers[rightIndex]!;
        results[pair] = ordering < 0 ? 2 : 1;
      }
    }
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

// Dated records are pairwise comparable: compareMoments always returns a
// number once both sides have a date, so the dated subset is a tournament.
// When that tournament is acyclic, it is a total preorder and the ready
// set of the repeated scan is exactly the remaining undated records
// together with the current moment-minimum dated bucket. Building an
// O(n²) edge list is unnecessary; each prefix can be ordered in a sort
// plus a frontier walk. A cycle is rejected: after the sort, any later
// dated record that precedes an earlier one means the comparator is not
// a linear extension, and this reference throws the same error as the
// repeated-scan and production sorts. This is still the independent
// reference, not a copy of the production heap, and it is not the
// full-corpus order restricted to the prefix.
function referenceMomentOrdering(
  left: NarrativeActivity,
  right: NarrativeActivity,
): number {
  return referenceCompareMoments(
    { date: left.effective_date!, sourceChapter: left.source_chapter },
    { date: right.effective_date!, sourceChapter: right.source_chapter },
  )!;
}

function referenceOrderFromFrontierParts(
  records: readonly NarrativeActivity[],
  undated: readonly number[],
  dated: readonly number[],
): NarrativeActivity[] {
  const count = undated.length + dated.length;
  if (count === 0) return [];
  const ready: number[] = undated.slice();
  let nextDated = 0;
  const takeBucket = () => {
    if (nextDated >= dated.length) return;
    const first = dated[nextDated]!;
    ready.push(first);
    nextDated += 1;
    while (nextDated < dated.length) {
      const candidate = dated[nextDated]!;
      if (referenceMomentOrdering(records[first]!, records[candidate]!) !== 0)
        break;
      ready.push(candidate);
      nextDated += 1;
    }
  };
  takeBucket();
  const ordered: NarrativeActivity[] = [];
  let datedInReady = ready.length - undated.length;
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
    if (records[next]!.effective_date) {
      datedInReady -= 1;
      if (datedInReady === 0) {
        const before = ready.length;
        takeBucket();
        datedInReady = ready.length - before;
      }
    }
  }
  return ordered;
}

function referenceDatedMomentOrderingAt(
  moments: readonly {
    start: number;
    end: number;
    precision: ReferenceDate["precision"];
    suffix: bigint;
    book: number;
    chapterNumber: number;
  }[],
  leftIndex: number,
  rightIndex: number,
): number {
  const left = moments[leftIndex]!;
  const right = moments[rightIndex]!;
  const dateOrdering =
    left.end < right.start
      ? -1
      : right.end < left.start
        ? 1
        : left.precision !== right.precision || left.start !== right.start
          ? null
          : left.suffix < right.suffix
            ? -1
            : left.suffix > right.suffix
              ? 1
              : 0;
  return dateOrdering !== null && dateOrdering !== 0
    ? dateOrdering
    : left.book - right.book || left.chapterNumber - right.chapterNumber;
}

function referenceDatedMomentOrder(
  records: readonly NarrativeActivity[],
): number[] {
  const dated: number[] = [];
  for (let i = 0; i < records.length; i += 1) {
    if (records[i]!.effective_date) dated.push(i);
  }
  const moments = dated.map((index) => {
    const record = records[index]!;
    const date = referenceParseDate(record.effective_date!);
    const [start, end] = referenceRange(date);
    const [book, chapterNumber] = record.source_chapter.split(".").map(Number);
    return {
      start,
      end,
      precision: date.precision,
      suffix: date.suffix,
      book: book!,
      chapterNumber: chapterNumber!,
    };
  });
  const order = dated.map((_, index) => index);
  order.sort((left, right) => {
    const ordering = referenceDatedMomentOrderingAt(moments, left, right);
    return ordering !== 0 ? ordering : dated[left]! - dated[right]!;
  });
  const sorted = order.map((index) => dated[index]!);
  // A consistent sort of an acyclic tournament is a linear extension:
  // later records must not precede earlier ones. A cycle always produces
  // a backward edge in any order, including whatever Array.sort yields
  // from an inconsistent comparator. Prefix walks reuse this list, so
  // the check runs once per sorted universe, not once per chapter.
  for (let i = 0; i < order.length; i += 1) {
    const left = order[i]!;
    for (let j = i + 1; j < order.length; j += 1) {
      if (referenceDatedMomentOrderingAt(moments, left, order[j]!) > 0) {
        throw new Error("Narrative activity ordering contains a cycle.");
      }
    }
  }
  return sorted;
}

function referenceOrderFrontier(
  records: readonly NarrativeActivity[],
): NarrativeActivity[] {
  const undated: number[] = [];
  for (let i = 0; i < records.length; i += 1) {
    if (!records[i]!.effective_date) undated.push(i);
  }
  return referenceOrderFromFrontierParts(
    records,
    undated,
    referenceDatedMomentOrder(records),
  );
}

function referenceOrderFrontierPrefix(
  records: readonly NarrativeActivity[],
  datedInMomentOrder: readonly number[],
  prefixCount: number,
): NarrativeActivity[] {
  const undated: number[] = [];
  for (let i = 0; i < prefixCount; i += 1) {
    if (!records[i]!.effective_date) undated.push(i);
  }
  const dated: number[] = [];
  for (const index of datedInMomentOrder) {
    if (index < prefixCount) dated.push(index);
  }
  return referenceOrderFromFrontierParts(records, undated, dated);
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
    // collect() walks the prefix from scratch, so N prefixes would be
    // quadratic. Records are tagged with the chapter that produced them
    // and earlier prefixes do not depend on later chapters, so one full
    // collect can be filtered. A mid-corpus fresh collect, taken past
    // Book 1, guards that by comparing full records (not just keys).
    const allCollected = collectNarrativeActivity(
      corpus.zeroState,
      chapters,
      corpus.knownAstronomyObjectIds,
    );
    const precedes = memoizedReferencePrecedes(allCollected.length);
    const midChapter =
      chapters.find((chapter) => String(chapter.chapter) === "2.10") ??
      chapters.find(
        (chapter, index) =>
          index > 0 &&
          String(chapter.chapter).split(".")[0] !==
            String(chapters[0]!.chapter).split(".")[0],
      ) ??
      chapters[Math.min(20, chapters.length) - 1]!;
    const midVisible = chapters.slice(
      0,
      chapters.findIndex(
        (chapter) => String(chapter.chapter) === String(midChapter.chapter),
      ) + 1,
    );
    const midIds = new Set(
      midVisible.map((chapter) => String(chapter.chapter)),
    );
    const midCollected = allCollected.filter((record) =>
      midIds.has(record.source_chapter),
    );
    expect(
      collectNarrativeActivity(
        corpus.zeroState,
        midVisible,
        corpus.knownAstronomyObjectIds,
      ),
      `filter-prefix-${String(midVisible.at(-1)!.chapter)}`,
    ).toEqual(midCollected);
    expectSameActivityRecords(
      referenceOrderFrontier(midCollected),
      referenceOrder(midCollected, precedes),
      `frontier-prefix-${String(midVisible.at(-1)!.chapter)}`,
    );
    const chapterIndex = new Map(
      chapters.map((chapter, index) => [String(chapter.chapter), index]),
    );
    let previousChapterIndex = 0;
    for (const record of allCollected) {
      const sourceIndex = chapterIndex.get(record.source_chapter);
      if (sourceIndex === undefined || sourceIndex < previousChapterIndex) {
        throw new Error(
          `Full collect is not grouped in chapter order at ${record.source_chapter}.`,
        );
      }
      previousChapterIndex = sourceIndex;
    }
    const prefixLength: number[] = Array.from(
      { length: chapters.length },
      () => 0,
    );
    for (const record of allCollected) {
      prefixLength[chapterIndex.get(record.source_chapter)!] += 1;
    }
    for (let index = 1; index < prefixLength.length; index += 1) {
      prefixLength[index] += prefixLength[index - 1]!;
    }
    const datedInMomentOrder = referenceDatedMomentOrder(allCollected);
    for (let index = 0; index < chapters.length; index += 1) {
      const chapter = String(chapters[index]!.chapter);
      const collected = allCollected.slice(0, prefixLength[index]);
      const reference = referenceOrderFrontierPrefix(
        allCollected,
        datedInMomentOrder,
        collected.length,
      );
      if (index === chapters.length - 1) {
        expectSameActivityRecords(
          reference,
          referenceOrder(collected, precedes),
          `frontier-prefix-full-${chapter}`,
        );
      }
      expectSameActivityRecords(
        orderNarrativeActivity(collected),
        reference,
        chapter,
      );
      // The world keeps the same order, cut at the chapter's soft ceiling;
      // undated activity takes its source chapter's date (rule (c)).
      // Every chapter is checked: four mid-book pairs share a header date
      // (1.12→1.13, 1.15→1.16, 1.48→1.49, 2.72→2.73), so book-boundary
      // worlds alone would miss a soft-ceiling cut that should change.
      const softCeiling = chapterSoftCeiling(corpus, chapter);
      expect(
        generateNarrativeWorld(corpus, chapter).activity.map(activityKey),
        chapter,
      ).toEqual(
        reference
          .filter((record) =>
            isKnownAtCeiling(
              record.effective_date ?? chapterDates.get(record.source_chapter)!,
              softCeiling,
            ),
          )
          .map(activityKey),
      );
      compared += 1;
    }
    expect(compared).toBe(chapters.length);
    // Isolated profile on origin/master (04b9db8, Book 4 through 4.44,
    // 258 chapters): the every-chapter case took 77.1s, almost all in
    // the per-chapter loop (reference 34.9s, generateNarrativeWorld
    // 22.1s, orderNarrativeActivity 16.6s, comparisons 3.4s).
    // Rebuilding an O(n²) reference graph for every prefix was the
    // largest bucket. The reference now uses an equivalent
    // moment-frontier walk, still checked against the incremental Kahn
    // form at a mid-corpus prefix and at the last chapter. Production
    // ordering and world generation stay as behaviour-under-test (one
    // world at the end of Book 4 is a few hundred ms, not an app-level
    // bottleneck). After the change the same case finished in 45.5s
    // isolated and the file in 63.5s in a full `npm test` run; 190s is
    // about 3× that full-suite time.
  }, 190_000);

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
    const precedes = memoizedReferencePrecedes(collected.length);
    expectSameActivityRecords(
      referenceOrder(collected, precedes),
      referenceOrderRepeatedScan(collected, precedes),
    );
    expectSameActivityRecords(
      referenceOrderFrontier(collected),
      referenceOrder(collected, precedes),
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
    expect(referenceOrderFrontier(records).map(activityKey)).toEqual(
      referenceOrder(records).map(activityKey),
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
    expect(() => referenceOrderFrontier(records)).toThrow(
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
