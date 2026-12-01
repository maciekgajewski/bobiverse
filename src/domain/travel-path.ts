import { CatmullRomCurve3, QuadraticBezierCurve3, Vector3 } from "three";
import type {
  CourseChangeTurn,
  TravelBow,
  TravelLegPath,
} from "../narrative/model";

/**
 * ADR-0037 schematic route geometry. Every point here is presentation only:
 * it is derived from catalogue positions and qualitative tokens, and is never
 * a location, a measurement, a camera target or a pick target.
 */

export interface RoutePoint {
  x: number;
  y: number;
  z: number;
}

/** Fraction of the chord length an arc's control point is offset by. */
export const ARC_BOW_FRACTION: Readonly<Record<TravelBow, number>> = {
  slight: 0.15,
  wide: 0.3,
};

/** Fraction of the old heading flown before a course change. */
export const COURSE_TURN_FRACTION: Readonly<Record<CourseChangeTurn, number>> =
  {
    early: 0.3,
    midway: 0.5,
    late: 0.7,
  };

/** Samples per curved leg (within ADR-0037's 32 to 64). */
export const ROUTE_CURVE_SAMPLES = 48;

/** Galactic north in render space, for arcs whose reference is collinear. */
const GALACTIC_NORTH = new Vector3(0, 1, 0);

export interface TravelRouteGeometry {
  /** The travelled path, departure to arrival. */
  points: [number, number, number][];
  /** A course change: the abandoned rest of the old heading, turn to old destination. */
  abandoned?: [number, number, number][];
  /** A course change: where the journey turned. */
  turnPoint?: [number, number, number];
}

const vector = (point: RoutePoint) => new Vector3(point.x, point.y, point.z);
const tuple = (point: Vector3): [number, number, number] => [
  point.x,
  point.y,
  point.z,
];

/** A unit vector perpendicular to `chord`, pointing toward `reference`. */
function bowNormal(start: Vector3, end: Vector3, reference: Vector3): Vector3 {
  const chord = end.clone().sub(start);
  const unit = chord.clone().normalize();
  const midpoint = start.clone().add(end).multiplyScalar(0.5);
  const toward = reference.clone().sub(midpoint);
  const normal = toward.sub(unit.clone().multiplyScalar(toward.dot(unit)));
  if (normal.length() > chord.length() * 1e-6) return normal.normalize();
  const north = GALACTIC_NORTH.clone().sub(
    unit.clone().multiplyScalar(GALACTIC_NORTH.dot(unit)),
  );
  if (north.length() > 1e-6) return north.normalize();
  return new Vector3(1, 0, 0);
}

function sample(curve: { getPoints(divisions: number): Vector3[] }) {
  return curve.getPoints(ROUTE_CURVE_SAMPLES).map(tuple);
}

/**
 * The schematic geometry for one leg. `positions` resolves the astronomy IDs a
 * path refers to; a missing reference straightens the leg.
 */
export function travelRouteGeometry(
  from: RoutePoint,
  to: RoutePoint,
  path: TravelLegPath | undefined,
  positions: (astronomySystemId: string) => RoutePoint | undefined,
): TravelRouteGeometry {
  const start = vector(from);
  const end = vector(to);
  const straight = { points: [tuple(start), tuple(end)] };
  const chordLength = end.distanceTo(start);
  if (!path || chordLength === 0) return straight;
  if (path.kind === "arc") {
    const reference = positions(path.reference_astronomy_system_id);
    if (!reference) return straight;
    const normal = bowNormal(start, end, vector(reference));
    if (path.side === "away") normal.negate();
    const control = start
      .clone()
      .add(end)
      .multiplyScalar(0.5)
      .add(normal.multiplyScalar(ARC_BOW_FRACTION[path.bow] * chordLength));
    return { points: sample(new QuadraticBezierCurve3(start, control, end)) };
  }
  if (path.kind === "via") {
    const via = path.via_astronomy_system_ids.map(positions);
    if (via.some((point) => !point)) return straight;
    const curve = new CatmullRomCurve3(
      [start, ...via.map((point) => vector(point!)), end],
      false,
      "centripetal",
    );
    return { points: sample(curve) };
  }
  const abandonedTarget = positions(path.abandoned_astronomy_system_id);
  if (!abandonedTarget) return straight;
  const oldEnd = vector(abandonedTarget);
  const heading = oldEnd.clone().sub(start);
  if (heading.length() === 0) return straight;
  const turn = start
    .clone()
    .add(heading.clone().multiplyScalar(COURSE_TURN_FRACTION[path.turn]));
  const toNew = end.distanceTo(turn);
  // The new course leaves the turn along the old heading, then bends to C.
  const control = turn.clone().add(
    heading
      .clone()
      .normalize()
      .multiplyScalar(toNew * 0.4),
  );
  const bend = new QuadraticBezierCurve3(turn, control, end).getPoints(
    ROUTE_CURVE_SAMPLES,
  );
  return {
    points: [tuple(start), ...bend.map(tuple)],
    abandoned: [tuple(turn), tuple(oldEnd)],
    turnPoint: tuple(turn),
  };
}

/** Total polyline length. */
export function polylineLength(points: readonly [number, number, number][]) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1)
    length += vector3(points[index - 1]!).distanceTo(vector3(points[index]!));
  return length;
}

const vector3 = (point: readonly [number, number, number]) =>
  new Vector3(point[0], point[1], point[2]);

/**
 * The point and unit tangent at `fraction` of a polyline's arc length, for
 * chevrons and the in-transit arrowhead.
 */
export function polylinePointAt(
  points: readonly [number, number, number][],
  fraction: number,
): { position: Vector3; tangent: Vector3 } {
  const total = polylineLength(points);
  let remaining = Math.max(0, Math.min(1, fraction)) * total;
  for (let index = 1; index < points.length; index += 1) {
    const a = vector3(points[index - 1]!);
    const b = vector3(points[index]!);
    const segment = a.distanceTo(b);
    if (segment === 0) continue;
    if (remaining <= segment || index === points.length - 1) {
      const t = Math.min(1, remaining / segment);
      return {
        position: a.clone().lerp(b, t),
        tangent: b.clone().sub(a).normalize(),
      };
    }
    remaining -= segment;
  }
  const only = vector3(points[0] ?? [0, 0, 0]);
  return { position: only, tangent: new Vector3(0, 1, 0) };
}
