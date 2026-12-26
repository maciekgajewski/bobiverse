import Ajv2020 from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import narrativeSchema from "../../data/schema/narrative-data-model.schema.json";
import speciesPresentationSchema from "../../data/schema/species-presentation.schema.json";
import { resolveAssetForRole, type AssetRole } from "./assets";
import {
  NO_PARTS,
  chapterLabel,
  chapterNumberingFromBooks,
  chapterPartPosition,
  type ChapterNumbering,
} from "./chapter-numbering";
import {
  chapterLatestDate,
  entityEarliestDates,
  isKnownAtCeiling,
} from "./ceiling";
import {
  carriesOrbitalOrder,
  locationParentViolation,
} from "./location-parents";
import {
  containsInlineLinkMarkup,
  inlineLinkEntityFields,
  inlineLinks,
  inlineLinksToPlainText,
  parseInlineLinks,
} from "./inline-links";

export type NarrativeRecord = Record<string, unknown>;

export interface NarrativeCatalogueComponent {
  designation?: string;
  identifiers?: {
    bayer_designation?: string | null;
    flamsteed_designation?: string | null;
    gj_id?: string | null;
    hip_id?: string | null;
    published_name?: string | null;
  };
}

export interface NarrativeCatalogueSystem {
  id: string;
  name: string;
  alternates: readonly string[];
  components: readonly NarrativeCatalogueComponent[];
}

export interface UnmappedStarAllowlistEntry {
  location_id: string;
  reason: string;
}

export interface NarrativeCorpus {
  assets: NarrativeRecord;
  speciesPresentation: NarrativeRecord;
  zeroState: NarrativeRecord;
  books: NarrativeRecord;
  chapters: NarrativeRecord[];
  knownAstronomyObjectIds: readonly string[];
  astronomyCatalogue: readonly NarrativeCatalogueSystem[];
  unmappedStarAllowlist: readonly UnmappedStarAllowlistEntry[];
  /** When false, missing allowlist IDs are ignored (non-canonical CLI roots). Default true. */
  requireUnmappedStarAllowlistTargets?: boolean;
}

declare const preparedNarrativeCorpusBrand: unique symbol;

export interface PreparedNarrativeCorpus extends NarrativeCorpus {
  readonly [preparedNarrativeCorpusBrand]: true;
}

export interface NarrativeStatusEvent {
  date: string;
  kind: "died" | "restored_from_backup";
  backup_date?: string;
  event_id?: string;
}

export interface NarrativeEntity extends NarrativeRecord {
  id: string;
  entity_type:
    | "character"
    | "event"
    | "location"
    | "organization"
    | "species"
    | "technology"
    | "vessel";
  last_known_location?: {
    location_id: string;
    source_chapter: string;
    effective_date: string;
  };
  status_event?: NarrativeStatusEvent;
  /**
   * ADR-0035: the original this character is a replicant of. Identity: the
   * latest write read, never cut by the soft ceiling. Null once cleared.
   */
  replicant_of?: string | null;
  /**
   * ADR-0042: the second direct biological parent (`parent_id` is the one the
   * source names first). Identity: the latest write read, never cut by the
   * soft ceiling. Null once cleared.
   */
  other_parent_id?: string | null;
}

export const narrativeActivityReasons = [
  "introduction",
  "update",
  "appearance",
  "appearance_location",
  "chapter_location",
  "event",
  "event_participant",
  "event_location",
  "mention",
  "mapped_system_ancestry",
] as const;

export type NarrativeActivityReason = (typeof narrativeActivityReasons)[number];

export interface NarrativeActivity {
  entity_id: string;
  source_chapter: string;
  effective_date: string | null;
  reasons: NarrativeActivityReason[];
}

export interface MeaningfulNarrativeDate {
  date: string;
  source_chapters: readonly string[];
}

export interface NarrativeChapterRelationship {
  id: string;
  name: string;
}

export interface NarrativeChapterDetail {
  chapter: string;
  bookNumber: string;
  bookTitle: string;
  localNumber: string;
  /** The book part this chapter is in (`books.json` `parts`), if known. */
  partNumber?: number | null;
  title: string;
  date: string;
  summary: string;
  pictureId: string | null;
  location: NarrativeChapterRelationship;
  leadCharacters: readonly NarrativeChapterRelationship[];
  events: readonly NarrativeChapterRelationship[];
  vessels: readonly NarrativeChapterRelationship[];
  technologies: readonly NarrativeChapterRelationship[];
  appearingCharacters: readonly NarrativeChapterRelationship[];
}

export interface NarrativeWorld {
  entities: NarrativeEntity[];
  activity: NarrativeActivity[];
  view: {
    chapter: string | null;
    display_date: string | null;
  };
}

/** ADR-0037: how far an arc bows from the straight line. */
export type TravelBow = "slight" | "wide";
/** ADR-0037: roughly where along the old heading a course changed. */
export type CourseChangeTurn = "early" | "midway" | "late";

/**
 * ADR-0037: the schematic, presentation-only shape of a non-direct leg,
 * resolved to mapped systems under both ceilings. It is never a location, a
 * measurement, a camera target or a pick target. Absent means straight.
 */
export type TravelLegPath =
  | {
      kind: "arc";
      bow: TravelBow;
      side: "away" | "toward";
      reference_location_id: string;
      reference_astronomy_system_id: string;
    }
  | {
      kind: "via";
      via_location_ids: string[];
      via_astronomy_system_ids: string[];
    }
  | {
      kind: "course_change";
      /** The destination the journey was heading for before it turned. */
      abandoned_location_id: string;
      abandoned_astronomy_system_id: string;
      turn: CourseChangeTurn;
    };

/**
 * ADR-0037: a stop at a `transit` location, as the journey is known at the
 * soft ceiling (hard ceiling: read chapters only).
 */
export interface CharacterTransitState {
  transit_location_id: string;
  origin_astronomy_system_id: string | null;
  destination_location_id: string | null;
  destination_astronomy_system_id: string | null;
  course_change: Extract<TravelLegPath, { kind: "course_change" }> | null;
}

export interface CharacterTravelStop {
  location_id: string;
  source_chapter: string;
  effective_date: string;
  /** Stable source-array order for otherwise identical appearances. */
  appearance_index: number;
  astronomy_system_id: string | null;
  /** ADR-0037: the resolved shape of the leg arriving here; absent: straight. */
  route?: TravelLegPath;
  /**
   * PDM-33: the appearance marks the leg arriving here as a hand-picked
   * notable journey for the Bob exploration map layer.
   */
  notable_journey?: true;
  /**
   * ADR-0037: for an arrival that ends a transit journey
   * (`route.transit_location_id`), the journey's origin system, which is the
   * leg's departure even though the previous stop is the unmapped transit.
   */
  route_origin_astronomy_system_id?: string;
  /** ADR-0037: set on a stop at a `transit` location. */
  transit?: CharacterTransitState;
  /**
   * Launch origin (`origin_location_id`, a character's earliest appearance
   * only): where they set out from to reach this first stop. There is no
   * earlier stop or chapter; it adds one initial leg arriving here.
   */
  origin_location_id?: string;
  /** The origin's mapped system at this stop's moment, when it has one. */
  origin_astronomy_system_id?: string;
}

export interface CharacterTravelLeg {
  from_astronomy_system_id: string;
  to_astronomy_system_id: string;
  arrival: CharacterTravelStop;
  /** ADR-0037: the non-direct shape; absent means a straight leg. */
  path?: TravelLegPath;
  /**
   * ADR-0037: the journey is still under way at the soft ceiling: drawn
   * dashed with an arrowhead toward the destination as projected there.
   */
  in_transit?: true;
}

export function characterAncestors(
  world: NarrativeWorld,
  characterId: string,
): NarrativeEntity[] {
  const characters = new Map(
    world.entities
      .filter((entity) => entity.entity_type === "character")
      .map((entity) => [entity.id, entity]),
  );
  const ancestors: NarrativeEntity[] = [];
  const visited = new Set<string>([characterId]);
  let current = characters.get(characterId);
  while (current && typeof current.parent_id === "string") {
    if (visited.has(current.parent_id)) break;
    const parent = characters.get(current.parent_id);
    if (!parent) break;
    visited.add(parent.id);
    ancestors.push(parent);
    current = parent;
  }
  return ancestors;
}

/**
 * ADR-0042: the character's other biological parent, or undefined. The Lineage
 * card shows it as one row and does not walk its ancestors; it never joins the
 * `parent_id` chain of `characterAncestors`. Absent unless it resolves to a
 * character in this world (so nothing unread reaches the card).
 */
export function characterOtherParent(
  world: NarrativeWorld,
  characterId: string,
): NarrativeEntity | undefined {
  const byId = new Map(world.entities.map((entity) => [entity.id, entity]));
  const child = byId.get(characterId);
  if (
    !child ||
    child.entity_type !== "character" ||
    typeof child.parent_id !== "string" ||
    typeof child.other_parent_id !== "string" ||
    child.other_parent_id === child.parent_id ||
    child.other_parent_id === characterId
  )
    return undefined;
  const other = byId.get(child.other_parent_id);
  return other?.entity_type === "character" ? other : undefined;
}

export function travelPresentationOrdering(
  left: Pick<
    CharacterTravelStop,
    "effective_date" | "source_chapter" | "appearance_index"
  >,
  right: Pick<
    CharacterTravelStop,
    "effective_date" | "source_chapter" | "appearance_index"
  >,
): number {
  const narrativeOrdering = compareNarrativeMoments(
    { date: left.effective_date, sourceChapter: left.source_chapter },
    { date: right.effective_date, sourceChapter: right.source_chapter },
  );
  if (narrativeOrdering !== null && narrativeOrdering !== 0)
    return narrativeOrdering;
  return (
    compareNarrativeChapters(left.source_chapter, right.source_chapter) ||
    left.appearance_index - right.appearance_index
  );
}

function mappedSystemIdFromHistoricalLocations(
  entities: ReadonlyMap<string, NarrativeEntity>,
  indeterminateLocationIds: ReadonlySet<string>,
  locationId: string,
): string | null {
  const visited = new Set<string>();
  let current = entities.get(locationId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (indeterminateLocationIds.has(current.id)) return null;
    if (current.map_status === "unmapped") return null;
    if (
      current.entity_type === "location" &&
      current.kind === "star_system" &&
      typeof current.astronomy_object_id === "string"
    ) {
      return current.astronomy_object_id;
    }
    const parentId = current.parent_location_id;
    current = typeof parentId === "string" ? entities.get(parentId) : undefined;
  }
  return null;
}

interface HistoricalLocationProjection {
  locations: ReadonlyMap<string, NarrativeEntity>;
  indeterminateLocationIds: ReadonlySet<string>;
}

function projectHistoricalLocations(
  baseline: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
  displayDate: string,
): HistoricalLocationProjection {
  const locations = new Map(
    baseline
      .filter((entity) => entity.entity_type === "location")
      .map((entity) => [entity.id, structuredClone(entity)]),
  );
  const latestMoments = new Map<string, NarrativeMoment>();
  const indeterminateLocationIds = new Set<string>();
  for (const chapter of chapters) {
    const date = chapterDate(chapter);
    const sourceChapter = chapterId(chapter);
    if (!isNarrativeDateEligible(date, displayDate)) continue;
    for (const candidate of (chapter.introducing as unknown[] | undefined) ??
      []) {
      const introduced = asRecord(
        candidate,
        `Introduction in ${sourceChapter}`,
      );
      const id = asString(introduced.id, `Introduction ID in ${sourceChapter}`);
      if (!id.startsWith("location:")) continue;
      const location: NarrativeEntity = { id, entity_type: "location" };
      applyProperties(
        location,
        introduced,
        { date, sourceChapter },
        latestMoments,
        introductionMetadataKeys,
      );
      locations.set(id, location);
    }
    for (const candidate of (chapter.updates as unknown[] | undefined) ?? []) {
      const update = asRecord(candidate, `Update in ${sourceChapter}`);
      const id = asString(
        update.entity_id,
        `Update target in ${sourceChapter}`,
      );
      const location = locations.get(id);
      if (!location) continue;
      applyProperties(
        location,
        update,
        { date, sourceChapter },
        latestMoments,
        ["entity_id"],
      );
    }
  }
  return { locations, indeterminateLocationIds };
}

export type CharacterTravelHistories = ReadonlyMap<
  string,
  readonly CharacterTravelStop[]
>;

/**
 * The two ceilings a generated world was built with (design principles §1,
 * ADR-0031), kept beside the schema-validated world, and whether it is a
 * chapter-view world (soft ceiling from the selected chapter).
 */
interface NarrativeWorldProjection {
  readonly readThrough: string | null;
  readonly softCeiling: string | null;
  readonly chapterView: boolean;
  readonly beforeExistence: readonly NarrativeEntity[];
  /** Story date of each source chapter read, for undated activity (rule (c)). */
  readonly chapterDates: ReadonlyMap<string, string>;
}

const narrativeWorldProjections = new WeakMap<
  NarrativeWorld,
  NarrativeWorldProjection
>();

/**
 * Hard and soft ceilings for travel histories and other per-world
 * projections. Generated worlds always carry their own ceilings.
 *
 * A world not built by generateNarrativeWorld (a hand-built test world, or a
 * copy that lost this side table) falls back to its view chapter and
 * `display_date`, deliberately not to `chapterLatestDate`. Such a world does
 * not record which view it is: its `display_date` is the chapter's header date
 * in chapter view but the soft ceiling itself in date view. `chapterLatestDate`
 * would widen a date-view world past its date and leak later story time, while
 * `display_date` can only be narrower than a chapter view's ceiling (the header
 * date is never after the latest date), so it errs on the side of hiding.
 */
function worldCeilings(world: NarrativeWorld): NarrativeWorldCeilings {
  const projection = narrativeWorldProjections.get(world);
  return projection
    ? {
        readThrough: projection.readThrough,
        softCeiling: projection.softCeiling,
      }
    : { readThrough: world.view.chapter, softCeiling: world.view.display_date };
}

/**
 * The soft ceiling that activity filters in the browser and map compare
 * against (rule (e), `isKnownAtCeiling`): the world's own soft ceiling, or
 * `display_date` for a hand-built world (see `worldCeilings`).
 */
export function narrativeWorldSoftCeiling(
  world: NarrativeWorld,
): string | null {
  return worldCeilings(world).softCeiling;
}

/** The two ceilings of a world generated by generateNarrativeWorld. */
export interface NarrativeWorldCeilings {
  /** Hard ceiling: the furthest chapter read (null: nothing read). */
  readonly readThrough: string | null;
  /** Soft ceiling: the story date the world is shown as of (null: nothing read). */
  readonly softCeiling: string | null;
}

/** The ceilings `world` was generated with, or null for a hand-built world. */
export function narrativeWorldCeilings(
  world: NarrativeWorld,
): NarrativeWorldCeilings | null {
  const projection = narrativeWorldProjections.get(world);
  return projection
    ? {
        readThrough: projection.readThrough,
        softCeiling: projection.softCeiling,
      }
    : null;
}

/**
 * Entities read up to the hard ceiling that do not exist yet at the soft
 * ceiling (rule (a)), so they are not in `world.entities`. Each carries its
 * hard-ceiling fields (name, description, picture) and no state, for cards
 * that open before existence (rule (g)).
 */
export function narrativeEntitiesBeforeExistence(
  world: NarrativeWorld,
): readonly NarrativeEntity[] {
  return narrativeWorldProjections.get(world)?.beforeExistence ?? [];
}

/**
 * An entity's state as of the world's soft ceiling: `current_state` (or a
 * location's `state`), or null when nothing is known at the soft ceiling
 * (rule (b): "no known state as of …").
 */
export function narrativeStateAsOf(
  world: NarrativeWorld,
  entity: NarrativeEntity,
): { state: string | null; asOf: string | null } {
  const state =
    typeof entity.current_state === "string"
      ? entity.current_state
      : typeof entity.state === "string"
        ? entity.state
        : null;
  return {
    state,
    asOf:
      narrativeWorldProjections.get(world)?.softCeiling ??
      world.view.display_date,
  };
}

/**
 * What the soft ceiling of `world` is called on cards (§2.5): "Chapter X" in
 * chapter view (the selected chapter, not its latest date, §3.1) or the
 * selected date in date view ("2157", "April 2157"). Null for the pre-book
 * zero state and for hand-built worlds, which carry no ceilings.
 */
export function narrativeSoftCeilingLabel(
  world: NarrativeWorld,
  numbering: ChapterNumbering = NO_PARTS,
): string | null {
  const projection = narrativeWorldProjections.get(world);
  if (!projection?.softCeiling) return null;
  return projection.chapterView && world.view.chapter
    ? chapterLabel(numbering, world.view.chapter)
    : formatNarrativeDate(projection.softCeiling);
}

/**
 * An activity record's story date: its `effective_date`, or for undated
 * activity the date of the chapter that reveals it (rule (c)). Null only for
 * undated activity in a hand-built world.
 */
export function narrativeActivityStoryDate(
  world: NarrativeWorld,
  activity: NarrativeActivity,
): string | null {
  return (
    activity.effective_date ??
    narrativeWorldProjections
      .get(world)
      ?.chapterDates.get(activity.source_chapter) ??
    null
  );
}

/**
 * Builds every eligible character history once for a reader projection. Historical
 * location state is projected once per distinct appearance date, so changing the
 * selected character is only a map lookup.
 */
export function projectCharacterTravelHistories(
  corpus: PreparedNarrativeCorpus,
  world: NarrativeWorld,
): CharacterTravelHistories {
  const { readThrough, softCeiling } = worldCeilings(world);
  if (!readThrough) return new Map();
  const eligibleCharacterIds = new Set(
    world.entities
      .filter((entity) => entity.entity_type === "character")
      .map((entity) => entity.id),
  );
  const indexes = indexesFor(corpus);
  const chapters = indexes.chapters.filter(
    (chapter) => compareNarrativeChapters(chapterId(chapter), readThrough) <= 0,
  );
  const stopsByCharacter = new Map<string, CharacterTravelStop[]>();
  const routesByStop = new Map<CharacterTravelStop, NarrativeRecord>();
  const appearanceDates = new Set<string>();
  for (const chapter of chapters) {
    const effectiveDate = chapterDate(chapter);
    if (softCeiling !== null && !isKnownAtCeiling(effectiveDate, softCeiling))
      continue;
    const sourceChapter = chapterId(chapter);
    for (const [appearanceIndex, candidate] of (
      (chapter.appearances as unknown[] | undefined) ?? []
    ).entries()) {
      const appearance = asRecord(candidate, `Appearance in ${sourceChapter}`);
      const characterId = appearance.character_id;
      if (
        typeof characterId !== "string" ||
        !eligibleCharacterIds.has(characterId)
      ) {
        continue;
      }
      const locationId = appearance.location_id ?? chapter.location_id;
      if (typeof locationId !== "string") continue;
      const stops = stopsByCharacter.get(characterId) ?? [];
      const stop: CharacterTravelStop = {
        location_id: locationId,
        source_chapter: sourceChapter,
        effective_date: effectiveDate,
        appearance_index: appearanceIndex,
        astronomy_system_id: null,
      };
      if (isPlainRecord(appearance.route))
        routesByStop.set(stop, appearance.route);
      if (appearance.notable_journey === true) stop.notable_journey = true;
      if (typeof appearance.origin_location_id === "string")
        stop.origin_location_id = appearance.origin_location_id;
      stops.push(stop);
      stopsByCharacter.set(characterId, stops);
      appearanceDates.add(effectiveDate);
    }
  }
  const historicalLocationsByDate = new Map(
    [...appearanceDates].map((date) => [
      date,
      projectHistoricalLocations(indexes.zeroStateEntities, chapters, date),
    ]),
  );
  // ADR-0037: a transit stop shows the journey as known at the soft ceiling
  // (its date-gated destination and any course change), never later.
  const transitDate = softCeiling ?? null;
  let transitProjection: HistoricalLocationProjection | null = null;
  for (const stops of stopsByCharacter.values()) {
    for (const stop of stops) {
      const projection = historicalLocationsByDate.get(stop.effective_date);
      stop.astronomy_system_id = projection
        ? mappedSystemIdFromHistoricalLocations(
            projection.locations,
            projection.indeterminateLocationIds,
            stop.location_id,
          )
        : null;
      if (!projection) continue;
      if (stop.origin_location_id) {
        const origin = mappedSystemAt(projection, stop.origin_location_id);
        if (origin) stop.origin_astronomy_system_id = origin;
      }
      const route = routesByStop.get(stop);
      if (route)
        resolveStopRoute(
          stop,
          route,
          projection,
          chapters,
          stop.effective_date,
        );
      if (projection.locations.get(stop.location_id)?.kind === "transit") {
        const date = transitDate ?? stop.effective_date;
        const atDate =
          transitDate === null
            ? projection
            : (transitProjection ??= projectHistoricalLocations(
                indexes.zeroStateEntities,
                chapters,
                transitDate,
              ));
        stop.transit = resolveTransitState(
          stop.location_id,
          atDate,
          chapters,
          date,
        );
      }
    }
    stops.sort(travelPresentationOrdering);
  }
  return stopsByCharacter;
}

function isPlainRecord(value: unknown): value is NarrativeRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mappedSystemAt(
  projection: HistoricalLocationProjection,
  locationId: unknown,
): string | null {
  if (typeof locationId !== "string") return null;
  const location = projection.locations.get(locationId);
  if (!location || location.kind === "transit") return null;
  return mappedSystemIdFromHistoricalLocations(
    projection.locations,
    projection.indeterminateLocationIds,
    locationId,
  );
}

interface TransitCourse {
  originId: string | null;
  destinationId: string | null;
  change: { abandonedId: string | null; turn: CourseChangeTurn } | null;
}

/**
 * ADR-0037: a transit journey's origin, destination and course change from the
 * given (already hard-ceiling-limited) chapters whose dates are eligible at
 * `date`, in reading order. Null when the journey is not introduced by then.
 */
function transitCourseAt(
  chapters: readonly NarrativeRecord[],
  transitId: string,
  date: string,
): TransitCourse | null {
  let course: TransitCourse | null = null;
  const stringOrNull = (value: unknown) =>
    typeof value === "string" ? value : null;
  for (const chapter of chapters) {
    if (!isNarrativeDateEligible(chapterDate(chapter), date)) continue;
    for (const candidate of (chapter.introducing as unknown[] | undefined) ??
      []) {
      if (!isPlainRecord(candidate) || candidate.id !== transitId) continue;
      const initialId = stringOrNull(candidate.initial_destination_location_id);
      course = {
        originId: stringOrNull(candidate.origin_location_id),
        destinationId: stringOrNull(candidate.destination_location_id),
        // ADR-0040: a turn in the departure chapter itself.
        change:
          initialId && isPlainRecord(candidate.course_change)
            ? {
                abandonedId: initialId,
                turn: candidate.course_change.turn as CourseChangeTurn,
              }
            : null,
      };
    }
    if (!course) continue;
    for (const candidate of (chapter.updates as unknown[] | undefined) ?? []) {
      if (!isPlainRecord(candidate) || candidate.entity_id !== transitId)
        continue;
      if ("origin_location_id" in candidate)
        course.originId = stringOrNull(candidate.origin_location_id);
      if ("destination_location_id" in candidate) {
        const prior = course.destinationId;
        course.destinationId = stringOrNull(candidate.destination_location_id);
        if (isPlainRecord(candidate.course_change))
          course.change = {
            abandonedId: prior,
            turn: candidate.course_change.turn as CourseChangeTurn,
          };
      }
    }
  }
  return course;
}

function resolvedCourseChange(
  course: TransitCourse,
  projection: HistoricalLocationProjection,
): Extract<TravelLegPath, { kind: "course_change" }> | null {
  if (!course.change?.abandonedId) return null;
  const abandoned = mappedSystemAt(projection, course.change.abandonedId);
  return abandoned
    ? {
        kind: "course_change",
        abandoned_location_id: course.change.abandonedId,
        abandoned_astronomy_system_id: abandoned,
        turn: course.change.turn,
      }
    : null;
}

function resolveTransitState(
  transitId: string,
  projection: HistoricalLocationProjection,
  chapters: readonly NarrativeRecord[],
  date: string,
): CharacterTransitState | undefined {
  const course = transitCourseAt(chapters, transitId, date);
  if (!course) return undefined;
  return {
    transit_location_id: transitId,
    origin_astronomy_system_id: mappedSystemAt(projection, course.originId),
    destination_location_id: course.destinationId,
    destination_astronomy_system_id: mappedSystemAt(
      projection,
      course.destinationId,
    ),
    course_change: resolvedCourseChange(course, projection),
  };
}

