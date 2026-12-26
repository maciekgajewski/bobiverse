import { compareNarrativeChapters } from "../narrative/model";
import { datePointKey, type DatePoint } from "../narrative/date-points";
import type { NarrativeCorpus, NarrativeWorld } from "../narrative/model";
import type { EventLabel } from "./discovery";

/**
 * ADR-0045 amendment (26 December 2026), task B: event labels outside
 * playback, taken from the world the app already projects for the current
 * As of or chapter and from the chapter records, without building the
 * playback chain or projecting another world.
 */

type Rec = Record<string, unknown>;

function records(value: unknown): Rec[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Rec => typeof item === "object" && item !== null,
      )
    : [];
}

interface EventDating {
  introducedIn: string;
  date: string | null;
  dateChapter: string;
}

/** Chapter that dates each event, as the chain's timing chapter does. */
export function eventDatingChapters(
  corpus: NarrativeCorpus,
  readThrough: string | null,
): Map<string, string> {
  const dating = new Map<string, EventDating>();
  if (readThrough === null) return new Map();
  const chapters = corpus.chapters
    .filter(
      (chapter) =>
        compareNarrativeChapters(String(chapter.chapter), readThrough) <= 0,
    )
    .sort((left, right) =>
      compareNarrativeChapters(String(left.chapter), String(right.chapter)),
    );
  for (const chapter of chapters) {
    const chapterId = String(chapter.chapter);
    for (const record of records(chapter.introducing)) {
      if (typeof record.id !== "string" || !record.id.startsWith("event:"))
        continue;
      dating.set(record.id, {
        introducedIn: chapterId,
        date: typeof record.date === "string" ? record.date : null,
        dateChapter: chapterId,
      });
    }
    for (const update of records(chapter.updates)) {
      if (typeof update.entity_id !== "string") continue;
      const event = dating.get(update.entity_id);
      if (!event || !("date" in update)) continue;
      event.date = typeof update.date === "string" ? update.date : null;
      event.dateChapter = chapterId;
    }
  }
  const out = new Map<string, string>();
  for (const [id, event] of dating)
    out.set(id, event.date !== null ? event.dateChapter : event.introducedIn);
  return out;
}

const labelled = new Set(["battle", "destruction", "star_destruction"]);

function systemOf(
  locations: ReadonlyMap<string, Rec>,
  locationId: unknown,
): Rec | null {
  const visited = new Set<string>();
  let current =
    typeof locationId === "string" ? locations.get(locationId) : undefined;
  while (current && !visited.has(String(current.id))) {
    visited.add(String(current.id));
    if (current.map_status === "unmapped") return null;
    if (
      current.kind === "star_system" &&
      typeof current.astronomy_object_id === "string"
    )
      return current;
    const parent = current.parent_location_id;
    current = typeof parent === "string" ? locations.get(parent) : undefined;
  }
  return null;
}

function orderKey(key: string): number {
  const [year, month] = key.split("-");
  return Number(year) * 12 + (month ? Number(month) - 1 : 0);
}

/** Date point of a story date: its own, or the previous one, as the chain does. */
export function datePointForStoryDate(
  datePoints: readonly DatePoint[],
  date: string,
): string {
  const key = datePointKey(date);
  if (datePoints.some((point) => point.key === key)) return key;
  const order = orderKey(key);
  let best: string | null = null;
  for (const point of datePoints) {
    if (orderKey(point.key) < order) best = point.key;
    else break;
  }
  return best ?? datePoints[0]?.key ?? key;
}

/**
 * Labelled major events in the current world (already cut at Read through and
 * the soft ceiling). The index is -1: these labels are only used outside
 * playback, where the chain position does not matter.
 */
export function outsideEventLabels(
  world: NarrativeWorld | null,
  dating: ReadonlyMap<string, string>,
  datePoints: readonly DatePoint[],
  chapterDates: ReadonlyMap<string, string>,
): EventLabel[] {
  if (!world) return [];
  const locations = new Map<string, Rec>();
  for (const entity of world.entities)
    if (entity.entity_type === "location")
      locations.set(entity.id, entity as unknown as Rec);
  const out: EventLabel[] = [];
  for (const entity of world.entities) {
    if (entity.entity_type !== "event") continue;
    const record = entity as unknown as Rec;
    const kind = record.animation_kind;
    if (typeof kind !== "string" || !labelled.has(kind)) continue;
    if (typeof record.name !== "string") continue;
    const system = systemOf(locations, record.location_id);
    if (!system) continue;
    const chapter = dating.get(entity.id);
    if (chapter === undefined) continue;
    const date =
      typeof record.date === "string" ? record.date : chapterDates.get(chapter);
    if (date === undefined) continue;
    out.push({
      index: -1,
      kind: kind as EventLabel["kind"],
      eventId: entity.id,
      name: record.name,
      datePoint: datePointForStoryDate(datePoints, date),
      chapter,
      astronomyId: String(system.astronomy_object_id),
    });
  }
  return out;
}
