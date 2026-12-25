import { Fragment, useCallback, useEffect, useRef } from "react";
import type { DatePoint } from "../narrative/date-points";

/**
 * Nearest scroll position to FROM at which neither edge of the viewport
 * cuts through a label (Maciej, 24 December 2026: no label is clipped).
 * CSS start snapping aligns the left edge only, so the right edge can still
 * fall inside a label; this nudges the settled position to the closest safe
 * one. Returns FROM when it is already safe.
 */
export function nearestUnclippedScroll(
  from: number,
  maxScroll: number,
  viewportWidth: number,
  labels: readonly (readonly [number, number])[],
): number {
  // Browsers can lay out and scroll at fractional pixels (Firefox keeps
  // sub-pixel scroll offsets), so keep a 1 px margin around each label.
  const cuts = (edge: number) =>
    labels.some(([start, end]) => start < edge + 0.5 && end > edge - 0.5);
  const safe = (s: number) => !cuts(s) && !cuts(s + viewportWidth);
  const clamp = (s: number) => Math.max(0, Math.min(maxScroll, s));
  const start = clamp(from);
  if (safe(start)) return start;
  // Candidate positions: just outside each label edge, for either viewport edge.
  const candidates = new Set<number>();
  for (const [labelStart, labelEnd] of labels) {
    for (const edge of [labelStart, labelEnd]) {
      candidates.add(clamp(edge + 1.5));
      candidates.add(clamp(edge - 1.5));
      candidates.add(clamp(edge - viewportWidth + 1.5));
      candidates.add(clamp(edge - viewportWidth - 1.5));
    }
  }
  let best = start;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - start);
    if (distance < bestDistance && safe(candidate)) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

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

  // After scrolling settles, move to the nearest position where neither edge
  // cuts a label. CSS snapping is suspended for the nudge so mandatory snap
  // does not pull the track back.
  const settle = useCallback(() => {
    const box = viewport.current;
    if (!box) return;
    const origin = box.getBoundingClientRect().left - box.scrollLeft;
    const labels = Array.from(
      box.querySelectorAll<HTMLElement>(
        ".date-point-label, .date-point-year-marker span",
      ),
    ).map((label) => {
      const rect = label.getBoundingClientRect();
      return [rect.left - origin, rect.right - origin] as const;
    });
    const target = nearestUnclippedScroll(
      box.scrollLeft,
      box.scrollWidth - box.clientWidth,
      box.clientWidth,
      labels,
    );
    if (Math.abs(target - box.scrollLeft) < 0.5) return;
    // Keep snapping suspended until the reader scrolls again; restoring it
    // straight away would snap back to the clipping position.
    box.style.scrollSnapType = "none";
    box.scrollLeft = target;
  }, []);

  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    let timer = 0;
    const supportsScrollEnd = "onscrollend" in box;
    const onScroll = () => {
      if (supportsScrollEnd) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 120);
    };
    const resumeSnap = () => {
      if (box.style.scrollSnapType === "none") box.style.scrollSnapType = "";
    };
    box.addEventListener("wheel", resumeSnap, { passive: true });
    box.addEventListener("pointerdown", resumeSnap, { passive: true });
    box.addEventListener("touchstart", resumeSnap, { passive: true });
    box.addEventListener("keydown", resumeSnap);
    box.addEventListener("scrollend", settle);
    box.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", settle);
    // The initial position can also leave a label cut at the right edge.
    const frame = requestAnimationFrame(settle);
    return () => {
      window.clearTimeout(timer);
      box.removeEventListener("wheel", resumeSnap);
      box.removeEventListener("pointerdown", resumeSnap);
      box.removeEventListener("touchstart", resumeSnap);
      box.removeEventListener("keydown", resumeSnap);
      box.removeEventListener("scrollend", settle);
      box.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", settle);
      cancelAnimationFrame(frame);
    };
  }, [settle, points]);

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
