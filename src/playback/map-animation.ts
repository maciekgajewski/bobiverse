import { polylineLength, travelRouteGeometry } from "../domain/travel-path";
import type { AnimationPoint } from "../narrative/animation-points";
import type { PlaybackTravelLeg } from "../narrative/animation-points";
import type { PreparedPlaybackChain } from "../narrative/playback-engine";

/**
 * ADR-0045 task 7: pure map-animation model. It turns the filtered chain and
 * the Read-through travel legs into paths once, then samples ships, lanes and
 * effects at a chain position into reusable arrays, so frames allocate
 * nothing. The chain is already cut at Read through.
 */

export type Point3 = [number, number, number];

export interface RenderPositionLookup {
  (astronomySystemId: string): Point3 | undefined;
}

export interface ShipPath {
  readonly journey: string;
  /** Null for a fallback arrival with no departure: the ship appears there. */
  readonly departureIndex: number | null;
  readonly arrivalIndex: number;
  readonly points: readonly Point3[];
  readonly cumulative: readonly number[];
  readonly length: number;
}

export interface LanePath {
  readonly corridor: string;
  readonly openingIndex: number;
  readonly points: readonly Point3[];
}

export type EffectKind =
  "arrival" | "battle" | "destruction" | "star_destruction";

export interface MapEffect {
  readonly index: number;
  readonly kind: EffectKind;
  readonly position: Point3;
}

export interface MapAnimationModel {
  readonly ships: readonly ShipPath[];
  readonly lanes: readonly LanePath[];
  readonly effects: readonly MapEffect[];
}

export interface ShipSample {
  journey: string;
  x: number;
  y: number;
  z: number;
  /** Tangent along travel, unit length. */
  tx: number;
  ty: number;
  tz: number;
  progress: number;
  visible: boolean;
}

export interface LaneSample {
  corridor: string;
  /** 0 before the opening transition, 1 once drawn in. */
  drawn: number;
}

export interface EffectSample {
  kind: EffectKind;
  x: number;
  y: number;
  z: number;
  /** Progress of the effect, 0-1, during the transition that reaches it. */
  progress: number;
  visible: boolean;
}

export interface MapAnimationFrame {
  ships: ShipSample[];
  lanes: LaneSample[];
  effects: EffectSample[];
}

/** Minimum segments per lane so straight corridors draw in smoothly. */
export const LANE_MIN_SEGMENTS = 32;

/** Subdivides a polyline to at least `minSegments` equal-arc-length segments. */
export function subdividePolyline(
  points: readonly Point3[],
  minSegments = LANE_MIN_SEGMENTS,
): Point3[] {
  if (points.length < 2 || points.length - 1 >= minSegments)
    return points.map((pt) => [pt[0], pt[1], pt[2]]);
  const cumulative = cumulativeLengths(points);
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (total === 0) return points.map((pt) => [pt[0], pt[1], pt[2]]);
  const out: Point3[] = [];
  for (let i = 0; i <= minSegments; i += 1) {
    const target = (i / minSegments) * total;
    let seg = 1;
    while (seg < points.length - 1 && cumulative[seg]! < target) seg += 1;
    const a = points[seg - 1]!;
    const b = points[seg]!;
    const start = cumulative[seg - 1]!;
    const span = cumulative[seg]! - start;
    const f = span > 0 ? Math.min(1, Math.max(0, (target - start) / span)) : 0;
    out.push([
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f,
      a[2] + (b[2] - a[2]) * f,
    ]);
  }
  return out;
}

/** Number of lane vertices to draw for draw fraction `drawn` (0-1). */
export function laneDrawVertexCount(
  vertexCount: number,
  drawn: number,
): number {
  const clamped = Math.min(1, Math.max(0, drawn));
  if (clamped <= 0 || vertexCount < 2) return 0;
  const segments = vertexCount - 1;
  return Math.min(vertexCount, Math.max(2, Math.round(clamped * segments) + 1));
}

