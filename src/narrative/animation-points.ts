/**
 * ADR-0045 task 2: build-time animation-point generator.
 *
 * Derives the ordered chain of animation points (departures, arrivals, lane
 * openings and tagged battle, destruction and star-destruction events) from the
 * authored narrative corpus, reusing the TypeScript travel-leg derivation
 * (`projectCharacterTravelHistories`, `characterTravelLegCandidates`).
 * The output is committed as `src/data/animation-points.json`.
 *
 * The file holds the full chain over the whole corpus. Filtering to Read
 * through is a runtime concern (ADR-0045 task 3) and is not done here.
 */
import {
  characterTravelLegCandidates,
  compareNarrativeChapters,
  generateNarrativeWorld,
  meaningfulNarrativeDateOptions,
  narrativeDateRange,
  parseNarrativeDate,
  prepareNarrativeCorpus,
  projectCharacterTravelHistories,
  type CharacterTravelLeg,
  type CharacterTravelStop,
  type NarrativeCorpus,
  type NarrativeEntity,
  type NarrativeRecord,
  type PreparedNarrativeCorpus,
} from "./model";
import { datePointKey, deriveDatePoints, type DatePoint } from "./date-points";
import { travelLegId } from "./journey-id";
import { polylineLength, travelRouteGeometry } from "../domain/travel-path";
import { LIGHT_YEARS_PER_PARSEC } from "../domain/units";

/**
 * Cruise-speed constants per drive generation, as fractions of light speed.
 *
 * PLACEHOLDER: every value is the ADR-0045 placeholder 0.75 c, not an
 * extracted fact. Replace a value here once the extraction pass confirms the
 * drive generations and their speeds from the text. A speed stated for a leg
 * (`journey_timing.cruise_speed_c`) always overrides these constants.
 */
export const PLACEHOLDER_CRUISE_SPEED_C = 0.75;
export const DRIVE_SPEED_CONSTANTS_C: Readonly<Record<string, number>> = {
  // Generation not identified.
  default: PLACEHOLDER_CRUISE_SPEED_C,
};

export const animationPointKinds = [
  "departure",
  "lane_opening",
  "arrival",
  "battle",
  "destruction",
  "star_destruction",
] as const;
export type AnimationPointKind = (typeof animationPointKinds)[number];

export const departureTimingMethods = [
  "explicit",
  "derived-from-speed",
  "derived-from-bracketing-dates",
  "fallback",
] as const;
export type DepartureTimingMethod = (typeof departureTimingMethods)[number];

export interface AnimationPoint {
  id: string;
  kind: AnimationPointKind;
  date_point: string;
  story_date: string;
  timing: {
    precision: "day" | "month" | "year";
    source: "authored" | DepartureTimingMethod;
    chapter: string;
  };
  entities: string[];
  locations: string[];
  journey?: string;
  pair?: string;
  corridor?: string;
  known_from: string;
  arrival_known_from?: string;
}

export interface AnimationPointsDocument {
  version: 1;
  points: AnimationPoint[];
}

export interface AnimationPointCoverage {
  legs: number;
  departures: Record<DepartureTimingMethod, number>;
  arrivals: number;
  laneOpenings: number;
  events: Record<
    "battle" | "destruction" | "arrival" | "star_destruction",
    number
  >;
  points: number;
}

export interface AnimationPointsResult {
  document: AnimationPointsDocument;
  coverage: AnimationPointCoverage;
  warnings: string[];
}

export interface PositionPc {
  x: number;
  y: number;
  z: number;
}

export interface GenerateAnimationPointsOptions {
  /** Canonical positions in parsecs by astronomy system ID. */
  positions: ReadonlyMap<string, PositionPc>;
}

type Precision = "day" | "month" | "year";

const DAYS_PER_YEAR = 365.2425;
const DAYS_PER_MONTH = 30.436875;

