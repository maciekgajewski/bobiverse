import type { AnimationPoint } from "./animation-points";

/**
 * Chain playback engine (ADR-0045 task 3).
 *
 * Pure, UI-free model over the task 2 animation-point chain. The chain comes
 * from `AnimationChainStore.demand` and is already cut at Read through, so
 * this module adds no second ceiling filter. The engine returns chain
 * positions, per-leg glide progress (0-1) and the points reached at the
 * playhead; drawing paths belongs to task 7.
 */

/** Playback time of one transition between neighbouring points at 1x. */
export const TRANSITION_MS_AT_1X = 1200;

export const playbackSpeeds = [1, 2, 4] as const;
export type PlaybackSpeed = (typeof playbackSpeeds)[number];

export type PlaybackStatus = "idle" | "playing" | "paused" | "ended";

/** Story order key of a date point: a year-only point sorts as `YYYY-00`. */
export function datePointOrderKey(key: string): string {
  return key.length === 4 ? `${key}-00` : key;
}

function compareDatePoints(left: string, right: string): number {
  const a = datePointOrderKey(left);
  const b = datePointOrderKey(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface LegGlide {
  readonly journey: string;
  readonly departureIndex: number;
  readonly arrivalIndex: number;
  /** Progress along the chain, 0 at departure, 1 at arrival. */
  progress: number;
  phase: "before" | "in-transit" | "arrived";
}

export interface PreparedPlaybackChain {
  readonly points: readonly AnimationPoint[];
  /** Date-point keys at this Read through, in story order. */
  readonly datePoints: readonly string[];
  /** Order key of each animation point's linked date point. */
  readonly pointOrder: readonly string[];
  /** Legs with both a departure and an arrival; progress is updated in place. */
  readonly legs: readonly LegGlide[];
}

/**
 * Precomputes the index maps once per chain (once per Read through), so
 * playback frames and As of changes never rebuild or rescan the chain.
 */
export function preparePlaybackChain(
  points: readonly AnimationPoint[],
  datePoints: readonly string[],
): PreparedPlaybackChain {
  const indexById = new Map(points.map((point, index) => [point.id, index]));
  const legs: LegGlide[] = [];
  points.forEach((point, index) => {
    if (point.kind !== "departure" || point.journey === undefined) return;
    const arrivalIndex =
      point.pair !== undefined ? indexById.get(point.pair) : undefined;
    if (arrivalIndex === undefined || arrivalIndex <= index) return;
    legs.push({
      journey: point.journey,
      departureIndex: index,
      arrivalIndex,
      progress: 0,
      phase: "before",
    });
  });
  return {
    points,
    datePoints: [...datePoints],
    pointOrder: points.map((point) => datePointOrderKey(point.date_point)),
    legs,
  };
}

/**
 * IN at a date point: the first animation point linked to that date point or
 * a later one (§2b). Null when no animation point is at or after it.
 */
export function inIndexForDatePoint(
  chain: PreparedPlaybackChain,
  datePoint: string,
): number | null {
  const target = datePointOrderKey(datePoint);
  let low = 0;
  let high = chain.pointOrder.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (chain.pointOrder[mid]! < target) low = mid + 1;
    else high = mid;
  }
  return low < chain.pointOrder.length ? low : null;
}

/**
 * OUT at a date point: the last animation point linked to that date point or
 * an earlier one (§2b). Null when no animation point is at or before it.
 */
export function outIndexForDatePoint(
  chain: PreparedPlaybackChain,
  datePoint: string,
): number | null {
  const target = datePointOrderKey(datePoint);
  let low = 0;
  let high = chain.pointOrder.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (chain.pointOrder[mid]! <= target) low = mid + 1;
    else high = mid;
  }
  return low > 0 ? low - 1 : null;
}

/** Range ends as date points (handles snap to date points). */
export interface DateRange {
  readonly inDatePoint: string | null;
  readonly outDatePoint: string | null;
}

export const emptyRange: DateRange = { inDatePoint: null, outDatePoint: null };

