import { useChapterNumbering } from "./ChapterNumberingContext";
import { chapterLabel } from "../narrative/chapter-numbering";
import { Fragment } from "react";
import type { SelectionIdentity } from "../domain/selection";
import type { NarrativeEntity } from "../narrative/model";
import { NarrativeText } from "./NarrativeText";
import type {
  DatePoint,
  DatePointChange,
  DatePointEvent,
} from "../narrative/date-points";

export interface DatePointCardData {
  readonly point: DatePoint;
  readonly previous: DatePoint | null;
  readonly next: DatePoint | null;
  readonly chapters: readonly string[];
  readonly events: readonly DatePointEvent[];
  readonly changes: readonly DatePointChange[];
}

/**
 * The date card (ADR-0044): chapters, events and changed entities at one date
 * point, with previous/next date points. Modelled on the chapter card.
 */
/**
 * Playback actions on the date card (ADR-0045 task 6, §3): Play from here and
 * Play to here. Both start playback at once and set the matching range end.
 */
export interface DateCardPlaybackActions {
  readonly range: {
    readonly inDatePoint: string | null;
    readonly outDatePoint: string | null;
  };
  readonly preparing: boolean;
  readonly status: "idle" | "playing" | "paused" | "ended";
  readonly readThroughDatePoint: string | null;
  readonly datePoints: readonly DatePoint[];
  /** Returns true when playback started or was queued behind a build. */
  playFromHere: (datePoint: string) => boolean;
  playToHere: (datePoint: string) => boolean;
}

function orderKey(key: string): string {
  return key.length === 4 ? key + "-00" : key;
}

const emptyEntities: ReadonlyMap<string, NarrativeEntity> = new Map();
const emptyFallbacks: ReadonlyMap<string, readonly string[]> = new Map();

