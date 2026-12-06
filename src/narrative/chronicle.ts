/**
 * The per-entity Chronicle (docs/design/chronicle.md, ADR-0036): an entity's
 * known history, oldest first by story date, derived from the prepared
 * chapter records up to Read through. Entry text is generated from structured
 * fields and entity names; the only authored text is a state sentence or a
 * technology milestone label, which are original summaries, never book prose.
 *
 * The hard ceiling decides which entries exist. The soft ceiling only splits
 * them into those known at the viewed point and those after it (design D2),
 * so moving the soft ceiling never rebuilds the index.
 */
import { isKnownAtCeiling } from "./ceiling";
import {
  compareNarrativeChapters,
  compareNarrativeMoments,
  narrativeWorldCeilings,
  orderNarrativeActivity,
  preparedNarrativeChapters,
  type NarrativeActivity,
  type NarrativeRecord,
  type NarrativeWorld,
  type PreparedNarrativeCorpus,
} from "./model";
import { travelLegId } from "./journey-id";

export type ChronicleEntryKind =
  | "before_books"
  | "first_mentioned"
  | "introduced"
  | "life_status"
  | "lineage"
  | "occurrence"
  | "event"
  | "state"
  | "renamed"
  | "aliases"
  | "settlement"
  | "arrival"
  | "departure"
  | "visitors"
  | "mentioned"
  | "milestone";

/** Fixed order for entries with the same story moment and chapter (design §5). */
const kindOrder: readonly ChronicleEntryKind[] = [
  "before_books",
  "first_mentioned",
  "introduced",
  "life_status",
  "lineage",
  "occurrence",
  "event",
  "state",
  "renamed",
  "aliases",
  "settlement",
  "arrival",
  "departure",
  "visitors",
  "mentioned",
  "milestone",
];

/** Plain text, or an entity named as of Read through (a link when projected). */
export type ChronicleSegment =
  | { readonly text: string }
  | { readonly entityId: string; readonly name: string };

export interface ChronicleEntry {
  readonly kind: ChronicleEntryKind;
  readonly entityId: string;
  /** The chapter that reveals the entry; null only for zero-state entries. */
  readonly sourceChapter: string | null;
  /** Story date; null only for zero-state entries ("before the books"). */
  readonly date: string | null;
  /** True when the fact is undated and takes its revealing chapter's date (rule (c)). */
  readonly datedByChapter: boolean;
  readonly segments: readonly ChronicleSegment[];
  /** An authored state sentence or milestone label, when the entry has one. */
  readonly detail: string | null;
  /**
   * ADR-0038: an arrival or departure names the journey (`travelLegId`) of
   * the leg it records; the card links it only while it is visible.
   */
  readonly journeyId?: string;
}

export interface ChronicleView {
  /** Entries known at the soft ceiling, oldest first. */
  readonly earlier: readonly ChronicleEntry[];
  /** Entries read but dated after the soft ceiling, oldest first (D2). */
  readonly later: readonly ChronicleEntry[];
}

interface MutableSegment {
  text?: string;
  entityId?: string;
  name?: string;
}

interface DraftEntry {
  kind: ChronicleEntryKind;
  entityId: string;
  sourceChapter: string | null;
  date: string | null;
  datedByChapter: boolean;
  segments: MutableSegment[];
  detail: string | null;
  journeyId?: string;
  /** D3: a character entry dated at its chapter may note where they appear. */
  placeable: boolean;
  sequence: number;
}

interface Stop {
  locationId: string;
  sourceChapter: string;
  date: string;
  index: number;
}

interface EventRecord {
  record: NarrativeRecord;
  introDate: string;
  /** The last chapter that wrote the date, place or participants. */
  occurrenceChapter: string;
  /** The last chapter that wrote the date or place. */
  placeChapter: string;
  /** The chapter that first listed each current participant. */
  participantChapters: Map<string, string>;
}

interface ChronicleIndex {
  readonly drafts: ReadonlyMap<string, readonly DraftEntry[]>;
  readonly ordered: Map<string, readonly ChronicleEntry[]>;
}

function stringOf(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is string => typeof entry === "string" && !!entry,
      )
    : [];
}

