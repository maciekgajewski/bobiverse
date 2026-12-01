export const TRAVEL_ROUTE_PULSE_SPEED = 0.42;

export function travelRouteOpacity(age: number): number {
  return 0.28 + Math.max(0, Math.min(1, age)) * 0.56;
}

/**
 * LineMaterial evaluates distance from the departure endpoint plus dashOffset.
 * Decreasing the offset therefore advances the visible pulse toward arrival.
 */
export function advanceTravelPulseOffset(
  current: number,
  deltaSeconds: number,
  reducedMotion: boolean,
): number {
  return reducedMotion
    ? current
    : current - Math.max(0, deltaSeconds) * TRAVEL_ROUTE_PULSE_SPEED;
}

/** ADR-0038 decision 5: exploration corridors under a visible route. */
export const EXPLORATION_MUTED_EMPHASIS = 0.45;

/**
 * Age for the `index`-th of `count` exploration corridors in story order
 * (decision 4): the oldest is 0 and the newest 1, like a route's legs.
 */
export function explorationCorridorAge(index: number, count: number): number {
  return count <= 1 ? 1 : index / (count - 1);
}

/** The opacity scale every layer of a travel beam is multiplied by. */
export function travelBeamOpacity(
  age: number,
  emphasis: number,
  highlighted: boolean,
): number {
  return highlighted ? 1 : travelRouteOpacity(age) * emphasis;
}

/** Anything whose `dashOffset` the shared pulse clock drives. */
export interface PulseMaterial {
  dashOffset: number;
}

/**
 * One animation clock for every travel pulse on the map (ADR-0038): one
 * frame callback advances a single offset and writes it to every registered
 * dashed material, so dozens of exploration legs cost one uniform write each
 * and stay in phase. Reduced motion freezes it.
 */
export function createTravelPulseClock() {
  const materials = new Set<PulseMaterial>();
  let offset = 0;
  return {
    register(material: PulseMaterial): () => void {
      material.dashOffset = offset;
      materials.add(material);
      return () => {
        materials.delete(material);
      };
    },
    advance(deltaSeconds: number, reducedMotion: boolean): number {
      offset = advanceTravelPulseOffset(offset, deltaSeconds, reducedMotion);
      for (const material of materials) material.dashOffset = offset;
      return offset;
    },
    get size(): number {
      return materials.size;
    },
    get offset(): number {
      return offset;
    },
  };
}

export type TravelPulseClock = ReturnType<typeof createTravelPulseClock>;
