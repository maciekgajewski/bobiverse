/**
 * ADR-0045 task 2: animation-point chain.
 *
 * Derives the ordered chain of animation points (departures, arrivals, lane
 * openings and tagged battle, destruction and star-destruction events) from the
 * authored narrative corpus, reusing the TypeScript travel-leg derivation
 * (`projectCharacterTravelHistories`, `characterTravelLegCandidates`).
 * The chain is derived at runtime from the Read-through corpus with no As of
 * cut, memoized per Read through (ADR-0045, settled by the manager).
 *
 * `buildAnimationChain` scopes the corpus to chapters at or before Read
 * through, then reuses the existing world and travel-history derivation with
 * no As of cut (soft ceiling 9999). Playback and As of never enter the build.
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
import { entityEarliestDates } from "./ceiling";
import {
  discoveryRevealIndex,
  type EventLabel,
  type StarDiscovery,
} from "../playback/discovery";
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

/** A travel leg of the Read-through corpus, keyed by its journey ID. */
export interface PlaybackTravelLeg {
  readonly journey: string;
  readonly characterId: string;
  readonly leg: CharacterTravelLeg;
}

export interface PlaybackGeometrySources {
  readonly legs: readonly PlaybackTravelLeg[];
  /** Narrative star-system location ID to astronomy system ID. */
  readonly astronomyByLocation: ReadonlyMap<string, string>;
}