function recordsOf(value: unknown): NarrativeRecord[] {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is NarrativeRecord =>
          !!entry && typeof entry === "object" && !Array.isArray(entry),
      )
    : [];
}

function typeOf(id: string): string {
  return id.slice(0, id.indexOf(":"));
}

const text = (value: string): MutableSegment => ({ text: value });
const entity = (id: string): MutableSegment => ({ entityId: id });

function joined(ids: readonly string[]): MutableSegment[] {
  return ids.flatMap((id, index) =>
    index === 0 ? [entity(id)] : [text(", "), entity(id)],
  );
}

function buildIndex(
  corpus: PreparedNarrativeCorpus,
  readThrough: string,
): ChronicleIndex {
  const drafts = new Map<string, DraftEntry[]>();
  const names = new Map<string, string>();
  const locationParents = new Map<string, string>();
  const locationKinds = new Map<string, string>();
  const replicants = new Set<string>();
  const colonies = new Map<string, Set<string>>();
  const chapterDates = new Map<string, string>();
  const events = new Map<string, EventRecord>();
  const stops = new Map<string, Stop[]>();
  const places = new Map<string, string>();
  const visits: {
    sourceChapter: string;
    date: string;
    locationId: string;
    characterIds: string[];
  }[] = [];
  let sequence = 0;

  const push = (
    entityId: string,
    kind: ChronicleEntryKind,
    sourceChapter: string | null,
    date: string | null,
    segments: MutableSegment[],
    options: {
      detail?: string | null;
      datedByChapter?: boolean;
      placeable?: boolean;
      journeyId?: string;
    } = {},
  ) => {
    const list = drafts.get(entityId) ?? [];
    list.push({
      kind,
      entityId,
      sourceChapter,
      date,
      datedByChapter: options.datedByChapter ?? false,
      segments,
      detail: options.detail ?? null,
      placeable: options.placeable ?? false,
      ...(options.journeyId ? { journeyId: options.journeyId } : {}),
      sequence: (sequence += 1),
    });
    drafts.set(entityId, list);
  };

  const lifeStatus = (
    characterId: string,
    statusEvents: unknown,
    sourceChapter: string,
  ) => {
    for (const event of recordsOf(statusEvents)) {
      const date = stringOf(event.date);
      if (!date) continue;
      const eventId = stringOf(event.event_id);
      push(
        characterId,
        "life_status",
        sourceChapter,
        date,
        event.kind === "died"
          ? [text("Died"), ...(eventId ? [text(" in "), entity(eventId)] : [])]
          : [text("Restored from backup")],
      );
    }
  };

  const lineage = (
    childId: string,
    parentId: string,
    date: string,
    sourceChapter: string,
  ) => {
    const copy = replicants.has(childId);
    push(childId, "lineage", sourceChapter, date, [
      text(copy ? "Copy of " : "Child of "),
      entity(parentId),
    ]);
    push(parentId, "lineage", sourceChapter, date, [
      text(copy ? "Copy made: " : "Child: "),
      entity(childId),
    ]);
  };

  // Effective parent_id / other_parent_id already recorded as a Chronicle
  // lineage entry. An update that restates the same value must not add a
  // duplicate "Child of" / "Child:" pair; a change, or a first write, does.
  const lineageParent = new Map<string, string>();
  const lineageOtherParent = new Map<string, string>();

  const applyLineage = (
    childId: string,
    record: NarrativeRecord,
    field: "parent_id" | "other_parent_id",
    effective: Map<string, string>,
    date: string,
    sourceChapter: string,
  ) => {
    if (!Object.hasOwn(record, field)) return;
    const parentId = stringOf(record[field]);
    if (!parentId) {
      effective.delete(childId);
      return;
    }
    if (effective.get(childId) === parentId) return;
    effective.set(childId, parentId);
    lineage(childId, parentId, date, sourceChapter);
  };

  const settlement = (
    locationId: string,
    record: NarrativeRecord,
    date: string,
    sourceChapter: string,
  ) => {
    if (Object.hasOwn(record, "colony_of")) {
      const previous = colonies.get(locationId) ?? new Set<string>();
      const next = new Set(stringsOf(record.colony_of));
      for (const speciesId of next) {
        if (previous.has(speciesId)) continue;
        push(locationId, "settlement", sourceChapter, date, [
          text("Settled by "),
          entity(speciesId),
        ]);
        push(speciesId, "settlement", sourceChapter, date, [
          text("Settles "),
          entity(locationId),
        ]);
      }
      colonies.set(locationId, next);
    }
    if (record.possible_colony_target === true) {
      push(locationId, "settlement", sourceChapter, date, [
        text("Marked as a possible colony target"),
      ]);
    }
  };

  const noteReplicant = (record: NarrativeRecord, id: string) => {
    if (!Object.hasOwn(record, "replicant_of")) return;
    if (stringOf(record.replicant_of)) replicants.add(id);
    else replicants.delete(id);
  };

  // Zero state: known before the books, with no story date.
  const walk = (location: NarrativeRecord, parentId: string | null) => {
    const id = stringOf(location.id);
    if (!id) return;
    names.set(id, String(location.name ?? id));
    if (stringOf(location.kind)) locationKinds.set(id, String(location.kind));
    if (parentId) locationParents.set(id, parentId);
    push(id, "before_books", null, null, [text("Known before the books")]);
    for (const child of recordsOf(location.children)) walk(child, id);
  };
  const zeroLocations = corpus.zeroState.locations;
  if (zeroLocations && typeof zeroLocations === "object")
    walk(zeroLocations as NarrativeRecord, null);
  for (const record of recordsOf(corpus.zeroState.entities)) {
    const id = stringOf(record.id);
    if (!id) continue;
    names.set(id, String(record.name ?? id));
    noteReplicant(record, id);
    push(id, "before_books", null, null, [text("Known before the books")]);
  }

  for (const chapter of preparedNarrativeChapters(corpus)) {
    const sourceChapter = String(chapter.chapter);
    if (compareNarrativeChapters(sourceChapter, readThrough) > 0) break;
    const date = String(chapter.date);
    chapterDates.set(sourceChapter, date);

    for (const introduced of recordsOf(chapter.introducing)) {
      const id = String(introduced.id);
      const type = typeOf(id);
      names.set(id, String(introduced.name ?? id));
      if (type === "location") {
        if (stringOf(introduced.kind))
          locationKinds.set(id, String(introduced.kind));
        const parent = stringOf(introduced.parent_location_id);
        if (parent) locationParents.set(id, parent);
      }
      if (type === "event") {
        events.set(id, {
          record: { ...introduced },
          introDate: date,
          occurrenceChapter: sourceChapter,
          placeChapter: sourceChapter,
          participantChapters: new Map(
            stringsOf(introduced.participant_ids).map((participant) => [
              participant,
              sourceChapter,
            ]),
          ),
        });
        continue;
      }
      const firstMentioned = stringOf(introduced.first_mentioned);
      const firstDate = firstMentioned
        ? chapterDates.get(firstMentioned)
        : null;
      if (firstMentioned && firstDate) {
        push(id, "first_mentioned", firstMentioned, firstDate, [
          text("First mentioned"),
        ]);
      }
      push(
        id,
        "introduced",
        sourceChapter,
        date,
        [text(type === "technology" ? "Inception" : "Introduced")],
        {
          detail:
            type === "technology"
              ? null
              : (stringOf(introduced.current_state) ??
                stringOf(introduced.state)),
          placeable: type === "character",
        },
      );
      if (type === "character") {
        noteReplicant(introduced, id);
        const birthDate = stringOf(introduced.birth_date) ?? date;
        applyLineage(
          id,
          introduced,
          "parent_id",
          lineageParent,
          birthDate,
          sourceChapter,
        );
        // ADR-0042: the second biological parent gets the same entries.
        applyLineage(
          id,
          introduced,
          "other_parent_id",
          lineageOtherParent,
          birthDate,
          sourceChapter,
        );
        lifeStatus(id, introduced.status_events, sourceChapter);
      }
      if (type === "location") settlement(id, introduced, date, sourceChapter);
    }

    for (const update of recordsOf(chapter.updates)) {
      const id = String(update.entity_id);
      const type = typeOf(id);
      const updateDate = stringOf(update.effective_date) ?? date;
      const name = stringOf(update.name);
      if (name) names.set(id, name);
      if (type === "event") {
        // An event update is credited to the chapter that reveals it.
        const event = events.get(id);
        if (event) {
          if (
            Object.hasOwn(update, "date") ||
            Object.hasOwn(update, "location_id")
          ) {
            event.placeChapter = sourceChapter;
            event.occurrenceChapter = sourceChapter;
          }
          if (Object.hasOwn(update, "participant_ids")) {
            event.occurrenceChapter = sourceChapter;
            const listed = new Map<string, string>();
            for (const participant of stringsOf(update.participant_ids))
              listed.set(
                participant,
                event.participantChapters.get(participant) ?? sourceChapter,
              );
            event.participantChapters = listed;
          }
          event.record = { ...event.record, ...update };
        }
        continue;
      }
      if (type === "technology") {
        // D1: technology shows only inception and milestone updates.
        const milestone = stringOf(update.milestone);
        if (milestone)
          push(
            id,
            "milestone",
            sourceChapter,
            updateDate,
            [text("Major update")],
            { detail: milestone },
          );
        continue;
      }
      if (type === "location") {
        if (stringOf(update.kind)) locationKinds.set(id, String(update.kind));
        if (Object.hasOwn(update, "parent_location_id")) {
          const parent = stringOf(update.parent_location_id);
          if (parent) locationParents.set(id, parent);
          else locationParents.delete(id);
        }
      }
      const placeable = type === "character" && updateDate === date;
      const state = stringOf(update.current_state) ?? stringOf(update.state);
      if (state)
        push(id, "state", sourceChapter, updateDate, [text("State")], {
          detail: state,
          placeable,
        });
      if (name)
        push(
          id,
          "renamed",
          sourceChapter,
          updateDate,
          [text(`Renamed to ${name}`)],
          { placeable },
        );
      const aliases = stringsOf(update.aliases);
      if (aliases.length > 0)
        push(
          id,
          "aliases",
          sourceChapter,
          updateDate,
          [text(`Also known as ${aliases.join(", ")}`)],
          { placeable },
        );
      if (type === "character") {
        noteReplicant(update, id);
        applyLineage(
          id,
          update,
          "parent_id",
          lineageParent,
          updateDate,
          sourceChapter,
        );
        applyLineage(
          id,
          update,
          "other_parent_id",
          lineageOtherParent,
          updateDate,
          sourceChapter,
        );
        lifeStatus(id, update.status_events, sourceChapter);
      }
      if (type === "location")
        settlement(id, update, updateDate, sourceChapter);
    }

    const chapterLocation = stringOf(chapter.location_id);
    const visitors = new Map<string, string[]>();
    if (chapterLocation) visitors.set(chapterLocation, []);
    for (const [index, appearance] of recordsOf(
      chapter.appearances,
    ).entries()) {
      const characterId = stringOf(appearance.character_id);
      const locationId = stringOf(appearance.location_id) ?? chapterLocation;
      if (!characterId || !locationId) continue;
      const list = stops.get(characterId) ?? [];
      list.push({ locationId, sourceChapter, date, index });
      stops.set(characterId, list);
      const key = `${characterId}\u0000${sourceChapter}`;
      if (!places.has(key)) places.set(key, locationId);
      const here = visitors.get(locationId) ?? [];
      if (!here.includes(characterId)) here.push(characterId);
      visitors.set(locationId, here);
    }
    for (const [locationId, characterIds] of visitors)
      visits.push({ sourceChapter, date, locationId, characterIds });

    for (const target of stringsOf(chapter.mentions)) {
      // D1: no mention entries for technology. D6: one entry per mention.
      if (typeOf(target) === "technology") continue;
      push(target, "mentioned", sourceChapter, date, [text("Mentioned")]);
    }
  }

  const systemOf = (locationId: string): string | null => {
    const seen = new Set<string>();
    let current: string | undefined = locationId;
    while (current && !seen.has(current)) {
      seen.add(current);
      if (locationKinds.get(current) === "star_system") return current;
      current = locationParents.get(current);
    }
    return null;
  };

  const laterChapter = (left: string, right: string) =>
    compareNarrativeChapters(left, right) >= 0 ? left : right;
  for (const [eventId, event] of events) {
    const eventDate = stringOf(event.record.date);
    const date = eventDate ?? event.introDate;
    const datedByChapter = eventDate === null;
    const locationId = stringOf(event.record.location_id);
    const participants = stringsOf(event.record.participant_ids);
    const at = locationId ? [text(" at "), entity(locationId)] : [];
    push(
      eventId,
      "occurrence",
      event.occurrenceChapter,
      date,
      [
        text("Takes place"),
        ...at,
        ...(participants.length > 0
          ? [text(" with "), ...joined(participants)]
          : []),
      ],
      { datedByChapter },
    );
    for (const participant of participants)
      push(
        participant,
        "event",
        laterChapter(
          event.participantChapters.get(participant) ?? event.occurrenceChapter,
          event.placeChapter,
        ),
        date,
        [text("Takes part in "), entity(eventId), ...at],
        { datedByChapter },
      );
    if (!locationId) continue;
    push(
      locationId,
      "event",
      event.placeChapter,
      date,
      [text("Event: "), entity(eventId)],
      { datedByChapter },
    );
    // D7: a star system also lists events at its planets, moons and places.
    const system = systemOf(locationId);
    if (system && system !== locationId)
      push(
        system,
        "event",
        event.placeChapter,
        date,
        [text("Event: "), entity(eventId), text(" on "), entity(locationId)],
        { datedByChapter },
      );
  }

  // D7: a star system lists no routine visits, only arrivals and departures.
  // A star is system-level too (stops "at Sol" name the star), so it lists
  // none either; planets, moons and smaller locations keep their visitors.
  for (const visit of visits) {
    const kind = locationKinds.get(visit.locationId);
    if (kind === "star_system" || kind === "star") continue;
    push(
      visit.locationId,
      "visitors",
      visit.sourceChapter,
      visit.date,
      visit.characterIds.length > 0
        ? [text("Visited by "), ...joined(visit.characterIds)]
        : [text("Setting of a chapter")],
    );
  }

  // D7: notable arrivals and departures are adjacent appearance stops in
  // different star systems that are definitely ordered in story time, the
  // rule `characterTravelLegs` applies, without collapsing repeated pairs.
  for (const [characterId, list] of stops) {
    const ordered = [...list].sort(
      (left, right) =>
        (compareNarrativeMoments(
          { date: left.date, sourceChapter: left.sourceChapter },
          { date: right.date, sourceChapter: right.sourceChapter },
        ) ??
          0) ||
        compareNarrativeChapters(left.sourceChapter, right.sourceChapter) ||
        left.index - right.index,
    );
    for (let index = 1; index < ordered.length; index += 1) {
      const from = ordered[index - 1]!;
      const to = ordered[index]!;
      const fromSystem = systemOf(from.locationId);
      const toSystem = systemOf(to.locationId);
      const ordering = compareNarrativeMoments(
        { date: from.date, sourceChapter: from.sourceChapter },
        { date: to.date, sourceChapter: to.sourceChapter },
      );
      if (
        !fromSystem ||
        !toSystem ||
        fromSystem === toSystem ||
        ordering === null ||
        ordering >= 0
      )
        continue;
      // ADR-0038: both entries name the leg's journey (its arrival stop).
      const journeyId = travelLegId(characterId, {
        source_chapter: to.sourceChapter,
        appearance_index: to.index,
      });
      push(
        toSystem,
        "arrival",
        to.sourceChapter,
        to.date,
        [entity(characterId), text(" arrives from "), entity(fromSystem)],
        { journeyId },
      );
      push(
        fromSystem,
        "departure",
        to.sourceChapter,
        to.date,
        [entity(characterId), text(" leaves for "), entity(toSystem)],
        { journeyId },
      );
    }
  }

  // D3: plain appearances are not entries; other entries in that chapter say
  // where the character appears.
  for (const [entityId, list] of drafts) {
    if (typeOf(entityId) !== "character") continue;
    for (const draft of list) {
      if (!draft.placeable || !draft.sourceChapter) continue;
      const place = places.get(`${entityId}\u0000${draft.sourceChapter}`);
      if (place) draft.segments.push(text(" at "), entity(place));
    }
  }

  for (const list of drafts.values())
    for (const draft of list)
      for (const segment of draft.segments)
        if (segment.entityId)
          segment.name = names.get(segment.entityId) ?? segment.entityId;

  return { drafts, ordered: new Map() };
}

