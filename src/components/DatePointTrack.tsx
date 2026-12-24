import { Fragment, useEffect, useRef } from "react";
import type { DatePoint } from "../narrative/date-points";

/**
 * Date-mode track of evenly spaced date points (ADR-0044, Option A). It
 * replaces the linear elapsed-time axis. Scroll snapping keeps whole points,
 * labels included, at the edges.
 */
export function DatePointTrack({
  points,
  selectedKey,
  eventCounts,
  onOpen,
}: {
  points: readonly DatePoint[];
  selectedKey: string | null;
  eventCounts: ReadonlyMap<string, number>;
  onOpen: (point: DatePoint) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLButtonElement>(null);

  // Keep the selected point in view, aligned so no label is clipped.
  useEffect(() => {
    const box = viewport.current;
    const button = selected.current;
    if (!box || !button) return;
    const item = button.closest("li");
    if (!item) return;
    const left = item.offsetLeft;
    const right = left + item.offsetWidth;
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (right > box.scrollLeft + box.clientWidth)
      box.scrollLeft = right - box.clientWidth;
  }, [selectedKey, points]);

  const moveFocus = (from: HTMLElement, delta: number) => {
    const buttons = Array.from(
      viewport.current?.querySelectorAll<HTMLButtonElement>(
        "button.date-point",
      ) ?? [],
    );
    const index = buttons.indexOf(from as HTMLButtonElement);
    const target = buttons[index + delta];
    target?.focus();
  };

  return (
    <div className="date-navigation date-point-navigation">
      <div
        ref={viewport}
        className="date-point-viewport"
        role="group"
        aria-label="Story date points"
      >
        <ol className="date-point-track">
          {points.map((point, index) => {
            const newYear =
              index === 0 || points[index - 1]!.year !== point.year;
            const isSelected = point.key === selectedKey;
            const count = eventCounts.get(point.key) ?? 0;
            return (
              <Fragment key={point.key}>
                {newYear && index > 0 && (
                  <li className="date-point-year-marker" aria-hidden="true">
                    <span>{point.year}</span>
                  </li>
                )}
                <li className="date-point-entry">
                  <button
                    type="button"
                    ref={isSelected ? selected : undefined}
                    className={`date-point${isSelected ? " selected" : ""}${
                      point.precision === "year" ? " year-only" : ""
                    }`}
                    data-date-point={point.key}
                    aria-current={isSelected ? "true" : undefined}
                    aria-label={`${point.label}${
                      point.precision === "year" ? ", year only" : ""
                    }${count > 0 ? `, ${count} ${count === 1 ? "event" : "events"}` : ""}`}
                    onClick={() => onOpen(point)}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowRight") {
                        event.preventDefault();
                        moveFocus(event.currentTarget, 1);
                      } else if (event.key === "ArrowLeft") {
                        event.preventDefault();
                        moveFocus(event.currentTarget, -1);
                      }
                    }}
                  >
                    <span className="date-point-label">{point.label}</span>
                    <span className="date-point-dot" aria-hidden="true" />
                    <span className="date-point-events" aria-hidden="true">
                      {count > 0
                        ? `${count} ${count === 1 ? "event" : "events"}`
                        : ""}
                    </span>
                  </button>
                </li>
              </Fragment>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