/**
 * ADR-0037: resolves an appearance's authored `route` at the stop's own
 * moment. Any reference that is unknown, unmapped or indeterminate there
 * leaves the leg straight, so a curve never hints at an unread place.
 */
function resolveStopRoute(
  stop: CharacterTravelStop,
  route: NarrativeRecord,
  projection: HistoricalLocationProjection,
  chapters: readonly NarrativeRecord[],
  date: string,
): void {
  if (route.shape === "arc") {
    const away = typeof route.bow_away_from_location_id === "string";
    const referenceId = away
      ? route.bow_away_from_location_id
      : route.bow_toward_location_id;
    const reference = mappedSystemAt(projection, referenceId);
    if (reference && typeof referenceId === "string")
      stop.route = {
        kind: "arc",
        bow: route.bow === "wide" ? "wide" : "slight",
        side: away ? "away" : "toward",
        reference_location_id: referenceId,
        reference_astronomy_system_id: reference,
      };
    return;
  }
  if (route.shape === "via" && Array.isArray(route.via_location_ids)) {
    const ids = route.via_location_ids.filter(
      (id): id is string => typeof id === "string",
    );
    const systems = ids.map((id) => mappedSystemAt(projection, id));
    if (ids.length > 0 && systems.every((system) => system !== null))
      stop.route = {
        kind: "via",
        via_location_ids: ids,
        via_astronomy_system_ids: systems as string[],
      };
    return;
  }
  if (typeof route.transit_location_id === "string") {
    const course = transitCourseAt(chapters, route.transit_location_id, date);
    const origin = course ? mappedSystemAt(projection, course.originId) : null;
    if (!course || !origin) return;
    stop.route_origin_astronomy_system_id = origin;
    const change = resolvedCourseChange(course, projection);
    if (change) stop.route = change;
  }
}

/**
 * Derives reader-visible travel evidence from canonical appearances.  The list keeps
 * every stop; only its optional map endpoint uses the historical location projection.
 */
export function characterTravelStops(
  corpus: PreparedNarrativeCorpus,
  world: NarrativeWorld,
  characterId: string,
): CharacterTravelStop[] {
  return [
    ...(projectCharacterTravelHistories(corpus, world).get(characterId) ?? []),
  ];
}

/**
 * ADR-0037: keeps a leg's path only when it is consistent with the leg's
 * endpoints; otherwise the leg is drawn straight.
 */
function legPath(
  path: TravelLegPath | undefined,
  from: string,
  to: string,
): TravelLegPath | undefined {
  if (!path) return undefined;
  if (path.kind === "arc")
    return path.reference_astronomy_system_id === from ||
      path.reference_astronomy_system_id === to
      ? undefined
      : path;
  if (path.kind === "via") {
    const via = path.via_astronomy_system_ids;
    return via.some(
      (system, index) =>
        system === from || system === to || via.indexOf(system) !== index,
    )
      ? undefined
      : path;
  }
  return path.abandoned_astronomy_system_id === from ||
    path.abandoned_astronomy_system_id === to
    ? undefined
    : path;
}

/**
 * Builds only definite adjacent interstellar legs and collapses repeated
 * endpoint pairs. ADR-0037: an arrival that ends a transit journey departs
 * from the journey's origin, a non-direct leg keeps its resolved path, and a
 * final stop at a transit location adds one in-transit leg toward the
 * destination as projected at the soft ceiling.
 */
export function characterTravelLegs(
  stops: readonly CharacterTravelStop[],
): CharacterTravelLeg[] {
  return collapseTravelLegs(characterTravelLegCandidates(stops));
}

/**
 * Every definite adjacent interstellar leg in presentation order, before
 * repeated endpoint pairs collapse, plus the ADR-0037 in-transit leg. The Bob
 * exploration layer (PDM-33) needs the earliest traversal, which collapsing
 * to the newest would hide.
 */
export function characterTravelLegCandidates(
  stops: readonly CharacterTravelStop[],
): CharacterTravelLeg[] {
  const candidates: CharacterTravelLeg[] = [];
  // A launch origin on the first stop: the leg that brought the character to
  // their first appearance, with no earlier stop.
  const first = stops[0];
  if (
    first?.origin_astronomy_system_id &&
    first.astronomy_system_id &&
    first.origin_astronomy_system_id !== first.astronomy_system_id
  ) {
    const path = legPath(
      first.route,
      first.origin_astronomy_system_id,
      first.astronomy_system_id,
    );
    candidates.push({
      from_astronomy_system_id: first.origin_astronomy_system_id,
      to_astronomy_system_id: first.astronomy_system_id,
      arrival: first,
      ...(path ? { path } : {}),
    });
  }
  for (let index = 1; index < stops.length; index += 1) {
    const departure = stops[index - 1]!;
    const arrival = stops[index]!;
    const ordering = compareNarrativeMoments(
      {
        date: departure.effective_date,
        sourceChapter: departure.source_chapter,
      },
      { date: arrival.effective_date, sourceChapter: arrival.source_chapter },
    );
    const from =
      arrival.route_origin_astronomy_system_id ?? departure.astronomy_system_id;
    if (
      ordering === null ||
      ordering >= 0 ||
      !from ||
      !arrival.astronomy_system_id ||
      from === arrival.astronomy_system_id
    ) {
      continue;
    }
    const path = legPath(arrival.route, from, arrival.astronomy_system_id);
    candidates.push({
      from_astronomy_system_id: from,
      to_astronomy_system_id: arrival.astronomy_system_id,
      arrival,
      ...(path ? { path } : {}),
    });
  }
  const last = stops.at(-1);
  const transit = last?.transit;
  if (
    last &&
    transit?.origin_astronomy_system_id &&
    transit.destination_astronomy_system_id &&
    transit.origin_astronomy_system_id !==
      transit.destination_astronomy_system_id
  ) {
    const path = legPath(
      transit.course_change ?? undefined,
      transit.origin_astronomy_system_id,
      transit.destination_astronomy_system_id,
    );
    candidates.push({
      from_astronomy_system_id: transit.origin_astronomy_system_id,
      to_astronomy_system_id: transit.destination_astronomy_system_id,
      arrival: last,
      ...(path ? { path } : {}),
      in_transit: true,
    });
  }
  return candidates;
}

/**
 * The corridor a leg belongs to: straight legs share one per unordered
 * endpoint pair; a non-direct or in-transit leg is its own traversal.
 */
export function travelLegCorridorKey(candidate: CharacterTravelLeg): string {
  return candidate.path || candidate.in_transit
    ? [
        candidate.from_astronomy_system_id,
        candidate.to_astronomy_system_id,
        JSON.stringify(candidate.path ?? null),
        candidate.in_transit ? "in-transit" : "",
      ].join("\u0000")
    : [candidate.from_astronomy_system_id, candidate.to_astronomy_system_id]
        .sort()
        .join("\u0000");
}

function collapseTravelLegs(
  candidates: readonly CharacterTravelLeg[],
): CharacterTravelLeg[] {
  const latestByPair = new Map<string, CharacterTravelLeg>();
  for (const candidate of candidates) {
    // Straight legs collapse by unordered endpoint pair, as before. A
    // non-direct or in-transit leg is its own traversal.
    const key = travelLegCorridorKey(candidate);
    const existing = latestByPair.get(key);
    if (
      !existing ||
      travelPresentationOrdering(existing.arrival, candidate.arrival) < 0
    )
      latestByPair.set(key, candidate);
  }
  return [...latestByPair.values()].sort((left, right) =>
    travelPresentationOrdering(left.arrival, right.arrival),
  );
}

const schemaId = "https://bobiverse.local/schema/narrative-data-model.json";
const solarOrbitalIds = [
  "location:mercury",
  "location:venus",
  "location:earth",
  "location:mars",
  "location:asteroid-belt",
  "location:jupiter",
  "location:saturn",
  "location:uranus",
  "location:neptune",
  "location:kuiper-belt",
  "location:oort-cloud",
] as const;
const surveyedBodyKinds = new Set(["planet", "dwarf_planet", "moon"]);
const surveyObservationProperties = [
  "body_class",
  "color",
  "visual_description",
  "surface_gravity_g",
] as const;
const orbitalOrderStep = 1024;

function createAjv(): Ajv2020 {
  // The documented schema intentionally uses `required` inside conditional `not`
  // branches. That is valid Draft 2020-12, but Ajv's optional strictRequired lint
  // cannot infer the enclosing branch properties.
  return new Ajv2020({ allErrors: true, strict: false, verbose: true });
}

/**
 * Production Vite bundles expose `import.meta.env.PROD === true`. tsx and
 * Node have no `import.meta.env`, so this is false for `narrative:validate`.
 * Vitest keeps `PROD` false, so tests still run Ajv compilation.
 */
type ViteImportMetaEnv = {
  readonly PROD?: boolean;
  readonly DEV?: boolean;
  readonly VITEST?: boolean | string;
};

function readViteImportMetaEnv(): ViteImportMetaEnv | undefined {
  return (import.meta as ImportMeta & { readonly env?: ViteImportMetaEnv }).env;
}

// Vite only inlines env keys that this module accesses statically.
// Reading `import.meta.env.VITEST` through a copied object would be
// undefined here even when Vitest is running.
const viteVitestFlag = (
  import.meta as ImportMeta & { readonly env?: ViteImportMetaEnv }
).env?.VITEST;

function envLooksLikeVitest(env: ViteImportMetaEnv | undefined): boolean {
  return env?.VITEST === true || env?.VITEST === "true";
}

function thisModuleIsVitest(): boolean {
  if (viteVitestFlag === true || viteVitestFlag === "true") return true;
  // Vitest also sets process.env.VITEST. This does not depend on Vite
  // inlining import.meta.env.VITEST, which tsx cannot read (no env).
  return (
    typeof process !== "undefined" &&
    (process.env.VITEST === "true" || process.env.VITEST === "1")
  );
}

/**
 * The projected-location constraint pass is O(D×N×L) and it dominated
 * Vite-dev / Playwright startup (~16–20s at 208 chapters). The running
 * app (Vite dev, e2e, production) skips it: `narrative:validate` already
 * ran it at build time, and Vitest plus the CLI still run it.
 *
 * When `env` is omitted, this module's inlined Vite env is used (including
 * the static `VITEST` flag). Passing `undefined` explicitly models the
 * CLI, which has no `import.meta.env`. Other objects name dev and prod.
 */
export function shouldSkipProjectedLocationConstraints(
  ...args: [env?: ViteImportMetaEnv]
): boolean {
  const explicit = args.length > 0;
  const env = explicit ? args[0] : readViteImportMetaEnv();
  if (!explicit && thisModuleIsVitest()) return false;
  if (envLooksLikeVitest(env)) return false;
  // Vite inlines `import.meta.env` in the browser app. tsx / the CLI have
  // no env, so they keep the full pass.
  return env !== undefined;
}

/**
 * Production browser builds also skip the rest of semantic validation:
 * `npm run build` already ran `narrative:validate` over this corpus.
 * Vitest, Vite dev, and the CLI still run it (dev still skips only the
 * location-constraint pass above).
 */
export function shouldSkipNarrativeSemantics(
  ...args: [env?: ViteImportMetaEnv]
): boolean {
  const explicit = args.length > 0;
  const env = explicit ? args[0] : readViteImportMetaEnv();
  if (!explicit && thisModuleIsVitest()) return false;
  if (envLooksLikeVitest(env)) return false;
  return env?.PROD === true;
}

/**
 * Ajv compiles validators with `Function(...)`, which a strict CSP
 * `script-src 'self'` rejects as `unsafe-eval`. Production browser builds
 * skip that compilation: `npm run build` already ran `narrative:validate`
 * over the same authored corpus. Development, Vitest, and the CLI still
 * compile and run the validators, including the generated-world check.
 *
 * `env` is optional so unit tests can cover the production path.
 * Vite inlines a fresh `import.meta.env` object per module, so assigning
 * `import.meta.env.PROD` in a test file does not change this module.
 */
export function shouldCompileNarrativeSchemas(
  env: ViteImportMetaEnv | undefined = readViteImportMetaEnv(),
): boolean {
  return env?.PROD !== true;
}

let narrativeAjv: Ajv2020 | null = null;
const narrativeValidators = new Map<string, ValidateFunction>();
const validatorCompilationCounts = new Map<string, number>();

function getNarrativeAjv(): Ajv2020 {
  if (!narrativeAjv) {
    narrativeAjv = createAjv();
    narrativeAjv.addSchema(narrativeSchema);
    narrativeAjv.addSchema(speciesPresentationSchema);
  }
  return narrativeAjv;
}

const acceptAllSchema: ValidateFunction = Object.assign(
  (() => true) as unknown as ValidateFunction,
  { errors: null },
);

function errorMessage(errors: ErrorObject[] | null | undefined): string {
  return (errors ?? [])
    .map(
      (error) =>
        `${error.instancePath || "/"} ${error.message ?? "is invalid"}`,
    )
    .join("; ");
}

function validatorFor(definition: string): ValidateFunction {
  if (!shouldCompileNarrativeSchemas()) return acceptAllSchema;
  const cached = narrativeValidators.get(definition);
  if (cached) return cached;
  const ajv = getNarrativeAjv();
  const validator =
    definition === "species_presentation_source"
      ? ajv.getSchema(String(speciesPresentationSchema.$id))
      : ajv.getSchema(`${schemaId}#/$defs/${definition}`);
  if (!validator)
    throw new Error(`Missing narrative schema definition: ${definition}.`);
  narrativeValidators.set(definition, validator);
  validatorCompilationCounts.set(
    definition,
    (validatorCompilationCounts.get(definition) ?? 0) + 1,
  );
  return validator;
}

function assertSchema(
  definition: string,
  candidate: unknown,
  label: string,
): void {
  const validator = validatorFor(definition);
  if (!validator(candidate)) {
    throw new Error(
      `${label} fails JSON Schema validation: ${errorMessage(validator.errors)}`,
    );
  }
}

/** Evaluates one authored source against its named JSON Schema definition. */
export function narrativeSchemaErrors(
  definition: string,
  candidate: unknown,
): ErrorObject[] {
  const validator = validatorFor(definition);
  if (validator(candidate)) return [];
  return [...(validator.errors ?? [])];
}

/** Exposes module-lifetime validator compilation counts for deterministic tests. */
export function narrativeValidatorCompilationCounts(): ReadonlyMap<
  string,
  number
> {
  return new Map(validatorCompilationCounts);
}

