import type { DatePoint } from "../narrative/date-points";
import type { PlaybackController } from "./usePlaybackController";

export interface PhonePlaybackModel {
  readonly status: "idle" | "preparing" | "playing" | "paused" | "ended";
  readonly pillLabel: "Play" | "Pause" | "Replay";
  readonly chipText: string;
  readonly chipIsToggle: boolean;
  readonly chipActionLabel: string | null;
  readonly dateLabel: string;
  readonly progress: number | null;
  readonly showStrip: boolean;
}

function orderKey(key: string): string {
  return key.length === 4 ? key + "-00" : key;
}

function labelOf(points: readonly DatePoint[], key: string | null): string {
  if (key === null) return "";
  return points.find((point) => point.key === key)?.label ?? key;
}

/**
 * Phone playback presentation (ADR-0045 §1). Pure, so the component tests can
 * check labels, the toggle state and progress without rendering the map.
 * Dates come from the date points at Read through, so the chip never names a
 * later date.
 */
export function phonePlaybackModel(options: {
  playback: PlaybackController;
  datePoints: readonly DatePoint[];
  asOfDatePoint: string | null;
}): PhonePlaybackModel {
  const { playback, datePoints } = options;
  const snapshot = playback.snapshot;
  const status = snapshot?.status ?? "idle";
  const keys = datePoints.map((point) => point.key);
  const readThroughKey = keys.at(-1) ?? null;
  const asOf = options.asOfDatePoint ?? keys[0] ?? readThroughKey;
  const dateLabel = labelOf(datePoints, snapshot?.datePoint ?? null);
  const outKey = playback.range.outDatePoint ?? readThroughKey;

  let progress: number | null = null;
  if (
    snapshot &&
    snapshot.startIndex !== null &&
    snapshot.endIndex !== null &&
    status !== "idle"
  ) {
    const span = snapshot.endIndex - snapshot.startIndex;
    progress =
      status === "ended"
        ? 1
        : span <= 0
          ? 1
          : Math.min(
              1,
              Math.max(0, (snapshot.position - snapshot.startIndex) / span),
            );
  }

  if (playback.preparing) {
    return {
      status: "preparing",
      pillLabel: "Play",
      chipText: "Preparing playback…",
      chipIsToggle: false,
      chipActionLabel: null,
      dateLabel: "",
      progress: null,
      showStrip: false,
    };
  }
  if (status === "playing") {
    return {
      status,
      pillLabel: "Pause",
      chipText: "Playing · " + dateLabel,
      chipIsToggle: true,
      chipActionLabel: "Pause playback, playing " + dateLabel,
      dateLabel,
      progress,
      showStrip: true,
    };
  }
  if (status === "paused") {
    return {
      status,
      pillLabel: "Play",
      chipText: "Paused · " + dateLabel,
      chipIsToggle: true,
      chipActionLabel: "Resume playback, paused at " + dateLabel,
      dateLabel,
      progress,
      showStrip: true,
    };
  }
  if (status === "ended") {
    return {
      status,
      pillLabel: "Replay",
      chipText: "Finished · " + labelOf(datePoints, outKey),
      chipIsToggle: false,
      chipActionLabel: null,
      dateLabel,
      progress: 1,
      showStrip: true,
    };
  }
  const atReadThrough =
    asOf !== null &&
    readThroughKey !== null &&
    orderKey(asOf) >= orderKey(readThroughKey);
  const hint = playback.hasRange
    ? "Play " +
      labelOf(datePoints, playback.range.inDatePoint ?? keys[0] ?? null) +
      " → " +
      labelOf(datePoints, outKey)
    : atReadThrough
      ? "Replay from the start to Read through"
      : "Play from " + labelOf(datePoints, asOf) + " to Read through";
  return {
    status: "idle",
    pillLabel: "Play",
    chipText: hint,
    chipIsToggle: false,
    chipActionLabel: null,
    dateLabel: "",
    progress: null,
    showStrip: false,
  };
}
