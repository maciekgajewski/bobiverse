import { isKnownAtCeiling } from "../narrative/ceiling";
import { narrativeDateRange } from "../narrative/model";
import type { AnimationPoint } from "../narrative/animation-points";

/**
 * ADR-0045 amendment (26 Dec 2026), task B: continuous discovery and event
 * labels. Pure helpers. Discovery positions are computed once per Read
 * through with the chain build; sampling is a few comparisons per frame.
 */

export interface StarDiscovery {
  /** Astronomy system ID of the star. */
  readonly astronomyId: string;
  /**
   * Chain position at which the star is discovered. 0 when it is known from
   * the start; Infinity when no point reaches it.
   */
  readonly revealIndex: number;
}

export interface EventLabel {
  /** Chain index of the event's animation point. */
  readonly index: number;
  readonly kind: "battle" | "destruction" | "star_destruction";
  readonly eventId: string;
  readonly name: string;
  readonly datePoint: string;
  /** Chapter that dates the event (or introduced it when undated). */
  readonly chapter: string;
  readonly astronomyId: string;
}

/** Number of transitions over which an event label fades after its point. */
export const EVENT_LABEL_FADE_TRANSITIONS = 2;

/**
 * Chain position at which a star with earliest known date `earliest` is
 * discovered. It is the first animation point whose story date makes the star
 * known, moved back between that point and the previous one to the moment the
 * discovery date is reached, interpolating story time linearly between the two
 * points. A discovery date inside the reveal point's own date, or at the first
 * point, stays at that point. Infinity when no point reaches it.
 */
export function discoveryRevealIndex(
  points: readonly AnimationPoint[],
  earliest: string | undefined,
): number {
  if (earliest === undefined) return 0;
  let reveal = -1;
  for (let i = 0; i < points.length; i += 1) {
    if (isKnownAtCeiling(earliest, points[i]!.story_date)) {
      reveal = i;
      break;
    }
  }
  if (reveal < 0) return Number.POSITIVE_INFINITY;
  if (reveal === 0) return 0;
  const start = narrativeDateRange(earliest).start;
  const previous = narrativeDateRange(points[reveal - 1]!.story_date);
  const at = narrativeDateRange(points[reveal]!.story_date);
  if (start >= at.start) return reveal;
  if (start <= previous.end) return reveal;
  const span = at.start - previous.end;
  if (span <= 0) return reveal;
  const fraction = (start - previous.end) / span;
  return reveal - 1 + Math.min(1, Math.max(0, fraction));
}

/**
 * Whether a star is revealed during playback at chain position `k`. The star
 * appears when the playhead reaches its discovery position, so it never
 * appears before its date, and stays revealed afterwards.
 */
export function isDiscoveredAt(k: number, revealIndex: number): boolean {
  return k >= revealIndex;
}

/**
 * Astronomy IDs of the stars discovered at chain position `k`, never past
 * `limit` (the end of the played range or the chain).
 */
export function discoveredAt(
  discoveries: readonly StarDiscovery[],
  k: number,
  limit = Number.POSITIVE_INFINITY,
): Set<string> {
  const position = Math.min(k, limit);
  const out = new Set<string>();
  for (const star of discoveries) {
    if (isDiscoveredAt(position, star.revealIndex)) out.add(star.astronomyId);
  }
  return out;
}

/**
 * Event label opacity during playback at chain position `k`. The label
 * appears with the burst, during the transition that reaches the event, stays
 * while the event point is current, and fades out over the next
 * `EVENT_LABEL_FADE_TRANSITIONS` transitions. With reduced motion it shows
 * only on the still frame of the event's own animation point.
 */
export function eventLabelOpacity(
  k: number,
  index: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return Math.floor(k) === index ? 1 : 0;
  const start = index === 0 ? 0 : index - 1;
  if (k < start) return 0;
  if (k <= index) return 1;
  const end = index + EVENT_LABEL_FADE_TRANSITIONS;
  if (k >= end) return 0;
  return 1 - (k - index) / EVENT_LABEL_FADE_TRANSITIONS;
}

export interface OutsidePlaybackContext {
  readonly mode: "chapter" | "date";
  readonly asOfDatePoint: string | null;
  readonly viewChapter: string | null;
}

/** Outside playback: the event's date point is As of, or the chapter dates it. */
export function eventLabelShownOutside(
  label: Pick<EventLabel, "datePoint" | "chapter">,
  context: OutsidePlaybackContext,
): boolean {
  if (context.mode === "chapter")
    return (
      context.viewChapter !== null && context.viewChapter === label.chapter
    );
  return (
    context.asOfDatePoint !== null && context.asOfDatePoint === label.datePoint
  );
}

/**
 * Outside playback: the labels (and their settled effects) to mount. None
 * while playback is active; otherwise those whose chapter or date is active.
 */
export function mountedOutsideLabels<
  T extends Pick<EventLabel, "datePoint" | "chapter">,
>(
  labels: readonly T[],
  outside: OutsidePlaybackContext,
  playbackActive: boolean,
): T[] {
  if (playbackActive) return [];
  return labels.filter((label) => eventLabelShownOutside(label, outside));
}

/**
 * During playback: the labels to mount, those inside their show and fade
 * window at chain position k. None outside playback.
 */
export function mountedPlaybackLabels<T extends Pick<EventLabel, "index">>(
  labels: readonly T[],
  k: number,
  playbackActive: boolean,
  reducedMotion: boolean,
): T[] {
  if (!playbackActive) return [];
  return labels.filter(
    (label) => eventLabelOpacity(k, label.index, reducedMotion) > 0,
  );
}

/** True when two label lists hold the same labels in the same order. */
export function sameLabelList<T>(
  left: readonly T[],
  right: readonly T[],
): boolean {
  return (
    left.length === right.length && left.every((label, i) => label === right[i])
  );
}