export interface ResolvedPlayback {
  /** False only for Play from here at Read through (rule 5). */
  readonly enabled: boolean;
  /** The range after the action, as date points, for Replay (rule 7). */
  readonly range: DateRange;
  readonly swapped: boolean;
  /** Chain positions to play, inclusive. Null when nothing can play. */
  readonly startIndex: number | null;
  readonly endIndex: number | null;
  /** True when the mapped IN lies after the mapped OUT (no point inside). */
  readonly empty: boolean;
}

export interface RangeContext {
  readonly chain: PreparedPlaybackChain;
  /** The current As-of date point. */
  readonly asOfDatePoint: string;
  /** The last date point at Read through. */
  readonly readThroughDatePoint: string;
  readonly range: DateRange;
}

function resolve(
  chain: PreparedPlaybackChain,
  range: DateRange,
  swapped: boolean,
  enabled = true,
): ResolvedPlayback {
  const first = chain.datePoints[0] ?? null;
  const inDate = range.inDatePoint ?? first;
  const outDate = range.outDatePoint;
  if (
    !enabled ||
    inDate === null ||
    outDate === null ||
    chain.points.length === 0
  )
    return {
      enabled,
      range,
      swapped,
      startIndex: null,
      endIndex: null,
      empty: true,
    };
  // No point at or after IN: start at the last point. No point at or before
  // OUT: end at the first point.
  const startIndex =
    inIndexForDatePoint(chain, inDate) ?? chain.points.length - 1;
  const endIndex = outIndexForDatePoint(chain, outDate) ?? 0;
  return {
    enabled,
    range,
    swapped,
    startIndex,
    endIndex,
    empty: startIndex > endIndex,
  };
}

function ordered(
  a: string,
  b: string,
): { inDatePoint: string; outDatePoint: string; swapped: boolean } {
  return compareDatePoints(a, b) > 0
    ? { inDatePoint: b, outDatePoint: a, swapped: true }
    : { inDatePoint: a, outDatePoint: b, swapped: false };
}

/**
 * Play with the transport (rule 18). With a range, plays the range. With no
 * range, plays from the current As of to Read through; if As of is at Read
 * through, replays from the first known date.
 */
export function resolveTransportPlay(context: RangeContext): ResolvedPlayback {
  const { chain, range } = context;
  if (range.inDatePoint !== null || range.outDatePoint !== null) {
    const inDate = range.inDatePoint ?? chain.datePoints[0] ?? null;
    const outDate = range.outDatePoint ?? context.readThroughDatePoint;
    if (inDate === null) return resolve(chain, range, false);
    const ends = ordered(inDate, outDate);
    return resolve(
      chain,
      { inDatePoint: ends.inDatePoint, outDatePoint: ends.outDatePoint },
      ends.swapped,
    );
  }
  const atReadThrough =
    compareDatePoints(context.asOfDatePoint, context.readThroughDatePoint) >= 0;
  const inDate = atReadThrough
    ? (chain.datePoints[0] ?? context.asOfDatePoint)
    : context.asOfDatePoint;
  return resolve(
    chain,
    { inDatePoint: inDate, outDatePoint: context.readThroughDatePoint },
    false,
  );
}

/** Play from here (rules 5, 7, 8): from this point to OUT, else Read through. */
export function resolvePlayFromHere(
  context: RangeContext,
  datePoint: string,
): ResolvedPlayback {
  if (compareDatePoints(datePoint, context.readThroughDatePoint) >= 0)
    return resolve(context.chain, context.range, false, false);
  const outDate = context.range.outDatePoint ?? context.readThroughDatePoint;
  const ends = ordered(datePoint, outDate);
  return resolve(
    context.chain,
    { inDatePoint: ends.inDatePoint, outDatePoint: ends.outDatePoint },
    ends.swapped,
  );
}

/**
 * Play to here (rules 6, 7, 8): to this point from IN, else from the current
 * As of. If As of is at or after this point, plays from the first known date.
 */