export interface AnimationPointsResult {
  document: AnimationPointsDocument;
  coverage: AnimationPointCoverage;
  warnings: string[];
  geometry: PlaybackGeometrySources;
  /** Task B: star discovery positions and event labels, once per Read through. */
  discovery: readonly StarDiscovery[];
  eventLabels: readonly EventLabel[];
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

function dayToDay(day: number): string {
  const date = new Date(Math.round(day) * 86400000);
  return dayToMonth(day) + "-" + String(date.getUTCDate()).padStart(2, "0");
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

/** Moves a day forwards by a duration, mirroring `subtractDuration`. */
function addDuration(day: number, value: number, unit: string): number {
  if (unit === "days") return day + value;
  if (Number.isInteger(value)) {
    if (unit === "months") return addCalendarMonths(day, value);
    if (unit === "years") return addCalendarMonths(day, value * 12);
  }
  return day + value * (unit === "months" ? DAYS_PER_MONTH : DAYS_PER_YEAR);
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

function legsOf(
  corpus: PreparedNarrativeCorpus,
  world: ReturnType<typeof generateNarrativeWorld>,
): LegEntry[] {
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

/**
 * Cheap domain check for explicit journey timing at the current Read through.
 * The timing applies only while the leg's start is consistent with it: the
 * leg origin at this Read through is the `origin_id` recorded for the arrival
 * chapter, and an authored departure does not fall before the previous
 * sighting at the origin. A speed-derived departure may fall before that
 * sighting, as ADR-0045 allows, so the date part applies only to authored
 * departures. Timing with only an arrival date or only a speed or drive
 * generation does not depend on the origin and survives reclassification.
 */
function explicitTimingConsistent(
  stops: readonly CharacterTravelStop[],
  leg: CharacterTravelLeg,
  departureDate: string,
  authoredDeparture: boolean,
  timing: JourneyTiming,
  legOrigin: string | null,
): boolean {
  const originBound =
    typeof timing.departure_date === "string" || timing.duration !== undefined;
  if (originBound && timing.origin_id !== legOrigin) return false;
  const previous = previousSighting(stops, leg);
  if (
    authoredDeparture &&
    previous &&
    compareStoryDates(previous.effective_date, departureDate) > 0
  )
    return false;
  return true;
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
  origin_id?: string;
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

interface SpeedChoice {
  speed: number | null;
  stated: boolean;
  /** Chapter that stated the speed, when one did. */
  chapter: string | null;
}

function chooseSpeed(
  timing: JourneyTiming | undefined,
  generationSpeeds: ReadonlyMap<string, { speed: number; chapter: string }>,
): SpeedChoice {
  if (typeof timing?.cruise_speed_c === "number")
    return {
      speed: timing.cruise_speed_c,
      stated: true,
      chapter: timing.source_chapter,
    };
  const generation = timing?.drive_generation;
  if (generation !== undefined) {
    const stated = generationSpeeds.get(generation);
    if (stated !== undefined)
      return { speed: stated.speed, stated: true, chapter: stated.chapter };
    const constant = DRIVE_SPEED_CONSTANTS_C[generation];
    if (constant !== undefined)
      return { speed: constant, stated: false, chapter: null };
  }
  return {
    speed: DRIVE_SPEED_CONSTANTS_C.default ?? null,
    stated: false,
    chapter: null,
  };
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
  dateChapter: string;
  locationChapter: string;
  participantsChapter: string;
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
        dateChapter: chapterId,
        locationChapter: chapterId,
        participantsChapter: chapterId,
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
      if ("date" in update) {
        event.date = typeof update.date === "string" ? update.date : null;
        event.dateChapter = chapterId;
      }
      if ("location_id" in update) {
        event.locationId =
          typeof update.location_id === "string" ? update.location_id : null;
        event.locationChapter = chapterId;
      }
      if ("participant_ids" in update) {
        event.participants = Array.isArray(update.participant_ids)
          ? update.participant_ids.filter(
              (id): id is string => typeof id === "string",
            )
          : [];
        event.participantsChapter = chapterId;
      }
    }
  }
  return [...events.values()];
}

const emptyCoverage = (): AnimationPointCoverage => ({
  legs: 0,
  departures: {
    explicit: 0,
    "derived-from-speed": 0,
    "derived-from-bracketing-dates": 0,
    fallback: 0,
  },
  arrivals: 0,
  laneOpenings: 0,
  events: { battle: 0, destruction: 0, arrival: 0, star_destruction: 0 },
  points: 0,
});

/**
 * Builds the animation-point chain for one Read through.
 *
 * Chapters after `readThrough` are dropped first, so later chapters cannot
 * change the chain. The remaining corpus is projected with the existing world
 * and travel-history code and a soft ceiling of 9999, so the chain does not
 * depend on As of.
 */
export function buildAnimationChain(
  corpus: NarrativeCorpus,
  readThrough: string | null,
  options: GenerateAnimationPointsOptions,
): AnimationPointsResult {
  const warnings: string[] = [];
  const emptyGeometry = (): PlaybackGeometrySources => ({
    legs: [],
    astronomyByLocation: new Map(),
  });
  if (readThrough === null)
    return {
      document: { version: 1, points: [] },
      coverage: emptyCoverage(),
      warnings,
      geometry: emptyGeometry(),
      discovery: [],
      eventLabels: [],
    };
  const scoped: NarrativeCorpus = {
    ...corpus,
    chapters: corpus.chapters.filter(
      (chapter) =>
        compareNarrativeChapters(chapterIdOf(chapter), readThrough) <= 0,
    ),
  };
  const chapters = orderedChapters(scoped);
  if (chapters.length === 0)
    return {
      document: { version: 1, points: [] },
      coverage: emptyCoverage(),
      warnings,
      geometry: emptyGeometry(),
      discovery: [],
      eventLabels: [],
    };
  const prepared = prepareNarrativeCorpus(scoped, { skipSemantics: true });
  const last = readThrough;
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
    if (datePoints.length === 0) return key;
    warnings.push(
      `No date point at or before ${date}; using the first date point.`,
    );
    return datePoints[0]!.key;
  };
  const legs = legsOf(prepared, fullWorld);
  const timings = new Map(
    [...authoredTimings(scoped)].filter(
      ([, timing]) =>
        compareNarrativeChapters(timing.source_chapter, readThrough) <= 0,
    ),
  );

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
    entry: LegEntry;
    previous: CharacterTravelStop | null;
    launchOrigin: boolean;
    distance: number | null;
    arrivalExplicit: boolean;
  }
  const placedDepartures: Placed[] = [];
  const arrivalByJourney = new Map<
    string,
    { date: string; explicit: boolean; chapter: string }
  >();

  for (const entry of legs) {
    const { leg, journey } = entry;
    const arrivalChapter = leg.arrival.source_chapter;
    const timing = timings.get(journey);
    const speed = chooseSpeed(timing, generationSpeeds);
    let arrivalDate = leg.arrival.effective_date;
    let arrivalExplicit = false;
    let arrivalTimingChapter = arrivalChapter;
    if (typeof timing?.arrival_date === "string") {
      arrivalDate = timing.arrival_date;
      arrivalExplicit = true;
      arrivalTimingChapter = timing.source_chapter;
    } else if (
      typeof timing?.departure_date === "string" &&
      timing.duration !== undefined &&
      timing.duration_frame !== "ship"
    ) {
      // A ship-frame duration is metadata only and never yields a calendar
      // date; the arrival then stays the sighting date.
      const anchor = narrativeDateRange(timing.departure_date).start;
      const end = !Number.isInteger(timing.duration.value)
        ? anchor + durationDays(timing.duration.value, timing.duration.unit)
        : addDuration(anchor, timing.duration.value, timing.duration.unit);
      arrivalDate =
        precisionOf(timing.departure_date) === "day" &&
        timing.duration.unit === "days"
          ? dayToDay(end)
          : dayToMonth(end);
      arrivalExplicit = true;
      arrivalTimingChapter = timing.source_chapter;
    }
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
      date_point: containingOrPrevious(arrivalDate),
      story_date: arrivalDate,
      timing: {
        precision: precisionOf(arrivalDate),
        source: arrivalExplicit ? "explicit" : "authored",
        chapter: arrivalTimingChapter,
      },
      entities: [entry.characterId],
      locations: [originLocation, destinationLocation],
      journey,
      known_from: arrivalChapter,
    };
    points.push(arrivalPoint);
    arrivalByJourney.set(journey, {
      date: arrivalDate,
      explicit: arrivalExplicit,
      chapter: arrivalTimingChapter,
    });

    // Departure timing, in priority order.
    let method: DepartureTimingMethod;
    let departureDate: string | null;
    let departurePrecision: Precision = "month";
    let timingChapter = arrivalChapter;
    const distance = legDistanceLy(entry, options.positions);
    const calendarDuration =
      timing?.duration !== undefined && timing.duration_frame !== "ship";
    const hasExplicitDates =
      typeof timing?.departure_date === "string" || calendarDuration;

    if (hasExplicitDates && typeof timing?.departure_date === "string") {
      method = "explicit";
      departureDate = timing.departure_date;
      departurePrecision = precisionOf(departureDate);
      timingChapter = timing.source_chapter;
    } else if (hasExplicitDates && calendarDuration && timing?.duration) {
      method = "explicit";
      const anchor = narrativeDateRange(arrivalDate).start;
      const start = !Number.isInteger(timing.duration.value)
        ? anchor - durationDays(timing.duration.value, timing.duration.unit)
        : subtractDuration(anchor, timing.duration.value, timing.duration.unit);
      departureDate = dayToMonth(start);
      departurePrecision = "month";
      timingChapter = timing.source_chapter;
    } else if (speed.speed !== null && distance !== null) {
      method = "derived-from-speed";
      const years = distance / speed.speed;
      const anchor = narrativeDateRange(arrivalDate).start;
      departureDate = dayToMonth(anchor - years * DAYS_PER_YEAR);
      departurePrecision = "month";
      if (speed.stated && speed.chapter) timingChapter = speed.chapter;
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
    if (
      timing &&
      departureDate !== null &&
      !explicitTimingConsistent(
        entry.stops,
        leg,
        departureDate,
        method === "explicit",
        timing,
        systemLocationForAstronomy(locations, leg.from_astronomy_system_id),
      )
    ) {
      warnings.push(
        "Journey " +
          journey +
          ": the leg start at this Read through is inconsistent with its explicit journey_timing; using derived timing.",
      );
      if (arrivalExplicit) {
        arrivalDate = leg.arrival.effective_date;
        arrivalPoint.story_date = arrivalDate;
        arrivalPoint.date_point = containingOrPrevious(arrivalDate);
        arrivalPoint.timing = {
          precision: precisionOf(arrivalDate),
          source: "authored",
          chapter: arrivalChapter,
        };
        arrivalByJourney.set(journey, {
          date: arrivalDate,
          explicit: false,
          chapter: arrivalChapter,
        });
      }
      const derivedSpeed = chooseSpeed(undefined, generationSpeeds);
      if (derivedSpeed.speed !== null && distance !== null) {
        method = "derived-from-speed";
        const years = distance / derivedSpeed.speed;
        const anchor = narrativeDateRange(arrivalDate).start;
        departureDate = dayToMonth(anchor - years * DAYS_PER_YEAR);
        departurePrecision = "month";
        timingChapter = arrivalChapter;
      } else if (previous) {
        method = "derived-from-bracketing-dates";
        departureDate = previous.effective_date;
        departurePrecision = precisionOf(departureDate);
        timingChapter = arrivalChapter;
      } else if (launchOrigin) {
        method = "fallback";
        departureDate = arrivalDate;
        departurePrecision = precisionOf(arrivalDate);
        timingChapter = arrivalChapter;
      } else {
        method = "fallback";
        departureDate = null;
      }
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
    placedDepartures.push({
      point: departurePoint,
      arrivalPoint,
      entry,
      previous,
      launchOrigin,
      distance,
      arrivalExplicit,
    });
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
    const placedArrival = arrivalByJourney.get(entry.journey);
    const arrivalDate = placedArrival?.date ?? entry.leg.arrival.effective_date;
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
      date_point: containingOrPrevious(arrivalDate),
      story_date: arrivalDate,
      timing: {
        precision: precisionOf(arrivalDate),
        source: placedArrival?.explicit ? "explicit" : "authored",
        chapter: placedArrival?.chapter ?? entry.leg.arrival.source_chapter,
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
  for (const event of collectEvents(scoped)) {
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
      date_point: containingOrPrevious(date),
      story_date: date,
      timing: {
        precision: precisionOf(date),
        source: "authored",
        chapter: event.date !== null ? event.dateChapter : event.introducedIn,
      },
      entities: [event.id, ...event.participants],
      locations: [system],
      known_from: [
        event.introducedIn,
        event.kindChapter,
        event.dateChapter,
        event.locationChapter,
        event.participantsChapter,
      ].reduce((latest, chapter) =>
        compareNarrativeChapters(chapter, latest) > 0 ? chapter : latest,
      ),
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

  // An explicit day-precision departure that would land after its arrival is
  // never flattened onto the arrival: the explicit timing is dropped, the
  // arrival returns to its sighting date when the timing set it, the
  // departure is derived again, and a warning is logged.
  for (const placed of placedDepartures) {
    const { point, arrivalPoint, entry } = placed;
    if (!arrivalPoint) continue;
    if (
      point.timing.source !== "explicit" ||
      point.timing.precision !== "day" ||
      comparePoints(point, arrivalPoint) <= 0
    )
      continue;
    const journey = entry.journey;
    warnings.push(
      "Journey " +
        journey +
        ": the explicit day departure would fall after its arrival; using derived timing.",
    );
    departures.explicit -= 1;
    let arrivalDate = arrivalPoint.story_date;
    if (placed.arrivalExplicit) {
      arrivalDate = entry.leg.arrival.effective_date;
      arrivalPoint.story_date = arrivalDate;
      arrivalPoint.date_point = containingOrPrevious(arrivalDate);
      arrivalPoint.timing = {
        precision: precisionOf(arrivalDate),
        source: "authored",
        chapter: entry.leg.arrival.source_chapter,
      };
      arrivalByJourney.set(journey, {
        date: arrivalDate,
        explicit: false,
        chapter: entry.leg.arrival.source_chapter,
      });
    }
    const arrivalChapter = entry.leg.arrival.source_chapter;
    const derivedSpeed = chooseSpeed(undefined, generationSpeeds);
    let method: DepartureTimingMethod;
    let departureDate: string;
    let precision: Precision = "month";
    if (derivedSpeed.speed !== null && placed.distance !== null) {
      method = "derived-from-speed";
      const years = placed.distance / derivedSpeed.speed;
      const anchor = narrativeDateRange(arrivalDate).start;
      departureDate = dayToMonth(anchor - years * DAYS_PER_YEAR);
    } else if (placed.previous) {
      method = "derived-from-bracketing-dates";
      departureDate = placed.previous.effective_date;
      precision = precisionOf(departureDate);
    } else {
      method = "fallback";
      departureDate = arrivalDate;
      precision = precisionOf(arrivalDate);
    }
    departures[method] += 1;
    point.story_date = departureDate;
    point.date_point = containingOrPrevious(departureDate);
    point.timing = {
      precision,
      source: method,
      chapter: arrivalChapter,
    };
  }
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
  const astronomyByLocation = new Map<string, string>();
  for (const entity of fullWorld.entities) {
    if (
      entity.entity_type === "location" &&
      entity.kind === "star_system" &&
      typeof entity.astronomy_object_id === "string"
    )
      astronomyByLocation.set(entity.id, entity.astronomy_object_id);
  }
  return {
    document: { version: 1, points: ordered as AnimationPoint[] },
    coverage,
    warnings,
    geometry: {
      legs: legs.map(({ journey, characterId, leg }) => ({
        journey,
        characterId,
        leg,
      })),
      astronomyByLocation,
    },
    discovery: starDiscoveries(
      fullWorld,
      entityEarliestDates(chapters, readThrough),
      ordered as AnimationPoint[],
      astronomyByLocation,
    ),
    eventLabels: eventLabelsOf(
      fullWorld,
      ordered as AnimationPoint[],
      astronomyByLocation,
    ),
  };
}

/**
 * Task B: each mapped star system known at Read through, with the chain index
 * at which it becomes known. Systems without an earliest date are known from
 * the start.
 */
function starDiscoveries(
  world: { entities: NarrativeEntity[] },
  earliest: ReadonlyMap<string, string>,
  points: readonly AnimationPoint[],
  astronomyByLocation: ReadonlyMap<string, string>,
): StarDiscovery[] {
  const out: StarDiscovery[] = [];
  const seen = new Set<string>();
  for (const entity of world.entities) {
    if (entity.entity_type !== "location" || entity.kind !== "star_system")
      continue;
    const astronomyId = astronomyByLocation.get(entity.id);
    if (astronomyId === undefined || seen.has(astronomyId)) continue;
    seen.add(astronomyId);
    out.push({
      astronomyId,
      revealIndex: discoveryRevealIndex(points, earliest.get(entity.id)),
    });
  }
  return out;
}

const labelledEventKinds = new Set([
  "battle",
  "destruction",
  "star_destruction",
]);

/** Task B: labelled major events from the filtered chain, named as at Read through. */
function eventLabelsOf(
  world: { entities: NarrativeEntity[] },
  points: readonly AnimationPoint[],
  astronomyByLocation: ReadonlyMap<string, string>,
): EventLabel[] {
  const names = new Map<string, string>();
  for (const entity of world.entities) {
    if (entity.entity_type === "event" && typeof entity.name === "string")
      names.set(entity.id, entity.name);
  }
  const out: EventLabel[] = [];
  points.forEach((point, index) => {
    if (!labelledEventKinds.has(point.kind)) return;
    const eventId = point.entities.find((id) => id.startsWith("event:"));
    const location = point.locations[0];
    const astronomyId =
      location === undefined ? undefined : astronomyByLocation.get(location);
    if (eventId === undefined || astronomyId === undefined) return;
    const name = names.get(eventId);
    if (name === undefined) return;
    out.push({
      index,
      kind: point.kind as EventLabel["kind"],
      eventId,
      name,
      datePoint: point.date_point,
      chapter: point.timing.chapter,
      astronomyId,
    });
  });
  return out;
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

export type AnimationChainStatus = "preparing" | "ready";

/**
 * Memoizes the chain on Read through only. Playback and As of changes never
 * rebuild it. The store is bound to one corpus and one position table.
 */
export class AnimationChainStore {
  private readonly cache = new Map<string, AnimationPointsResult>();
  private readonly inflight = new Map<string, Promise<AnimationPointsResult>>();
  private builds = 0;

  constructor(
    private readonly corpus: NarrativeCorpus,
    private readonly options: GenerateAnimationPointsOptions,
    private readonly buildAsync?: (
      readThrough: string | null,
    ) => Promise<AnimationPointsResult> | null,
  ) {}

  get buildCount(): number {
    return this.builds;
  }

  status(readThrough: string | null): AnimationChainStatus {
    return this.cache.has(readThrough ?? "") ? "ready" : "preparing";
  }

  /** Returns the memoized chain, building it synchronously on first demand. */
  demand(readThrough: string | null): AnimationPointsResult {
    const key = readThrough ?? "";
    const hit = this.cache.get(key);
    if (hit) return hit;
    const built = buildAnimationChain(this.corpus, readThrough, this.options);
    this.builds += 1;
    this.cache.set(key, built);
    return built;
  }

  /**
   * Returns the chain synchronously when cached or when no Worker is available
   * (e.g. jsdom), and a Promise when built off the main thread in a Worker.
   */
  demandOrAsync(
    readThrough: string | null,
  ): AnimationPointsResult | Promise<AnimationPointsResult> {
    const key = readThrough ?? "";
    const hit = this.cache.get(key);
    if (hit) return hit;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const workerPromise = this.buildAsync?.(readThrough) ?? null;
    if (!workerPromise) return this.demand(readThrough);
    const task = workerPromise
      .then((built) => {
        if (!this.cache.has(key)) {
          this.builds += 1;
          this.cache.set(key, built);
        }
        return this.cache.get(key)!;
      })
      .catch(() => this.demand(readThrough))
      .finally(() => {
        this.inflight.delete(key);
      });
    this.inflight.set(key, task);
    return task;
  }
}

/**
 * True on coarse-pointer or phone devices, using the same
 * `(pointer: coarse)` check as the map. Injectable for tests.
 */
export function isCoarsePointerDevice(
  media: {
    matchMedia?: (query: string) => { matches: boolean };
  } = globalThis as never,
): boolean {
  if (typeof media.matchMedia !== "function") return false;
  return media.matchMedia("(pointer: coarse)").matches;
}

/**
 * Starts `build` in `requestIdleCallback` when available, otherwise on a
 * timeout, so the first map paint is not blocked. Returns a cancel function.
 * A synchronous demand (Play or a date card) should call the store directly
 * and cancel this schedule.
 *
 * On coarse-pointer or phone devices the idle build is skipped. The chain is
 * then built only on first demand, behind the store's `preparing` state.
 */
/**
 * Fallback deadline for `requestIdleCallback`, so a continuous WebGL
 * `requestAnimationFrame` loop (for example software WebGL) cannot starve the
 * desktop idle build indefinitely, while still keeping it off the first paint.
 */
export const IDLE_BUILD_TIMEOUT_MS = 2000;

export function scheduleAnimationChainBuild(
  build: () => void,
  schedule: {
    requestIdleCallback?: (
      callback: () => void,
      options?: { timeout?: number },
    ) => number;
    cancelIdleCallback?: (handle: number) => void;
    setTimeout?: (callback: () => void, ms: number) => number;
    clearTimeout?: (handle: number) => void;
  } = globalThis as never,
  device: { coarsePointer?: boolean } = {},
): () => void {
  const coarse = device.coarsePointer ?? isCoarsePointerDevice();
  if (coarse) return () => undefined;
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    build();
  };
  if (typeof schedule.requestIdleCallback === "function") {
    const handle = schedule.requestIdleCallback(run, {
      timeout: IDLE_BUILD_TIMEOUT_MS,
    });
    return () => {
      done = true;
      schedule.cancelIdleCallback?.(handle);
    };
  }
  const timer = (schedule.setTimeout ?? setTimeout)(run, 1);
  return () => {
    done = true;
    (schedule.clearTimeout ?? clearTimeout)(timer as never);
  };
}