function asRecord(value: unknown, label: string): NarrativeRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as NarrativeRecord;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} must be a string.`);
  return value;
}

function entityType(id: string): NarrativeEntity["entity_type"] {
  const prefix = id.split(":", 1)[0];
  if (
    prefix !== "character" &&
    prefix !== "event" &&
    prefix !== "location" &&
    prefix !== "organization" &&
    prefix !== "species" &&
    prefix !== "technology" &&
    prefix !== "vessel"
  ) {
    throw new Error(`Unsupported narrative entity ID: ${id}.`);
  }
  return prefix;
}

type ParsedNarrativeChapter = readonly [book: number, chapter: number];

// Chapter IDs and date strings come from a small, fixed vocabulary, so their
// parsed forms are memoized; hot orderings compare them hundreds of thousands
// of times per projection.
const parsedNarrativeChapters = new Map<string, ParsedNarrativeChapter>();

function parsedNarrativeChapter(value: string): ParsedNarrativeChapter {
  let parsed = parsedNarrativeChapters.get(value);
  if (!parsed) {
    const [book, chapter] = value.split(".").map(Number);
    parsed = [book!, chapter!];
    parsedNarrativeChapters.set(value, parsed);
  }
  return parsed;
}

function compareParsedNarrativeChapters(
  left: ParsedNarrativeChapter,
  right: ParsedNarrativeChapter,
): number {
  return left[0] - right[0] || left[1] - right[1];
}

export function compareNarrativeChapters(left: string, right: string): number {
  return compareParsedNarrativeChapters(
    parsedNarrativeChapter(left),
    parsedNarrativeChapter(right),
  );
}

function compareChapter(left: string, right: string): number {
  return compareNarrativeChapters(left, right);
}

export interface ParsedNarrativeDate {
  year: number;
  month: number | null;
  day: number | null;
  suffix: bigint;
  precision: "year" | "month" | "day";
}

const narrativeDatePattern =
  /^(?<year>[1-9][0-9]{3})(?:-(?<month>0[1-9]|1[0-2])(?:-(?<day>0[1-9]|[12][0-9]|3[01]))?)?(?:\.(?<suffix>0|[1-9][0-9]*))?$/;

function isGregorianLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInNarrativeMonth(year: number, month: number): number {
  return [
    31,
    isGregorianLeapYear(year) ? 29 : 28,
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

export function parseNarrativeDate(value: string): ParsedNarrativeDate {
  const match = narrativeDatePattern.exec(value);
  if (!match?.groups) throw new Error(`Invalid narrative date: ${value}.`);
  const year = Number(match.groups.year);
  const month = match.groups.month ? Number(match.groups.month) : null;
  const day = match.groups.day ? Number(match.groups.day) : null;
  if (day !== null && month !== null && day > daysInNarrativeMonth(year, month))
    throw new Error(`Invalid Gregorian narrative date: ${value}.`);
  return {
    year,
    month,
    day,
    suffix: BigInt(match.groups.suffix ?? "0"),
    precision: day !== null ? "day" : month !== null ? "month" : "year",
  };
}

const longMonthFormat = new Intl.DateTimeFormat("en", {
  month: "long",
  timeZone: "UTC",
});
const shortMonthFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  timeZone: "UTC",
});

export function formatNarrativeDate(value: string): string {
  const date = parseNarrativeDate(value);
  if (date.precision === "year") return String(date.year);
  const month = longMonthFormat.format(
    new Date(Date.UTC(date.year, date.month! - 1, 1)),
  );
  return date.precision === "month"
    ? `${month} ${date.year}`
    : `${date.day} ${month} ${date.year}`;
}

/**
 * Abbreviated story date for narrow chrome such as the compact As-of pill
 * (BOB-20261202-XXR0DP): "17 Aug 2133", "Aug 2144" or "2144". The full form
 * stays `formatNarrativeDate`.
 */
export function formatNarrativeDateShort(value: string): string {
  const date = parseNarrativeDate(value);
  if (date.precision === "year") return String(date.year);
  const month = shortMonthFormat.format(
    new Date(Date.UTC(date.year, date.month! - 1, 1)),
  );
  return date.precision === "month"
    ? `${month} ${date.year}`
    : `${date.day} ${month} ${date.year}`;
}

export function narrativeDateAxisCoordinate(value: string): number {
  const date = parseNarrativeDate(value);
  const start = Date.UTC(date.year, 0, 1);
  const point = Date.UTC(date.year, (date.month ?? 1) - 1, date.day ?? 1);
  const yearDays = isGregorianLeapYear(date.year) ? 366 : 365;
  return date.year + (point - start) / 86400000 / yearDays;
}

function rangeFor(date: ParsedNarrativeDate): [number, number] {
  const start =
    Date.UTC(date.year, (date.month ?? 1) - 1, date.day ?? 1) / 86400000;
  if (date.precision === "day") return [start, start];
  if (date.precision === "month")
    return [
      start,
      Date.UTC(
        date.year,
        date.month! - 1,
        daysInNarrativeMonth(date.year, date.month!),
      ) / 86400000,
    ];
  return [start, Date.UTC(date.year, 11, 31) / 86400000];
}

/**
 * A narrative date's Gregorian calendar range (ADR-0026) in whole UTC days since
 * the epoch, inclusive at both ends, plus its precision and ordering suffix.
 */
export interface NarrativeDateRange {
  readonly start: number;
  readonly end: number;
  readonly precision: ParsedNarrativeDate["precision"];
  readonly suffix: bigint;
}

const narrativeDateRanges = new Map<string, NarrativeDateRange>();

/** Parses once per distinct date string; invalid dates throw and are not cached. */
export function narrativeDateRange(value: string): NarrativeDateRange {
  let range = narrativeDateRanges.get(value);
  if (!range) {
    const date = parseNarrativeDate(value);
    const [start, end] = rangeFor(date);
    range = Object.freeze({
      start,
      end,
      precision: date.precision,
      suffix: date.suffix,
    });
    narrativeDateRanges.set(value, range);
  }
  return range;
}

function compareNarrativeDateRanges(
  left: NarrativeDateRange,
  right: NarrativeDateRange,
): number | null {
  if (left.end < right.start) return -1;
  if (right.end < left.start) return 1;
  if (left.precision !== right.precision || left.start !== right.start)
    return null;
  return left.suffix < right.suffix ? -1 : left.suffix > right.suffix ? 1 : 0;
}

/** Returns null for overlapping unequal-precision calendar ranges. */
export function compareNarrativeDates(
  left: string,
  right: string,
): number | null {
  return compareNarrativeDateRanges(
    narrativeDateRange(left),
    narrativeDateRange(right),
  );
}

export function isNarrativeDateEligible(
  fact: string,
  display: string,
): boolean {
  const factDate = parseNarrativeDate(fact);
  const displayDate = parseNarrativeDate(display);
  const [factStart, factEnd] = rangeFor(factDate);
  const [displayStart, displayEnd] = rangeFor(displayDate);
  if (factEnd < displayStart) return true;
  if (factStart > displayEnd) return false;
  if (factStart === displayStart && factEnd === displayEnd)
    return factDate.suffix <= displayDate.suffix;
  return displayStart <= factStart && displayEnd >= factEnd;
}

export interface NarrativeMoment {
  date: string;
  sourceChapter: string;
}

interface ParsedNarrativeMoment {
  readonly date: NarrativeDateRange;
  readonly sourceChapter: ParsedNarrativeChapter;
}

function parsedNarrativeMoment(moment: NarrativeMoment): ParsedNarrativeMoment {
  return {
    date: narrativeDateRange(moment.date),
    sourceChapter: parsedNarrativeChapter(moment.sourceChapter),
  };
}

function compareParsedNarrativeMoments(
  left: ParsedNarrativeMoment,
  right: ParsedNarrativeMoment,
): number | null {
  const dateOrdering = compareNarrativeDateRanges(left.date, right.date);
  return dateOrdering !== null && dateOrdering !== 0
    ? dateOrdering
    : compareParsedNarrativeChapters(left.sourceChapter, right.sourceChapter);
}

export function compareNarrativeMoments(
  left: NarrativeMoment,
  right: NarrativeMoment,
): number | null {
  return compareParsedNarrativeMoments(
    parsedNarrativeMoment(left),
    parsedNarrativeMoment(right),
  );
}

function flattenZeroStateLocation(
  location: NarrativeRecord,
  parentLocationId: string | null,
  result: NarrativeEntity[],
  siblingIndex = 0,
): void {
  const id = asString(location.id, "Zero-state location ID");
  const flattened: NarrativeEntity = {
    ...structuredClone(location),
    id,
    entity_type: "location",
  };
  delete flattened.children;
  if (parentLocationId) flattened.parent_location_id = parentLocationId;
  if (location.parent_relation === "orbits") {
    flattened.orbital_order = (siblingIndex + 1) * orbitalOrderStep;
  }
  result.push(flattened);
  const children = location.children;
  if (!children) return;
  if (!Array.isArray(children))
    throw new Error(`Zero-state children for ${id} must be an array.`);
  for (const [index, child] of children.entries()) {
    flattenZeroStateLocation(
      asRecord(child, `Zero-state child of ${id}`),
      id,
      result,
      index,
    );
  }
}

interface OrbitalLocationWrite {
  id: string;
  record: NarrativeRecord;
  pointer: string;
  orbitalOrderEffective?: boolean;
}

function normalizeOrbitalOrdersForMoment(
  locations: Map<string, NarrativeEntity>,
  before: ReadonlyMap<string, NarrativeEntity>,
  writes: readonly OrbitalLocationWrite[],
  chapter: string,
  displayDate: string,
): void {
  const allocate = new Map<
    string,
    Array<{ entity: NarrativeEntity; pointer: string }>
  >();
  const pointerById = new Map(writes.map((write) => [write.id, write.pointer]));
  for (const { id, record, pointer, orbitalOrderEffective } of writes) {
    const current = locations.get(id);
    if (!current) continue;
    const previous = before.get(id);
    const explicit =
      Object.hasOwn(record, "orbital_order") && orbitalOrderEffective !== false;
    const isOrbital = carriesOrbitalOrder(current);
    if (!isOrbital) {
      if (explicit && record.orbital_order !== null) {
        throw chapterSemanticError(
          chapter,
          `${pointer}/orbital_order`,
          current.parent_relation === "orbits"
            ? `orbital_order is not allowed on orbiting locale ${id} at ${displayDate}; an orbiting locale has no orbital order (ADR-0041).`
            : `orbital_order is allowed only when the effective parent_relation is orbits at ${displayDate}.`,
        );
      }
      delete current.orbital_order;
      continue;
    }
    const retained =
      previous?.parent_relation === "orbits" &&
      previous.parent_location_id === current.parent_location_id &&
      Number.isSafeInteger(previous.orbital_order) &&
      (previous.orbital_order as number) > 0;
    if (!explicit && retained) {
      current.orbital_order = previous!.orbital_order;
      continue;
    }
    if (explicit) {
      if (record.orbital_order !== null) continue;
      throw chapterSemanticError(
        chapter,
        `${pointer}/orbital_order`,
        `orbital_order may be null only when the effective parent_relation no longer is orbits at ${displayDate}.`,
      );
    }
    delete current.orbital_order;
    const pending = allocate.get(current.parent_location_id as string) ?? [];
    pending.push({ entity: current, pointer });
    allocate.set(current.parent_location_id as string, pending);
  }

  for (const [parentId, pending] of allocate) {
    const occupied = [...locations.values()]
      .filter(
        (location) =>
          location.parent_location_id === parentId &&
          carriesOrbitalOrder(location) &&
          Number.isSafeInteger(location.orbital_order) &&
          (location.orbital_order as number) > 0,
      )
      .map((location) => location.orbital_order as number);
    let next = occupied.length === 0 ? 0 : Math.max(...occupied);
    for (const { entity, pointer } of pending.sort((left, right) =>
      left.entity.id.localeCompare(right.entity.id),
    )) {
      next += orbitalOrderStep;
      if (!Number.isSafeInteger(next)) {
        throw chapterSemanticError(
          chapter,
          `${pointer}/orbital_order`,
          `appending an orbital ordering key for ${entity.id} overflows the safe-integer range.`,
        );
      }
      entity.orbital_order = next;
    }
  }

  const owners = new Map<string, Map<number, string>>();
  for (const location of locations.values()) {
    if (!carriesOrbitalOrder(location)) {
      if (Object.hasOwn(location, "orbital_order"))
        delete location.orbital_order;
      continue;
    }
    if (
      !Number.isSafeInteger(location.orbital_order) ||
      (location.orbital_order as number) <= 0
    ) {
      throw chapterSemanticError(
        chapter,
        pointerById.has(location.id)
          ? `${pointerById.get(location.id)}/orbital_order`
          : "/locations",
        `projection at ${displayDate} leaves orbital child ${location.id} without a positive safe-integer orbital_order.`,
      );
    }
    const siblings =
      owners.get(location.parent_location_id as string) ??
      new Map<number, string>();
    const order = location.orbital_order as number;
    const owner = siblings.get(order);
    if (owner) {
      throw chapterSemanticError(
        chapter,
        pointerById.has(location.id)
          ? `${pointerById.get(location.id)}/orbital_order`
          : pointerById.has(owner)
            ? `${pointerById.get(owner)}/orbital_order`
            : "/locations",
        `projection at ${displayDate} gives siblings ${owner} and ${location.id} duplicate orbital_order ${order}.`,
      );
    }
    siblings.set(order, location.id);
    owners.set(location.parent_location_id as string, siblings);
  }
}

function assertZeroStateSemantics(
  zeroState: NarrativeRecord,
  knownAstronomyObjectIds: readonly string[],
): NarrativeEntity[] {
  const flattened: NarrativeEntity[] = [];
  flattenZeroStateLocation(
    asRecord(zeroState.locations, "Zero-state locations"),
    null,
    flattened,
  );
  const seededEntities = zeroState.entities;
  if (!Array.isArray(seededEntities))
    throw new Error("Zero-state entities must be an array.");
  for (const candidate of seededEntities) {
    const entity = asRecord(candidate, "Zero-state entity");
    const id = asString(entity.id, "Zero-state entity ID");
    flattened.push({
      ...projectableIntroduction(entity),
      id,
      entity_type: entityType(id),
    });
  }
  const byId = new Map<string, NarrativeEntity>();
  for (const entity of flattened) {
    if (byId.has(entity.id))
      throw new Error(`Duplicate zero-state entity ID: ${entity.id}.`);
    byId.set(entity.id, entity);
  }
  normalizeOrbitalOrdersForMoment(
    new Map(
      flattened
        .filter((entity) => entity.entity_type === "location")
        .map((entity) => [entity.id, entity]),
    ),
    new Map(),
    [],
    "zero-state",
    "zero state",
  );
  const sol = byId.get("location:sol");
  if (!sol) throw new Error("Zero-state source must contain location:sol.");
  if (!knownAstronomyObjectIds.includes("sol")) {
    throw new Error(
      "Known astronomy data must contain sol for the zero-state source.",
    );
  }
  const rootChildren = flattened.filter(
    (location) => location.parent_location_id === "location:sol",
  );
  if (rootChildren.length !== solarOrbitalIds.length) {
    throw new Error(
      "Sol must have the required Solar-System orbital inventory.",
    );
  }
  const actualIds = rootChildren.map((location) => location.id);
  if (actualIds.some((id, index) => id !== solarOrbitalIds[index])) {
    throw new Error(
      "Sol's orbital children must use the documented inner-to-outer order.",
    );
  }
  for (const location of flattened) {
    const astronomyObjectId = location.astronomy_object_id;
    if (
      typeof astronomyObjectId === "string" &&
      !knownAstronomyObjectIds.includes(astronomyObjectId)
    ) {
      throw new Error(`Unknown astronomy object ID: ${astronomyObjectId}.`);
    }
  }
  return flattened;
}

const glieseDesignation = /^(?:gliese|gj) (\d+(?:\.\d+)?)(?: ([a-z]+))?$/;
const hipDesignation = /^hip ?(\d+)$/;

function normalizeCatalogueKey(value: string): string {
  const normalized = value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐‑‒–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const gliese = glieseDesignation.exec(normalized);
  if (gliese) {
    const [, number, suffix] = gliese;
    return suffix ? `gj ${number} ${suffix}` : `gj ${number}`;
  }
  const hip = hipDesignation.exec(normalized);
  return hip ? `hip ${hip[1]}` : normalized;
}

function catalogueKeys(system: NarrativeCatalogueSystem): string[] {
  const keys = [system.name, ...system.alternates];
  for (const component of system.components) {
    if (component.designation) keys.push(component.designation);
    const identifiers = component.identifiers;
    if (!identifiers) continue;
    for (const value of [
      identifiers.bayer_designation,
      identifiers.flamsteed_designation,
      identifiers.published_name,
    ]) {
      if (value) keys.push(value);
    }
    if (identifiers.hip_id) keys.push(`HIP ${identifiers.hip_id}`);
    if (identifiers.gj_id) keys.push(`GJ ${identifiers.gj_id}`);
  }
  return keys.map(normalizeCatalogueKey).filter(Boolean);
}

function finalAccumulatedEntities(
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
): Map<string, NarrativeEntity> {
  const entities = new Map(
    zeroStateEntities.map((entity) => [
      entity.id,
      { ...projectableIntroduction(entity) } as NarrativeEntity,
    ]),
  );
  for (const chapter of chapters) {
    for (const candidate of (chapter.introducing as unknown[] | undefined) ??
      []) {
      const introduced = asRecord(
        candidate,
        `Introduction in ${chapterId(chapter)}`,
      );
      const id = asString(
        introduced.id,
        `Introduction ID in ${chapterId(chapter)}`,
      );
      entities.set(id, {
        ...projectableIntroduction(introduced),
        id,
        entity_type: entityType(id),
      });
    }
    for (const candidate of (chapter.updates as unknown[] | undefined) ?? []) {
      const update = asRecord(candidate, `Update in ${chapterId(chapter)}`);
      const target = entities.get(
        asString(update.entity_id, `Update target in ${chapterId(chapter)}`),
      );
      if (!target) continue;
      for (const property of sourceProperties(update, updateMetadataKeys)) {
        target[property] = structuredClone(update[property]);
      }
    }
  }
  return entities;
}

function assertUnmappedCatalogueStars(
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
  catalogue: readonly NarrativeCatalogueSystem[],
  allowlist: readonly UnmappedStarAllowlistEntry[],
  requireAllowlistTargets = true,
): void {
  const finalEntities = finalAccumulatedEntities(zeroStateEntities, chapters);
  const allowlistedIds = new Set<string>();
  for (const entry of allowlist) {
    if (allowlistedIds.has(entry.location_id)) {
      throw new Error(
        `Unmapped star allowlist has a duplicate entry for ${entry.location_id}.`,
      );
    }
    allowlistedIds.add(entry.location_id);
    const entity = finalEntities.get(entry.location_id);
    if (!entity) {
      if (!requireAllowlistTargets) continue;
      throw new Error(
        `Unmapped star allowlist entry ${entry.location_id} does not exist.`,
      );
    }
    if (entity.entity_type !== "location" || entity.kind !== "star_system") {
      throw new Error(
        `Unmapped star allowlist entry ${entry.location_id} is not a star_system.`,
      );
    }
    if (typeof entity.astronomy_object_id === "string") {
      throw new Error(
        `Unmapped star allowlist entry ${entry.location_id} is mapped.`,
      );
    }
  }

  const systemIdsByKey = new Map<string, Set<string>>();
  for (const system of catalogue) {
    for (const key of catalogueKeys(system)) {
      const ids = systemIdsByKey.get(key) ?? new Set<string>();
      ids.add(system.id);
      systemIdsByKey.set(key, ids);
    }
  }
  for (const entity of finalEntities.values()) {
    if (
      entity.entity_type !== "location" ||
      entity.kind !== "star_system" ||
      typeof entity.astronomy_object_id === "string" ||
      allowlistedIds.has(entity.id)
    ) {
      continue;
    }
    const rawKeys = [
      typeof entity.name === "string" ? entity.name : "",
      entity.id.replace(/^location:/, "").replace(/-/g, " "),
      // Location aliases (BOB-20261204-47E4RX) are matched like the name.
      ...(Array.isArray(entity.aliases)
        ? entity.aliases.filter(
            (alias): alias is string => typeof alias === "string",
          )
        : []),
    ];
    const matchedSystemIds = new Set<string>();
    for (const key of new Set(
      rawKeys.map(normalizeCatalogueKey).filter(Boolean),
    )) {
      const systemIds = systemIdsByKey.get(key);
      for (const systemId of systemIds ?? []) matchedSystemIds.add(systemId);
    }
    if (matchedSystemIds.size === 1) {
      throw new Error(
        `Unmapped star_system ${entity.id} uniquely matches catalogue system ${[...matchedSystemIds][0]}.`,
      );
    }
  }
}

function collectReferences(record: NarrativeRecord): string[] {
  const references: string[] = [];
  for (const field of [
    "character_id",
    "species_id",
    "parent_id",
    "other_parent_id",
    "picture_id",
    "homeworld_id",
    "colony_of",
    "location_id",
    "parent_location_id",
    "origin_location_id",
    "destination_location_id",
    "initial_destination_location_id",
  ]) {
    if (typeof record[field] === "string") references.push(record[field]);
  }
  if (Array.isArray(record.status_events)) {
    for (const candidate of record.status_events) {
      if (!candidate || typeof candidate !== "object") continue;
      const eventId = (candidate as NarrativeRecord).event_id;
      if (typeof eventId === "string") references.push(eventId);
    }
  }
  if (Array.isArray(record.participant_ids)) {
    for (const id of record.participant_ids)
      if (typeof id === "string") references.push(id);
  }
  if (Array.isArray(record.colony_of)) {
    for (const id of record.colony_of)
      if (typeof id === "string") references.push(id);
  }
  return references;
}

function isMentionTargetId(value: string): boolean {
  return /^(character|event|location|organization|species|technology|vessel):/.test(
    value,
  );
}

/**
 * ADR-0035: a `replicant_of` target must resolve like `parent_id`. It is kept
 * out of `collectReferences`: it classifies the character and is not a
 * reference the chapter makes, so it neither makes a supplemental mention of
 * the original redundant nor needs one.
 */
function assertReplicantTargetResolves(
  record: NarrativeRecord,
  availableIds: ReadonlySet<string>,
  label: string,
): void {
  const target = record.replicant_of;
  if (typeof target === "string" && !availableIds.has(target))
    throw new Error(`${label} references unavailable entity ${target}.`);
}

/** Reading-order `parent_id` and `replicant_of` of every character (ADR-0035). */
interface ReplicantIdentity {
  readonly parents: Map<string, string>;
  readonly lines: Map<string, string>;
  /** ADR-0042: reading-order `other_parent_id` of every character. */
  readonly otherParents: Map<string, string>;
}

function applyReplicantIdentityWrites(
  identity: ReplicantIdentity,
  records: readonly unknown[],
  idField: "id" | "entity_id",
): void {
  for (const candidate of records) {
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as NarrativeRecord;
    const id = record[idField];
    if (typeof id !== "string" || !id.startsWith("character:")) continue;
    for (const [field, values] of [
      ["parent_id", identity.parents],
      ["replicant_of", identity.lines],
      ["other_parent_id", identity.otherParents],
    ] as const) {
      if (!Object.hasOwn(record, field)) continue;
      const value = record[field];
      if (typeof value === "string") values.set(id, value);
      else values.delete(id);
    }
  }
}

/**
 * ADR-0035 rules on the characters as projected after a chapter (or the zero
 * state): a character is not a replicant of itself, the target is an original
 * (carries no `replicant_of`), and a child whose parent carries
 * `replicant_of` carries the same value. A replicant without `parent_id` is
 * valid.
 */
function assertReplicantIdentity(
  identity: ReplicantIdentity,
  label: string,
): void {
  for (const [id, line] of identity.lines) {
    if (line === id)
      throw new Error(
        `${label}: ${id} cannot be replicant_of itself (ADR-0035).`,
      );
    const targetLine = identity.lines.get(line);
    if (targetLine !== undefined)
      throw new Error(
        `${label}: ${id} is replicant_of ${line}, which is itself replicant_of ${targetLine}; the target must be an original (ADR-0035).`,
      );
  }
  for (const [child, other] of identity.otherParents) {
    const parent = identity.parents.get(child);
    if (parent === undefined)
      throw new Error(
        `${label}: ${child} has other_parent_id ${other} but no parent_id; clearing parent_id needs other_parent_id cleared in the same update (ADR-0042).`,
      );
    if (other === child || other === parent)
      throw new Error(
        `${label}: ${child} other_parent_id ${other} must differ from the character and from its parent_id (ADR-0042).`,
      );
    if (identity.lines.has(child))
      throw new Error(
        `${label}: ${child} is replicant_of ${identity.lines.get(child)} and cannot have other_parent_id; a copy has one source state (ADR-0042).`,
      );
  }
  for (const [child, parent] of identity.parents) {
    const line = identity.lines.get(parent);
    if (line === undefined || identity.lines.get(child) === line) continue;
    throw new Error(
      `${label}: ${child} has parent ${parent}, which is replicant_of ${line}, so ${child} must also be replicant_of ${line} (ADR-0035).`,
    );
  }
}

function assertReferencesResolve(
  record: NarrativeRecord,
  availableIds: ReadonlySet<string>,
  assetIds: ReadonlySet<string>,
  label: string,
): void {
  for (const reference of collectReferences(record)) {
    const resolves = reference.startsWith("asset:")
      ? assetIds.has(reference)
      : availableIds.has(reference);
    if (!resolves) {
      throw new Error(`${label} references unavailable entity ${reference}.`);
    }
  }
}

function assertColonyReferencesResolve(
  record: NarrativeRecord,
  availableIds: ReadonlySet<string>,
  label: string,
): void {
  for (const speciesId of Array.isArray(record.colony_of)
    ? record.colony_of
    : []) {
    if (typeof speciesId !== "string" || !availableIds.has(speciesId))
      throw new Error(
        `${label} references unavailable entity ${String(speciesId)}.`,
      );
  }
}

function chapterId(chapter: NarrativeRecord): string {
  return asString(chapter.chapter, "Chapter reference");
}

function chapterDate(chapter: NarrativeRecord): string {
  return asString(chapter.date, `Chapter ${chapterId(chapter)} date`);
}

const authoredStatusEventsKey = "status_events";

type AuthoredStatusEvent = NarrativeStatusEvent;

interface AccumulatedStatusEvent extends AuthoredStatusEvent {
  sourceChapter: string;
  /** Position of the source write in the chapter: introducing, then updates. */
  writeIndex: number; // unused on the projector side; projection trusts walk order
  /** Index of this event in that write's status_events array. */
  index: number;
}

function publicStatusEvent(event: AuthoredStatusEvent): AuthoredStatusEvent {
  const published: AuthoredStatusEvent = {
    date: event.date,
    kind: event.kind,
  };
  if (event.backup_date !== undefined)
    published.backup_date = event.backup_date;
  if (event.event_id !== undefined) published.event_id = event.event_id;
  return published;
}

function chapterWriteIndex(
  introducingCount: number,
  section: "introducing" | "updates",
  index: number,
): number {
  return section === "introducing" ? index : introducingCount + index;
}

function characterStatusWriteSources(chapter: NarrativeRecord): Array<{
  write: NarrativeRecord;
  entityId: string;
  pointer: string;
  writeIndex: number;
}> {
  const sources: Array<{
    write: NarrativeRecord;
    entityId: string;
    pointer: string;
    writeIndex: number;
  }> = [];
  const sourceChapter = chapterId(chapter);
  const introducing = (chapter.introducing as unknown[] | undefined) ?? [];
  const updates = (chapter.updates as unknown[] | undefined) ?? [];
  for (const [index, candidate] of introducing.entries()) {
    const write = asRecord(candidate, `Introduction in ${sourceChapter}`);
    const entityId = asString(write.id, `Introduction ID in ${sourceChapter}`);
    if (entityId.startsWith("character:")) {
      sources.push({
        write,
        entityId,
        pointer: `/introducing/${index}`,
        writeIndex: chapterWriteIndex(introducing.length, "introducing", index),
      });
    }
  }
  for (const [index, candidate] of updates.entries()) {
    const write = asRecord(candidate, `Update in ${sourceChapter}`);
    const entityId = asString(
      write.entity_id,
      `Update target in ${sourceChapter}`,
    );
    if (entityId.startsWith("character:")) {
      sources.push({
        write,
        entityId,
        pointer: `/updates/${index}`,
        writeIndex: chapterWriteIndex(introducing.length, "updates", index),
      });
    }
  }
  return sources;
}

function applyEventDateWrites(
  chapter: NarrativeRecord,
  eventDates: Map<string, string>,
): void {
  for (const candidate of (chapter.introducing as unknown[] | undefined) ??
    []) {
    const record = asRecord(candidate, "Event introduction");
    const id = record.id;
    if (typeof id === "string" && id.startsWith("event:")) {
      if (typeof record.date === "string") eventDates.set(id, record.date);
    }
  }
  for (const candidate of (chapter.updates as unknown[] | undefined) ?? []) {
    const record = asRecord(candidate, "Event update");
    const id = record.entity_id;
    if (typeof id === "string" && id.startsWith("event:")) {
      if (record.date === null) eventDates.delete(id);
      else if (typeof record.date === "string") eventDates.set(id, record.date);
    }
  }
}

/**
 * Status events take effect at their own date once their revealing chapter is
 * inside the hard ceiling (ADR-0033). The chapter file is the reveal key;
 * event dates must be on or before the chapter header date.
 */
function assertAndAccumulateStatusEvents(
  chapter: NarrativeRecord,
  availableIds: ReadonlySet<string>,
  eventDates: ReadonlyMap<string, string>,
  history: Map<string, AccumulatedStatusEvent[]>,
): void {
  const sourceChapter = chapterId(chapter);
  const headerDate = chapterDate(chapter);
  for (const {
    write,
    entityId,
    pointer,
    writeIndex,
  } of characterStatusWriteSources(chapter)) {
    if (!Object.hasOwn(write, authoredStatusEventsKey)) continue;
    const raw = write.status_events;
    if (!Array.isArray(raw) || raw.length === 0) {
      throw chapterSemanticError(
        sourceChapter,
        `${pointer}/status_events`,
        "status_events must be a nonempty array of events this write reveals.",
      );
    }
    const list = history.get(entityId) ?? [];
    for (const [index, candidate] of raw.entries()) {
      const eventPointer = `${pointer}/status_events/${index}`;
      const event = asRecord(
        candidate,
        `Chapter ${sourceChapter} ${eventPointer}`,
      );
      const date = event.date;
      const kind = event.kind;
      if (typeof date !== "string") {
        throw chapterSemanticError(
          sourceChapter,
          `${eventPointer}/date`,
          "status event requires a date.",
        );
      }
      if (kind !== "died" && kind !== "restored_from_backup") {
        throw chapterSemanticError(
          sourceChapter,
          `${eventPointer}/kind`,
          `status event kind must be died or restored_from_backup, not ${String(kind)}.`,
        );
      }
      if (!isKnownAtCeiling(date, headerDate)) {
        throw chapterSemanticError(
          sourceChapter,
          `${eventPointer}/date`,
          `status event date ${date} must be on or before the chapter date ${headerDate}.`,
        );
      }
      if (Object.hasOwn(event, "backup_date")) {
        if (kind !== "restored_from_backup") {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/backup_date`,
            "backup_date is allowed only on restored_from_backup.",
          );
        }
        const backupDate = event.backup_date;
        if (typeof backupDate !== "string") {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/backup_date`,
            "backup_date must be a date.",
          );
        }
        if (!isKnownAtCeiling(backupDate, date)) {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/backup_date`,
            `backup_date ${backupDate} must be on or before the restore date ${date}.`,
          );
        }
      }
      if (Object.hasOwn(event, "event_id")) {
        if (kind !== "died") {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/event_id`,
            "event_id is allowed only on died.",
          );
        }
        const eventId = event.event_id;
        if (typeof eventId !== "string") {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/event_id`,
            "event_id must be an event id.",
          );
        }
        if (!availableIds.has(eventId) || !eventId.startsWith("event:")) {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/event_id`,
            `event_id ${eventId} is unavailable.`,
          );
        }
        const referencedDate = eventDates.get(eventId);
        if (referencedDate !== undefined && referencedDate !== date) {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/event_id`,
            `event_id ${eventId} has date ${referencedDate}, which must be identical to the death date ${date}.`,
          );
        }
      }
      const previous = list.at(-1);
      if (previous) {
        const dateOrdering = compareNarrativeDates(previous.date, date);
        if (dateOrdering === null) {
          throw chapterSemanticError(
            sourceChapter,
            eventPointer,
            `status event at ${date} overlaps the previous event at ${previous.date} (${previous.sourceChapter}) and cannot be ordered.`,
          );
        }
        const chapterOrdering = compareNarrativeChapters(
          previous.sourceChapter,
          sourceChapter,
        );
        const afterInChapterOrArray =
          chapterOrdering < 0 ||
          (chapterOrdering === 0 &&
            (previous.writeIndex < writeIndex ||
              (previous.writeIndex === writeIndex && previous.index < index)));
        if (
          dateOrdering > 0 ||
          (dateOrdering === 0 && !afterInChapterOrArray)
        ) {
          throw chapterSemanticError(
            sourceChapter,
            eventPointer,
            `status event at ${date} is not after the previous event at ${previous.date} (${previous.sourceChapter}).`,
          );
        }
        if (kind === "restored_from_backup" && previous.kind !== "died") {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/kind`,
            "restored_from_backup is allowed only immediately after died.",
          );
        }
        if (kind === "died" && previous.kind !== "restored_from_backup") {
          throw chapterSemanticError(
            sourceChapter,
            `${eventPointer}/kind`,
            "died is allowed only when the list is empty or immediately after restored_from_backup.",
          );
        }
      } else if (kind === "restored_from_backup") {
        throw chapterSemanticError(
          sourceChapter,
          `${eventPointer}/kind`,
          "restored_from_backup is allowed only immediately after died.",
        );
      }
      const accumulated: AccumulatedStatusEvent = {
        date,
        kind,
        sourceChapter,
        writeIndex,
        index,
      };
      if (typeof event.backup_date === "string") {
        accumulated.backup_date = event.backup_date;
      }
      if (typeof event.event_id === "string") {
        accumulated.event_id = event.event_id;
      }
      list.push(accumulated);
    }
    history.set(entityId, list);
  }
}

function accumulateWriteStatusEvents(
  accumulated: Map<string, AccumulatedStatusEvent[]>,
  entityId: string,
  write: NarrativeRecord,
  sourceChapter: string,
  writeIndex: number,
): void {
  if (
    !entityId.startsWith("character:") ||
    !Array.isArray(write.status_events)
  ) {
    return;
  }
  const list = accumulated.get(entityId) ?? [];
  for (const [index, candidate] of write.status_events.entries()) {
    const record = asRecord(candidate, `Status event in ${sourceChapter}`);
    const event: AccumulatedStatusEvent = {
      date: asString(record.date, "Status event date"),
      kind: record.kind as NarrativeStatusEvent["kind"],
      sourceChapter,
      writeIndex,
      index,
    };
    if (typeof record.backup_date === "string") {
      event.backup_date = record.backup_date;
    }
    if (typeof record.event_id === "string") event.event_id = record.event_id;
    list.push(event);
  }
  accumulated.set(entityId, list);
}

/**
 * Latest event of the longest prefix known at the soft ceiling, stopping at
 * the first event not yet known. Exported so tests can pin the overlapping-
 * precision repro without preparing an invalid corpus.
 */
export function projectedStatusEventAtCeiling(
  events: readonly NarrativeStatusEvent[],
  softCeiling: string,
): NarrativeStatusEvent | undefined {
  const latest = latestKnownStatusEventInPrefix(events, softCeiling);
  return latest ? publicStatusEvent(latest) : undefined;
}

/**
 * Run the ADR-0033 merged-list checks for one chapter, including equal-date
 * order by write position then array index. Exported so tests can cover two
 * writes for one character in a chapter; the corpus validator rejects that
 * shape (no second update; no update of a same-chapter introduction).
 */
export function assertAccumulatedStatusEventsInChapter(
  chapter: NarrativeRecord,
): void {
  assertAndAccumulateStatusEvents(chapter, new Set(), new Map(), new Map());
}

/**
 * Project current status from one chapter's writes. Mirrors the
 * introducing-then-updates walk in projectRevealedEntities, including
 * chapterWriteIndex, so the two-write test uses the same order.
 */
export function projectedStatusEventFromChapterWrites(
  chapter: NarrativeRecord,
  entityId: string,
  softCeiling: string,
): NarrativeStatusEvent | undefined {
  const accumulated = new Map<string, AccumulatedStatusEvent[]>();
  const sourceChapter = chapterId(chapter);
  const introducingWrites =
    (chapter.introducing as unknown[] | undefined) ?? [];
  for (const [index, candidate] of introducingWrites.entries()) {
    const write = asRecord(candidate, `Introduction in ${sourceChapter}`);
    const id = asString(write.id, `Introduction ID in ${sourceChapter}`);
    accumulateWriteStatusEvents(
      accumulated,
      id,
      write,
      sourceChapter,
      chapterWriteIndex(introducingWrites.length, "introducing", index),
    );
  }
  const updates = (chapter.updates as unknown[] | undefined) ?? [];
  for (const [index, candidate] of updates.entries()) {
    const write = asRecord(candidate, `Update in ${sourceChapter}`);
    const id = asString(write.entity_id, `Update target in ${sourceChapter}`);
    accumulateWriteStatusEvents(
      accumulated,
      id,
      write,
      sourceChapter,
      chapterWriteIndex(introducingWrites.length, "updates", index),
    );
  }
  return projectedStatusEventAtCeiling(
    accumulated.get(entityId) ?? [],
    softCeiling,
  );
}

function latestKnownStatusEventInPrefix<T extends { date: string }>(
  list: readonly T[],
  softCeiling: string,
): T | undefined {
  let latest: T | undefined;
  for (const event of list) {
    if (!isKnownAtCeiling(event.date, softCeiling)) break;
    latest = event;
  }
  return latest;
}

function assignProjectedStatusEvents(
  byId: Map<string, NarrativeEntity>,
  accumulated: Map<string, AccumulatedStatusEvent[]>,
  softCeiling: string,
): void {
  for (const [id, list] of accumulated) {
    const entity = byId.get(id);
    if (!entity) continue;
    const latest = latestKnownStatusEventInPrefix(list, softCeiling);
    if (latest) entity.status_event = publicStatusEvent(latest);
    else delete entity.status_event;
  }
}

function chapterSemanticError(
  chapter: string,
  pointer: string,
  message: string,
): Error {
  return new Error(`Chapter ${chapter} ${pointer}: ${message}`);
}

/**
 * ADR-0037 second layer (and PDM-33 `notable_journey`, whose arrival must be
 * mapped): at the arrival chapter's moment, with the chapters
 * read so far, the arrival and every arc or via reference lie in mapped
 * systems other than the arrival's, and a route that ends a transit journey
 * arrives in the journey's destination system from a mapped origin.
 */
/**
 * ADR-0037 / ADR-0040 second layer for a course change (a departure-chapter
 * turn on a transit introduction, or a `course_change` update): the heading it
 * abandons must not lie in the same mapped system as the journey's origin or as
 * the new destination, or the map draws a straight leg while the copy says the
 * course changed. Unmapped ends are left to the leg's own fallback.
 */
function assertCourseChangeSystems(
  chapter: NarrativeRecord,
  read: readonly NarrativeRecord[],
  projection: HistoricalLocationProjection,
): void {
  const id = chapterId(chapter);
  const date = chapterDate(chapter);
  const turns: [string, string][] = [];
  for (const [index, candidate] of (
    (chapter.introducing as unknown[] | undefined) ?? []
  ).entries())
    if (
      isPlainRecord(candidate) &&
      typeof candidate.id === "string" &&
      candidate.initial_destination_location_id !== undefined
    )
      turns.push([
        candidate.id,
        `/introducing/${index}/initial_destination_location_id`,
      ]);
  for (const [index, candidate] of (
    (chapter.updates as unknown[] | undefined) ?? []
  ).entries())
    if (
      isPlainRecord(candidate) &&
      typeof candidate.entity_id === "string" &&
      candidate.course_change !== undefined
    )
      turns.push([candidate.entity_id, `/updates/${index}/course_change`]);
  for (const [transitId, pointer] of turns) {
    const course = transitCourseAt(read, transitId, date);
    if (!course?.change?.abandonedId) continue;
    const abandoned = mappedSystemAt(projection, course.change.abandonedId);
    if (!abandoned) continue;
    for (const [label, other] of [
      ["origin", course.originId],
      ["new destination", course.destinationId],
    ] as const) {
      if (mappedSystemAt(projection, other) === abandoned)
        throw chapterSemanticError(
          id,
          pointer,
          `the abandoned heading ${course.change.abandonedId} is in the same mapped system (${abandoned}) as the journey's ${label} ${String(other)} at ${date}; a course change must turn between different systems.`,
        );
    }
  }
}

