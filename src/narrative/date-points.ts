/**
 * Date points (ADR-0044, accepted 2026-12-24): discrete story dates on the
 * Date-mode track and in the phone As-of picker's Timeline tab, each with a
 * date card. A date point is a derived view, never a stored record.
 *
 * - A point is a calendar month, or a year for a year-only date. Day-precision
 *   dates join their month point (Maciej, 24 December 2026).
 * - Points come only from meaningful dates up to Read through, so no date
 *   after Read through appears, not even as a locked placeholder.
 * - The point's soft-ceiling value is the latest meaningful date in it, so a
 *   month point shows the world at the end of its known dates.
 */
import { chapterLatestDate } from "./ceiling";
import {
  compareNarrativeChapters,
  narrativeDateRange,
  formatNarrativeDate,
  narrativeEntitiesBeforeExistence,
  parseNarrativeDate,
  preparedNarrativeChapters,
  type NarrativeEntity,
  type NarrativeRecord,
  type NarrativeWorld,
  type PreparedNarrativeCorpus,
} from "./model";

export interface DatePoint {
  /** "YYYY-MM" for a month point, "YYYY" for a year-only point. */
  readonly key: string;
  readonly precision: "month" | "year";
  readonly year: string;
  /** Reader label: "July 2334" or "2016". */
  readonly label: string;
  /** Meaningful dates (up to Read through) grouped into this point. */
  readonly dates: readonly string[];
  /** The meaningful date used as the soft ceiling when the point is chosen. */
  readonly ceilingDate: string;
  /** True when a day-precision date is grouped into this month point. */
  readonly includesDays: boolean;
  /** Source chapters of the grouped dates, up to Read through. */
  readonly sourceChapters: readonly string[];
}

export interface MeaningfulDateOption {
  readonly date: string;
  readonly source_chapters: readonly string[];
}

/** The point key a story date belongs to. */
export function datePointKey(date: string): string {
  const parsed = parseNarrativeDate(date);
  if (parsed.precision === "year") return String(parsed.year);
  return `${parsed.year}-${String(parsed.month).padStart(2, "0")}`;
}

function calendarPart(date: string): string {
  return date.split(".")[0]!;
}

function compareCalendar(left: string, right: string): number {
  return calendarPart(left).localeCompare(calendarPart(right), "en");
}

const derivedDatePointsCache = new WeakMap<
  readonly MeaningfulDateOption[],
  readonly DatePoint[]
>();

export function deriveDatePoints(
  options: readonly MeaningfulDateOption[],
): readonly DatePoint[] {
  const cached = derivedDatePointsCache.get(options);
  if (cached) return cached;
  const groups = new Map<
    string,
    { dates: string[]; sources: Set<string>; includesDays: boolean }
  >();
  for (const { date, source_chapters } of options) {
    let key: string;
    try {
      key = datePointKey(date);
    } catch {
      continue;
    }
    const group = groups.get(key) ?? {
      dates: [],
      sources: new Set<string>(),
      includesDays: false,
    };
    group.dates.push(date);
    for (const chapter of source_chapters) group.sources.add(chapter);
    group.includesDays ||= parseNarrativeDate(date).precision === "day";
    groups.set(key, group);
  }
  const points: DatePoint[] = [];
  for (const [key, group] of groups) {
    const dates = [...group.dates].sort(compareCalendar);
    // The soft ceiling of the point is its latest date: the grouped date whose
    // calendar range ends last (a month ends after any day inside it), then
    // the one starting last.
    let ceilingDate = dates[0]!;
    for (const date of dates) {
      const a = narrativeDateRange(date);
      const b = narrativeDateRange(ceilingDate);
      if (a.end > b.end || (a.end === b.end && a.start >= b.start))
        ceilingDate = date;
    }
    const precision = key.length === 4 ? "year" : "month";
    points.push({
      key,
      precision,
      year: key.slice(0, 4),
      label: formatNarrativeDate(key),
      dates,
      ceilingDate,
      includesDays: group.includesDays,
      sourceChapters: [...group.sources].sort(compareNarrativeChapters),
    });
  }
  // Story order: by the start of the point's range. A year-only point starts
  // on 1 January, before that year's months.
  const sorted = points.sort((left, right) => {
    const a = left.precision === "year" ? `${left.key}-00` : left.key;
    const b = right.precision === "year" ? `${right.key}-00` : right.key;
    return a.localeCompare(b, "en");
  });
  derivedDatePointsCache.set(options, sorted);
  return sorted;
}

/**
 * The date point a date shown in a card links to. A date on a point links to
 * that point. A year-only date that is not itself a point (for example a
 * birth year such as 2133 or 2145) links to the earliest point in that year
 * visible at the current Read through; it stays plain when that year has no
 * visible point.
 */
export function datePointForDateLink(
  points: readonly DatePoint[],
  date: string | null,
): DatePoint | null {
  const exact = datePointForDate(points, date);
  if (exact || !date) return exact;
  let parsed;
  try {
    parsed = parseNarrativeDate(date);
  } catch {
    return null;
  }
  if (parsed.precision !== "year") return null;
  const year = String(parsed.year);
  return points.find((point) => point.year === year) ?? null;
}

