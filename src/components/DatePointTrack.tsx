import { useCallback, useEffect, useRef } from "react";
import type { DatePoint } from "../narrative/date-points";
import { nearestUnclippedScroll } from "../narrative/date-point-scroll";
import { PlaybackRangeOverlay } from "./PlaybackRangeOverlay";
import type { PlaybackController } from "../playback/usePlaybackController";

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
  playback,
}: {
  points: readonly DatePoint[];
  selectedKey: string | null;
  eventCounts: ReadonlyMap<string, number>;
  onOpen: (point: DatePoint) => void;
  /** ADR-0045 task 4: desktop range tool and playhead, when playback is shown. */
  playback?: PlaybackController;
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
        ".date-point-label, .date-point-year-marker",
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
    const resumeSnapOnScrollbar = (event: PointerEvent) => {
      // Only resume snapping for scrollbar drags on the viewport itself, not
      // when pressing a date point button: re-enabling mandatory scroll-snap on
      // pointerdown snaps the track out from under the pointer before pointerup
      // and drops the click in Firefox.
      if (event.target === box) resumeSnap();
    };
    box.addEventListener("wheel", resumeSnap, { passive: true });
    box.addEventListener("pointerdown", resumeSnapOnScrollbar, {
      passive: true,
    });
    box.addEventListener("touchmove", resumeSnap, { passive: true });
    box.addEventListener("keydown", resumeSnap);
    box.addEventListener("scrollend", settle);
    box.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", settle);
    // The initial position can also leave a label cut at the right edge.
    const frame = requestAnimationFrame(settle);
    // Label widths change when the UI font finishes loading. An early settle
    // can jump farther than the later layout needs, so realign the selected
    // point and settle again once the font is ready.
    let cancelled = false;
    const afterFonts = () => {
      if (cancelled) return;
      const button = selected.current;
      const item = button?.closest("li");
      if (item) {
        const left = item.offsetLeft;
        const right = left + item.offsetWidth;
        if (left < box.scrollLeft) box.scrollLeft = left;
        else if (right > box.scrollLeft + box.clientWidth)
          box.scrollLeft = right - box.clientWidth;
      }
      settle();
    };
    if (document.fonts?.ready) void document.fonts.ready.then(afterFonts);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      box.removeEventListener("wheel", resumeSnap);
      box.removeEventListener("pointerdown", resumeSnapOnScrollbar);
      box.removeEventListener("touchmove", resumeSnap);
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
        data-playback-range={playback?.hasRange ? "true" : undefined}
      >
        <div className="date-point-track-shell">
          <ol className="date-point-track">
            {points.map((point, index) => {
              const newYear =
                index === 0 || points[index - 1]!.year !== point.year;
              const isSelected = point.key === selectedKey;
              const count = eventCounts.get(point.key) ?? 0;
              return (
                <li className="date-point-entry" key={point.key}>
                  {newYear && index > 0 && (
                    <span className="date-point-year-marker" aria-hidden="true">
                      {point.year}
                    </span>
                  )}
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
              );
            })}
          </ol>
          {playback && (
            <PlaybackRangeOverlay
              viewportRef={viewport}
              points={points}
              rangeMode={playback.rangeMode}
              range={playback.range}
              playhead={
                playback.snapshot &&
                playback.snapshot.status !== "idle" &&
                (playback.snapshot.status === "ended"
                  ? (playback.snapshot.asOfDatePoint ??
                    playback.snapshot.datePoint)
                  : playback.snapshot.datePoint)
                  ? {
                      datePoint:
                        playback.snapshot.status === "ended"
                          ? (playback.snapshot.asOfDatePoint ??
                            playback.snapshot.datePoint!)
                          : playback.snapshot.datePoint!,
                      nextDatePoint:
                        playback.snapshot.status === "ended"
                          ? null
                          : playback.snapshot.nextDatePoint,
                      fraction:
                        playback.snapshot.status === "ended"
                          ? 0
                          : playback.snapshot.transitionFraction,
                      position: playback.snapshot.position,
                    }
                  : null
              }
              engineRef={playback.engineRef}
              subscribeFrame={playback.subscribeFrame}
              onSetRange={playback.setRange}
              onMoveHandle={playback.moveHandle}
            />
          )}
        </div>
      </div>
    </div>
  );
}