export function DatePointCard({
  data,
  headingId,
  onSelect,
  onChapterSelect,
  onStep,
  entities = emptyEntities,
  inlineLinkFallbacks = emptyFallbacks,
  playback,
}: {
  data: DatePointCardData;
  headingId: string;
  onSelect: (selection: SelectionIdentity) => void;
  /** A chapter link: moves the view to that chapter, one history step. */
  onChapterSelect: (chapter: string) => void;
  /** Previous/next date point. */
  onStep: (point: DatePoint) => void;
  entities?: ReadonlyMap<string, NarrativeEntity>;
  inlineLinkFallbacks?: ReadonlyMap<string, readonly string[]>;
  /** ADR-0045 task 6: shown only while playback is available in Date mode. */
  playback?: DateCardPlaybackActions;
}) {
  const numbering = useChapterNumbering();
  const { point, previous, next, chapters, events, changes } = data;
  return (
    <article
      className="details date-point-details"
      data-date-point={point.key}
      aria-live="polite"
      aria-labelledby={headingId}
    >
      <div className="eyebrow chapter-title-label date-point-eyebrow">
        <span className="chapter-seq-eyebrow-word">Date point</span>
        <nav
          className="chapter-seq-stepper date-point-stepper"
          aria-label="Date point"
        >
          <button
            type="button"
            className="chapter-seq-hit prev"
            aria-label={
              previous
                ? `Previous date point, ${previous.label}`
                : "Previous date point, unavailable, first date point"
            }
            disabled={!previous}
            onClick={() => previous && onStep(previous)}
          >
            <span aria-hidden="true">‹</span>
            {previous && (
              <span className="date-point-step-label">{previous.label}</span>
            )}
          </button>
          <button
            type="button"
            className="chapter-seq-hit next"
            aria-label={
              next
                ? `Next date point, ${next.label}`
                : "Next date point, unavailable, last known date point"
            }
            disabled={!next}
            onClick={() => next && onStep(next)}
          >
            {next && (
              <span className="date-point-step-label">{next.label}</span>
            )}
            <span aria-hidden="true">›</span>
          </button>
          {!next && (
            <span
              className="chapter-seq-dot"
              title="Last known date point"
              aria-hidden="true"
            />
          )}
        </nav>
      </div>
      <h2 id={headingId}>{point.label}</h2>
      {!next && (
        <p className="date-point-last muted">
          Last known date point up to Read through
        </p>
      )}
      {playback && <DateCardPlayback playback={playback} point={point} />}

      <section className="inspector-section">
        <h3>
          Chapters at this date{" "}
          <span className="date-point-count">{chapters.length}</span>
        </h3>
        {chapters.length === 0 ? (
          <p className="muted">No chapters dated at this date.</p>
        ) : (
          <ul className="date-point-list date-point-chapters">
            {chapters.map((chapter) => (
              <li key={chapter}>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onChapterSelect(chapter)}
                >
                  {chapterLabel(numbering, chapter)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="inspector-section">
        <h3>
          Important events
          {events.length > 0 && (
            <>
              {" "}
              <span className="date-point-count">{events.length}</span>
            </>
          )}
        </h3>
        {events.length === 0 ? (
          <p className="muted">No events recorded at this date.</p>
        ) : (
          <ul className="date-point-list">
            {events.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => onSelect({ kind: "narrative", id: event.id })}
                >
                  {event.name}
                </button>
                {event.datedByChapter && (
                  <span className="muted"> (chapter date)</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="inspector-section">
        <h3>
          Other events
          {changes.length > 0 && (
            <>
              {" "}
              <span className="date-point-count">{changes.length}</span>
            </>
          )}
        </h3>
        {changes.length === 0 ? (
          <p className="muted">No changes recorded at this date.</p>
        ) : (
          <ul className="date-point-list date-point-changes">
            {changes.map((change) => (
              <li key={change.entityId}>
                {change.linkable ? (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() =>
                      onSelect({ kind: "narrative", id: change.entityId })
                    }
                  >
                    {change.name}
                  </button>
                ) : (
                  <span>{change.name}</span>
                )}
                <span className="date-point-change-summary muted">
                  {change.summaries.map((summary, index) => (
                    <Fragment key={index}>
                      {" · "}
                      <NarrativeText
                        text={summary}
                        entities={entities}
                        onSelect={onSelect}
                        fallbackLabels={inlineLinkFallbacks}
                      />
                    </Fragment>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

function DateCardPlayback({
  playback,
  point,
}: {
  playback: DateCardPlaybackActions;
  point: DatePoint;
}) {
  const label = (key: string | null) =>
    key === null
      ? ""
      : (playback.datePoints.find((item) => item.key === key)?.label ?? key);
  const keys = playback.datePoints.map((item) => item.key);
  const readThrough = playback.readThroughDatePoint ?? keys.at(-1) ?? null;
  const atReadThrough =
    readThrough !== null && orderKey(point.key) >= orderKey(readThrough);
  const { inDatePoint, outDatePoint } = playback.range;
  const hasRange = inDatePoint !== null || outDatePoint !== null;
  const isIn = inDatePoint === point.key;
  const isOut = outDatePoint === point.key;
  const started = playback.status !== "idle";
  const rangeText =
    label(inDatePoint ?? keys[0] ?? null) +
    " → " +
    label(outDatePoint ?? readThrough);
  let statusLine: string | null = null;
  if (playback.preparing) statusLine = "Preparing playback…";
  else if (hasRange)
    statusLine =
      (playback.status === "playing"
        ? "Playing "
        : playback.status === "ended"
          ? "Finished · "
          : started
            ? "Paused · "
            : "Range ") + rangeText;
  return (
    <div className="date-card-playback" data-testid="date-card-playback">
      {(isIn || isOut) && (
        <p className="date-card-range-chips">
          {isIn && <span className="date-card-range-chip">IN</span>}
          {isOut && <span className="date-card-range-chip">OUT</span>}
        </p>
      )}
      <div className="date-card-playback-actions">
        <button
          type="button"
          disabled={atReadThrough}
          title={
            atReadThrough
              ? "Nothing later is known at Read through"
              : outDatePoint
                ? "Play from this date to " + label(outDatePoint)
                : "Play from this date to Read through"
          }
          onClick={() => playback.playFromHere(point.key)}
        >
          <span aria-hidden="true">▶</span> Play from here
        </button>
        <button
          type="button"
          title={
            inDatePoint
              ? "Play to this date from " + label(inDatePoint)
              : "Play to this date"
          }
          onClick={() => playback.playToHere(point.key)}
        >
          <span aria-hidden="true">▶|</span> Play to here
        </button>
      </div>
      {statusLine && (
        <p
          className="date-card-playback-status"
          data-testid="date-card-playback-status"
        >
          {statusLine}
        </p>
      )}
    </div>
  );
}
