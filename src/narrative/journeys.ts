import { travelLegId } from "./journey-id";
import { bobExplorationLegs } from "./map-layers";
import {
  characterTravelLegCandidates,
  characterTravelLegs,
  travelLegCorridorKey,
  travelPresentationOrdering,
  type CharacterTravelHistories,
  type CharacterTravelLeg,
  type CharacterTravelStop,
  type NarrativeWorld,
  type PreparedNarrativeCorpus,
  projectCharacterTravelHistories,
} from "./model";

/** Travellers who made one traversal of a route together (same moment). */
export interface JourneyGroup {
  /** The first traveller's journey ID; opening it opens this group. */
  id: string;
  characterIds: string[];
  leg: CharacterTravelLeg;
}

/**
 * ADR-0038 derived journey: one leg resolved against the reader projection.
 * Everything here comes from `projectCharacterTravelHistories`, which already
 * applies Read through and Viewed at, so a journey never holds more than the
 * map and the Travel history show.
 */
export interface Journey {
  id: string;
  characterId: string;
  leg: CharacterTravelLeg;
  /**
   * The last stop in the origin system before the arrival: the data dates
   * the previous appearance, not the departure itself. Null when the origin
   * has no stop (for example a transit journey's origin).
   */
  departure: CharacterTravelStop | null;
  /** The anchor first, then everyone arriving with them on the same path. */
  travellers: string[];
  /** A Bob leg the exploration layer draws as a first arrival. */
  firstBobArrival: boolean;
  /** A Bob leg the exploration layer draws as a notable journey. */
  notable: boolean;
  /** Other traversals of the same corridor, oldest first. */
  others: JourneyGroup[];
}

interface IndexedLeg {
  id: string;
  characterId: string;
  leg: CharacterTravelLeg;
  stops: readonly CharacterTravelStop[];
  corridor: string;
  moment: string;
}

export interface JourneyIndex {
  resolve(id: string): Journey | null;
  has(id: string): boolean;
}

const indexes = new WeakMap<CharacterTravelHistories, JourneyIndex>();
const historiesByWorld = new WeakMap<
  NarrativeWorld,
  CharacterTravelHistories
>();

/**
 * `projectCharacterTravelHistories` once per projected world, so the map, the
 * journey card and the eligibility check of every history entry share one
 * projection (and one `journeyIndex`).
 */
export function travelHistoriesFor(
  corpus: PreparedNarrativeCorpus,
  world: NarrativeWorld,
): CharacterTravelHistories {
  const cached = historiesByWorld.get(world);
  if (cached) return cached;
  const histories = projectCharacterTravelHistories(corpus, world);
  historiesByWorld.set(world, histories);
  return histories;
}

function momentKey(leg: CharacterTravelLeg): string {
  return [
    leg.arrival.source_chapter,
    leg.arrival.effective_date,
    leg.in_transit ? "in-transit" : "",
  ].join("\u0000");
}

function departureStop(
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

/**
 * Every journey of one reader projection, indexed once per histories object
 * (the app builds histories once per projection). Uses the uncollapsed leg
 * candidates, so an older traversal opened from a Travel history row resolves
 * even though the map draws only the newest one per corridor.
 */
export function journeyIndex(
  world: NarrativeWorld,
  histories: CharacterTravelHistories,
): JourneyIndex {
  const cached = indexes.get(histories);
  if (cached) return cached;
  const byId = new Map<string, IndexedLeg>();
  const byCorridor = new Map<string, IndexedLeg[]>();
  for (const [characterId, stops] of histories) {
    for (const leg of characterTravelLegCandidates(stops)) {
      const entry: IndexedLeg = {
        id: travelLegId(characterId, leg.arrival),
        characterId,
        leg,
        stops,
        corridor: travelLegCorridorKey(leg),
        moment: momentKey(leg),
      };
      byId.set(entry.id, entry);
      const list = byCorridor.get(entry.corridor) ?? [];
      list.push(entry);
      byCorridor.set(entry.corridor, list);
    }
  }
  let flags: Map<CharacterTravelStop, { first: boolean; notable: boolean }>;
  const explorationFlags = () =>
    (flags ??= new Map(
      bobExplorationLegs(world, histories).map((entry) => [
        entry.leg.arrival,
        { first: entry.firstArrival, notable: entry.notable },
      ]),
    ));
  const index: JourneyIndex = {
    has: (id) => byId.has(id),
    resolve(id) {
      const anchor = byId.get(id);
      if (!anchor) return null;
      const corridor = byCorridor.get(anchor.corridor) ?? [];
      const together = corridor.filter(
        (entry) => entry.moment === anchor.moment,
      );
      const travellers = [
        anchor.characterId,
        ...together
          .map((entry) => entry.characterId)
          .filter((characterId) => characterId !== anchor.characterId),
      ].filter((characterId, at, all) => all.indexOf(characterId) === at);
      const groups = new Map<string, JourneyGroup>();
      for (const entry of corridor) {
        if (entry.moment === anchor.moment) continue;
        const group = groups.get(entry.moment);
        if (!group)
          groups.set(entry.moment, {
            id: entry.id,
            characterIds: [entry.characterId],
            leg: entry.leg,
          });
        else if (!group.characterIds.includes(entry.characterId))
          group.characterIds.push(entry.characterId);
      }
      const marks = together.map((entry) =>
        explorationFlags().get(entry.leg.arrival),
      );
      return {
        id: anchor.id,
        characterId: anchor.characterId,
        leg: anchor.leg,
        departure: departureStop(anchor.stops, anchor.leg),
        travellers,
        firstBobArrival: marks.some((mark) => mark?.first === true),
        notable: marks.some((mark) => mark?.notable === true),
        others: [...groups.values()].sort((left, right) =>
          travelPresentationOrdering(left.leg.arrival, right.leg.arrival),
        ),
      };
    },
  };
  indexes.set(histories, index);
  return index;
}

/**
 * The route drawn while a journey card is open (ADR-0038 decision 6): the
 * anchor traveller's legs as context, with the journey's own traversal in
 * place of the newer one its corridor would otherwise collapse to.
 */
export function journeyContextLegs(
  stops: readonly CharacterTravelStop[],
  journey: Pick<Journey, "leg">,
): CharacterTravelLeg[] {
  const legs = characterTravelLegs(stops);
  if (legs.some((leg) => leg.arrival === journey.leg.arrival)) return legs;
  const key = travelLegCorridorKey(journey.leg);
  const replaced = legs.map((leg) =>
    travelLegCorridorKey(leg) === key ? journey.leg : leg,
  );
  return replaced.includes(journey.leg) ? replaced : [...replaced, journey.leg];
}