function records(value: unknown): NarrativeRecord[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is NarrativeRecord =>
          !!item && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function chapterIdOf(chapter: NarrativeRecord): string {
  return String(chapter.chapter);
}

function orderedChapters(corpus: NarrativeCorpus): NarrativeRecord[] {
  return [...corpus.chapters].sort((left, right) =>
    compareNarrativeChapters(chapterIdOf(left), chapterIdOf(right)),
  );
}

function precisionOf(date: string): Precision {
  return parseNarrativeDate(date).precision;
}

/** Total order on story dates: range start, then range end, then suffix. */
function compareStoryDates(left: string, right: string): number {
  const a = narrativeDateRange(left);
  const b = narrativeDateRange(right);
  if (a.start !== b.start) return a.start - b.start;
  if (a.end !== b.end) return a.end - b.end;
  return a.suffix < b.suffix ? -1 : a.suffix > b.suffix ? 1 : 0;
}

function pointOrderKey(key: string): string {
  return key.length === 4 ? `${key}-00` : key;
}

function dayToMonth(day: number): string {
  const date = new Date(Math.round(day) * 86400000);
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(
    date.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
}

function addCalendarMonths(day: number, months: number): number {
  const date = new Date(day * 86400000);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const dayOfMonth = date.getUTCDate();
  const target = new Date(Date.UTC(year, month + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return (
    Date.UTC(
      target.getUTCFullYear(),
      target.getUTCMonth(),
      Math.min(dayOfMonth, lastDay),
    ) / 86400000
  );
}

/** Moves a day backwards by a duration. */
function subtractDuration(day: number, value: number, unit: string): number {
  if (unit === "days") return day - value;
  if (Number.isInteger(value)) {
    if (unit === "months") return addCalendarMonths(day, -value);
    if (unit === "years") return addCalendarMonths(day, -value * 12);
  }
  return day - value * (unit === "months" ? DAYS_PER_MONTH : DAYS_PER_YEAR);
}

function durationDays(value: number, unit: string): number {
  if (unit === "days") return value;
  if (unit === "months") return value * DAYS_PER_MONTH;
  return value * DAYS_PER_YEAR;
}

interface LegEntry {
  characterId: string;
  leg: CharacterTravelLeg;
  stops: readonly CharacterTravelStop[];
  journey: string;
}

function legsOf(corpus: PreparedNarrativeCorpus, through: string): LegEntry[] {
  const world = generateNarrativeWorld(corpus, {
    readThrough: through,
    softCeiling: "9999",
  });
  const entries: LegEntry[] = [];
  for (const [characterId, stops] of projectCharacterTravelHistories(
    corpus,
    world,
  )) {
    for (const leg of characterTravelLegCandidates(stops)) {
      if (leg.in_transit) continue;
      entries.push({
        characterId,
        leg,
        stops,
        journey: travelLegId(characterId, leg.arrival),
      });
    }
  }
  return entries;
}

function previousSighting(
  stops: readonly CharacterTravelStop[],
  leg: CharacterTravelLeg,
): CharacterTravelStop | null {
  const arrivalIndex = stops.indexOf(leg.arrival);
  for (let index = arrivalIndex - 1; index >= 0; index -= 1) {
    const stop = stops[index]!;
    if (stop.astronomy_system_id === leg.from_astronomy_system_id) return stop;
  }
  return null;
}

interface LocationIndex {
  byId: Map<string, NarrativeEntity>;
  systemLocationByAstronomy: Map<string, string>;
}

function locationIndex(world: { entities: NarrativeEntity[] }): LocationIndex {
  const byId = new Map<string, NarrativeEntity>();
  const systemLocationByAstronomy = new Map<string, string>();
  for (const entity of world.entities) {
    if (entity.entity_type !== "location") continue;
    byId.set(entity.id, entity);
    if (
      entity.kind === "star_system" &&
      typeof entity.astronomy_object_id === "string" &&
      !systemLocationByAstronomy.has(entity.astronomy_object_id)
    )
      systemLocationByAstronomy.set(entity.astronomy_object_id, entity.id);
  }
  return { byId, systemLocationByAstronomy };
}

/** Star-system location containing a location, or null when unmapped. */
function systemLocationOf(
  index: LocationIndex,
  locationId: string | undefined,
): string | null {
  const visited = new Set<string>();
  let current = locationId ? index.byId.get(locationId) : undefined;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (current.map_status === "unmapped") return null;
    if (
      current.kind === "star_system" &&
      typeof current.astronomy_object_id === "string"
    )
      return current.id;
    const parent = current.parent_location_id;
    current = typeof parent === "string" ? index.byId.get(parent) : undefined;
  }
  return null;
}

function systemLocationForAstronomy(
  index: LocationIndex,
  astronomyId: string,
): string | null {
  return index.systemLocationByAstronomy.get(astronomyId) ?? null;
}

interface JourneyTiming {
  departure_date?: string;
  arrival_date?: string;
  duration?: { value: number; unit: string };
  duration_frame?: string;
  source_chapter: string;
  cruise_speed_c?: number;
  drive_generation?: string;
}

/** Authored journey_timing keyed by journey ID (arrival appearance). */
function authoredTimings(corpus: NarrativeCorpus): Map<string, JourneyTiming> {
  const timings = new Map<string, JourneyTiming>();
  for (const chapter of corpus.chapters) {
    const chapterId = chapterIdOf(chapter);
    records(chapter.appearances).forEach((appearance, index) => {
      const timing = appearance.journey_timing;
      if (!timing || typeof timing !== "object" || Array.isArray(timing))
        return;
      if (typeof appearance.character_id !== "string") return;
      timings.set(
        travelLegId(appearance.character_id, {
          source_chapter: chapterId,
          appearance_index: index,
        }),
        timing as unknown as JourneyTiming,
      );
    });
  }
  return timings;
}

function legSignature(entry: LegEntry | undefined): string | null {
  if (!entry) return null;
  return `${entry.leg.from_astronomy_system_id}>${entry.leg.to_astronomy_system_id}`;
}

/**
 * Task-1 note: explicit timing applies only when the leg is the same in the
 * full corpus as at the arrival's own chapter. Compares the leg arriving at
 * the same appearance in the prefix through that chapter with the full corpus.
 */
function timingStillApplies(
  corpus: NarrativeCorpus,
  entry: LegEntry,
  prefixCache: Map<string, Map<string, LegEntry>>,
): boolean {
  const through = entry.leg.arrival.source_chapter;
  let prefix = prefixCache.get(through);
  if (!prefix) {
    const chapters = orderedChapters(corpus).filter(
      (chapter) => compareNarrativeChapters(chapterIdOf(chapter), through) <= 0,
    );
    const prepared = prepareNarrativeCorpus(
      { ...corpus, chapters },
      { skipSemantics: true },
    );
    prefix = new Map(
      legsOf(prepared, through).map((leg) => [leg.journey, leg] as const),
    );
    prefixCache.set(through, prefix);
  }
  const before = legSignature(prefix.get(entry.journey));
  return before !== null && before === legSignature(entry);
}

interface SpeedChoice {
  speed: number | null;
  stated: boolean;
}

function chooseSpeed(
  timing: JourneyTiming | undefined,
  generationSpeeds: ReadonlyMap<string, number>,
): SpeedChoice {
  if (typeof timing?.cruise_speed_c === "number")
    return { speed: timing.cruise_speed_c, stated: true };
  const generation = timing?.drive_generation;
  if (generation !== undefined) {
    const stated = generationSpeeds.get(generation);
    if (stated !== undefined) return { speed: stated, stated: true };
    const constant = DRIVE_SPEED_CONSTANTS_C[generation];
    if (constant !== undefined) return { speed: constant, stated: false };
  }
  return { speed: DRIVE_SPEED_CONSTANTS_C.default ?? null, stated: false };
}

function legDistanceLy(
  entry: LegEntry,
  positions: ReadonlyMap<string, PositionPc>,
): number | null {
  const from = positions.get(entry.leg.from_astronomy_system_id);
  const to = positions.get(entry.leg.to_astronomy_system_id);
  if (!from || !to) return null;
  const straightPc = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  let distancePc = straightPc;
  if (entry.leg.path) {
    const geometry = travelRouteGeometry(from, to, entry.leg.path, (id) =>
      positions.get(id),
    );
    const drawn = polylineLength(geometry.points);
    if (drawn > straightPc) distancePc = drawn;
  }
  return distancePc * LIGHT_YEARS_PER_PARSEC;
}

function corridorOf(leg: CharacterTravelLeg): string {
  return [leg.from_astronomy_system_id, leg.to_astronomy_system_id]
    .sort()
    .join("--");
}

function corridorId(index: LocationIndex, leg: CharacterTravelLeg): string {
  const ends = [leg.from_astronomy_system_id, leg.to_astronomy_system_id]
    .sort()
    .map((id) => systemLocationForAstronomy(index, id) ?? id);
  return ends.join("--");
}

interface EventRecord {
  id: string;
  introducedIn: string;
  kind: string | null;
  kindChapter: string;
  date: string | null;
  locationId: string | null;
  participants: string[];
}

function collectEvents(corpus: NarrativeCorpus): EventRecord[] {
  const events = new Map<string, EventRecord>();
  for (const chapter of orderedChapters(corpus)) {
    const chapterId = chapterIdOf(chapter);
    for (const record of records(chapter.introducing)) {
      if (typeof record.id !== "string" || !record.id.startsWith("event:"))
        continue;
      events.set(record.id, {
        id: record.id,
        introducedIn: chapterId,
        kind:
          typeof record.animation_kind === "string"
            ? record.animation_kind
            : null,
        kindChapter: chapterId,
        date: typeof record.date === "string" ? record.date : null,
        locationId:
          typeof record.location_id === "string" ? record.location_id : null,
        participants: Array.isArray(record.participant_ids)
          ? record.participant_ids.filter(
              (id): id is string => typeof id === "string",
            )
          : [],
      });
    }
    for (const update of records(chapter.updates)) {
      if (typeof update.entity_id !== "string") continue;
      const event = events.get(update.entity_id);
      if (!event) continue;
      if ("animation_kind" in update) {
        event.kind =
          typeof update.animation_kind === "string"
            ? update.animation_kind
            : null;
        event.kindChapter = chapterId;
      }
      if ("date" in update)
        event.date = typeof update.date === "string" ? update.date : null;
      if ("location_id" in update)
        event.locationId =
          typeof update.location_id === "string" ? update.location_id : null;
      if ("participant_ids" in update)
        event.participants = Array.isArray(update.participant_ids)
          ? update.participant_ids.filter(
              (id): id is string => typeof id === "string",
            )
          : [];
    }
  }
  return [...events.values()];
}

export function generateAnimationPoints(
  corpus: NarrativeCorpus,
  options: GenerateAnimationPointsOptions,
): AnimationPointsResult {
  const warnings: string[] = [];
  const prepared = prepareNarrativeCorpus(corpus, { skipSemantics: true });
  const chapters = orderedChapters(corpus);
  const last = chapterIdOf(chapters.at(-1)!);
  const chapterDates = new Map(
    chapters.map((chapter) => [chapterIdOf(chapter), String(chapter.date)]),
  );
  const fullWorld = generateNarrativeWorld(prepared, {
    readThrough: last,
    softCeiling: "9999",
  });
  const locations = locationIndex(fullWorld);
  const datePoints: readonly DatePoint[] = deriveDatePoints(
    meaningfulNarrativeDateOptions(prepared, last),
  );
  const pointKeys = new Set(datePoints.map((point) => point.key));

  const containingOrPrevious = (date: string): string => {
    const key = datePointKey(date);
    if (pointKeys.has(key)) return key;
    const order = pointOrderKey(key);
    let best: string | null = null;
    for (const point of datePoints) {
      if (pointOrderKey(point.key) < order) best = point.key;
      else break;
    }
    if (best) return best;
    warnings.push(
      `No date point at or before ${date}; using the first date point.`,
    );
    return datePoints[0]!.key;
  };
  const containing = (date: string, what: string): string => {
    const key = datePointKey(date);
    if (!pointKeys.has(key))
      throw new Error(`${what} date ${date} has no date point (${key}).`);
    return key;
  };

  const legs = legsOf(prepared, last);
  const timings = authoredTimings(corpus);
  const prefixCache = new Map<string, Map<string, LegEntry>>();

  // Speeds stated for a drive generation: the latest source chapter wins.
  const generationSpeeds = new Map<
    string,
    { speed: number; chapter: string }
  >();
  for (const timing of timings.values()) {
    if (
      typeof timing.drive_generation !== "string" ||
      typeof timing.cruise_speed_c !== "number"
    )
      continue;
    const existing = generationSpeeds.get(timing.drive_generation);
    if (
      !existing ||
      compareNarrativeChapters(timing.source_chapter, existing.chapter) > 0
    )
      generationSpeeds.set(timing.drive_generation, {
        speed: timing.cruise_speed_c,
        chapter: timing.source_chapter,
      });
  }
  const generationSpeedValues = new Map(
    [...generationSpeeds].map(([key, value]) => [key, value.speed] as const),
  );

  const points: AnimationPoint[] = [];
  const departures: Record<DepartureTimingMethod, number> = {
    explicit: 0,
    "derived-from-speed": 0,
    "derived-from-bracketing-dates": 0,
    fallback: 0,
  };

  interface Placed {
    point: AnimationPoint;
    arrivalPoint?: AnimationPoint;
  }
  const placedDepartures: Placed[] = [];

  for (const entry of legs) {
    const { leg, journey } = entry;
    const arrivalChapter = leg.arrival.source_chapter;
    const authored = timings.get(journey);
    let timing = authored;
    if (authored && !timingStillApplies(corpus, entry, prefixCache)) {
      warnings.push(
        `Journey ${journey}: later chapters reclassify the leg; dropping its explicit journey_timing and using derived timing.`,
      );
      timing = undefined;
    }
    const arrivalDate =
      typeof timing?.arrival_date === "string"
        ? timing.arrival_date
        : leg.arrival.effective_date;
    const arrivalExplicit = typeof timing?.arrival_date === "string";
    const previous = previousSighting(entry.stops, leg);
    const launchOrigin = typeof leg.arrival.origin_location_id === "string";

    const originLocation =
      systemLocationForAstronomy(locations, leg.from_astronomy_system_id) ??
      previous?.location_id ??
      leg.arrival.origin_location_id ??
      leg.from_astronomy_system_id;
    const destinationLocation =
      systemLocationForAstronomy(locations, leg.to_astronomy_system_id) ??
      leg.arrival.location_id;

    const arrivalPoint: AnimationPoint = {
      id: `arrival:${journey}`,
      kind: "arrival",
      date_point: containing(arrivalDate, `Arrival ${journey}`),
      story_date: arrivalDate,
      timing: {
        precision: precisionOf(arrivalDate),
        source: arrivalExplicit ? "explicit" : "authored",
        chapter: arrivalExplicit ? timing!.source_chapter : arrivalChapter,
      },
      entities: [entry.characterId],
      locations: [originLocation, destinationLocation],
      journey,
      known_from: arrivalChapter,
    };
    points.push(arrivalPoint);

    // Departure timing, in priority order.
    let method: DepartureTimingMethod;
    let departureDate: string | null;
    let departurePrecision: Precision = "month";
    let timingChapter = arrivalChapter;
    const speed = chooseSpeed(timing, generationSpeedValues);
    const distance = legDistanceLy(entry, options.positions);
    const hasExplicitDates =
      typeof timing?.departure_date === "string" ||
      timing?.duration !== undefined;

    if (hasExplicitDates && typeof timing?.departure_date === "string") {
      method = "explicit";
      departureDate = timing.departure_date;
      departurePrecision = precisionOf(departureDate);
      timingChapter = timing.source_chapter;
    } else if (hasExplicitDates && timing?.duration) {
      method = "explicit";
      let days = durationDays(timing.duration.value, timing.duration.unit);
      if (timing.duration_frame === "ship" && speed.speed)
        days = days / Math.sqrt(1 - speed.speed * speed.speed);
      const anchor = narrativeDateRange(arrivalDate).start;
      const start =
        timing.duration_frame === "ship" ||
        !Number.isInteger(timing.duration.value)
          ? anchor - days
          : subtractDuration(
              anchor,
              timing.duration.value,
              timing.duration.unit,
            );
      departureDate = dayToMonth(start);
      departurePrecision = "month";
      timingChapter = timing.source_chapter;
    } else if (speed.speed !== null && distance !== null) {
      method = "derived-from-speed";
      const years = distance / speed.speed;
      const anchor = narrativeDateRange(arrivalDate).start;
      departureDate = dayToMonth(anchor - years * DAYS_PER_YEAR);
      departurePrecision = "month";
    } else if (previous) {
      method = "derived-from-bracketing-dates";
      departureDate = previous.effective_date;
      departurePrecision = precisionOf(departureDate);
    } else if (launchOrigin) {
      method = "fallback";
      departureDate = arrivalDate;
      departurePrecision = precisionOf(arrivalDate);
    } else {
      method = "fallback";
      departureDate = null;
    }
    departures[method] += 1;

    if (departureDate === null) continue;
    const departurePoint: AnimationPoint = {
      id: `departure:${journey}`,
      kind: "departure",
      date_point: containingOrPrevious(departureDate),
      story_date: departureDate,
      timing: {
        precision: departurePrecision,
        source: method,
        chapter: timingChapter,
      },
      entities: [entry.characterId],
      locations: [originLocation, destinationLocation],
      journey,
      pair: arrivalPoint.id,
      known_from: arrivalChapter,
      arrival_known_from: arrivalChapter,
    };
    arrivalPoint.pair = departurePoint.id;
    points.push(departurePoint);
    placedDepartures.push({ point: departurePoint, arrivalPoint });
  }

  // Lane openings: one per unordered endpoint pair, at the arrival of the
  // first known leg along it (earliest arrival chapter in reading order).
  const firstByCorridor = new Map<string, LegEntry>();
  for (const entry of legs) {
    const key = corridorOf(entry.leg);
    const existing = firstByCorridor.get(key);
    if (!existing) {
      firstByCorridor.set(key, entry);
      continue;
    }
    const order =
      compareNarrativeChapters(
        entry.leg.arrival.source_chapter,
        existing.leg.arrival.source_chapter,
      ) ||
      compareStoryDates(
        entry.leg.arrival.effective_date,
        existing.leg.arrival.effective_date,
      ) ||
      entry.journey.localeCompare(existing.journey, "en");
    if (order < 0) firstByCorridor.set(key, entry);
  }
  for (const entry of firstByCorridor.values()) {
    const arrivalDate = entry.leg.arrival.effective_date;
    const corridor = corridorId(locations, entry.leg);
    const ends = [
      entry.leg.from_astronomy_system_id,
      entry.leg.to_astronomy_system_id,
    ]
      .sort()
      .map(
        (id, index) =>
          systemLocationForAstronomy(locations, id) ??
          (index === 0
            ? entry.leg.arrival.location_id
            : entry.leg.arrival.location_id),
      );
    points.push({
      id: `lane_opening:${corridor}`,
      kind: "lane_opening",
      date_point: containing(arrivalDate, `Lane opening ${corridor}`),
      story_date: arrivalDate,
      timing: {
        precision: precisionOf(arrivalDate),
        source: "authored",
        chapter: entry.leg.arrival.source_chapter,
      },
      entities: [entry.characterId],
      locations: ends,
      journey: entry.journey,
      corridor,
      known_from: entry.leg.arrival.source_chapter,
      arrival_known_from: entry.leg.arrival.source_chapter,
    });
  }

  // Tagged events.
  const eventCounts = {
    battle: 0,
    destruction: 0,
    arrival: 0,
    star_destruction: 0,
  };
  for (const event of collectEvents(corpus)) {
    if (event.kind === null) continue;
    if (!(event.kind in eventCounts)) continue;
    const kind = event.kind as keyof typeof eventCounts;
    const system = systemLocationOf(locations, event.locationId ?? undefined);
    if (!system) continue;
    const date = event.date ?? chapterDates.get(event.introducedIn)!;
    eventCounts[kind] += 1;
    points.push({
      id: `${kind}:${event.id}`,
      kind,
      date_point: containing(date, `Event ${event.id}`),
      story_date: date,
      timing: {
        precision: precisionOf(date),
        source: "authored",
        chapter: event.introducedIn,
      },
      entities: [event.id, ...event.participants],
      locations: [system],
      known_from:
        compareNarrativeChapters(event.kindChapter, event.introducedIn) > 0
          ? event.kindChapter
          : event.introducedIn,
    });
  }

  const pointIndex = new Map(
    datePoints.map((point, index) => [point.key, index] as const),
  );
  const kindIndex = new Map(
    animationPointKinds.map((kind, index) => [kind, index] as const),
  );
  const comparePoints = (left: AnimationPoint, right: AnimationPoint): number =>
    pointIndex.get(left.date_point)! - pointIndex.get(right.date_point)! ||
    compareStoryDates(left.story_date, right.story_date) ||
    kindIndex.get(left.kind)! - kindIndex.get(right.kind)! ||
    compareNarrativeChapters(left.timing.chapter, right.timing.chapter) ||
    left.id.localeCompare(right.id, "en");
  points.sort(comparePoints);

  // A departure is never placed after its own arrival.
  for (const { point, arrivalPoint } of placedDepartures) {
    if (!arrivalPoint) continue;
    if (comparePoints(point, arrivalPoint) > 0) {
      point.date_point = arrivalPoint.date_point;
      point.story_date = arrivalPoint.story_date;
    }
  }
  points.sort(comparePoints);
  for (const { point, arrivalPoint } of placedDepartures) {
    if (!arrivalPoint) continue;
    const departureAt = points.indexOf(point);
    const arrivalAt = points.indexOf(arrivalPoint);
    const fallbackLaunch =
      point.timing.source === "fallback" && departureAt < arrivalAt;
    if (
      departureAt > arrivalAt ||
      (fallbackLaunch && arrivalAt !== departureAt + 1)
    ) {
      points.splice(departureAt, 1);
      points.splice(points.indexOf(arrivalPoint), 0, point);
    }
  }
  const ordered = points.map((point) => {
    const fixed: Partial<AnimationPoint> & Pick<AnimationPoint, "id"> = {
      id: point.id,
      kind: point.kind,
      date_point: point.date_point,
      story_date: point.story_date,
      timing: {
        precision: point.timing.precision,
        source: point.timing.source,
        chapter: point.timing.chapter,
      },
      entities: point.entities,
      locations: point.locations,
    };
    if (point.journey !== undefined) fixed.journey = point.journey;
    if (point.pair !== undefined) fixed.pair = point.pair;
    if (point.corridor !== undefined) fixed.corridor = point.corridor;
    fixed.known_from = point.known_from;
    if (point.arrival_known_from !== undefined)
      fixed.arrival_known_from = point.arrival_known_from;
    return fixed;
  });

  const coverage: AnimationPointCoverage = {
    legs: legs.length,
    departures,
    arrivals: legs.length,
    laneOpenings: firstByCorridor.size,
    events: eventCounts,
    points: points.length,
  };
  return {
    document: { version: 1, points: ordered as AnimationPoint[] },
    coverage,
    warnings,
  };
}

/** Stable serialization: fixed key order, two-space indent, trailing newline. */
export function serializeAnimationPoints(
  document: AnimationPointsDocument,
): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function formatAnimationPointCoverage(
  coverage: AnimationPointCoverage,
): string {
  const methods = departureTimingMethods
    .map((method) => `${method} ${coverage.departures[method]}`)
    .join(", ");
  const events = Object.entries(coverage.events)
    .map(([kind, count]) => `${kind} ${count}`)
    .join(", ");
  return (
    `Animation points: ${coverage.points} points from ${coverage.legs} legs; ` +
    `departure timing ${methods}; arrivals ${coverage.arrivals}; ` +
    `lane openings ${coverage.laneOpenings}; tagged events ${events}.`
  );
}
