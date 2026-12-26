import {
  playbackSpeeds,
  type PlaybackSpeed,
} from "../narrative/playback-engine";
import type { PlaybackController } from "../playback/usePlaybackController";

/** Desktop transport bar (ADR-0045 §1, mock-ups 01-04). Chronological only. */
export function PlaybackTransport({
  playback,
}: {
  playback: PlaybackController;
}) {
  const status = playback.snapshot?.status ?? "idle";
  const speed = playback.snapshot?.speed ?? 1;
  const playing = status === "playing";
  const primaryLabel = playing
    ? "Pause"
    : status === "ended"
      ? playback.hasRange
        ? "Replay range"
        : "Replay"
      : status === "paused"
        ? "Play"
        : playback.hasRange
          ? "Play range"
          : "Play";
  const showSteps =
    status === "playing" || status === "paused" || status === "ended";
  return (
    <div
      className="playback-transport"
      role="group"
      aria-label="Playback controls"
      data-testid="playback-transport"
      data-status={playback.preparing ? "preparing" : status}
    >
      <button
        type="button"
        className="playback-primary"
        onClick={playback.playPause}
        aria-label={primaryLabel}
      >
        <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span> {primaryLabel}
      </button>
      {showSteps && (
        <>
          <button
            type="button"
            aria-label="Step back"
            onClick={playback.stepBack}
          >
            ◀
          </button>
          <button
            type="button"
            aria-label="Step forward"
            onClick={playback.stepForward}
          >
            ▶
          </button>
        </>
      )}
      <button
        type="button"
        aria-pressed={playback.rangeMode}
        className={playback.rangeMode ? "active" : ""}
        onClick={playback.toggleRangeMode}
      >
        Range
      </button>
      <div className="playback-speeds" role="group" aria-label="Playback speed">
        {playbackSpeeds.map((value: PlaybackSpeed) => (
          <button
            key={value}
            type="button"
            aria-pressed={speed === value}
            className={speed === value ? "active" : ""}
            onClick={() => playback.setSpeed(value)}
          >
            {value}×
          </button>
        ))}
      </div>
      <p className="playback-readout">
        <span
          className={playing ? "playing" : ""}
          aria-live="polite"
          aria-atomic="true"
        >
          {playback.readout.primary}
        </span>
        {playback.readout.secondary && (
          <small aria-live="off">{playback.readout.secondary}</small>
        )}
      </p>
      {playback.hasRange && (
        <button
          type="button"
          className="playback-clear"
          aria-label="Clear range"
          onClick={playback.clearRange}
        >
          ✕
        </button>
      )}
    </div>
  );
}