export function resolvePlayToHere(
  context: RangeContext,
  datePoint: string,
): ResolvedPlayback {
  const { chain } = context;
  let inDate: string;
  if (context.range.inDatePoint !== null) {
    inDate = context.range.inDatePoint;
  } else if (compareDatePoints(context.asOfDatePoint, datePoint) >= 0) {
    inDate = chain.datePoints[0] ?? context.asOfDatePoint;
  } else {
    inDate = context.asOfDatePoint;
  }
  const ends = ordered(inDate, datePoint);
  return resolve(
    chain,
    { inDatePoint: ends.inDatePoint, outDatePoint: ends.outDatePoint },
    ends.swapped,
  );
}

export interface PlayheadView {
  readonly status: PlaybackStatus;
  readonly speed: PlaybackSpeed;
  /** Chain position k, fractional during a transition. */
  readonly position: number;
  /** Index of the animation point last reached. */
  readonly index: number;
  readonly startIndex: number | null;
  readonly endIndex: number | null;
  /** Date point linked to the current animation point. */
  readonly datePoint: string | null;
  /**
   * The current animation point's own story date and precision. Pre-story
   * departures show this; the linked date point is used only for As of.
   */
  readonly storyDate: string | null;
  readonly storyDatePrecision: "day" | "month" | "year" | null;
  /** Next animation point's date point while a transition is under way. */
  readonly nextDatePoint: string | null;
  /** Fraction of the transition towards the next point, 0-1. */
  readonly transitionFraction: number;
  /** As of follows the playhead; at the end it is the OUT date point. */
  readonly asOfDatePoint: string | null;
  /** Number of chain points reached at or before the playhead. */
  readonly reachedCount: number;
  readonly legs: readonly LegGlide[];
}

/**
 * Playback state over one prepared chain. The caller drives time with
 * `advance(elapsedMs)`; the engine owns no timers.
 */
export class PlaybackEngine {
  private status: PlaybackStatus = "idle";
  private speed: PlaybackSpeed = 1;
  private position = 0;
  private startIndex: number | null = null;
  private endIndex: number | null = null;
  private outDatePoint: string | null = null;
  private asOfBeforeStart: string | null = null;

  constructor(readonly chain: PreparedPlaybackChain) {}

  /** Reused by every `view()` call, so per-frame reads allocate nothing. */
  private cachedView: PlayheadView | null = null;

  get currentStatus(): PlaybackStatus {
    return this.status;
  }

  /** Starts the resolved range from its start. Does nothing if disabled or empty-chained. */
  start(resolved: ResolvedPlayback, asOfDatePoint: string | null = null): void {
    if (
      !resolved.enabled ||
      resolved.startIndex === null ||
      resolved.endIndex === null
    )
      return;
    this.startIndex = resolved.startIndex;
    this.endIndex = resolved.endIndex;
    this.outDatePoint = resolved.range.outDatePoint;
    this.asOfBeforeStart = asOfDatePoint;
    this.stopped = false;
    if (resolved.empty) {
      // No animation point lies inside the range: show the OUT end and finish.
      this.position = resolved.endIndex;
      this.status = "ended";
      return;
    }
    this.position = resolved.startIndex;
    this.status =
      resolved.startIndex >= resolved.endIndex ? "ended" : "playing";
  }

  play(resolved: ResolvedPlayback, asOfDatePoint: string | null = null): void {
    if (this.status === "paused" && !this.stopped) {
      this.status = "playing";
      return;
    }
    if (this.status === "playing") return;
    this.start(resolved, asOfDatePoint);
  }

  pause(): void {
    if (this.status === "playing") this.status = "paused";
  }

  private stopped = false;

  /**
   * Stops playback and leaves As of where the playhead stopped. Unlike a
   * pause, the stopped playback is not resumed: the next Play resolves
   * afresh from the current As of or range.
   */
  stop(): void {
    if (this.status === "playing") this.status = "paused";
    if (this.status === "paused") this.stopped = true;
  }

  /** Stops playback and returns to idle, for a Read-through or mode change. */
  reset(): void {
    this.status = "idle";
    this.startIndex = null;
    this.endIndex = null;
    this.stopped = false;
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.speed = speed;
  }