function freeze(draft: DraftEntry): ChronicleEntry {
  return {
    kind: draft.kind,
    entityId: draft.entityId,
    sourceChapter: draft.sourceChapter,
    date: draft.date,
    datedByChapter: draft.datedByChapter,
    segments: draft.segments.map((segment) =>
      segment.entityId
        ? { entityId: segment.entityId, name: segment.name ?? "" }
        : { text: segment.text ?? "" },
    ),
    detail: draft.detail,
    ...(draft.journeyId ? { journeyId: draft.journeyId } : {}),
  };
}

/**
 * Story-date order with the narrative-activity tie-breaks (design §5):
 * `orderNarrativeActivity` keeps every definite moment relation and breaks
 * ties by chapter, date, then a key that encodes the entry kind order and
 * collection order.
 */
function orderDrafts(list: readonly DraftEntry[]): ChronicleEntry[] {
  const zeroState = list.filter((draft) => draft.date === null);
  const dated = list.filter((draft) => draft.date !== null);
  const byRecord = new Map<NarrativeActivity, DraftEntry>();
  const records = dated.map((draft) => {
    const record: NarrativeActivity = {
      entity_id: `${String(kindOrder.indexOf(draft.kind)).padStart(2, "0")}:${String(draft.sequence).padStart(8, "0")}`,
      source_chapter: draft.sourceChapter!,
      effective_date: draft.date,
      reasons: [],
    };
    byRecord.set(record, draft);
    return record;
  });
  return [
    ...zeroState,
    ...orderNarrativeActivity(records).map((record) => byRecord.get(record)!),
  ].map(freeze);
}

