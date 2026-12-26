import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import type { DatePoint } from "../narrative/date-points";
import type { DateRange, PlaybackEngine } from "../narrative/playback-engine";

interface Box {
  left: number;
  right: number;
  centre: number;
}

/**
 * Range band, IN/OUT handles and playhead drawn over the date-point track
 * (ADR-0045 §1, §2b). Handles snap to date points and cannot pass the last
 * date point at Read through, because later points are not on the track.
 */
export function PlaybackRangeOverlay({
  viewportRef,
  points,
  rangeMode,
  range,
  playhead,
  engineRef,
  subscribeFrame,
  onSetRange,
  onMoveHandle,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  points: readonly DatePoint[];
  rangeMode: boolean;
  range: DateRange;
  /** Chain-independent playhead: date point and fraction to the next one. */
  playhead: {
    datePoint: string;
    nextDatePoint: string | null;
    fraction: number;
    /** Chain position, exposed for tests. */
    position: number;
  } | null;
  engineRef?: { readonly current: PlaybackEngine | null };
  subscribeFrame?: (listener: () => void) => () => void;
  onSetRange: (fromKey: string, toKey: string) => void;
  onMoveHandle: (handle: "in" | "out", key: string) => void;
}) {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const drag = useRef<{ from: number; handle: "in" | "out" | null } | null>(
    null,
  );
  const [preview, setPreview] = useState<[number, number] | null>(null);

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const track = viewport?.querySelector<HTMLElement>(".date-point-track");
    if (!viewport || !track) return;
    const origin = track.getBoundingClientRect().left;
    const next = points.map((point) => {
      const button = track.querySelector<HTMLElement>(
        '[data-date-point="' + point.key + '"]',
      );
      const item = button?.closest("li") ?? button;
      if (!item) return { left: 0, right: 0, centre: 0 };
      const rect = item.getBoundingClientRect();
      return {
        left: rect.left - origin,
        right: rect.right - origin,
        centre: rect.left - origin + rect.width / 2,
      };
    });
    setBoxes(next);
  }, [points, viewportRef]);

  useLayoutEffect(() => {
    measure();
  }, [measure, range]);
  const playheadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const indexOfKey = (key: string | null) =>
    key === null ? -1 : points.findIndex((point) => point.key === key);
  const hasRange = range.inDatePoint !== null || range.outDatePoint !== null;
  const inIndex = hasRange
    ? Math.max(0, indexOfKey(range.inDatePoint ?? points[0]?.key ?? null))
    : -1;
  const outIndex = hasRange
    ? (() => {
        const found = indexOfKey(range.outDatePoint);
        return found < 0 ? points.length - 1 : found;
      })()
    : -1;

  // Measure straight from the DOM, so a drag never depends on cached boxes.
  const nearestIndex = (clientX: number): number => {
    const viewport = viewportRef.current;
    const track = viewport?.querySelector<HTMLElement>(".date-point-track");
    if (!track) return 0;
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    points.forEach((point, index) => {
      const button = track.querySelector<HTMLElement>(
        '[data-date-point="' + point.key + '"]',
      );
      const item = button?.closest("li") ?? button;
      if (!item) return;
      const rect = item.getBoundingClientRect();
      const distance = Math.abs(rect.left + rect.width / 2 - clientX);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!rangeMode || event.button !== 0) return;
    const handle = (event.target as HTMLElement).dataset.rangeHandle as
      "in" | "out" | undefined;
    drag.current = {
      from: nearestIndex(event.clientX),
      handle: handle ?? null,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    const at = nearestIndex(event.clientX);
    if (current.handle) return;
    setPreview([Math.min(current.from, at), Math.max(current.from, at)]);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    setPreview(null);
    const at = nearestIndex(event.clientX);
    if (current.handle) {
      onMoveHandle(current.handle, points[at]!.key);
      return;
    }
    onSetRange(points[current.from]!.key, points[at]!.key);
  };

  const onHandleKey =
    (handle: "in" | "out", index: number) =>
    (event: KeyboardEvent<HTMLButtonElement>) => {
      let target: number | null = null;
      if (event.key === "ArrowLeft" || event.key === "ArrowDown")
        target = index - 1;
      else if (event.key === "ArrowRight" || event.key === "ArrowUp")
        target = index + 1;
      else if (event.key === "Home") target = 0;
      else if (event.key === "End") target = points.length - 1;
      if (target === null) return;
      event.preventDefault();
      target = Math.max(0, Math.min(points.length - 1, target));
      onMoveHandle(handle, points[target]!.key);
    };

  // Before the first measurement (or where layout is unavailable, as in
  // jsdom), fall back to equal slots so handles and the band still render.
  const slots: Box[] =
    boxes.length === points.length
      ? boxes
      : points.map((_, index) => ({
          left: index * 100,
          right: index * 100 + 100,
          centre: index * 100 + 50,
        }));
  useEffect(() => {
    if (!subscribeFrame || !engineRef) return;
    return subscribeFrame(() => {
      const el = playheadRef.current;
      const current = engineRef.current;
      if (!el || !current) return;
      const view = current.view();
      const ended = view.status === "ended";
      const datePoint = ended
        ? (view.asOfDatePoint ?? view.datePoint)
        : view.datePoint;
      if (view.status === "idle" || !datePoint) return;
      const at = points.findIndex((pt) => pt.key === datePoint);
      if (at < 0 || !slots[at]) return;
      const next =
        !ended && view.nextDatePoint
          ? points.findIndex((pt) => pt.key === view.nextDatePoint)
          : -1;
      const x =
        next >= 0 && slots[next]
          ? slots[at]!.centre +
            (slots[next]!.centre - slots[at]!.centre) * view.transitionFraction
          : slots[at]!.centre;
      el.style.left = x + "px";
      el.dataset.datePoint = datePoint;
      el.dataset.position = String(view.position);
    });
  }, [subscribeFrame, engineRef, points, slots]);

  if (points.length === 0) {
    return rangeMode ? (
      <div
        className="playback-range-layer range-mode"
        data-testid="playback-range-layer"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />
    ) : null;
  }

  const shown: [number, number] | null = preview
    ? preview
    : hasRange
      ? [inIndex, outIndex]
      : null;

  let playheadX: number | null = null;
  if (playhead) {
    const at = indexOfKey(playhead.datePoint);
    if (at >= 0) {
      const next = playhead.nextDatePoint
        ? indexOfKey(playhead.nextDatePoint)
        : -1;
      playheadX =
        next >= 0
          ? slots[at]!.centre +
            (slots[next]!.centre - slots[at]!.centre) * playhead.fraction
          : slots[at]!.centre;
    }
  }

  return (
    <div
      className={"playback-range-layer" + (rangeMode ? " range-mode" : "")}
      data-testid="playback-range-layer"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {shown && (
        <div
          className="playback-range-band"
          data-testid="playback-range-band"
          style={{
            left: slots[shown[0]]!.left,
            width: slots[shown[1]]!.right - slots[shown[0]]!.left,
          }}
        />
      )}
      {hasRange && !preview && (
        <>
          <button
            type="button"
            role="slider"
            className="playback-range-handle in"
            data-range-handle="in"
            aria-label="Range start (IN)"
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={inIndex + 1}
            aria-valuetext={points[inIndex]?.label}
            style={{ left: slots[inIndex]!.left }}
            onKeyDown={onHandleKey("in", inIndex)}
          >
            <span className="playback-range-tag">IN</span>
          </button>
          <button
            type="button"
            role="slider"
            className="playback-range-handle out"
            data-range-handle="out"
            aria-label="Range end (OUT)"
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={outIndex + 1}
            aria-valuetext={points[outIndex]?.label}
            style={{ left: slots[outIndex]!.right - 12 }}
            onKeyDown={onHandleKey("out", outIndex)}
          >
            <span className="playback-range-tag">OUT</span>
          </button>
        </>
      )}
      {playheadX !== null && (
        <div
          ref={playheadRef}
          className="playback-playhead"
          data-testid="playback-playhead"
          data-date-point={playhead?.datePoint}
          data-position={playhead?.position}
          style={{ left: playheadX }}
        />
      )}
    </div>
  );
}
