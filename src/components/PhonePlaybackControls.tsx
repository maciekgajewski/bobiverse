import { useEffect, useRef } from "react";
import type { DatePoint } from "../narrative/date-points";
import type { PlaybackController } from "../playback/usePlaybackController";
import {
  phonePlaybackModel,
  type PhonePlaybackModel,
} from "../playback/phone-playback-model";

/** The Pause/Play toggle chip, also rendered inside the full-height sheet. */
export function PhonePlaybackChip({
  model,
  onToggle,
  placement,
}: {
  model: PhonePlaybackModel;
  onToggle: () => void;
  placement: "map" | "sheet";
}) {
  if (!model.chipIsToggle) {
    if (placement === "sheet") return null;
    return (
      <p
        className="phone-playback-chip is-static"
        data-testid="phone-playback-chip"
        data-status={model.status}
      >
        {model.status === "ended" && (
          <span aria-hidden="true" className="phone-playback-icon">
            ▶
          </span>
        )}
        {model.chipText}
      </p>
    );
  }
  const playing = model.status === "playing";
  return (
    <button
      type="button"
      className={
        "phone-playback-chip is-toggle" + (playing ? "" : " is-paused")
      }
      data-testid="phone-playback-chip"
      data-status={model.status}
      data-placement={placement}
      aria-label={model.chipActionLabel ?? undefined}
      onClick={onToggle}
    >
      <span aria-hidden="true" className="phone-playback-icon">
        {playing ? "❚❚" : "▶"}
      </span>
      <span aria-hidden="true">{model.chipText}</span>
    </button>
  );
}

/** Phone Play/Pause pill, status chip and progress strip (mock-ups 05-07b). */
export function PhonePlaybackControls({
  playback,
  datePoints,
  asOfDatePoint,
  chipInSheet,
  hidden,
}: {
  playback: PlaybackController;
  datePoints: readonly DatePoint[];
  asOfDatePoint: string | null;
  chipInSheet: boolean;
  hidden: boolean;
}) {
  const model = phonePlaybackModel({ playback, datePoints, asOfDatePoint });
  const progressRef = useRef<HTMLSpanElement | null>(null);
  const { subscribeFrame, engineRef } = playback;
  useEffect(() => {
    if (!subscribeFrame || !engineRef) return;
    return subscribeFrame(() => {
      const el = progressRef.current;
      const current = engineRef.current;
      if (!el || !current) return;
      const view = current.view();
      if (
        view.status === "idle" ||
        view.startIndex === null ||
        view.endIndex === null
      )
        return;
      const span = view.endIndex - view.startIndex;
      const progress =
        view.status === "ended" || span <= 0
          ? 1
          : Math.min(1, Math.max(0, (view.position - view.startIndex) / span));
      el.dataset.progress = progress.toFixed(4);
      el.style.width = (progress * 100).toFixed(2) + "%";
    });
  }, [subscribeFrame, engineRef]);
  return (
    <div
      className="phone-playback"
      data-testid="phone-playback-legacy"
      data-status={model.status}
      hidden={hidden}
    >
      {model.showStrip && (
        <div
          className="phone-playback-strip"
          data-testid="phone-playback-strip"
          aria-hidden="true"
        >
          <span
            ref={progressRef}
            className="phone-playback-strip-fill"
            data-testid="phone-playback-progress"
            data-progress={(model.progress ?? 0).toFixed(4)}
            style={{ width: ((model.progress ?? 0) * 100).toFixed(2) + "%" }}
          />
        </div>
      )}
      {!chipInSheet && (
        <PhonePlaybackChip
          model={model}
          onToggle={playback.playPause}
          placement="map"
        />
      )}
      <button
        type="button"
        className="phone-playback-pill"
        data-testid="phone-playback-pill"
        aria-label={model.pillLabel}
        disabled={model.status === "preparing"}
        onClick={playback.playPause}
      >
        <span aria-hidden="true">
          {model.pillLabel === "Pause" ? "❚❚" : "▶"}
        </span>{" "}
        {model.status === "preparing" ? "Preparing…" : model.pillLabel}
      </button>
    </div>
  );
}