  /** Advances playback by elapsed wall-clock milliseconds. */
  advance(elapsedMs: number): void {
    if (this.status !== "playing" || this.endIndex === null) return;
    if (!(elapsedMs > 0)) return;
    const transitions = (elapsedMs * this.speed) / TRANSITION_MS_AT_1X;
    this.position = Math.min(this.endIndex, this.position + transitions);
    if (this.position >= this.endIndex) {
      this.position = this.endIndex;
      this.status = "ended";
    }
  }

  /** Moves the playhead to a date point, keeping play or pause. */
  jumpToDatePoint(datePoint: string): void {
    if (this.status === "idle") return;
    const target = datePointOrderKey(datePoint);
    let index = this.chain.pointOrder.findIndex((key) => key === target);
    if (index < 0) index = outIndexForDatePoint(this.chain, datePoint) ?? 0;
    const low = this.startIndex ?? 0;
    const high = this.endIndex ?? this.chain.points.length - 1;
    this.position = Math.min(high, Math.max(low, index));
    if (this.position >= high) this.status = "ended";
    else if (this.status === "ended") this.status = "paused";
  }

  stepForward(): void {
    this.step(1);
  }

  stepBack(): void {
    this.step(-1);
  }

  private step(direction: 1 | -1): void {
    const n = this.chain.points.length;
    if (n === 0) return;
    const low = this.startIndex ?? 0;
    const high = this.endIndex ?? n - 1;
    if (this.status === "idle") {
      // Stepping before playback starts from the first point.
      this.startIndex = low;
      this.endIndex = high;
      this.position = low;
      this.status = "paused";

      if (direction === -1) return;
    } else {
      const base =
        direction === 1 ? Math.floor(this.position) : Math.ceil(this.position);
      this.position = Math.min(high, Math.max(low, base + direction));
    }
    if (this.status === "playing") this.status = "paused";
    if (this.position >= high && direction === 1) this.status = "ended";
    else if (this.status === "ended" && this.position < high)
      this.status = "paused";
  }

  /**
   * Current view. O(legs) to refresh progress, no chain scan. The returned
   * object is reused by the next call, so read it before calling again.
   */
  view(): PlayheadView {
    const points = this.chain.points;
    const n = points.length;
    const k = this.position;
    const index = n === 0 ? 0 : Math.min(n - 1, Math.floor(k));
    const fraction = k - Math.floor(k);
    const current = n === 0 ? null : points[index]!;
    const next = fraction > 0 && index + 1 < n ? points[index + 1]! : null;
    for (const leg of this.chain.legs) {
      const span = leg.arrivalIndex - leg.departureIndex;
      const raw = (k - leg.departureIndex) / span;
      leg.progress = Math.min(1, Math.max(0, raw));
      leg.phase =
        k < leg.departureIndex
          ? "before"
          : k >= leg.arrivalIndex
            ? "arrived"
            : "in-transit";
    }
    let asOf: string | null;
    if (this.status === "ended")
      asOf = this.outDatePoint ?? current?.date_point ?? null;
    else if (this.status === "idle") asOf = this.asOfBeforeStart;
    else asOf = current?.date_point ?? null;
    const view = (this.cachedView ?? {}) as {
      -readonly [K in keyof PlayheadView]: PlayheadView[K];
    };
    view.status = this.status;
    view.speed = this.speed;
    view.position = k;
    view.index = index;
    view.startIndex = this.startIndex;
    view.endIndex = this.endIndex;
    view.datePoint = current?.date_point ?? null;
    view.storyDate = current?.story_date ?? null;
    view.storyDatePrecision = current?.timing.precision ?? null;
    view.nextDatePoint = next?.date_point ?? null;
    view.transitionFraction = next ? fraction : 0;
    view.asOfDatePoint = asOf;
    view.reachedCount = n === 0 ? 0 : index + 1;
    view.legs = this.chain.legs;
    this.cachedView = view;
    return view;
  }
}