function cumulativeLengths(points: readonly Point3[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    out.push(out[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  return out;
}

export function buildMapAnimationModel(
  chain: PreparedPlaybackChain,
  legs: readonly PlaybackTravelLeg[],
  astronomyByLocation: ReadonlyMap<string, string>,
  positionOf: (id: string) => Point3 | undefined,
): MapAnimationModel {
  const legByJourney = new Map(legs.map((entry) => [entry.journey, entry.leg]));
  const indexById = new Map(chain.points.map((point, i) => [point.id, i]));
  const resolve = (id: string) => {
    const point = positionOf(id);
    return point ? { x: point[0], y: point[1], z: point[2] } : undefined;
  };
  const pathOf = (journey: string | undefined) => {
    const leg = journey === undefined ? undefined : legByJourney.get(journey);
    if (!leg) return null;
    const from = positionOf(leg.from_astronomy_system_id);
    const to = positionOf(leg.to_astronomy_system_id);
    if (!from || !to) return null;
    return travelRouteGeometry(
      { x: from[0], y: from[1], z: from[2] },
      { x: to[0], y: to[1], z: to[2] },
      leg.path,
      resolve,
    ).points;
  };
  const systemOf = (point: AnimationPoint): Point3 | null => {
    const location = point.locations[0];
    if (location === undefined) return null;
    const astronomy = astronomyByLocation.get(location);
    return astronomy === undefined ? null : (positionOf(astronomy) ?? null);
  };

  const ships: ShipPath[] = [];
  const lanes: LanePath[] = [];
  const effects: MapEffect[] = [];
  chain.points.forEach((point, index) => {
    if (point.kind === "arrival" && point.journey !== undefined) {
      const points = pathOf(point.journey);
      if (!points) return;
      const departureIndex =
        point.pair !== undefined ? indexById.get(point.pair) : undefined;
      const cumulative = cumulativeLengths(points);
      ships.push({
        journey: point.journey,
        departureIndex:
          departureIndex !== undefined && departureIndex < index
            ? departureIndex
            : null,
        arrivalIndex: index,
        points,
        cumulative,
        length: cumulative[cumulative.length - 1] ?? 0,
      });
      const end = points[points.length - 1]!;
      effects.push({ index, kind: "arrival", position: end });
    } else if (point.kind === "lane_opening" && point.corridor !== undefined) {
      const points = pathOf(point.journey);
      if (points)
        lanes.push({
          corridor: point.corridor,
          openingIndex: index,
          points: subdividePolyline(points),
        });
    } else if (
      point.kind === "battle" ||
      point.kind === "destruction" ||
      point.kind === "star_destruction"
    ) {
      const position = systemOf(point);
      if (position) effects.push({ index, kind: point.kind, position });
    }
  });
  return { ships, lanes, effects };
}

/**
 * Progress of an effect or lane draw at chain position `k`. Point effects
 * play during the transition that reaches their point (§2a): 0 before that
 * transition starts, 1 once the point is reached. The first point has no
 * incoming transition, so it is settled from the start.
 */
export function reachedProgress(k: number, index: number): number {
  if (index === 0) return 1;
  return Math.min(1, Math.max(0, k - (index - 1)));
}

/** Writes the point and tangent at arc-length fraction `t` into `out`. */
export function sampleShip(ship: ShipPath, t: number, out: ShipSample): void {
  const target = Math.min(1, Math.max(0, t)) * ship.length;
  const points = ship.points;
  let segment = 1;
  while (segment < points.length - 1 && ship.cumulative[segment]! < target)
    segment += 1;
  const a = points[Math.max(0, segment - 1)]!;
  const b = points[segment] ?? a;
  const start = ship.cumulative[Math.max(0, segment - 1)] ?? 0;
  const span = (ship.cumulative[segment] ?? start) - start;
  const f = span > 0 ? Math.min(1, Math.max(0, (target - start) / span)) : 0;
  out.x = a[0] + (b[0] - a[0]) * f;
  out.y = a[1] + (b[1] - a[1]) * f;
  out.z = a[2] + (b[2] - a[2]) * f;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  out.tx = dx / len;
  out.ty = dy / len;
  out.tz = dz / len;
}

export function createMapAnimationFrame(
  model: MapAnimationModel,
): MapAnimationFrame {
  return {
    ships: model.ships.map((ship) => ({
      journey: ship.journey,
      x: 0,
      y: 0,
      z: 0,
      tx: 0,
      ty: 1,
      tz: 0,
      progress: 0,
      visible: false,
    })),
    lanes: model.lanes.map((lane) => ({ corridor: lane.corridor, drawn: 0 })),
    effects: model.effects.map((effect) => ({
      kind: effect.kind,
      x: effect.position[0],
      y: effect.position[1],
      z: effect.position[2],
      progress: 0,
      visible: false,
    })),
  };
}

/**
 * Samples the model at chain position `k` into `frame`.
 *
 * A ship with a departure glides from progress 0 at its departure to 1 at its
 * arrival, measured along the chain, so it keeps moving across intermediate
 * points (§2a). It stays parked at its destination after arrival. A fallback
 * arrival shows the ship at its destination from the arrival on.
 */
export function sampleMapAnimation(
  model: MapAnimationModel,
  k: number,
  frame: MapAnimationFrame,
): MapAnimationFrame {
  model.ships.forEach((ship, i) => {
    const out = frame.ships[i]!;
    if (ship.departureIndex === null) {
      out.visible = k >= ship.arrivalIndex;
      out.progress = 1;
    } else {
      out.visible = k >= ship.departureIndex;
      const span = ship.arrivalIndex - ship.departureIndex;
      out.progress = Math.min(1, Math.max(0, (k - ship.departureIndex) / span));
    }
    sampleShip(ship, out.progress, out);
  });
  model.lanes.forEach((lane, i) => {
    frame.lanes[i]!.drawn = reachedProgress(k, lane.openingIndex);
  });
  model.effects.forEach((effect, i) => {
    const out = frame.effects[i]!;
    const progress = reachedProgress(k, effect.index);
    out.progress = progress;
    out.visible = k > effect.index - 1 || effect.index === 0;
  });
  return frame;
}

/** Points of a lane drawn up to fraction `drawn`, for tests and hooks. */
export function laneDrawnLength(lane: LanePath, drawn: number): number {
  return polylineLength(lane.points) * Math.min(1, Math.max(0, drawn));
}