export function datePointForDate(
  points: readonly DatePoint[],
  date: string | null,
): DatePoint | null {
  if (!date) return null;
  let key: string;
  try {
    key = datePointKey(date);
  } catch {
    return null;
  }
  return points.find((point) => point.key === key) ?? null;
}

function records(value: unknown): NarrativeRecord[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is NarrativeRecord =>
          !!item && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function readChapters(
  corpus: PreparedNarrativeCorpus,
  readThrough: string | null,
): NarrativeRecord[] {
  if (!readThrough) return [];
  return preparedNarrativeChapters(corpus).filter(
    (chapter) =>
      typeof chapter.chapter === "string" &&
      compareNarrativeChapters(chapter.chapter, readThrough) <= 0,
  );
}

/**
 * Chapters up to Read through whose header date or latest date (§3.1) falls
 * on the point, in reading order.
 */
export function chaptersAtDatePoint(
  corpus: PreparedNarrativeCorpus,
  readThrough: string | null,
  point: DatePoint,
): string[] {
  return readChapters(corpus, readThrough)
    .filter((chapter) => {
      const header = typeof chapter.date === "string" ? chapter.date : null;
      const latest = chapterLatestDate(chapter);
      return (
        (header !== null && datePointKey(header) === point.key) ||
        datePointKey(latest) === point.key
      );
    })
    .map((chapter) => String(chapter.chapter));
}

export interface DatePointEvent {
  readonly id: string;
  readonly name: string;
  readonly datedByChapter: boolean;
}

function knownEntities(world: NarrativeWorld): Map<string, NarrativeEntity> {
  const map = new Map<string, NarrativeEntity>();
  for (const entity of narrativeEntitiesBeforeExistence(world))
    map.set(entity.id, entity);
  for (const entity of world.entities) map.set(entity.id, entity);
  return map;
}

/**
 * Events at the point: events known up to Read through whose projected date
 * falls on it. An undated event takes its revealing chapter's date (rule (c)).
 */
export function eventsAtDatePoint(
  corpus: PreparedNarrativeCorpus,
  world: NarrativeWorld,
  readThrough: string | null,
  point: DatePoint,
): DatePointEvent[] {
  const known = knownEntities(world);
  const result: DatePointEvent[] = [];
  const seen = new Set<string>();
  for (const chapter of readChapters(corpus, readThrough)) {
    for (const introduced of records(chapter.introducing)) {
      const id = introduced.id;
      if (typeof id !== "string" || !id.startsWith("event:") || seen.has(id))
        continue;
      seen.add(id);
      const entity = known.get(id);
      if (!entity) continue;
      const ownDate =
        typeof entity.date === "string"
          ? entity.date
          : typeof introduced.date === "string"
            ? introduced.date
            : null;
      const date = ownDate ?? String(chapter.date);
      if (datePointKey(date) !== point.key) continue;
      result.push({
        id,
        name: typeof entity.name === "string" ? entity.name : id,
        datedByChapter: ownDate === null,
      });
    }
  }
  return result;
}

export interface DatePointChange {
  readonly entityId: string;
  readonly name: string;
  readonly summaries: readonly string[];
  readonly sourceChapter: string;
  /** Whether the entity can be opened from the current world. */
  readonly linkable: boolean;
}

const STATE_FIELDS = ["current_state", "state"] as const;

/**
 * Entities changed at the point (Maciej, 24 December 2026): updates in
 * chapters up to Read through whose effective date (or chapter date) falls on
 * the point and that change a state, a position (`parent_location_id`) or a
 * description. The summary is the update's own state sentence, which comes
 * from a read chapter, or a short fixed phrase. One row per entity.
 */
export function changesAtDatePoint(
  corpus: PreparedNarrativeCorpus,
  world: NarrativeWorld,
  readThrough: string | null,
  point: DatePoint,
): DatePointChange[] {
  const known = knownEntities(world);
  const byEntity = new Map<string, { summaries: string[]; chapter: string }>();
  for (const chapter of readChapters(corpus, readThrough)) {
    for (const update of records(chapter.updates)) {
      const id = update.entity_id;
      if (typeof id !== "string" || id.startsWith("event:")) continue;
      const date =
        typeof update.effective_date === "string"
          ? update.effective_date
          : String(chapter.date);
      if (datePointKey(date) !== point.key) continue;
      const summaries: string[] = [];
      const state = STATE_FIELDS.map((field) => update[field]).find(
        (value) => typeof value === "string",
      );
      if (typeof state === "string") summaries.push(state);
      if (Object.hasOwn(update, "parent_location_id"))
        summaries.push("Position changed");
      if (
        typeof update.description === "string" ||
        typeof update.visual_description === "string"
      )
        summaries.push("Description updated");
      if (summaries.length === 0) continue;
      const entry = byEntity.get(id) ?? {
        summaries: [],
        chapter: String(chapter.chapter),
      };
      for (const summary of summaries)
        if (!entry.summaries.includes(summary)) entry.summaries.push(summary);
      byEntity.set(id, entry);
    }
  }
  return [...byEntity].map(([entityId, entry]) => {
    const entity = known.get(entityId);
    return {
      entityId,
      name: entity && typeof entity.name === "string" ? entity.name : entityId,
      summaries: entry.summaries,
      sourceChapter: entry.chapter,
      linkable: entity !== undefined,
    };
  });
}