function assertTravelRoutesMapped(
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
): void {
  for (const [chapterIndex, chapter] of chapters.entries()) {
    const hasTurn =
      ((chapter.introducing as unknown[] | undefined) ?? []).some(
        (candidate) =>
          isPlainRecord(candidate) &&
          candidate.initial_destination_location_id !== undefined,
      ) ||
      ((chapter.updates as unknown[] | undefined) ?? []).some(
        (candidate) =>
          isPlainRecord(candidate) && candidate.course_change !== undefined,
      );
    if (hasTurn)
      assertCourseChangeSystems(
        chapter,
        chapters.slice(0, chapterIndex + 1),
        projectHistoricalLocations(
          zeroStateEntities,
          chapters.slice(0, chapterIndex + 1),
          chapterDate(chapter),
        ),
      );
    const routed = ((chapter.appearances as unknown[] | undefined) ?? [])
      .map((appearance, index) => [appearance, index] as const)
      .filter(
        (entry): entry is readonly [NarrativeRecord, number] =>
          isPlainRecord(entry[0]) &&
          (isPlainRecord(entry[0].route) ||
            entry[0].notable_journey !== undefined ||
            entry[0].origin_location_id !== undefined),
      );
    if (routed.length === 0) continue;
    const id = chapterId(chapter);
    const date = chapterDate(chapter);
    const read = chapters.slice(0, chapterIndex + 1);
    const projection = projectHistoricalLocations(
      zeroStateEntities,
      read,
      date,
    );
    for (const [appearance, appearanceIndex] of routed) {
      const arrivalId = appearance.location_id ?? chapter.location_id;
      const arrival = mappedSystemAt(projection, arrivalId);
      // PDM-33: a hand-picked notable journey ends in a mapped system, so
      // the Bob exploration layer can draw the leg that arrives there.
      if (appearance.notable_journey !== undefined && !arrival)
        throw chapterSemanticError(
          id,
          `/appearances/${appearanceIndex}/notable_journey`,
          `a notable journey needs an arrival in a mapped system; ${String(arrivalId)} has none at ${date}.`,
        );
      if (appearance.origin_location_id !== undefined) {
        const origin = mappedSystemAt(
          projection,
          appearance.origin_location_id,
        );
        if (!arrival || !origin || origin === arrival)
          throw chapterSemanticError(
            id,
            `/appearances/${appearanceIndex}/origin_location_id`,
            `an origin and its arrival need different mapped systems at ${date}; ${String(appearance.origin_location_id)} → ${String(arrivalId)} has ${String(origin)} → ${String(arrival)}.`,
          );
      }
      if (!isPlainRecord(appearance.route)) continue;
      const pointer = `/appearances/${appearanceIndex}/route`;
      const route = appearance.route as NarrativeRecord;
      if (!arrival)
        throw chapterSemanticError(
          id,
          pointer,
          `a route needs an arrival in a mapped system; ${String(arrivalId)} has none at ${date}.`,
        );
      const references: [string, unknown][] = [
        ["bow_away_from_location_id", route.bow_away_from_location_id],
        ["bow_toward_location_id", route.bow_toward_location_id],
        ...(Array.isArray(route.via_location_ids)
          ? route.via_location_ids.map(
              (reference, index) =>
                [`via_location_ids/${index}`, reference] as [string, unknown],
            )
          : []),
      ];
      const viaSystems: string[] = [];
      for (const [field, reference] of references) {
        if (reference === undefined) continue;
        const system = mappedSystemAt(projection, reference);
        if (!system)
          throw chapterSemanticError(
            id,
            `${pointer}/${field}`,
            `${String(reference)} is not in a mapped system at ${date}.`,
          );
        if (system === arrival)
          throw chapterSemanticError(
            id,
            `${pointer}/${field}`,
            `${String(reference)} is in the arrival system ${arrival}.`,
          );
        if (field.startsWith("via_location_ids")) {
          if (viaSystems.includes(system))
            throw chapterSemanticError(
              id,
              `${pointer}/${field}`,
              `via locations must lie in different systems; ${system} repeats.`,
            );
          viaSystems.push(system);
        }
      }
      if (typeof route.transit_location_id === "string") {
        const course = transitCourseAt(read, route.transit_location_id, date);
        const field = `${pointer}/transit_location_id`;
        if (!course)
          throw chapterSemanticError(
            id,
            field,
            `${route.transit_location_id} is not known at ${date}.`,
          );
        if (mappedSystemAt(projection, course.destinationId) !== arrival)
          throw chapterSemanticError(
            id,
            field,
            `the arrival must be in the journey's destination system; ${route.transit_location_id} is heading for ${String(course.destinationId)} at ${date}.`,
          );
        const origin = mappedSystemAt(projection, course.originId);
        if (!origin || origin === arrival)
          throw chapterSemanticError(
            id,
            field,
            `the journey's origin ${String(course.originId)} must be in a mapped system other than the arrival's.`,
          );
      }
    }
  }
}

interface TravelLocationTrack {
  kind: string | null;
  destination: string | null;
  courseChanged: boolean;
}

/**
 * ADR-0037 first layer: a `course_change` only on a transit location's
 * update, with a destination different from the one it replaces, at most once
 * per journey. Records each location's kind and transit destination.
 */
function trackTravelLocations(
  tracks: Map<string, TravelLocationTrack>,
  chapter: string,
  introductions: readonly unknown[],
  updates: readonly unknown[],
): void {
  for (const [index, candidate] of introductions.entries()) {
    const introduced = asRecord(candidate, `Introduction in ${chapter}`);
    if (
      typeof introduced.id !== "string" ||
      !introduced.id.startsWith("location:")
    )
      continue;
    const initial = introduced.initial_destination_location_id;
    // ADR-0040: a departure-chapter turn is the journey's one course change.
    if (initial !== undefined) {
      const pointer = `/introducing/${index}/initial_destination_location_id`;
      // The schema already confines the turn fields to a transit introduction.
      if (
        initial === introduced.destination_location_id ||
        initial === introduced.origin_location_id
      )
        throw chapterSemanticError(
          chapter,
          pointer,
          `a departure-chapter course change must start toward a destination other than the origin and the new destination, not ${String(initial)}.`,
        );
    }
    tracks.set(introduced.id, {
      kind: typeof introduced.kind === "string" ? introduced.kind : null,
      destination:
        typeof introduced.destination_location_id === "string"
          ? introduced.destination_location_id
          : null,
      courseChanged: initial !== undefined,
    });
  }
  for (const [updateIndex, candidate] of updates.entries()) {
    const update = asRecord(candidate, `Update in ${chapter}`);
    const track =
      typeof update.entity_id === "string"
        ? tracks.get(update.entity_id)
        : undefined;
    if (!track) continue;
    if (typeof update.kind === "string") track.kind = update.kind;
    if (update.course_change !== undefined) {
      const pointer = `/updates/${updateIndex}/course_change`;
      if (track.kind !== "transit")
        throw chapterSemanticError(
          chapter,
          pointer,
          `course_change is only allowed on a transit location: ${String(update.entity_id)}.`,
        );
      if (track.courseChanged)
        throw chapterSemanticError(
          chapter,
          pointer,
          `${String(update.entity_id)} already changed course; author one course change per transit journey.`,
        );
      if (update.destination_location_id === track.destination)
        throw chapterSemanticError(
          chapter,
          pointer,
          `a course change must name a new destination_location_id, not ${String(track.destination)}.`,
        );
      track.courseChanged = true;
    }
    if ("destination_location_id" in update)
      track.destination =
        typeof update.destination_location_id === "string"
          ? update.destination_location_id
          : null;
  }
}

/**
 * Launch origin (`origin_location_id`): an available location other than the
 * appearance's own, on the character's earliest appearance only (in reading
 * order). `assertTravelRoutesMapped` checks that both ends are mapped.
 */
function assertAppearanceOrigin(
  appearance: NarrativeRecord,
  chapter: string,
  pointer: string,
  defaultLocationId: string,
  availableIds: ReadonlySet<string>,
  appearedCharacterIds: ReadonlySet<string>,
): void {
  const origin = appearance.origin_location_id;
  if (origin === undefined) return;
  if (typeof origin !== "string" || !availableIds.has(origin))
    throw chapterSemanticError(
      chapter,
      pointer,
      `origin references unavailable location ${String(origin)}.`,
    );
  const arrival =
    typeof appearance.location_id === "string"
      ? appearance.location_id
      : defaultLocationId;
  if (origin === arrival)
    throw chapterSemanticError(
      chapter,
      pointer,
      `the origin must differ from the appearance's location ${arrival}.`,
    );
  if (
    typeof appearance.character_id === "string" &&
    appearedCharacterIds.has(appearance.character_id)
  )
    throw chapterSemanticError(
      chapter,
      pointer,
      `an origin belongs on ${appearance.character_id}'s earliest appearance only.`,
    );
}

/**
 * ADR-0037 first layer for `appearance.route`: every reference is an
 * available location, arc and via references are not transit locations and
 * never the arrival itself, and `transit_location_id` names a transit journey.
 * The second layer (`assertTravelRoutesMapped`) checks mapped systems.
 */
function assertAppearanceRoute(
  appearance: NarrativeRecord,
  chapter: string,
  pointer: string,
  defaultLocationId: string,
  availableIds: ReadonlySet<string>,
  tracks: ReadonlyMap<string, TravelLocationTrack>,
): void {
  const route = appearance.route;
  if (route === undefined) return;
  const record = asRecord(route, `Route in ${chapter}`);
  const arrival =
    typeof appearance.location_id === "string"
      ? appearance.location_id
      : defaultLocationId;
  const references: [string, unknown][] = [
    ["bow_away_from_location_id", record.bow_away_from_location_id],
    ["bow_toward_location_id", record.bow_toward_location_id],
    ...(Array.isArray(record.via_location_ids)
      ? record.via_location_ids.map(
          (id, index) => [`via_location_ids/${index}`, id] as [string, unknown],
        )
      : []),
  ];
  for (const [field, reference] of references) {
    if (reference === undefined) continue;
    if (typeof reference !== "string" || !availableIds.has(reference))
      throw chapterSemanticError(
        chapter,
        `${pointer}/${field}`,
        `route references unavailable location ${String(reference)}.`,
      );
    if (reference === arrival)
      throw chapterSemanticError(
        chapter,
        `${pointer}/${field}`,
        `route reference must not be the arrival location ${reference}.`,
      );
    if (tracks.get(reference)?.kind === "transit")
      throw chapterSemanticError(
        chapter,
        `${pointer}/${field}`,
        `route reference must be a mapped place, not transit location ${reference}.`,
      );
  }
  const transitId = record.transit_location_id;
  if (transitId !== undefined) {
    if (typeof transitId !== "string" || !availableIds.has(transitId))
      throw chapterSemanticError(
        chapter,
        `${pointer}/transit_location_id`,
        `route references unavailable location ${String(transitId)}.`,
      );
    if (tracks.get(transitId)?.kind !== "transit")
      throw chapterSemanticError(
        chapter,
        `${pointer}/transit_location_id`,
        `${transitId} is not a transit location.`,
      );
    if (transitId === arrival)
      throw chapterSemanticError(
        chapter,
        `${pointer}/transit_location_id`,
        "a route ends a transit journey, so the appearance must be at its destination, not in transit.",
      );
  }
}

const summarySentenceAbbreviations = new Set([
  "dr",
  "jr",
  "mr",
  "mrs",
  "ms",
  "prof",
  "sr",
  "st",
  "vs",
]);

function openingSummarySentence(summary: string): string {
  for (let index = 0; index < summary.length; index += 1) {
    const character = summary[index];
    if (character !== "." && character !== "!" && character !== "?") continue;
    if (character === ".") {
      const precedingWord = summary
        .slice(0, index)
        .match(/([A-Za-z]+)$/)?.[1]
        ?.toLowerCase();
      const decimalPoint =
        /\d/.test(summary[index - 1] ?? "") &&
        /\d/.test(summary[index + 1] ?? "");
      if (
        decimalPoint ||
        (precedingWord !== undefined &&
          (precedingWord.length === 1 ||
            summarySentenceAbbreviations.has(precedingWord)))
      ) {
        continue;
      }
    }
    return summary.slice(0, index + 1);
  }
  return summary;
}

/**
 * Update keys that address or date the write, or mark it for editorial checks
 * (`supersedes`, sentence preservation), rather than set an entity property.
 */
const updateMetadataKeys = [
  "entity_id",
  "effective_date",
  "supersedes",
  // ADR-0036: a technology Chronicle milestone label, not an entity property.
  "milestone",
  // ADR-0037: marks a transit destination write as a mid-flight course change.
  "course_change",
  // ADR-0039: where the write's parent_id comes from; provenance, not projected.
  "parent_source",
];

/** ADR-0039: the sources a character's `parent_id` may come from. */
export const parentSources = ["chapter", "genealogy_supplement"] as const;

export type ParentSource = (typeof parentSources)[number];

/**
 * Introduction keys that are not entity properties. ADR-0039 `parent_source`
 * records where the introduction's `parent_id` comes from; it is editorial
 * provenance. ADR-0040: a transit introduction's departure-chapter turn
 * (`initial_destination_location_id` with `course_change`) is journey metadata
 * read by `transitCourseAt`, like an update's `course_change`. No projection
 * carries any of them.
 */
export const introductionMetadataKeys = [
  "id",
  "parent_source",
  "initial_destination_location_id",
  "course_change",
];

/** An introduction as projected: a clone without its metadata keys. */
export function projectableIntroduction(
  introduced: NarrativeRecord,
): NarrativeRecord {
  const clone = structuredClone(introduced);
  for (const key of introductionMetadataKeys)
    if (key !== "id") delete clone[key];
  return clone;
}

/**
 * The story date from which a chapter-authored write takes effect. Reader order
 * (the chapter file) decides whether the write is revealed at all; this date only
 * places it in story time. Non-event updates may backdate it with `effective_date`
 * (ADR-0028); everything else defaults to the enclosing chapter's date.
 */
function updateEffectiveDate(
  update: NarrativeRecord,
  chapter: NarrativeRecord,
): string {
  return typeof update.effective_date === "string"
    ? update.effective_date
    : chapterDate(chapter);
}

function sourceProperties(
  record: NarrativeRecord,
  excludes: readonly string[],
): string[] {
  return Object.keys(record).filter(
    (key) => !excludes.includes(key) && key !== authoredStatusEventsKey,
  );
}

function assertTemporalWrites(chapters: NarrativeRecord[]): void {
  const writes = new Map<string, NarrativeMoment[]>();
  const addWrites = (
    record: NarrativeRecord,
    moment: NarrativeMoment,
    excludes: readonly string[],
  ) => {
    const id = asString(
      record.id ?? record.entity_id,
      "Narrative write entity ID",
    );
    for (const property of sourceProperties(record, excludes)) {
      const key = `${id}\u0000${property}`;
      const previousMoments = writes.get(key) ?? [];
      for (const previousMoment of previousMoments) {
        const ordering = compareNarrativeMoments(previousMoment, moment);
        if (ordering === null || ordering === 0) {
          throw new Error(
            `State writes for ${id}.${property} have equal or incomparable moments (${previousMoment.date} @ ${previousMoment.sourceChapter}, ${moment.date} @ ${moment.sourceChapter}).`,
          );
        }
      }
      previousMoments.push(moment);
      writes.set(key, previousMoments);
    }
  };
  for (const chapter of chapters) {
    const date = chapterDate(chapter);
    const sourceChapter = chapterId(chapter);
    const moment = { date, sourceChapter };
    for (const introduced of (chapter.introducing as unknown[] | undefined) ??
      []) {
      addWrites(
        asRecord(introduced, `Introduction in ${sourceChapter}`),
        moment,
        introductionMetadataKeys,
      );
    }
    for (const candidate of (chapter.updates as unknown[] | undefined) ?? []) {
      const update = asRecord(candidate, `Update in ${sourceChapter}`);
      addWrites(
        update,
        { date: updateEffectiveDate(update, chapter), sourceChapter },
        updateMetadataKeys,
      );
    }
  }
}

export class NarrativeStructureValidationError extends Error {
  constructor(public readonly diagnostics: readonly string[]) {
    super(diagnostics.join("\n"));
    this.name = "NarrativeStructureValidationError";
  }
}

export type FormatNarrativeStructureErrors = (
  definition: string,
  candidate: unknown,
  errors: readonly ErrorObject[],
  label: string,
) => readonly string[];

function validateNarrativeCorpusStructure(
  corpus: NarrativeCorpus,
  formatErrors?: FormatNarrativeStructureErrors,
): void {
  const candidates: Array<{
    definition: string;
    candidate: unknown;
    label: string;
  }> = [
    {
      definition: "zero_state_source",
      candidate: corpus.zeroState,
      label: "Zero-state source",
    },
    {
      definition: "assets_source",
      candidate: corpus.assets,
      label: "Asset registry",
    },
    {
      definition: "species_presentation_source",
      candidate: corpus.speciesPresentation,
      label: "Species presentation registry",
    },
    {
      definition: "books_source",
      candidate: corpus.books,
      label: "Book catalogue",
    },
    ...corpus.chapters.map((chapter) => ({
      definition: "chapter_source",
      candidate: chapter,
      label: `Chapter ${String(chapter.chapter ?? "unknown")}`,
    })),
  ];
  const diagnostics: string[] = [];
  for (const { definition, candidate, label } of candidates) {
    const errors = narrativeSchemaErrors(definition, candidate);
    if (errors.length === 0) continue;
    const formatted = formatErrors?.(definition, candidate, errors, label);
    diagnostics.push(
      ...(formatted && formatted.length > 0
        ? formatted
        : [`${label} fails JSON Schema validation: ${errorMessage(errors)}`]),
    );
  }
  if (diagnostics.length > 0)
    throw new NarrativeStructureValidationError(diagnostics);
}

/*
 * Inline entity links in prose (ADR-0029). The parser lives in
 * ./inline-links so the renderer and offline tooling share it.
 */

const inlineLinkFieldSet = new Set<string>(inlineLinkEntityFields);
const chapterLinkFieldPointer =
  /^\/(introducing|updates)\/(\d+)\/(description|state|current_state)$/;

