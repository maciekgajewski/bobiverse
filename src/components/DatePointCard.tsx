import { useChapterNumbering } from "./ChapterNumberingContext";
import { chapterLabel } from "../narrative/chapter-numbering";
import type { SelectionIdentity } from "../domain/selection";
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
export function DatePointCard({
  data,
  headingId,
  onSelect,
  onChapterSelect,
  onStep,
}: {
  data: DatePointCardData;
  headingId: string;
  onSelect: (selection: SelectionIdentity) => void;
  /** A chapter link: moves the view to that chapter, one history step. */
  onChapterSelect: (chapter: string) => void;
  /** Previous/next date point. */
  onStep: (point: DatePoint) => void;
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
          Events at this date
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
          Changed at this date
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
                  {" · "}
                  {change.summaries.join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