const indexes = new WeakMap<
  PreparedNarrativeCorpus,
  { readThrough: string; index: ChronicleIndex }
>();

function indexFor(
  corpus: PreparedNarrativeCorpus,
  readThrough: string,
): ChronicleIndex {
  const cached = indexes.get(corpus);
  if (cached?.readThrough === readThrough) return cached.index;
  const index = buildIndex(corpus, readThrough);
  indexes.set(corpus, { readThrough, index });
  return index;
}

/**
 * Every Chronicle entry of `entityId` known at Read through `readThrough`,
 * oldest first. Memoized per corpus and Read through; one entity's order is
 * computed on first request.
 */
export function chronicleEntries(
  corpus: PreparedNarrativeCorpus,
  readThrough: string,
  entityId: string,
): readonly ChronicleEntry[] {
  const index = indexFor(corpus, readThrough);
  const cached = index.ordered.get(entityId);
  if (cached) return cached;
  const ordered = orderDrafts(index.drafts.get(entityId) ?? []);
  index.ordered.set(entityId, ordered);
  return ordered;
}

/**
 * D2: splits the entries at the soft ceiling of `world`. Entries after it are
 * still shown, below a divider. Null when nothing is read.
 */
export function chronicleView(
  corpus: PreparedNarrativeCorpus,
  world: NarrativeWorld,
  entityId: string,
): ChronicleView | null {
  const ceilings = narrativeWorldCeilings(world);
  if (!ceilings?.readThrough) return null;
  const entries = chronicleEntries(corpus, ceilings.readThrough, entityId);
  const softCeiling = ceilings.softCeiling;
  const isLater = (entry: ChronicleEntry) =>
    softCeiling !== null &&
    entry.date !== null &&
    !isKnownAtCeiling(entry.date, softCeiling);
  return {
    earlier: entries.filter((entry) => !isLater(entry)),
    later: entries.filter(isLater),
  };
}