function forEachSourceString(
  value: unknown,
  pointer: string,
  visit: (
    text: string,
    pointer: string,
    parent: NarrativeRecord | null,
  ) => void,
  parent: NarrativeRecord | null = null,
): void {
  if (typeof value === "string") {
    visit(value, pointer, parent);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      forEachSourceString(entry, `${pointer}/${index}`, visit, null),
    );
    return;
  }
  if (!value || typeof value !== "object") return;
  const record = value as NarrativeRecord;
  for (const [key, entry] of Object.entries(record))
    forEachSourceString(entry, `${pointer}/${key}`, visit, record);
}

function lastPointerKey(pointer: string): string {
  return pointer.slice(pointer.lastIndexOf("/") + 1);
}

function inlineMarkupOffset(
  text: string,
): { offset: number; found: string } | null {
  const candidates = ["[[", "]]", "\\\\"]
    .map((found) => ({ found, offset: text.indexOf(found) }))
    .filter((candidate) => candidate.offset !== -1)
    .sort((left, right) => left.offset - right.offset);
  return candidates[0] ?? null;
}

function noLinkFieldMessage(text: string): string | null {
  if (!containsInlineLinkMarkup(text)) return null;
  const first = inlineMarkupOffset(text)!;
  return `this field does not allow inline entity links or link escapes (ADR-0029); found "${first.found}" at offset ${first.offset}.`;
}

/** A prose value that may contain links, with the context its links need. */
interface InlineLinkWrite {
  text: string;
  pointer: string;
  /** The chapter of the write; null for the zero state. */
  chapter: string | null;
  /** The record whose field this is (self-links are rejected); null for a summary. */
  ownerId: string | null;
}

/** Collects link-capable prose and rejects markup elsewhere, in reading order. */
function collectInlineLinkWrites(
  zeroState: NarrativeRecord,
  chapters: readonly NarrativeRecord[],
): InlineLinkWrite[] {
  const writes: InlineLinkWrite[] = [];
  forEachSourceString(zeroState, "", (text, pointer, parent) => {
    const key = lastPointerKey(pointer);
    if (
      parent &&
      inlineLinkFieldSet.has(key) &&
      typeof parent.id === "string"
    ) {
      writes.push({ text, pointer, chapter: null, ownerId: parent.id });
      return;
    }
    const message = noLinkFieldMessage(text);
    if (message) throw new Error(`Zero state ${pointer}: ${message}`);
  });
  for (const chapter of chapters) {
    const id = chapterId(chapter);
    forEachSourceString(chapter, "", (text, pointer) => {
      if (pointer === "/summary") {
        writes.push({ text, pointer, chapter: id, ownerId: null });
        return;
      }
      const field = chapterLinkFieldPointer.exec(pointer);
      if (field) {
        const record = (chapter[field[1]!] as NarrativeRecord[])[
          Number(field[2])
        ]!;
        const ownerId =
          field[1] === "introducing" ? record.id : record.entity_id;
        writes.push({
          text,
          pointer,
          chapter: id,
          ownerId: typeof ownerId === "string" ? ownerId : null,
        });
        return;
      }
      const message = noLinkFieldMessage(text);
      if (message) throw chapterSemanticError(id, pointer, message);
    });
  }
  return writes;
}

function assertNoInlineLinkMarkup(value: unknown, label: string): void {
  forEachSourceString(value, "", (text, pointer) => {
    const message = noLinkFieldMessage(text);
    if (message) throw new Error(`${label} ${pointer}: ${message}`);
  });
}

/**
 * ADR-0029 validation: syntax, allowed fields, known and already-introduced
 * targets, zero-state-only targets in zero-state prose, and no self-links.
 */
function assertInlineEntityLinks(
  corpus: NarrativeCorpus,
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
  introductionChapters: ReadonlyMap<string, string>,
): void {
  assertNoInlineLinkMarkup(corpus.books, "Book catalogue");
  assertNoInlineLinkMarkup(corpus.assets, "Asset registry");
  const zeroStateIds = new Set(zeroStateEntities.map((entity) => entity.id));
  for (const write of collectInlineLinkWrites(corpus.zeroState, chapters)) {
    const fail = (message: string): Error =>
      write.chapter === null
        ? new Error(`Zero state ${write.pointer}: ${message}`)
        : chapterSemanticError(write.chapter, write.pointer, message);
    const parsed = parseInlineLinks(write.text);
    if (!parsed.ok)
      throw fail(
        `malformed inline entity link at offset ${parsed.error.offset}: ${parsed.error.message} (ADR-0029).`,
      );
    for (const link of inlineLinks(parsed.segments)) {
      const at = `inline link at offset ${link.offset}`;
      const introducedIn = introductionChapters.get(link.target);
      if (!zeroStateIds.has(link.target) && introducedIn === undefined)
        throw fail(`${at} targets an unknown entity: ${link.target}.`);
      if (write.chapter === null && !zeroStateIds.has(link.target))
        throw fail(
          `${at} targets ${link.target}, introduced in chapter ${introducedIn}; zero-state prose may link only zero-state entities.`,
        );
      if (
        write.chapter !== null &&
        introducedIn !== undefined &&
        !zeroStateIds.has(link.target) &&
        compareChapter(introducedIn, write.chapter) > 0
      )
        throw fail(
          `${at} targets ${link.target}, which is introduced later in chapter ${introducedIn}.`,
        );
      if (link.target === write.ownerId)
        throw fail(`${at} targets the record itself: ${link.target}.`);
    }
  }
}

type NameHistory = ReadonlyMap<
  string,
  ReadonlyArray<{ chapter: string | null; name: string }>
>;

function buildNameHistory(
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
): NameHistory {
  const history = new Map<
    string,
    Array<{ chapter: string | null; name: string }>
  >();
  const add = (id: unknown, chapter: string | null, name: unknown) => {
    if (typeof id !== "string" || typeof name !== "string") return;
    const entries = history.get(id) ?? [];
    entries.push({ chapter, name });
    history.set(id, entries);
  };
  for (const entity of zeroStateEntities) add(entity.id, null, entity.name);
  for (const chapter of chapters) {
    const id = chapterId(chapter);
    for (const record of (chapter.introducing as
      NarrativeRecord[] | undefined) ?? [])
      add(record.id, id, record.name);
    for (const record of (chapter.updates as NarrativeRecord[] | undefined) ??
      [])
      add(record.entity_id, id, record.name);
  }
  return history;
}

function nameAsOf(
  history: NameHistory,
  target: string,
  chapter: string | null,
): string {
  let name = target;
  for (const entry of history.get(target) ?? []) {
    if (
      entry.chapter === null ||
      (chapter !== null && compareChapter(entry.chapter, chapter) <= 0)
    )
      name = entry.name;
  }
  return name;
}

/**
 * Default link labels for hidden targets (ADR-0029): for each prose value, the
 * label of every link in order, using the target's name as of the write's
 * chapter. Keyed by source text; when two writes share a text, the earliest
 * write wins, which is never later than any write a reader can see.
 */
function buildInlineLinkFallbackLabels(
  zeroState: NarrativeRecord,
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
): ReadonlyMap<string, readonly string[]> {
  const history = buildNameHistory(zeroStateEntities, chapters);
  const fallbacks = new Map<string, readonly string[]>();
  for (const write of collectInlineLinkWrites(zeroState, chapters)) {
    if (fallbacks.has(write.text)) continue;
    const parsed = parseInlineLinks(write.text);
    if (!parsed.ok) continue;
    const links = inlineLinks(parsed.segments);
    if (!links.length) continue;
    fallbacks.set(
      write.text,
      Object.freeze(
        links.map(
          (link) => link.label ?? nameAsOf(history, link.target, write.chapter),
        ),
      ),
    );
  }
  return fallbacks;
}

/**
 * Display text for prose as written in a chapter: links become their labels or
 * the target's name as of that chapter, and escapes are removed. Offline
 * tooling (sentence preservation) uses it; projection does not.
 */
export function inlineLinkDisplayTextResolver(
  corpus: NarrativeCorpus,
): (text: string, chapter: string | null) => string {
  const chapters = [...corpus.chapters].sort((left, right) =>
    compareChapter(chapterId(left), chapterId(right)),
  );
  const history = buildNameHistory(
    assertZeroStateSemantics(corpus.zeroState, corpus.knownAstronomyObjectIds),
    chapters,
  );
  return (text, chapter) =>
    inlineLinksToPlainText(text, (target) =>
      nameAsOf(history, target, chapter),
    );
}

/** ADR-0045 playback extraction fields: semantic checks for `journey_timing`. */
export const playbackAnimationKinds = [
  "battle",
  "destruction",
  "arrival",
  "star_destruction",
] as const;

// Double quotes, guillemets and typographic single quotes. ASCII apostrophes
// are left to the contract rule, so possessives and abbreviations pass.
const quoteCharacters = /["“”„«»‘‚]/;

const DAYS_PER_UNIT: Record<string, number> = {
  days: 1,
  months: 30.436875,
  years: 365.2425,
};

/** A day number (UTC days since the epoch) moved by whole calendar months. */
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

/** The departure range moved forward by a calendar duration. */
function shiftByDuration(day: number, value: number, unit: string): number {
  if (unit === "days") return day + value;
  if (Number.isInteger(value)) {
    if (unit === "months") return addCalendarMonths(day, value);
    if (unit === "years") return addCalendarMonths(day, value * 12);
  }
  return day + value * (DAYS_PER_UNIT[unit] ?? 1);
}

interface TravelLegArrivals {
  /** Arrival appearances, keyed `chapter\u0000appearance index`. */
  keys: Set<string>;
  /** Leg origin star-system ids, keyed `chapter\u0000appearance index\u0000character`. */
  origins: Map<string, string | null>;
}

/**
 * Builds each needed chapter prefix once and collects both the arrival keys
 * (`travelLegArrivalKeys`) and the leg origin ids (`travelLegOriginIds`)
 * from the same prepared prefix world.
 */
function travelLegArrivals(
  corpus: NarrativeCorpus,
  throughChapters: Iterable<string>,
): TravelLegArrivals {
  const keys = new Set<string>();
  const origins = new Map<string, string | null>();
  const ordered = [...corpus.chapters].sort((left, right) =>
    compareNarrativeChapters(chapterId(left), chapterId(right)),
  );
  for (const through of new Set(throughChapters)) {
    const prefix = ordered.filter(
      (chapter) => compareNarrativeChapters(chapterId(chapter), through) <= 0,
    );
    if (!prefix.some((chapter) => chapterId(chapter) === through)) continue;
    const prepared = prepareNarrativeCorpus(
      { ...corpus, chapters: prefix },
      { skipSemantics: true },
    );
    const world = generateNarrativeWorld(prepared, {
      readThrough: through,
      softCeiling: "9999",
    });
    const histories = projectCharacterTravelHistories(prepared, world);
    for (const stops of histories.values()) {
      for (const leg of characterTravelLegCandidates(stops)) {
        if (leg.in_transit || leg.arrival.source_chapter !== through) continue;
        keys.add(`${through}\u0000${leg.arrival.appearance_index}`);
      }
    }
    const systemByAstronomy = new Map<string, string>();
    for (const entity of world.entities) {
      if (
        entity.entity_type === "location" &&
        entity.kind === "star_system" &&
        typeof entity.astronomy_object_id === "string" &&
        !systemByAstronomy.has(entity.astronomy_object_id)
      )
        systemByAstronomy.set(entity.astronomy_object_id, entity.id);
    }
    for (const [characterId, stops] of histories) {
      for (const leg of characterTravelLegCandidates(stops)) {
        if (leg.in_transit || leg.arrival.source_chapter !== through) continue;
        origins.set(
          `${through}\u0000${leg.arrival.appearance_index}\u0000${characterId}`,
          systemByAstronomy.get(leg.from_astronomy_system_id) ?? null,
        );
      }
    }
  }
  return { keys, origins };
}

/**
 * ADR-0045: arrival appearances of travel legs, keyed
 * `chapter\u0000appearance index`. An appearance's arrival-leg status uses only
 * chapters up to and including its own chapter, with no soft ceiling earlier
 * than the arrival, so prefix corpora agree with the full corpus. Each needed
 * chapter prefix is derived once, with the same leg derivation as the travel
 * histories.
 */
export function travelLegArrivalKeys(
  corpus: NarrativeCorpus,
  throughChapters: Iterable<string>,
): Set<string> {
  return travelLegArrivals(corpus, throughChapters).keys;
}

/**
 * ADR-0045: star-system location of each travel leg origin, keyed
 * `chapter\u0000appearance index\u0000character`, judged from the chapters up
 * to and including the arrival chapter, like `travelLegArrivalKeys`. This is
 * the leg origin as known at the arrival chapter, which `journey_timing.origin_id`
 * records.
 */
export function travelLegOriginIds(
  corpus: NarrativeCorpus,
  throughChapters: Iterable<string>,
): Map<string, string | null> {
  return travelLegArrivals(corpus, throughChapters).origins;
}

function assertJourneyTiming(
  appearance: NarrativeRecord,
  chapter: NarrativeRecord,
  pointer: string,
  chapterIds: ReadonlySet<string>,
): void {
  const timing = appearance.journey_timing;
  if (timing === undefined) return;
  const id = chapterId(chapter);
  const fail = (suffix: string, message: string): never => {
    throw chapterSemanticError(id, `${pointer}${suffix}`, message);
  };
  if (!isPlainRecord(timing)) fail("", "journey_timing must be an object.");
  const record = timing as NarrativeRecord;
  if (typeof record.origin_id !== "string")
    fail(
      "/origin_id",
      "journey_timing needs origin_id, the leg origin as known at the arrival chapter.",
    );
  const source = record.source_chapter;
  if (typeof source !== "string" || !chapterIds.has(source))
    fail(
      "/source_chapter",
      `source_chapter ${String(source)} is not a chapter in the corpus.`,
    );
  if (typeof record.note === "string" && quoteCharacters.test(record.note))
    fail("/note", "note must be a paraphrase without quotation marks.");
  if (
    typeof source === "string" &&
    chapterIds.has(source) &&
    compareNarrativeChapters(source, id) > 0
  )
    fail(
      "/source_chapter",
      `source_chapter ${source} is after the arrival chapter ${id}.`,
    );
  for (const end of ["departure", "arrival"] as const) {
    const date = record[`${end}_date`];
    const precision = record[`${end}_precision`];
    if (date === undefined && precision !== undefined)
      fail(`/${end}_precision`, `${end}_precision needs ${end}_date.`);
    if (typeof date === "string") {
      if (precision === undefined)
        fail(`/${end}_precision`, `${end}_date needs ${end}_precision.`);
      if (precision !== parseNarrativeDate(date).precision)
        fail(
          `/${end}_precision`,
          `${end}_precision ${String(precision)} does not match ${end}_date ${date}.`,
        );
    }
  }
  if (record.duration === undefined) {
    for (const key of ["duration_precision", "duration_frame"])
      if (record[key] !== undefined) fail(`/${key}`, `${key} needs duration.`);
  } else {
    for (const key of ["duration_precision", "duration_frame"])
      if (record[key] === undefined) fail(`/${key}`, `duration needs ${key}.`);
    if (isPlainRecord(record.duration)) {
      const { value, unit } = record.duration;
      const years =
        typeof value === "number"
          ? unit === "years"
            ? value
            : unit === "months"
              ? value / 12
              : value / 365.2425
          : 0;
      if (years > 10000)
        fail("/duration", "duration must not exceed 10000 years.");
    }
  }
  const arrival =
    typeof record.arrival_date === "string"
      ? record.arrival_date
      : chapterDate(chapter);
  if (typeof record.departure_date === "string") {
    const order = compareNarrativeDates(record.departure_date, arrival);
    const after =
      order === null
        ? narrativeDateRange(record.departure_date).start >
          narrativeDateRange(arrival).end
        : order > 0;
    if (after)
      fail(
        "/departure_date",
        `departure_date ${record.departure_date} is after the arrival ${arrival}.`,
      );
  }
  if (
    record.duration_frame === "calendar" &&
    typeof record.departure_date === "string" &&
    isPlainRecord(record.duration)
  ) {
    const departureRange = narrativeDateRange(record.departure_date);
    const arrivalRange = narrativeDateRange(arrival);
    const duration = record.duration;
    const unit = String(duration.unit);
    if (typeof duration.value === "number") {
      // Calendar arithmetic on the actual endpoints: the departure range
      // moved forward by the duration, compared with the arrival range.
      const expectedStart = shiftByDuration(
        departureRange.start,
        duration.value,
        unit,
      );
      const expectedEnd = shiftByDuration(
        departureRange.end,
        duration.value,
        unit,
      );
      // Approximate: the precision tolerance plus 10% of the stated duration.
      const slack =
        record.duration_precision === "approximate"
          ? 0.1 * duration.value * (DAYS_PER_UNIT[unit] ?? 1)
          : 0;
      if (
        expectedEnd < arrivalRange.start - slack ||
        expectedStart > arrivalRange.end + slack
      )
        fail(
          "/duration",
          `duration ${duration.value} ${String(duration.unit)} does not match the time from ${record.departure_date} to ${arrival}.`,
        );
    }
  }
}

/** ADR-0045 task 1: counts of authored playback extraction fields. */
export function countPlaybackExtractionFields(corpus: NarrativeCorpus): {
  taggedEvents: Record<(typeof playbackAnimationKinds)[number], number>;
  explicitTimings: number;
  statedSpeeds: number;
} {
  const taggedEvents = Object.fromEntries(
    playbackAnimationKinds.map((kind) => [kind, 0]),
  ) as Record<(typeof playbackAnimationKinds)[number], number>;
  const current = new Map<string, unknown>();
  let explicitTimings = 0;
  let statedSpeeds = 0;
  let legArrivals: Set<string> | undefined;
  const zero = corpus.zeroState as NarrativeRecord;
  const records = (chapter: NarrativeRecord, key: string) =>
    ((chapter[key] as unknown[] | undefined) ?? []).filter(isPlainRecord);
  for (const entity of ((zero.entities as unknown[] | undefined) ?? []).filter(
    isPlainRecord,
  ))
    if (typeof entity.id === "string" && entity.id.startsWith("event:"))
      current.set(entity.id, entity.animation_kind);
  for (const chapter of corpus.chapters) {
    for (const record of records(chapter, "introducing"))
      if (
        typeof record.id === "string" &&
        record.id.startsWith("event:") &&
        !current.has(record.id)
      )
        current.set(record.id, record.animation_kind);
    for (const record of records(chapter, "updates"))
      if (
        typeof record.entity_id === "string" &&
        record.entity_id.startsWith("event:") &&
        "animation_kind" in record
      )
        current.set(record.entity_id, record.animation_kind ?? undefined);
    const chapterKey = chapterId(chapter);
    for (const appearance of records(chapter, "appearances")) {
      const timing = appearance.journey_timing;
      if (!isPlainRecord(timing)) continue;
      legArrivals ??= travelLegArrivalKeys(corpus, timedChapters(corpus));
      const appearanceIndex = (
        (chapter.appearances as unknown[] | undefined) ?? []
      ).indexOf(appearance);
      if (!legArrivals.has(`${chapterKey}\u0000${appearanceIndex}`)) continue;
      explicitTimings += 1;
      if (typeof timing.cruise_speed_c === "number") statedSpeeds += 1;
    }
  }
  for (const kind of current.values())
    if (
      typeof kind === "string" &&
      (playbackAnimationKinds as readonly string[]).includes(kind)
    )
      taggedEvents[kind as (typeof playbackAnimationKinds)[number]] += 1;
  return { taggedEvents, explicitTimings, statedSpeeds };
}

function validateNarrativeCorpusSemantics(
  corpus: NarrativeCorpus,
  options: { skipProjectedLocationConstraints?: boolean } = {},
): void {
  const assertGregorianDates = (value: unknown, pointer: string): void => {
    if (Array.isArray(value)) {
      value.forEach((entry, index) =>
        assertGregorianDates(entry, `${pointer}/${index}`),
      );
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, entry] of Object.entries(value as NarrativeRecord)) {
      const entryPointer = `${pointer}/${key}`;
      if (
        (key === "date" ||
          key === "birth_date" ||
          key === "backup_date" ||
          key === "effective_date") &&
        typeof entry === "string"
      ) {
        try {
          parseNarrativeDate(entry);
        } catch (error) {
          throw new Error(
            `${entryPointer}: ${error instanceof Error ? error.message : "invalid Gregorian date"}`,
            { cause: error },
          );
        }
      }
      assertGregorianDates(entry, entryPointer);
    }
  };
  assertGregorianDates(corpus.zeroState, "zero-state");
  corpus.chapters.forEach((chapter) =>
    assertGregorianDates(chapter, `Chapter ${chapterId(chapter)}`),
  );
  const zeroStateEntities = assertZeroStateSemantics(
    corpus.zeroState,
    corpus.knownAstronomyObjectIds,
  );
  for (const entity of zeroStateEntities) {
    if (Object.hasOwn(entity, "birth_chapter")) {
      throw new Error(
        `Zero-state character ${entity.id} cannot define birth_chapter.`,
      );
    }
    if (Object.hasOwn(entity, "status_events")) {
      throw new Error(
        `Zero-state character ${entity.id} cannot define status_events.`,
      );
    }
  }
  const assets = corpus.assets.assets;
  const assetIds = new Set<string>();
  const assetsById = new Map<string, NarrativeRecord>();
  const assetPaths = new Set<string>();
  for (const candidate of Array.isArray(assets) ? assets : []) {
    const asset = asRecord(candidate, "Asset entry");
    const id = asString(asset.id, "Asset ID");
    const assetPath = asString(asset.path, `Asset path for ${id}`);
    if (assetIds.has(id) || assetPaths.has(assetPath)) {
      throw new Error(`Asset registry has a duplicate ID or path: ${id}.`);
    }
    assetIds.add(id);
    assetPaths.add(assetPath);
    assetsById.set(id, asset);
  }
  const assertRole = (
    assetId: string,
    expectedRole: AssetRole,
    label: string,
  ): void => {
    resolveAssetForRole(corpus.assets, assetId, expectedRole, label);
  };
  const pictureRoleMessage = (
    record: NarrativeRecord,
    label: string,
  ): string | null => {
    if (typeof record.picture_id !== "string") return null;
    try {
      assertRole(record.picture_id, "illustration", label);
      return null;
    } catch (error) {
      return error instanceof Error
        ? error.message
        : "Invalid picture asset role.";
    }
  };
  const availableIds = new Set(zeroStateEntities.map((entity) => entity.id));
  const eventDates = new Map<string, string>();
  for (const entity of zeroStateEntities) {
    if (entity.entity_type === "event" && typeof entity.date === "string") {
      eventDates.set(entity.id, entity.date);
    }
  }
  const statusHistory = new Map<string, AccumulatedStatusEvent[]>();
  const allCanonicalSpeciesIds = new Set(
    zeroStateEntities
      .filter((entity) => entity.entity_type === "species")
      .map((entity) => entity.id),
  );
  for (const [index, candidate] of (Array.isArray(corpus.zeroState.entities)
    ? corpus.zeroState.entities
    : []
  ).entries()) {
    const entity = asRecord(candidate, `Zero-state entity ${index}`);
    const roleMessage = pictureRoleMessage(
      entity,
      `Zero-state entity ${String(entity.id)} picture_id`,
    );
    if (roleMessage)
      throw new Error(
        `Zero state /entities/${index}/picture_id: ${roleMessage}`,
      );
  }
  for (const entity of zeroStateEntities) {
    assertReferencesResolve(
      entity,
      availableIds,
      assetIds,
      `Zero-state entity ${entity.id}`,
    );
    assertReplicantTargetResolves(
      entity,
      availableIds,
      `Zero-state entity ${entity.id}`,
    );
  }
  const replicantIdentity: ReplicantIdentity = {
    parents: new Map(),
    lines: new Map(),
    otherParents: new Map(),
  };
  applyReplicantIdentityWrites(replicantIdentity, zeroStateEntities, "id");
  assertReplicantIdentity(replicantIdentity, "Zero state");
  const books = asRecord(corpus.books.books, "Book catalogue books");
  const chapters = [...corpus.chapters].sort((left, right) =>
    compareChapter(chapterId(left), chapterId(right)),
  );
  const introductionChapters = new Map<string, string>();
  for (const chapter of chapters) {
    for (const candidate of (chapter.introducing as unknown[] | undefined) ??
      []) {
      const introduced = asRecord(
        candidate,
        `Introduction in ${chapterId(chapter)}`,
      );
      introductionChapters.set(
        asString(introduced.id, `Introduction ID in ${chapterId(chapter)}`),
        chapterId(chapter),
      );
    }
  }
  // The opening-date check reads summaries as displayed (ADR-0029 links shown
  // by label or by the target's name in that chapter), not as raw markup.
  const summaryNameHistory = buildNameHistory(zeroStateEntities, chapters);
  const chapterIds = new Set<string>();
  const allChapterIds = new Set(
    corpus.chapters.map((entry) => chapterId(entry)),
  );
  // ADR-0037: each location's kind and transit journey, in reading order.
  const travelLocations = new Map<string, TravelLocationTrack>();
  const appearedCharacterIds = new Set<string>();
  for (const entity of zeroStateEntities) {
    if (entity.entity_type === "location")
      travelLocations.set(entity.id, {
        kind: typeof entity.kind === "string" ? entity.kind : null,
        destination: null,
        courseChanged: false,
      });
  }
  assertBookParts(books);
  for (const chapter of chapters) {
    const id = chapterId(chapter);
    if (chapterIds.has(id))
      throw new Error(`Duplicate chapter reference: ${id}.`);
    chapterIds.add(id);
    const [book, localNumber] = id.split(".");
    if (!(book in books))
      throw new Error(`Chapter ${id} belongs to an unknown book.`);
    const chapterCount = asRecord(
      books[book],
      `Book catalogue entry ${book}`,
    ).chapter_count;
    if (typeof chapterCount === "number" && Number(localNumber) > chapterCount)
      throw new Error(
        `Chapter ${id} is past the ${chapterCount} chapters that books.json records for book ${book}.`,
      );
    const summary = asString(chapter.summary, `Chapter ${id} summary`);
    const date = parseNarrativeDate(
      asString(chapter.date, `Chapter ${id} date`),
    );
    const openingSentence = openingSummarySentence(
      inlineLinksToPlainText(summary, (target) =>
        nameAsOf(summaryNameHistory, target, id),
      ),
    );
    const repeatedYear = new RegExp(`\\b${date.year}\\b`).test(openingSentence);
    const monthName =
      date.month === null
        ? null
        : new Intl.DateTimeFormat("en", {
            month: "long",
            timeZone: "UTC",
          }).format(new Date(Date.UTC(date.year, date.month - 1, 1)));
    const repeatedMonth =
      monthName !== null &&
      new RegExp(`\\b${monthName}\\b`).test(openingSentence);
    if (repeatedYear || repeatedMonth) {
      throw chapterSemanticError(
        id,
        "/summary",
        "opening sentence must not repeat the structured chapter date.",
      );
    }
    const introductions = (chapter.introducing as unknown[] | undefined) ?? [];
    const introducedThisChapter = new Set<string>();
    for (const [introductionIndex, candidate] of introductions.entries()) {
      const introduced = asRecord(candidate, `Introduction in ${id}`);
      const entityId = asString(introduced.id, `Introduction ID in ${id}`);
      if (availableIds.has(entityId) || introducedThisChapter.has(entityId)) {
        throw new Error(
          `Chapter ${id} introduces an existing entity: ${entityId}.`,
        );
      }
      const roleMessage = pictureRoleMessage(
        introduced,
        `Introduction ${entityId} picture_id`,
      );
      if (roleMessage)
        throw chapterSemanticError(
          id,
          `/introducing/${introductionIndex}/picture_id`,
          roleMessage,
        );
      assertReferencesResolve(
        { ...introduced, colony_of: undefined },
        new Set([...availableIds, ...introducedThisChapter]),
        assetIds,
        `Introduction ${entityId}`,
      );
      assertReplicantTargetResolves(
        introduced,
        new Set([...availableIds, ...introducedThisChapter]),
        `Introduction ${entityId}`,
      );
      if (
        typeof introduced.birth_chapter === "string" &&
        !chapterIds.has(introduced.birth_chapter)
      ) {
        throw new Error(
          `Introduction ${entityId} references unavailable birth chapter ${introduced.birth_chapter}.`,
        );
      }
      if (typeof introduced.first_mentioned === "string") {
        // ADR-0032: the first mention names an earlier chapter, whose header
        // date dates it.
        if (
          !chapterIds.has(introduced.first_mentioned) ||
          compareNarrativeChapters(introduced.first_mentioned, id) >= 0
        ) {
          throw chapterSemanticError(
            id,
            `/introducing/${introductionIndex}/first_mentioned`,
            `first_mentioned must name an available chapter earlier than ${id}: ${introduced.first_mentioned}.`,
          );
        }
      }
      if (
        typeof introduced.astronomy_object_id === "string" &&
        !corpus.knownAstronomyObjectIds.includes(introduced.astronomy_object_id)
      ) {
        throw new Error(
          `Introduction ${entityId} has an unknown astronomy object ID.`,
        );
      }
      introducedThisChapter.add(entityId);
      if (entityId.startsWith("species:")) allCanonicalSpeciesIds.add(entityId);
    }
    const availableAfterIntroductions = new Set([
      ...availableIds,
      ...introducedThisChapter,
    ]);
    for (const [introductionIndex, candidate] of introductions.entries()) {
      const introduced = asRecord(candidate, `Introduction in ${id}`);
      assertColonyReferencesResolve(
        introduced,
        availableAfterIntroductions,
        `Chapter ${id} /introducing/${introductionIndex}/colony_of`,
      );
    }
    const defaultLocationId = asString(
      chapter.location_id,
      `Chapter ${id} default location`,
    );
    if (!availableAfterIntroductions.has(defaultLocationId)) {
      throw new Error(
        `Chapter ${id} default location is unavailable: ${defaultLocationId}.`,
      );
    }
    if (!defaultLocationId.startsWith("location:")) {
      throw new Error(
        `Chapter ${id} default location must be a location entity.`,
      );
    }
    const chapterPictureRoleMessage = pictureRoleMessage(
      chapter,
      "chapter picture",
    );
    if (chapterPictureRoleMessage)
      throw chapterSemanticError(id, "/picture_id", chapterPictureRoleMessage);
    const updates = (chapter.updates as unknown[] | undefined) ?? [];
    const updatedIds = new Set<string>();
    for (const [updateIndex, candidate] of updates.entries()) {
      const update = asRecord(candidate, `Update in ${id}`);
      const targetId = asString(update.entity_id, `Update target in ${id}`);
      if (introducedThisChapter.has(targetId)) {
        throw new Error(
          `Chapter ${id} cannot update its own introduction: ${targetId}.`,
        );
      }
      if (!availableIds.has(targetId))
        throw new Error(
          `Chapter ${id} updates unavailable entity: ${targetId}.`,
        );
      if (updatedIds.has(targetId))
        throw new Error(`Chapter ${id} has multiple updates for ${targetId}.`);
      updatedIds.add(targetId);
      if (
        typeof update.effective_date === "string" &&
        !isNarrativeDateEligible(update.effective_date, chapterDate(chapter))
      ) {
        throw chapterSemanticError(
          id,
          `/updates/${updateIndex}/effective_date`,
          `${update.effective_date} must be on or before the chapter date ${chapterDate(chapter)}.`,
        );
      }
      const roleMessage = pictureRoleMessage(
        update,
        `Update ${targetId} picture_id`,
      );
      if (roleMessage)
        throw chapterSemanticError(
          id,
          `/updates/${updateIndex}/picture_id`,
          roleMessage,
        );
      if (
        typeof update.birth_chapter === "string" &&
        !chapterIds.has(update.birth_chapter)
      ) {
        throw new Error(
          `Update ${targetId} references unavailable birth chapter ${update.birth_chapter}.`,
        );
      }
      const {
        parent_id: parentId,
        other_parent_id: otherParentId,
        replicant_of: replicantOf,
        ...updateWithoutParent
      } = update;
      assertReferencesResolve(
        updateWithoutParent,
        availableIds,
        assetIds,
        `Update ${targetId}`,
      );
      if (
        typeof parentId === "string" &&
        !availableAfterIntroductions.has(parentId)
      ) {
        throw new Error(
          `Update ${targetId} references unavailable entity ${parentId}.`,
        );
      }
      if (
        typeof otherParentId === "string" &&
        !availableAfterIntroductions.has(otherParentId)
      ) {
        throw new Error(
          `Update ${targetId} references unavailable entity ${otherParentId}.`,
        );
      }
      if (
        typeof replicantOf === "string" &&
        !availableAfterIntroductions.has(replicantOf)
      ) {
        throw new Error(
          `Update ${targetId} references unavailable entity ${replicantOf}.`,
        );
      }
      if (
        typeof update.astronomy_object_id === "string" &&
        !corpus.knownAstronomyObjectIds.includes(update.astronomy_object_id)
      ) {
        throw new Error(
          `Update ${targetId} has an unknown astronomy object ID.`,
        );
      }
    }
    trackTravelLocations(travelLocations, id, introductions, updates);
    for (const [appearanceIndex, candidate] of (
      (chapter.appearances as unknown[] | undefined) ?? []
    ).entries()) {
      const appearance = asRecord(candidate, `Appearance in ${id}`);
      assertAppearanceOrigin(
        appearance,
        id,
        `/appearances/${appearanceIndex}/origin_location_id`,
        defaultLocationId,
        availableAfterIntroductions,
        appearedCharacterIds,
      );
      if (typeof appearance.character_id === "string")
        appearedCharacterIds.add(appearance.character_id);
      assertReferencesResolve(
        appearance,
        availableAfterIntroductions,
        assetIds,
        `Appearance in ${id}`,
      );
      assertAppearanceRoute(
        appearance,
        id,
        `/appearances/${appearanceIndex}/route`,
        defaultLocationId,
        availableAfterIntroductions,
        travelLocations,
      );
      assertJourneyTiming(
        appearance,
        chapter,
        `/appearances/${appearanceIndex}/journey_timing`,
        allChapterIds,
      );
    }
    const structuralMentionTargets = new Set<string>([
      ...introducedThisChapter,
      ...updatedIds,
      defaultLocationId,
    ]);
    const appearances = (chapter.appearances as unknown[] | undefined) ?? [];
    for (const appearance of appearances) {
      const record = asRecord(appearance, `Appearance in ${id}`);
      const characterId = record.character_id;
      if (typeof characterId === "string")
        structuralMentionTargets.add(characterId);
    }
    for (const candidate of [...introductions, ...updates]) {
      const record = asRecord(candidate, `Event source in ${id}`);
      const eventId = record.id ?? record.entity_id;
      if (typeof eventId !== "string" || !eventId.startsWith("event:"))
        continue;
      structuralMentionTargets.add(eventId);
      if (typeof record.location_id === "string")
        structuralMentionTargets.add(record.location_id);
      if (Array.isArray(record.participant_ids)) {
        for (const participantId of record.participant_ids) {
          if (typeof participantId === "string")
            structuralMentionTargets.add(participantId);
        }
      }
    }
    if (compareChapter(id, "1.14") >= 0) {
      const structuralRecords = [...introductions, ...updates, ...appearances];
      const firstAppearance = introductions.length + updates.length;
      for (const [index, candidate] of structuralRecords.entries()) {
        const record = asRecord(
          candidate,
          `Structural chapter record ${index} in ${id}`,
        );
        // An appearance's launch origin is travel context, not a presence or
        // a mention, so the chapter may still mention that place.
        const structural =
          index >= firstAppearance
            ? { ...record, origin_location_id: undefined }
            : record;
        for (const reference of collectReferences(structural)) {
          if (isMentionTargetId(reference))
            structuralMentionTargets.add(reference);
        }
      }
    }
    for (const [index, target] of (
      (chapter.mentions as unknown[] | undefined) ?? []
    ).entries()) {
      const pointer = `/mentions/${index}`;
      if (typeof target !== "string") continue;
      if (!availableAfterIntroductions.has(target)) {
        const introducedIn = introductionChapters.get(target);
        if (introducedIn && compareChapter(introducedIn, id) > 0) {
          throw chapterSemanticError(
            id,
            pointer,
            `supplemental mention target is introduced later in chapter ${introducedIn}: ${target}.`,
          );
        }
        throw chapterSemanticError(
          id,
          pointer,
          `supplemental mention target is unknown: ${target}.`,
        );
      }
      if (structuralMentionTargets.has(target)) {
        throw chapterSemanticError(
          id,
          pointer,
          `supplemental mention target is already represented structurally in this chapter: ${target}.`,
        );
      }
    }
    applyEventDateWrites(chapter, eventDates);
    assertAndAccumulateStatusEvents(
      chapter,
      availableAfterIntroductions,
      eventDates,
      statusHistory,
    );
    applyReplicantIdentityWrites(replicantIdentity, introductions, "id");
    applyReplicantIdentityWrites(replicantIdentity, updates, "entity_id");
    assertReplicantIdentity(replicantIdentity, `Chapter ${id}`);
    for (const entityId of introducedThisChapter) {
      availableIds.add(entityId);
    }
  }
  assertInlineEntityLinks(
    corpus,
    zeroStateEntities,
    chapters,
    introductionChapters,
  );
  assertUnmappedCatalogueStars(
    zeroStateEntities,
    chapters,
    corpus.astronomyCatalogue,
    corpus.unmappedStarAllowlist,
    corpus.requireUnmappedStarAllowlistTargets,
  );
  assertTemporalWrites(chapters);
  if (!options.skipProjectedLocationConstraints) {
    assertProjectedLocationConstraints(zeroStateEntities, chapters);
  }
  assertTravelRoutesMapped(zeroStateEntities, chapters);

  const presentation = corpus.speciesPresentation;
  const styles = Array.isArray(presentation.styles) ? presentation.styles : [];
  const styleIds = new Set<string>();
  for (const [index, candidate] of styles.entries()) {
    const style = asRecord(candidate, `Species presentation style ${index}`);
    const id = asString(style.id, `Species presentation style ${index} ID`);
    if (styleIds.has(id))
      throw new Error(`Species presentation has duplicate style ${id}.`);
    styleIds.add(id);
    const iconAssetId = asString(
      style.icon_asset_id,
      `Species presentation style ${id} icon`,
    );
    assertRole(iconAssetId, "species_icon", `Species presentation style ${id}`);
    const iconAsset = assetsById.get(iconAssetId)!;
    if (typeof iconAsset.path !== "string" || !iconAsset.path.endsWith(".svg"))
      throw new Error(
        `Species presentation style ${id} must reference an SVG asset.`,
      );
  }
  const defaultStyleId = asString(
    presentation.default_style_id,
    "Species presentation default style",
  );
  if (!styleIds.has(defaultStyleId))
    throw new Error(
      `Species presentation default style does not exist: ${defaultStyleId}.`,
    );
  const assignedSpecies = new Set<string>();
  for (const [index, candidate] of (Array.isArray(presentation.assignments)
    ? presentation.assignments
    : []
  ).entries()) {
    const assignment = asRecord(
      candidate,
      `Species presentation assignment ${index}`,
    );
    const speciesId = asString(
      assignment.species_id,
      `Species presentation assignment ${index} species`,
    );
    const styleId = asString(
      assignment.style_id,
      `Species presentation assignment ${index} style`,
    );
    if (assignedSpecies.has(speciesId))
      throw new Error(
        `Species presentation has duplicate assignment for ${speciesId}.`,
      );
    assignedSpecies.add(speciesId);
    if (!allCanonicalSpeciesIds.has(speciesId))
      throw new Error(
        `Species presentation assignment references unknown species ${speciesId}.`,
      );
    if (!styleIds.has(styleId))
      throw new Error(
        `Species presentation assignment references unknown style ${styleId}.`,
      );
  }
  for (const asset of assetsById.values()) {
    if (
      (asset.role === "species_icon" || asset.role === "system_marker_icon") &&
      (typeof asset.path !== "string" || !asset.path.endsWith(".svg"))
    )
      throw new Error(
        `Asset ${String(asset.id)} with role ${String(asset.role)} must be an SVG.`,
      );
  }
  assertJourneyTimingArrivals(corpus);
}

