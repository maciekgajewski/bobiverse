import {
  characterTravelLegCandidates,
  travelLegCorridorKey,
  travelPresentationOrdering,
  type CharacterTravelHistories,
  type CharacterTravelLeg,
  type CharacterTravelStop,
  type NarrativeEntity,
  type NarrativeWorld,
} from "./model";

/** The original every Bob is a replicant of (ADR-0035). */
export const BOB_ORIGINAL_ID = "character:robert-johansson";

/** A Bob: Robert Johansson himself, or a character projected as his replicant. */
export function isBobCharacter(entity: NarrativeEntity): boolean {
  return (
    entity.entity_type === "character" &&
    (entity.id === BOB_ORIGINAL_ID || entity.replicant_of === BOB_ORIGINAL_ID)
  );
}

/** One muted corridor of the Bob exploration layer (PDM-33). */
export interface ExplorationCorridor {
  /** The representative leg: its endpoints, path and arrival drive the drawing. */
  leg: CharacterTravelLeg;
  /** Every Bob whose included leg shares this corridor, in first-seen order. */
  character_ids: string[];
  /** Included as a first arrival into its destination system. */
  first_arrival: boolean;
  /** Included as a hand-picked notable journey (`notable_journey`). */
  notable: boolean;
}

const sameMoment = (left: CharacterTravelStop, right: CharacterTravelStop) =>
  left.effective_date === right.effective_date &&
  left.source_chapter === right.source_chapter;

/**
 * PDM-33 "Bob travels" layer: the Bob exploration tree. For every star system
 * a Bob reached under both ceilings, the leg by which a Bob first got there,
 * plus every leg the data marks as a notable journey. A system whose first
 * Bob presence is not an arrival leg (where Bob started, or reached across an
 * unmapped gap) gets none: later trips back there are not exploration.
 *
 * It consumes only the reader projection (`projectCharacterTravelHistories`
 * already applies Read through and Viewed at), and only characters in the
 * projected world, so it can never show more than the per-character routes.
 * In-transit legs are left out. Corridors dedupe like `characterTravelLegs`:
 * straight legs by unordered endpoint pair, non-direct legs by their path.
 */
export function bobExplorationCorridors(
  world: NarrativeWorld,
  histories: CharacterTravelHistories,
): ExplorationCorridor[] {
  const bobIds = world.entities.filter(isBobCharacter).map((bob) => bob.id);
  const stops: { characterId: string; stop: CharacterTravelStop }[] = [];
  const legsByArrival = new Map<
    CharacterTravelStop,
    { characterId: string; leg: CharacterTravelLeg }
  >();
  for (const characterId of bobIds) {
    const history = histories.get(characterId) ?? [];
    for (const stop of history) stops.push({ characterId, stop });
    for (const leg of characterTravelLegCandidates(history)) {
      if (!leg.in_transit) legsByArrival.set(leg.arrival, { characterId, leg });
    }
  }
  stops.sort((left, right) =>
    travelPresentationOrdering(left.stop, right.stop),
  );

  const included: {
    characterId: string;
    leg: CharacterTravelLeg;
    firstArrival: boolean;
    notable: boolean;
  }[] = [];
  const firstPresence = new Map<string, CharacterTravelStop>();
  for (const { stop } of stops) {
    const system = stop.astronomy_system_id;
    if (system && !firstPresence.has(system)) firstPresence.set(system, stop);
  }
  for (const { stop } of stops) {
    const system = stop.astronomy_system_id;
    const first = system ? firstPresence.get(system) : undefined;
    const entry = legsByArrival.get(stop);
    if (!entry) continue;
    const firstArrival = Boolean(first && sameMoment(first, stop));
    const notable = stop.notable_journey === true;
    if (firstArrival || notable)
      included.push({ ...entry, firstArrival, notable });
  }

  const corridors = new Map<string, ExplorationCorridor>();
  for (const { characterId, leg, firstArrival, notable } of included) {
    const key = travelLegCorridorKey(leg);
    const existing = corridors.get(key);
    if (!existing) {
      corridors.set(key, {
        leg,
        character_ids: [characterId],
        first_arrival: firstArrival,
        notable,
      });
      continue;
    }
    if (!existing.character_ids.includes(characterId))
      existing.character_ids.push(characterId);
    if (firstArrival) existing.first_arrival = true;
    if (notable) existing.notable = true;
  }
  return [...corridors.values()];
}