/** ADR-0045: `journey_timing` only on the arrival appearance of a travel leg. */
/** Chapters that carry at least one `journey_timing`. */
function timedChapters(corpus: NarrativeCorpus): string[] {
  return corpus.chapters
    .filter((chapter) =>
      ((chapter.appearances as unknown[] | undefined) ?? []).some(
        (appearance) =>
          isPlainRecord(appearance) && appearance.journey_timing !== undefined,
      ),
    )
    .map((chapter) => chapterId(chapter));
}

function assertJourneyTimingArrivals(corpus: NarrativeCorpus): void {
  const timed: {
    chapter: string;
    index: number;
    character: unknown;
    timing: NarrativeRecord;
  }[] = [];
  for (const chapter of corpus.chapters) {
    for (const [index, appearance] of (
      (chapter.appearances as unknown[] | undefined) ?? []
    ).entries()) {
      if (isPlainRecord(appearance) && appearance.journey_timing !== undefined)
        timed.push({
          chapter: chapterId(chapter),
          index,
          character: appearance.character_id,
          timing: isPlainRecord(appearance.journey_timing)
            ? appearance.journey_timing
            : {},
        });
    }
  }
  if (timed.length === 0) return;
  const { keys: arrivals, origins } = travelLegArrivals(
    corpus,
    timed.map((entry) => entry.chapter),
  );
  for (const { chapter, index } of timed) {
    if (!arrivals.has(`${chapter}\u0000${index}`))
      throw chapterSemanticError(
        chapter,
        `/appearances/${index}/journey_timing`,
        "journey_timing is only allowed on the arrival appearance of a travel leg.",
      );
  }
  // ADR-0045: origin_id is the leg origin as known at the arrival chapter.
  for (const { chapter, index, character, timing } of timed) {
    if (typeof timing.origin_id !== "string") continue;
    const origin = origins.get(
      `${chapter}\u0000${index}\u0000${String(character)}`,
    );
    if (origin !== timing.origin_id)
      throw chapterSemanticError(
        chapter,
        `/appearances/${index}/journey_timing/origin_id`,
        `origin_id ${timing.origin_id} is not the leg origin ${origin ?? "(unmapped)"} as known at the arrival chapter ${chapter}.`,
      );
  }
}

/** Validates the complete authored corpus, including cross-record semantic rules. */
export function validateNarrativeCorpus(corpus: NarrativeCorpus): void {
  validateNarrativeCorpusStructure(corpus);
  validateNarrativeCorpusSemantics(corpus);
}

interface PreparedNarrativeIndexes {
  chapters: readonly NarrativeRecord[];
  zeroStateEntities: readonly NarrativeEntity[];
  chapterById: ReadonlyMap<string, NarrativeRecord>;
  chapterDetailSourceById: ReadonlyMap<string, PreparedChapterDetailSource>;
  meaningfulDateOptions: Map<string, readonly MeaningfulNarrativeDate[]>;
  /** Ordered activity per reader-visible chapter ("" is the zero state). */
  activityByChapter: Map<string, readonly NarrativeActivity[]>;
  /** Hard-ceiling entity projection cached per Read through chapter. */
  hardCeilingBaseByChapter: Map<string, HardCeilingBase>;
  /** Default labels of inline links per prose text (ADR-0029). */
  inlineLinkFallbackLabels: ReadonlyMap<string, readonly string[]>;
}

interface SoftCeilingWrite {
  entityId: string;
  property: string;
  value: unknown;
  moment: NarrativeMoment;
}

interface HardCeilingBase {
  entities: readonly NarrativeEntity[];
  revealingDates: ReadonlyMap<string, string>;
  earliestDates: ReadonlyMap<string, string>;
  chapterDates: ReadonlyMap<string, string>;
  readerVisible: readonly NarrativeRecord[];
  softWrites: readonly SoftCeilingWrite[];
  accumulatedStatusEvents: Map<string, AccumulatedStatusEvent[]>;
}

function fastClone<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => fastClone(item)) as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    out[key] = fastClone((value as Record<string, unknown>)[key]);
  }
  return out as T;
}

interface PreparedChapterDetailSource {
  chapter: string;
  bookNumber: string;
  bookTitle: string;
  localNumber: string;
  partNumber: number | null;
  title: string;
  date: string;
  summary: string;
  pictureId: string | null;
  locationId: string;
  leadCharacterIds: readonly string[];
  eventIds: readonly string[];
  vesselIds: readonly string[];
  technologyIds: readonly string[];
  appearingCharacterIds: readonly string[];
}

const preparedNarrativeIndexes = new WeakMap<
  PreparedNarrativeCorpus,
  PreparedNarrativeIndexes
>();
const narrativePreparationCounts = new WeakMap<NarrativeCorpus, number>();
const narrativeWorldGenerationCounts = new WeakMap<
  PreparedNarrativeCorpus,
  number
>();

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== "object" || Object.isFrozen(value))
    return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function uniqueStringsInOrder(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/**
 * BOB-20261204-6ZZE3V: the part of its book that a chapter belongs to, from
 * the book's optional `parts` in `books.json`: the last part whose
 * `first_chapter` is at or before the chapter's local number. Null when the
 * book records no parts or the chapter precedes the first part. Callers
 * label only chapters the reader may see, so this never reveals a part.
 */
export function chapterPartNumber(
  books: NarrativeRecord,
  chapter: string,
): number | null {
  return (
    chapterPartPosition(chapterNumberingFromBooks(books), chapter)?.part ?? null
  );
}

/**
 * `books.json` parts are in order: part numbers and first chapters both
 * strictly increase, and no part starts past the book's `chapter_count`.
 */
function assertBookParts(books: NarrativeRecord): void {
  for (const [bookNumber, candidate] of Object.entries(books)) {
    if (!isPlainRecord(candidate) || !Array.isArray(candidate.parts)) continue;
    let previous: NarrativeRecord | null = null;
    for (const part of candidate.parts as NarrativeRecord[]) {
      const number = Number(part.number);
      const first = Number(part.first_chapter);
      if (
        previous &&
        (number <= Number(previous.number) ||
          first <= Number(previous.first_chapter))
      )
        throw new Error(
          `Book ${bookNumber} parts must increase in number and first_chapter: part ${number} starts at chapter ${first}.`,
        );
      if (
        typeof candidate.chapter_count === "number" &&
        first > candidate.chapter_count
      )
        throw new Error(
          `Book ${bookNumber} part ${number} starts at chapter ${first}, past its ${candidate.chapter_count} chapters.`,
        );
      previous = part;
    }
  }
}

function prepareChapterDetailSource(
  chapter: NarrativeRecord,
  books: NarrativeRecord,
): PreparedChapterDetailSource {
  const reference = chapterId(chapter);
  const [bookNumber, localNumber] = reference.split(".");
  const book = asRecord(
    books[bookNumber!],
    `Book catalogue entry ${bookNumber}`,
  );
  const appearances = (
    (chapter.appearances as NarrativeRecord[] | undefined) ?? []
  ).map((appearance) => asRecord(appearance, `Appearance in ${reference}`));
  const introductions = (
    (chapter.introducing as NarrativeRecord[] | undefined) ?? []
  ).map((introduction) =>
    asRecord(introduction, `Introduction in ${reference}`),
  );
  const appearanceCharacterIds = appearances.map((appearance) =>
    asString(appearance.character_id, `Appearance character in ${reference}`),
  );
  const introducedIds = (prefix: string) =>
    introductions
      .map((introduction) =>
        asString(introduction.id, `Introduction ID in ${reference}`),
      )
      .filter((id) => id.startsWith(`${prefix}:`));
  return deepFreeze({
    chapter: reference,
    bookNumber: bookNumber!,
    bookTitle: asString(book.title, `Book ${bookNumber} title`),
    localNumber: localNumber!,
    partNumber: chapterPartNumber(books, reference),
    title: asString(chapter.title, `Chapter ${reference} title`),
    date: chapterDate(chapter),
    summary: asString(chapter.summary, `Chapter ${reference} summary`),
    pictureId:
      typeof chapter.picture_id === "string" ? chapter.picture_id : null,
    locationId: asString(
      chapter.location_id,
      `Chapter ${reference} default location`,
    ),
    leadCharacterIds: uniqueStringsInOrder(
      appearances
        .filter((appearance) => appearance.role === "lead")
        .map((appearance) =>
          asString(
            appearance.character_id,
            `Lead appearance character in ${reference}`,
          ),
        ),
    ),
    eventIds: introducedIds("event"),
    vesselIds: introducedIds("vessel"),
    technologyIds: introducedIds("technology"),
    appearingCharacterIds: uniqueStringsInOrder(appearanceCharacterIds),
  });
}

export interface PrepareNarrativeCorpusOptions {
  /** Formats structural failures without replacing their mandatory evaluation. */
  formatStructureErrors?: FormatNarrativeStructureErrors;
  /**
   * When true, skip `assertProjectedLocationConstraints`. The default
   * follows `shouldSkipProjectedLocationConstraints`.
   */
  skipProjectedLocationConstraints?: boolean;
  /**
   * When true, skip all of `validateNarrativeCorpusSemantics`. The default
   * follows `shouldSkipNarrativeSemantics`.
   */
  skipSemantics?: boolean;
}

/**
 * Validates and isolates authored input once, then returns the immutable corpus
 * accepted by reader-safe projection APIs.
 */
export function prepareNarrativeCorpus(
  rawCorpus: NarrativeCorpus,
  options: PrepareNarrativeCorpusOptions = {},
): PreparedNarrativeCorpus {
  validateNarrativeCorpusStructure(rawCorpus, options.formatStructureErrors);
  // Vite app runtime (dev, e2e, production) skips the projected-location
  // constraint pass; production also skips the rest of semantic validation.
  // `npm run build` already ran `narrative:validate`. Vitest and the CLI
  // still run the full pass. See shouldSkipProjectedLocationConstraints.
  const skipSemantics = options.skipSemantics ?? shouldSkipNarrativeSemantics();
  if (!skipSemantics) {
    validateNarrativeCorpusSemantics(rawCorpus, {
      skipProjectedLocationConstraints:
        options.skipProjectedLocationConstraints ??
        shouldSkipProjectedLocationConstraints(),
    });
  }
  const prepared = deepFreeze(
    structuredClone(rawCorpus),
  ) as PreparedNarrativeCorpus;
  const chapters = [...prepared.chapters].sort((left, right) =>
    compareChapter(chapterId(left), chapterId(right)),
  );
  const books = asRecord(prepared.books.books, "Book catalogue books");
  const zeroStateEntities = deepFreeze(
    assertZeroStateSemantics(
      prepared.zeroState,
      prepared.knownAstronomyObjectIds,
    ),
  );
  preparedNarrativeIndexes.set(prepared, {
    chapters,
    zeroStateEntities,
    chapterById: new Map(
      chapters.map((chapter) => [chapterId(chapter), chapter]),
    ),
    chapterDetailSourceById: new Map(
      chapters.map((chapter) => [
        chapterId(chapter),
        prepareChapterDetailSource(chapter, books),
      ]),
    ),
    meaningfulDateOptions: new Map(),
    activityByChapter: new Map(),
    hardCeilingBaseByChapter: new Map(),
    inlineLinkFallbackLabels: buildInlineLinkFallbackLabels(
      prepared.zeroState,
      zeroStateEntities,
      chapters,
    ),
  });
  narrativePreparationCounts.set(
    rawCorpus,
    (narrativePreparationCounts.get(rawCorpus) ?? 0) + 1,
  );
  return prepared;
}

/** Reports successful preparation count for one raw corpus for deterministic tests. */
export function narrativeCorpusPreparationCount(
  rawCorpus: NarrativeCorpus,
): number {
  return narrativePreparationCounts.get(rawCorpus) ?? 0;
}

/** Exposes projection counts so regressions cannot hide per-stop world generation. */
export function narrativeWorldGenerationCount(
  corpus: PreparedNarrativeCorpus,
): number {
  return narrativeWorldGenerationCounts.get(corpus) ?? 0;
}

function indexesFor(corpus: PreparedNarrativeCorpus): PreparedNarrativeIndexes {
  const indexes = preparedNarrativeIndexes.get(corpus);
  if (!indexes) {
    throw new Error(
      "Narrative corpus must cross prepareNarrativeCorpus before projection.",
    );
  }
  return indexes;
}

/**
 * Default labels for inline entity links whose target the current view does
 * not project (ADR-0029): each prose text maps to its links' labels in order,
 * using the target's name as of the chapter that wrote the text.
 */
export function preparedInlineLinkFallbackLabels(
  corpus: PreparedNarrativeCorpus,
): ReadonlyMap<string, readonly string[]> {
  return indexesFor(corpus).inlineLinkFallbackLabels;
}

/** Prepared chapters in reader order (book, then chapter), whatever the input order. */
export function preparedNarrativeChapters(
  corpus: PreparedNarrativeCorpus,
): readonly NarrativeRecord[] {
  return indexesFor(corpus).chapters;
}

/**
 * Write order for one property. Story order compares story dates, then
 * reading order (a later-read write wins ties and overlapping dates of
 * different precision). Reading order lets the write from the latest-read
 * chapter win, keeping story-date order only within one chapter. The world
 * projection uses story order for soft-ceiling (state) properties and
 * reading order for hard-ceiling properties (design principles §2.5).
 */
type WriteOrder = "story" | "reading";

export function compareWriteMoments(
  left: NarrativeMoment,
  right: NarrativeMoment,
  order: WriteOrder,
): number | null {
  if (order === "reading") {
    const chapterOrdering = compareChapter(
      left.sourceChapter,
      right.sourceChapter,
    );
    if (chapterOrdering !== 0) return chapterOrdering;
  }
  return compareNarrativeMoments(left, right);
}

/** Story-order property writes for travel's historical location projection. */
function applyProperties(
  entity: NarrativeEntity,
  write: NarrativeRecord,
  moment: NarrativeMoment,
  latestMoments: Map<string, NarrativeMoment>,
  excludes: readonly string[],
): void {
  for (const property of sourceProperties(write, excludes)) {
    const key = `${entity.id}\u0000${property}`;
    const priorMoment = latestMoments.get(key);
    if (
      !priorMoment ||
      (compareWriteMoments(priorMoment, moment, "story") ?? -1) < 0
    ) {
      entity[property] = structuredClone(write[property]);
      latestMoments.set(key, moment);
    }
  }
}

/**
 * Properties that describe an entity's condition at a point in story time.
 * They are shown as of the soft ceiling (design principles §2.5, rule (b)):
 * the latest-dated write known at the soft ceiling wins, and writes dated
 * after it are ignored even when read. Every other property (name, aliases,
 * description, visual_description, picture_id, structural fields such as
 * kind, parent_location_id or orbital_order, and every event field) follows
 * the hard ceiling only: the latest-read write wins whatever its date.
 */
export const softCeilingProperties: ReadonlySet<string> = new Set([
  "state",
  "current_state",
  "colony_of",
  "possible_colony_target",
]);

/**
 * Applies one revealed write. Soft-ceiling properties take part only when the
 * write's story date is known at the soft ceiling (rule (e)) and keep story
 * order; the others keep reading order.
 */
function applyRevealedWrite(
  entity: NarrativeEntity,
  write: NarrativeRecord,
  moment: NarrativeMoment,
  latestMoments: Map<string, NarrativeMoment>,
  excludes: readonly string[],
  softCeiling: string,
  softWritesOut?: SoftCeilingWrite[],
): void {
  for (const property of sourceProperties(write, excludes)) {
    const dated = softCeilingProperties.has(property);
    if (dated && softWritesOut) {
      softWritesOut.push({
        entityId: entity.id,
        property,
        value: write[property],
        moment,
      });
      continue;
    }
    if (dated && !isKnownAtCeiling(moment.date, softCeiling)) continue;
    const key = `${entity.id}\u0000${property}`;
    const priorMoment = latestMoments.get(key);
    if (
      !priorMoment ||
      (compareWriteMoments(priorMoment, moment, dated ? "story" : "reading") ??
        -1) < 0
    ) {
      entity[property] = fastClone(write[property]);
      latestMoments.set(key, moment);
    }
  }
}

interface RevealedProjection {
  /** Zero-state entities, then chapter entities in introduction order. */
  entities: NarrativeEntity[];
  byId: Map<string, NarrativeEntity>;
  /** The header date of the chapter that introduced each chapter entity. */
  revealingDates: Map<string, string>;
  accumulatedStatusEvents?: Map<string, AccumulatedStatusEvent[]>;
}

/**
 * Projects every entity the reader-visible chapters (the hard ceiling) write
 * about, with state as of `softCeiling`. Each write is dated as rule (c) and
 * ADR-0028 date it: an introduction by the chapter date or an event's own
 * `date`; an update by `effective_date ?? chapter date`, or for an event the
 * `date` it supplies, else the event's current date, else the chapter date.
 * Existence (rule (a)) is decided afterwards by `entitiesExistingAt`.
 *
 * Writes are applied chapter by chapter with no lookahead, so the state after
 * chapter `index` is the projection of `readerVisible.slice(0, index + 1)`.
 * `afterChapter` sees that intermediate state (read-only) and returns `false`
 * to stop early.
 */
function projectRevealedEntities(
  baseEntities: readonly NarrativeEntity[],
  readerVisible: readonly NarrativeRecord[],
  softCeiling: string,
  orbitDisplayDate: string,
  locationsOnly = false,
  afterChapter?: (index: number, projection: RevealedProjection) => boolean,
  softWritesOut?: SoftCeilingWrite[],
): RevealedProjection {
  const entities = [...baseEntities];
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const locationsById = new Map<string, NarrativeEntity>();
  for (const entity of entities) {
    if (entity.entity_type === "location") locationsById.set(entity.id, entity);
  }
  const revealingDates = new Map<string, string>();
  const latestMoments = new Map<string, NarrativeMoment>();
  const accumulatedStatusEvents = new Map<string, AccumulatedStatusEvent[]>();
  for (const [chapterIndex, chapter] of readerVisible.entries()) {
    const date = chapterDate(chapter);
    const sourceChapter = chapterId(chapter);
    // Copy-on-write: `normalizeOrbitalOrdersForMoment` only reads
    // before-images for location IDs this chapter actually writes.
    // Cloning every location every chapter was O(N×L).
    const locationsBefore = new Map<string, NarrativeEntity>();
    const snapshotLocationBeforeWrite = (id: string): void => {
      if (locationsBefore.has(id)) return;
      const existing = byId.get(id);
      if (existing?.entity_type === "location") {
        locationsBefore.set(id, fastClone(existing));
      }
    };
    const orbitalWrites: OrbitalLocationWrite[] = [];
    const introducingWrites =
      (chapter.introducing as unknown[] | undefined) ?? [];
    for (const [index, candidate] of introducingWrites.entries()) {
      const introduced = asRecord(
        candidate,
        `Introduction in ${sourceChapter}`,
      );
      const id = asString(introduced.id, `Introduction ID in ${sourceChapter}`);
      const type = entityType(id);
      if (locationsOnly && type !== "location") continue;
      const factDate =
        type === "event" && typeof introduced.date === "string"
          ? introduced.date
          : date;
      const entity: NarrativeEntity = { id, entity_type: type };
      applyRevealedWrite(
        entity,
        introduced,
        { date: factDate, sourceChapter },
        latestMoments,
        introductionMetadataKeys,
        softCeiling,
        softWritesOut,
      );
      accumulateWriteStatusEvents(
        accumulatedStatusEvents,
        id,
        introduced,
        sourceChapter,
        chapterWriteIndex(introducingWrites.length, "introducing", index),
      );
      byId.set(id, entity);
      entities.push(entity);
      if (type === "location") locationsById.set(id, entity);
      revealingDates.set(id, date);
      if (type === "location") {
        orbitalWrites.push({
          id,
          record: introduced,
          pointer: `/introducing/${index}`,
        });
      }
    }
    for (const [index, candidate] of (
      (chapter.updates as unknown[] | undefined) ?? []
    ).entries()) {
      const update = asRecord(candidate, `Update in ${sourceChapter}`);
      const targetId = asString(
        update.entity_id,
        `Update target in ${sourceChapter}`,
      );
      const target = byId.get(targetId);
      if (!target) continue;
      snapshotLocationBeforeWrite(targetId);
      const factDate =
        target.entity_type === "event"
          ? typeof update.date === "string"
            ? update.date
            : typeof target.date === "string"
              ? target.date
              : date
          : updateEffectiveDate(update, chapter);
      applyRevealedWrite(
        target,
        update,
        { date: factDate, sourceChapter },
        latestMoments,
        updateMetadataKeys,
        softCeiling,
        softWritesOut,
      );
      accumulateWriteStatusEvents(
        accumulatedStatusEvents,
        targetId,
        update,
        sourceChapter,
        chapterWriteIndex(introducingWrites.length, "updates", index),
      );
      if (target.entity_type === "location") {
        orbitalWrites.push({
          id: targetId,
          record: update,
          pointer: `/updates/${index}`,
          orbitalOrderEffective: (() => {
            if (!Object.hasOwn(update, "orbital_order")) return undefined;
            const applied = latestMoments.get(`${targetId}\u0000orbital_order`);
            return (
              applied?.date === factDate &&
              applied.sourceChapter === sourceChapter
            );
          })(),
        });
      }
    }
    if (orbitalWrites.length > 0) {
      normalizeOrbitalOrdersForMoment(
        locationsById,
        locationsBefore,
        orbitalWrites,
        sourceChapter,
        orbitDisplayDate,
      );
    }
    if (afterChapter) {
      assignProjectedStatusEvents(byId, accumulatedStatusEvents, softCeiling);
      if (!afterChapter(chapterIndex, { entities, byId, revealingDates }))
        break;
    }
  }
  if (!afterChapter && !softWritesOut) {
    assignProjectedStatusEvents(byId, accumulatedStatusEvents, softCeiling);
  }
  return { entities, byId, revealingDates, accumulatedStatusEvents };
}

/**
 * Rule (a): the IDs of projected entities that exist at the soft ceiling.
 * Zero-state entities always exist. A chapter entity exists from its earliest
 * known story date (`entityEarliestDates`); an event from its current date,
 * or its revealing chapter's date when it has none (rule (c)). The ancestors
 * of an existing location exist too, so the location tree stays whole.
 */
function entitiesExistingAt(
  projection: RevealedProjection,
  earliest: ReadonlyMap<string, string>,
  softCeiling: string,
): Set<string> {
  const existing = new Set<string>();
  for (const entity of projection.entities) {
    const revealed = projection.revealingDates.get(entity.id);
    if (revealed === undefined) {
      existing.add(entity.id);
      continue;
    }
    const known =
      entity.entity_type === "event"
        ? typeof entity.date === "string"
          ? entity.date
          : revealed
        : earliest.get(entity.id);
    if (known === undefined || isKnownAtCeiling(known, softCeiling))
      existing.add(entity.id);
  }
  for (const id of [...existing]) {
    let parentId = projection.byId.get(id)?.parent_location_id;
    while (typeof parentId === "string" && !existing.has(parentId)) {
      const parent = projection.byId.get(parentId);
      if (!parent) break;
      existing.add(parentId);
      parentId = parent.parent_location_id;
    }
  }
  return existing;
}

function locationProjectionDates(
  readerVisible: readonly NarrativeRecord[],
  defaultDate: string,
): string[] {
  const candidates = new Set<string>([defaultDate]);
  for (const chapter of readerVisible) {
    const date = chapterDate(chapter);
    candidates.add(date);
    const writes = [
      ...((chapter.introducing as unknown[] | undefined) ?? []),
      ...((chapter.updates as unknown[] | undefined) ?? []),
    ];
    for (const candidate of writes) {
      const record = asRecord(candidate, "Narrative dated write");
      if (typeof record.date === "string") candidates.add(record.date);
    }
  }
  return [...candidates];
}

function assertProjectedLocationsAt(
  knowledgeChapter: string,
  displayDate: string,
  projection: RevealedProjection,
  earliest: ReadonlyMap<string, string>,
): void {
  const existing = entitiesExistingAt(projection, earliest, displayDate);
  const locations = new Map(
    projection.entities
      .filter((entity) => existing.has(entity.id))
      .map((entity) => [entity.id, entity]),
  );

  const moonCounts = new Map<string, number>();
  for (const location of locations.values()) {
    const colonyOf = Array.isArray(location.colony_of)
      ? location.colony_of.filter((id): id is string => typeof id === "string")
      : [];
    if (
      location.kind === "transit" &&
      (Object.hasOwn(location, "colony_of") ||
        Object.hasOwn(location, "possible_colony_target") ||
        Object.hasOwn(location, "prominent"))
    ) {
      throw chapterSemanticError(
        knowledgeChapter,
        "/locations",
        `projection at ${displayDate} leaves system-status fields on transit location ${location.id}.`,
      );
    }
    if (colonyOf.length > 0 && location.possible_colony_target === true) {
      throw chapterSemanticError(
        knowledgeChapter,
        "/locations",
        `projection at ${displayDate} combines nonempty colony_of with possible_colony_target on ${location.id}.`,
      );
    }
    const parentLocation =
      typeof location.parent_location_id === "string"
        ? locations.get(location.parent_location_id)
        : undefined;
    if (parentLocation) {
      const violation = locationParentViolation(location, parentLocation);
      if (violation) {
        throw chapterSemanticError(
          knowledgeChapter,
          "/locations",
          `projection at ${displayDate}: ${violation}`,
        );
      }
    }
    const effectiveProperties = surveyObservationProperties.filter(
      (property) =>
        Object.hasOwn(location, property) && location[property] !== null,
    );
    if (
      effectiveProperties.length > 0 &&
      (typeof location.kind !== "string" ||
        !surveyedBodyKinds.has(location.kind))
    ) {
      throw chapterSemanticError(
        knowledgeChapter,
        "/locations",
        `projection at ${displayDate} leaves survey properties ${effectiveProperties.join(", ")} on effective location kind ${String(location.kind)} for ${location.id}.`,
      );
    }
    if (
      location.kind !== "moon" ||
      typeof location.parent_location_id !== "string"
    ) {
      continue;
    }
    const parentId = location.parent_location_id;
    const count = (moonCounts.get(parentId) ?? 0) + 1;
    moonCounts.set(parentId, count);
    if (count > 4) {
      throw chapterSemanticError(
        knowledgeChapter,
        "/locations",
        `projection at ${displayDate} gives location ${parentId} ${count} direct moon children; maximum is 4.`,
      );
    }
  }
}

let projectedLocationConstraintPassCount = 0;

/** Exposes constraint-pass runs so tests can tell Vitest/CLI from app runtime. */
export function narrativeProjectedLocationConstraintPassCount(): number {
  return projectedLocationConstraintPassCount;
}

/**
 * Checks the projected locations at every soft ceiling a reader can reach at
 * every Read through: the chapter view ceiling (§3.1) and each authored date
 * of the chapters read so far.
 *
 * Projecting writes has no lookahead, so for each soft ceiling one pass over
 * the chapters in reading order yields the projection at every Read through
 * along the way; the pass checks it at each Read through that can reach that
 * ceiling. This is the same set of (Read through, soft ceiling) checks as
 * projecting each pair separately, in linear rather than quadratic projection
 * work, and it reports the same first failure: the earliest Read through, then
 * that Read through's first soft ceiling.
 */
function assertProjectedLocationConstraints(
  zeroStateEntities: readonly NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
): void {
  projectedLocationConstraintPassCount += 1;
  const knowledgeChapters = chapters.map((chapter) => chapterId(chapter));
  // Soft ceilings reachable at each Read through, in their check order.
  const ceilingOrder = chapters.map(
    (selectedChapter, selectedIndex) =>
      new Map(
        locationProjectionDates(
          chapters.slice(0, selectedIndex + 1),
          chapterLatestDate(selectedChapter),
        ).map((date, order) => [date, order]),
      ),
  );
  const earliestByIndex = new Map<number, ReadonlyMap<string, string>>();
  const earliestAt = (index: number) => {
    let earliest = earliestByIndex.get(index);
    if (!earliest) {
      earliest = entityEarliestDates(
        chapters.slice(0, index + 1),
        knowledgeChapters[index]!,
      );
      earliestByIndex.set(index, earliest);
    }
    return earliest;
  };
  const softCeilings = new Set<string>();
  for (const order of ceilingOrder)
    for (const date of order.keys()) softCeilings.add(date);
  const locationEntities = zeroStateEntities.filter(
    (entity) => entity.entity_type === "location",
  );

  let first: { index: number; order: number; error: unknown } | null = null;
  const precedesFirst = (index: number, order: number) =>
    first === null ||
    index < first.index ||
    (index === first.index && order < first.order);
  for (const displayDate of softCeilings) {
    // The first Read through at or after `index` that checks this ceiling.
    const nextCheck = (index: number) => {
      for (let next = index; next < chapters.length; next += 1) {
        if (ceilingOrder[next]!.has(displayDate)) return next;
      }
      return null;
    };
    let completed = -1;
    try {
      projectRevealedEntities(
        locationEntities.map((entity) => structuredClone(entity)),
        chapters,
        displayDate,
        displayDate,
        true,
        (index, projection) => {
          completed = index;
          const order = ceilingOrder[index]!.get(displayDate);
          if (order === undefined) return precedesFirst(index + 1, -1);
          if (!precedesFirst(index, order)) return false;
          try {
            assertProjectedLocationsAt(
              knowledgeChapters[index]!,
              displayDate,
              projection,
              earliestAt(index),
            );
          } catch (error) {
            first = { index, order, error };
            return false;
          }
          return true;
        },
      );
    } catch (error) {
      // Projecting chapter `completed + 1` failed; the per-pair projection
      // fails there at the first Read through that checks this ceiling.
      const index = nextCheck(completed + 1);
      if (index !== null) {
        const order = ceilingOrder[index]!.get(displayDate)!;
        if (precedesFirst(index, order)) first = { index, order, error };
      }
    }
  }
  if (first !== null) throw (first as { error: unknown }).error;
}

function deriveLocationChildren(entities: NarrativeEntity[]): void {
  const locations = new Map(
    entities
      .filter((entity) => entity.entity_type === "location")
      .map((entity) => [entity.id, entity]),
  );
  for (const location of locations.values()) location.child_ids = [];
  for (const location of locations.values()) {
    const parentId = location.parent_location_id;
    if (typeof parentId !== "string") continue;
    const parent = locations.get(parentId);
    if (parent) (parent.child_ids as string[]).push(location.id);
  }
  for (const parent of locations.values()) {
    const childIds = parent.child_ids as string[];
    const orderedOrbitalIds = childIds
      .map((id) => locations.get(id))
      .filter(
        (child): child is NarrativeEntity =>
          child !== undefined && carriesOrbitalOrder(child),
      )
      .sort(
        (left, right) =>
          (left.orbital_order as number) - (right.orbital_order as number),
      )
      .map((child) => child.id);
    let orbitalIndex = 0;
    parent.child_ids = childIds.map((id) =>
      carriesOrbitalOrder(locations.get(id) ?? {})
        ? orderedOrbitalIds[orbitalIndex++]!
        : id,
    );
  }
}

interface EligibleAppearance {
  location_id: string;
  source_chapter: string;
  effective_date: string;
}

function deriveLastKnownLocations(
  entities: NarrativeEntity[],
  chapters: readonly NarrativeRecord[],
  softCeiling: string,
): void {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const appearances = new Map<string, EligibleAppearance[]>();
  for (const chapter of chapters) {
    const effectiveDate = chapterDate(chapter);
    if (!isKnownAtCeiling(effectiveDate, softCeiling)) continue;
    const sourceChapter = chapterId(chapter);
    for (const candidate of (chapter.appearances as unknown[] | undefined) ??
      []) {
      const appearance = asRecord(candidate, `Appearance in ${sourceChapter}`);
      const characterId = asString(
        appearance.character_id,
        `Appearance character in ${sourceChapter}`,
      );
      const locationId = asString(
        appearance.location_id ?? chapter.location_id,
        `Appearance location in ${sourceChapter}`,
      );
      if (!byId.has(characterId) || !byId.has(locationId)) continue;
      const eligible = appearances.get(characterId) ?? [];
      eligible.push({
        location_id: locationId,
        source_chapter: sourceChapter,
        effective_date: effectiveDate,
      });
      appearances.set(characterId, eligible);
    }
  }
  for (const [characterId, candidates] of appearances) {
    const uniquelyLatest = candidates.filter((candidate, candidateIndex) =>
      candidates.every((other, otherIndex) => {
        if (candidateIndex === otherIndex) return true;
        const ordering = compareNarrativeMoments(
          {
            date: other.effective_date,
            sourceChapter: other.source_chapter,
          },
          {
            date: candidate.effective_date,
            sourceChapter: candidate.source_chapter,
          },
        );
        return ordering !== null && ordering < 0;
      }),
    );
    if (uniquelyLatest.length !== 1) continue;
    const character = byId.get(characterId);
    if (character?.entity_type === "character") {
      character.last_known_location = uniquelyLatest[0];
    }
  }
}

function applySourceRecord(
  entity: NarrativeEntity,
  source: NarrativeRecord,
  excludes: readonly string[],
): void {
  for (const property of sourceProperties(source, excludes)) {
    entity[property] = structuredClone(source[property]);
  }
}

function activityStableTieOrder(
  left: NarrativeActivity,
  right: NarrativeActivity,
): number {
  return (
    compareChapter(left.source_chapter, right.source_chapter) ||
    (left.effective_date ?? "").localeCompare(right.effective_date ?? "") ||
    left.entity_id.localeCompare(right.entity_id)
  );
}

function activityMoment(
  activity: NarrativeActivity,
): ParsedNarrativeMoment | null {
  return activity.effective_date
    ? parsedNarrativeMoment({
        date: activity.effective_date,
        sourceChapter: activity.source_chapter,
      })
    : null;
}

function activityDefinitivelyPrecedes(
  left: ParsedNarrativeMoment | null,
  right: ParsedNarrativeMoment | null,
): boolean {
  if (!left || !right) return false;
  const ordering = compareParsedNarrativeMoments(left, right);
  return ordering !== null && ordering < 0;
}

/**
 * Orders activity so that no record follows one it definitively precedes,
 * choosing among the unblocked records by activityStableTieOrder (input order
 * breaks exact ties). This is Kahn's topological sort with a priority queue:
 * a record becomes ready once every record that precedes it has been emitted.
 * It needs no transitivity from the precedence relation, so it emits exactly
 * the order of repeatedly taking the tie-order minimum of the records that no
 * remaining record precedes. Exported for the equivalence test.
 */
export function orderNarrativeActivity(
  records: readonly NarrativeActivity[],
): NarrativeActivity[] {
  const count = records.length;
  const moments = records.map(activityMoment);
  const blockers = new Array<number>(count).fill(0);
  const successors = Array.from({ length: count }, () => [] as number[]);
  for (let left = 0; left < count; left += 1) {
    for (let right = left + 1; right < count; right += 1) {
      if (
        activityDefinitivelyPrecedes(
          moments[left] ?? null,
          moments[right] ?? null,
        )
      ) {
        successors[left]!.push(right);
        blockers[right]! += 1;
      }
      if (
        activityDefinitivelyPrecedes(
          moments[right] ?? null,
          moments[left] ?? null,
        )
      ) {
        successors[right]!.push(left);
        blockers[left]! += 1;
      }
    }
  }
  const before = (left: number, right: number) => {
    const ordering = activityStableTieOrder(records[left]!, records[right]!);
    return ordering < 0 || (ordering === 0 && left < right);
  };
  const ready = new ReadyHeap(before);
  for (let index = 0; index < count; index += 1) {
    if (blockers[index] === 0) ready.push(index);
  }
  const ordered: NarrativeActivity[] = [];
  while (ordered.length < count) {
    const next = ready.pop();
    if (next === undefined) {
      throw new Error("Narrative activity ordering contains a cycle.");
    }
    ordered.push(records[next]!);
    for (const successor of successors[next]!) {
      blockers[successor]! -= 1;
      if (blockers[successor] === 0) ready.push(successor);
    }
  }
  return ordered;
}

/** Binary min-heap of record indexes under a strict "before" order. */
class ReadyHeap {
  private readonly items: number[] = [];

  constructor(
    private readonly before: (left: number, right: number) => boolean,
  ) {}

  push(item: number): void {
    const items = this.items;
    let index = items.push(item) - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.before(items[index]!, items[parent]!)) break;
      [items[index], items[parent]] = [items[parent]!, items[index]!];
      index = parent;
    }
  }

  pop(): number | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0)
      return top;
    items[0] = last;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < items.length && this.before(items[left]!, items[smallest]!))
        smallest = left;
      if (right < items.length && this.before(items[right]!, items[smallest]!))
        smallest = right;
      if (smallest === index) return top;
      [items[index], items[smallest]] = [items[smallest]!, items[index]!];
      index = smallest;
    }
  }
}

function mappedSystemForLocation(
  locations: ReadonlyMap<string, NarrativeEntity>,
  locationId: string,
): string | null {
  const visited = new Set<string>();
  let current = locations.get(locationId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (
      current.kind === "star_system" &&
      typeof current.astronomy_object_id === "string"
    ) {
      return current.id;
    }
    const parentId = current.parent_location_id;
    current =
      typeof parentId === "string" ? locations.get(parentId) : undefined;
  }
  return null;
}

/**
 * Collects the reader-visible activity records for the given chapters in
 * collection order, before orderNarrativeActivity. Exported for the
 * equivalence test.
 */
export function collectNarrativeActivity(
  zeroState: NarrativeRecord,
  chapters: readonly NarrativeRecord[],
  knownAstronomyObjectIds: readonly string[],
): NarrativeActivity[] {
  const entities = assertZeroStateSemantics(
    zeroState,
    knownAstronomyObjectIds,
  ).map((entity) => structuredClone(entity));
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const activityByKey = new Map<string, NarrativeActivity>();
  const reasonOrder = new Map(
    narrativeActivityReasons.map((reason, index) => [reason, index]),
  );
  const add = (
    entityId: string,
    sourceChapter: string,
    effectiveDate: string | null,
    reason: NarrativeActivityReason,
  ) => {
    const key = `${entityId}\u0000${sourceChapter}\u0000${effectiveDate ?? ""}`;
    const existing = activityByKey.get(key);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      return;
    }
    activityByKey.set(key, {
      entity_id: entityId,
      source_chapter: sourceChapter,
      effective_date: effectiveDate,
      reasons: [reason],
    });
  };
  const addLocationActivity = (
    locationId: string,
    sourceChapter: string,
    effectiveDate: string | null,
    reason: NarrativeActivityReason,
  ) => {
    add(locationId, sourceChapter, effectiveDate, reason);
    const locations = new Map(
      [...byId.values()]
        .filter((entity) => entity.entity_type === "location")
        .map((entity) => [entity.id, entity]),
    );
    const mappedSystem = mappedSystemForLocation(locations, locationId);
    if (mappedSystem)
      add(mappedSystem, sourceChapter, effectiveDate, "mapped_system_ancestry");
  };
  const addEventActivity = (event: NarrativeEntity, sourceChapter: string) => {
    const effectiveDate = typeof event.date === "string" ? event.date : null;
    add(event.id, sourceChapter, effectiveDate, "event");
    if (typeof event.location_id === "string") {
      addLocationActivity(
        event.location_id,
        sourceChapter,
        effectiveDate,
        "event_location",
      );
    }
    if (Array.isArray(event.participant_ids)) {
      for (const participantId of event.participant_ids) {
        if (typeof participantId === "string")
          add(participantId, sourceChapter, effectiveDate, "event_participant");
      }
    }
  };

  for (const chapter of chapters) {
    const sourceChapter = chapterId(chapter);
    const date = chapterDate(chapter);
    const eventIds = new Set<string>();
    for (const candidate of (chapter.introducing as unknown[] | undefined) ??
      []) {
      const introduced = asRecord(
        candidate,
        `Introduction in ${sourceChapter}`,
      );
      const id = asString(introduced.id, `Introduction ID in ${sourceChapter}`);
      const entity: NarrativeEntity = {
        ...projectableIntroduction(introduced),
        id,
        entity_type: entityType(id),
      };
      byId.set(id, entity);
      if (entity.entity_type === "event") {
        eventIds.add(id);
      } else {
        add(id, sourceChapter, date, "introduction");
      }
    }
    for (const candidate of (chapter.updates as unknown[] | undefined) ?? []) {
      const update = asRecord(candidate, `Update in ${sourceChapter}`);
      const id = asString(
        update.entity_id,
        `Update target in ${sourceChapter}`,
      );
      const entity = byId.get(id);
      if (!entity) continue;
      applySourceRecord(entity, update, updateMetadataKeys);
      if (entity.entity_type === "event") {
        eventIds.add(id);
        add(
          id,
          sourceChapter,
          typeof entity.date === "string" ? entity.date : null,
          "update",
        );
      } else {
        add(id, sourceChapter, updateEffectiveDate(update, chapter), "update");
      }
    }
    for (const candidate of (chapter.appearances as unknown[] | undefined) ??
      []) {
      const appearance = asRecord(candidate, `Appearance in ${sourceChapter}`);
      const characterId = asString(
        appearance.character_id,
        `Appearance character in ${sourceChapter}`,
      );
      add(characterId, sourceChapter, date, "appearance");
      const locationId = appearance.location_id ?? chapter.location_id;
      if (typeof locationId === "string")
        addLocationActivity(
          locationId,
          sourceChapter,
          date,
          "appearance_location",
        );
    }
    const chapterLocation = asString(
      chapter.location_id,
      `Chapter ${sourceChapter} default location`,
    );
    addLocationActivity(
      chapterLocation,
      sourceChapter,
      date,
      "chapter_location",
    );
    for (const target of (chapter.mentions as unknown[] | undefined) ?? []) {
      if (typeof target !== "string") continue;
      if (byId.get(target)?.entity_type === "location") {
        addLocationActivity(target, sourceChapter, date, "mention");
      } else {
        add(target, sourceChapter, date, "mention");
      }
    }
    for (const eventId of eventIds) {
      const event = byId.get(eventId);
      if (event?.entity_type === "event")
        addEventActivity(event, sourceChapter);
    }
  }
  return [...activityByKey.values()].map((activity) => ({
    ...activity,
    reasons: [...activity.reasons].sort(
      (left, right) => reasonOrder.get(left)! - reasonOrder.get(right)!,
    ),
  }));
}

/**
 * Activity a world shows (design principles §1): activity through Read
 * through whose story date is known at the soft ceiling (rule (e)) and whose
 * entity the world shows, so it never names an entity that does not exist
 * yet (an event moved to a later date keeps activity at its earlier date).
 * Undated activity takes its source chapter's date (rule (c)). Order is kept.
 */
function narrativeActivityAtCeiling(
  corpus: PreparedNarrativeCorpus,
  readThrough: string | null,
  softCeiling: string | null,
  entities: readonly NarrativeEntity[],
): readonly NarrativeActivity[] {
  const activity = narrativeActivityThrough(corpus, readThrough);
  if (softCeiling === null) return activity;
  const { chapterById } = indexesFor(corpus);
  const shown = new Set(entities.map((entity) => entity.id));
  return activity.filter(
    (item) =>
      shown.has(item.entity_id) &&
      isKnownAtCeiling(
        item.effective_date ??
          chapterDate(chapterById.get(item.source_chapter)!),
        softCeiling,
      ),
  );
}

/**
 * Ordered activity through one knowledge chapter (null: the zero state),
 * computed once per prepared corpus and shared by world generation and the
 * meaningful date options. The cached records are frozen; callers that hand
 * them out must copy them.
 */
function narrativeActivityThrough(
  corpus: PreparedNarrativeCorpus,
  knowledgeChapterId: string | null,
): readonly NarrativeActivity[] {
  const indexes = indexesFor(corpus);
  const key = knowledgeChapterId ?? "";
  const cached = indexes.activityByChapter.get(key);
  if (cached) return cached;
  const chapters = knowledgeChapterId
    ? indexes.chapters.filter(
        (chapter) =>
          compareChapter(chapterId(chapter), knowledgeChapterId) <= 0,
      )
    : [];
  const activity = deepFreeze(
    orderNarrativeActivity(
      collectNarrativeActivity(
        corpus.zeroState,
        chapters,
        corpus.knownAstronomyObjectIds,
      ),
    ),
  );
  indexes.activityByChapter.set(key, activity);
  return activity;
}

/**
 * What a world is generated for (design principles §1, ADR-0031).
 *
 * - `readThrough`: the hard ceiling, the furthest chapter read. Nothing from a
 *   later chapter is used. `null` means nothing is read: the zero state.
 * - `softCeiling`: the story date the world is shown as of. In chapter view
 *   it is the selected chapter's latest date (`chapterSoftCeiling`, §3.1); in
 *   date view the selected date. Required exactly when `readThrough` is set.
 * - `chapter`: the selected chapter in chapter view (at or before
 *   `readThrough`); omit it in date view. It sets `view.chapter` and
 *   `view.display_date` (its header date); in date view they are
 *   `readThrough` and `softCeiling`.
 */
export interface NarrativeWorldRequest {
  readThrough: string | null;
  softCeiling: string | null;
  chapter?: string | null;
}

/** Rule (d): the soft ceiling chapter view uses for a chapter (§3.1). */
export function chapterSoftCeiling(
  corpus: PreparedNarrativeCorpus,
  chapter: string,
): string {
  const source = indexesFor(corpus).chapterById.get(chapter);
  if (!source) throw new Error(`Requested chapter does not exist: ${chapter}.`);
  return chapterLatestDate(source);
}

/**
 * Builds the reader-safe world for two ceilings (design principles §1–§3):
 *
 * - only chapters at or before `readThrough` in reading order are used;
 * - soft-ceiling properties (`softCeilingProperties`: state, current_state
 *   and the other dated conditions) take the latest-dated write known at the
 *   soft ceiling (rule (e)), later-read winning ties; writes dated after it
 *   are ignored. With none, the property is absent (rule (b));
 * - every other property, including name, description, visual_description
 *   and picture_id, takes the latest-read write whatever its date (rule (f));
 * - an entity is in `entities` only from its earliest known story date
 *   (rule (a)); entities read but not existing yet are available from
 *   `narrativeEntitiesBeforeExistence` (rule (g));
 * - undated facts take the revealing chapter's date (rule (c)).
 *
 * The compatibility form `generateNarrativeWorld(corpus, chapter, date)`
 * serves the CLI and tests; the app passes the request form with Read
 * through (BOB-20261120-C3EY9W). In it the selected chapter is also the hard
 * ceiling, and the soft ceiling is the
 * chapter's latest date, or the requested date (which must be one of the
 * chapter's meaningful dates).
 */
export function generateNarrativeWorld(
  corpus: PreparedNarrativeCorpus,
  request: NarrativeWorldRequest,
): NarrativeWorld;
export function generateNarrativeWorld(
  corpus: PreparedNarrativeCorpus,
  selectedChapterId?: string | null,
  requestedDisplayDate?: string | null,
): NarrativeWorld;
export function generateNarrativeWorld(
  corpus: PreparedNarrativeCorpus,
  requestOrChapter: NarrativeWorldRequest | string | null = null,
  requestedDisplayDate: string | null = null,
): NarrativeWorld {
  if (requestOrChapter !== null && typeof requestOrChapter === "object") {
    return projectNarrativeWorld(corpus, requestOrChapter);
  }
  const selectedChapterId = requestOrChapter;
  const indexes = indexesFor(corpus);
  if (selectedChapterId && !indexes.chapterById.has(selectedChapterId)) {
    throw new Error(`Requested chapter does not exist: ${selectedChapterId}.`);
  }
  if (requestedDisplayDate && !selectedChapterId) {
    throw new Error("A requested display date requires a knowledge chapter.");
  }
  if (!selectedChapterId) {
    return projectNarrativeWorld(corpus, {
      readThrough: null,
      softCeiling: null,
    });
  }
  if (requestedDisplayDate) {
    if (
      !meaningfulNarrativeDates(corpus, selectedChapterId).includes(
        requestedDisplayDate,
      )
    ) {
      throw new Error(
        `Requested display date is not meaningful and projection-safe: ${requestedDisplayDate}.`,
      );
    }
    return projectNarrativeWorld(corpus, {
      readThrough: selectedChapterId,
      softCeiling: requestedDisplayDate,
    });
  }
  return projectNarrativeWorld(corpus, {
    readThrough: selectedChapterId,
    softCeiling: chapterSoftCeiling(corpus, selectedChapterId),
    chapter: selectedChapterId,
  });
}

function projectEntitiesAtSoftCeiling(
  base: HardCeilingBase,
  softCeiling: string,
): RevealedProjection {
  const entities = base.entities.map((entity) => fastClone(entity));
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const latestMoments = new Map<string, NarrativeMoment>();
  for (const write of base.softWrites) {
    if (!isKnownAtCeiling(write.moment.date, softCeiling)) continue;
    const entity = byId.get(write.entityId);
    if (!entity) continue;
    const key = `${write.entityId}\u0000${write.property}`;
    const priorMoment = latestMoments.get(key);
    if (
      !priorMoment ||
      (compareWriteMoments(priorMoment, write.moment, "story") ?? -1) < 0
    ) {
      entity[write.property] = fastClone(write.value);
      latestMoments.set(key, write.moment);
    }
  }
  assignProjectedStatusEvents(byId, base.accumulatedStatusEvents, softCeiling);
  return { entities, byId, revealingDates: new Map(base.revealingDates) };
}

function projectNarrativeWorld(
  corpus: PreparedNarrativeCorpus,
  { readThrough, softCeiling, chapter = null }: NarrativeWorldRequest,
): NarrativeWorld {
  narrativeWorldGenerationCounts.set(
    corpus,
    (narrativeWorldGenerationCounts.get(corpus) ?? 0) + 1,
  );
  const indexes = indexesFor(corpus);
  if (readThrough !== null && !indexes.chapterById.has(readThrough)) {
    throw new Error(`Requested chapter does not exist: ${readThrough}.`);
  }
  if ((readThrough === null) !== (softCeiling === null)) {
    throw new Error(
      "A soft ceiling is required exactly when a Read through chapter is set.",
    );
  }
  if (softCeiling !== null) narrativeDateRange(softCeiling);
  const selectedChapter = chapter
    ? indexes.chapterById.get(chapter)
    : undefined;
  if (chapter && !selectedChapter) {
    throw new Error(`Requested chapter does not exist: ${chapter}.`);
  }
  if (
    chapter &&
    (readThrough === null || compareChapter(chapter, readThrough) > 0)
  ) {
    throw new Error(
      `Selected chapter ${chapter} is past Read through ${String(readThrough)}.`,
    );
  }
  const displayDate = selectedChapter
    ? chapterDate(selectedChapter)
    : softCeiling;
  let entities: NarrativeEntity[];
  let beforeExistence: NarrativeEntity[] = [];
  let chapterDates: ReadonlyMap<string, string> = new Map<string, string>();
  if (readThrough !== null && softCeiling !== null) {
    let base = indexes.hardCeilingBaseByChapter.get(readThrough);
    if (!base) {
      const readerVisible = indexes.chapters.filter(
        (candidate) => compareChapter(chapterId(candidate), readThrough) <= 0,
      );
      const dates = new Map<string, string>();
      for (const candidate of readerVisible) {
        dates.set(chapterId(candidate), chapterDate(candidate));
      }
      const softWrites: SoftCeilingWrite[] = [];
      const hard = projectRevealedEntities(
        indexes.zeroStateEntities.map((entity) => fastClone(entity)),
        readerVisible,
        softCeiling,
        displayDate ?? softCeiling,
        false,
        undefined,
        softWrites,
      );
      base = {
        entities: hard.entities,
        revealingDates: hard.revealingDates,
        earliestDates: entityEarliestDates(readerVisible, readThrough),
        chapterDates: dates,
        readerVisible,
        softWrites,
        accumulatedStatusEvents: hard.accumulatedStatusEvents!,
      };
      indexes.hardCeilingBaseByChapter.set(readThrough, base);
    }
    chapterDates = base.chapterDates;
    const projection = projectEntitiesAtSoftCeiling(base, softCeiling);
    const existing = entitiesExistingAt(
      projection,
      base.earliestDates,
      softCeiling,
    );
    entities = projection.entities.filter((entity) => existing.has(entity.id));
    beforeExistence = projection.entities.filter(
      (entity) => !existing.has(entity.id),
    );
    deriveLocationChildren(entities);
    deriveLastKnownLocations(entities, base.readerVisible, softCeiling);
  } else {
    entities = indexes.zeroStateEntities.map((entity) => fastClone(entity));
    deriveLocationChildren(entities);
  }
  const world: NarrativeWorld = {
    entities,
    activity: fastClone(
      narrativeActivityAtCeiling(corpus, readThrough, softCeiling, entities),
    ) as NarrativeActivity[],
    view: {
      chapter: chapter ?? readThrough,
      display_date: displayDate,
    },
  };
  assertSchema("narrative_world", world, "Generated narrative world");
  narrativeWorldProjections.set(world, {
    readThrough,
    softCeiling,
    chapterView: chapter !== null,
    beforeExistence,
    chapterDates,
  });
  return world;
}

/**
 * Resolves one prepared chapter-detail index against the exact reader-safe
 * Chapter-mode world already generated for the same chapter.
 */
export function projectNarrativeChapterDetail(
  corpus: PreparedNarrativeCorpus,
  selectedChapterId: string,
  world: NarrativeWorld,
): NarrativeChapterDetail {
  const indexes = indexesFor(corpus);
  const source = indexes.chapterDetailSourceById.get(selectedChapterId);
  if (!source) {
    throw new Error(`Requested chapter does not exist: ${selectedChapterId}.`);
  }
  const sourceChapter = indexes.chapterById.get(selectedChapterId);
  if (!sourceChapter) {
    throw new Error(
      `Prepared chapter index is incomplete: ${selectedChapterId}.`,
    );
  }
  if (
    world.view.chapter !== selectedChapterId ||
    world.view.display_date !== chapterDate(sourceChapter) ||
    narrativeWorldProjections.get(world)?.chapterView !== true ||
    narrativeWorldProjections.get(world)?.softCeiling !==
      chapterLatestDate(sourceChapter)
  ) {
    throw new Error(
      `Chapter ${selectedChapterId} detail requires its exact Chapter-mode projection.`,
    );
  }
  const entities = new Map(
    world.entities.map((entity) => [entity.id, entity] as const),
  );
  const resolveRequired = (
    id: string,
    label: string,
  ): NarrativeChapterRelationship => {
    const entity = entities.get(id);
    if (!entity || typeof entity.name !== "string") {
      throw new Error(
        `Chapter ${selectedChapterId} ${label} is unavailable in its reader-safe projection: ${id}.`,
      );
    }
    return { id, name: entity.name };
  };
  const resolveEligible = (
    ids: readonly string[],
    label: string,
  ): NarrativeChapterRelationship[] =>
    ids.flatMap((id) => {
      const entity = entities.get(id);
      if (!entity) return [];
      if (typeof entity.name !== "string") {
        throw new Error(
          `Chapter ${selectedChapterId} ${label} has no reader-visible name: ${id}.`,
        );
      }
      return [{ id, name: entity.name }];
    });
  const resolveAll = (
    ids: readonly string[],
    label: string,
  ): NarrativeChapterRelationship[] =>
    ids.map((id) => resolveRequired(id, label));
  return deepFreeze({
    chapter: source.chapter,
    bookNumber: source.bookNumber,
    bookTitle: source.bookTitle,
    localNumber: source.localNumber,
    partNumber: source.partNumber,
    title: source.title,
    date: source.date,
    summary: source.summary,
    pictureId: source.pictureId,
    location: resolveRequired(source.locationId, "default location"),
    leadCharacters: resolveAll(source.leadCharacterIds, "lead character"),
    events: resolveEligible(source.eventIds, "introduced event"),
    vessels: resolveAll(source.vesselIds, "introduced vessel"),
    technologies: resolveAll(source.technologyIds, "introduced technology"),
    appearingCharacters: resolveAll(
      source.appearingCharacterIds,
      "appearing character",
    ),
  });
}

/** Returns the complete reader-visible set of authored story dates. */
export function meaningfulNarrativeDateOptions(
  corpus: PreparedNarrativeCorpus,
  knowledgeChapterId: string,
): readonly MeaningfulNarrativeDate[] {
  const indexes = indexesFor(corpus);
  const cached = indexes.meaningfulDateOptions.get(knowledgeChapterId);
  if (cached) return cached;
  const chapters = indexes.chapters.filter(
    (chapter) => compareChapter(chapterId(chapter), knowledgeChapterId) <= 0,
  );
  if (!indexes.chapterById.has(knowledgeChapterId)) {
    throw new Error(`Requested chapter does not exist: ${knowledgeChapterId}.`);
  }
  const candidates = new Map<string, Set<string>>();
  const addCandidate = (date: string, sourceChapter: string) => {
    const sources = candidates.get(date) ?? new Set<string>();
    sources.add(sourceChapter);
    candidates.set(date, sources);
  };
  for (const chapter of chapters) {
    addCandidate(chapterDate(chapter), chapterId(chapter));
  }
  for (const activity of narrativeActivityThrough(corpus, knowledgeChapterId)) {
    if (activity.effective_date) {
      addCandidate(activity.effective_date, activity.source_chapter);
    }
  }
  const options = deepFreeze(
    [...candidates.entries()]
      .sort(([left], [right]) => {
        const coordinateOrdering =
          narrativeDateAxisCoordinate(left) -
          narrativeDateAxisCoordinate(right);
        if (coordinateOrdering !== 0) return coordinateOrdering;
        const ordering = compareNarrativeDates(left, right);
        return ordering ?? left.localeCompare(right, "en", { numeric: true });
      })
      .map(([date, sourceChapters]) => ({
        date,
        source_chapters: [...sourceChapters].sort(compareChapter),
      })),
  );
  indexes.meaningfulDateOptions.set(knowledgeChapterId, options);
  return options;
}

export function meaningfulNarrativeDates(
  corpus: PreparedNarrativeCorpus,
  knowledgeChapterId: string,
): string[] {
  return meaningfulNarrativeDateOptions(corpus, knowledgeChapterId).map(
    ({ date }) => date,
  );
}
