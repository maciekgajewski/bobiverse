import { useMemo, useState } from "react";
import type { DatePoint } from "../narrative/date-points";
import type { PlaybackController } from "../playback/usePlaybackController";
import { phonePlaybackModel } from "../playback/phone-playback-model";
import {
  chapterLabel,
  type ChapterNumbering,
} from "../narrative/chapter-numbering";

export function PhonePlaybackBar({
  playback,
  datePoints,
  asOfDatePoint,
  numbering,
  hidden,
  onPreview,
  onCommitDate,
  onStep,
}: {
  playback: PlaybackController;
  datePoints: readonly DatePoint[];
  asOfDatePoint: string | null;
  numbering: ChapterNumbering;
  hidden: boolean;
  onPreview: (key: string | null) => void;
  onCommitDate: (key: string) => void;
  onStep: (direction: 1 | -1) => void;
}) {
  const model = phonePlaybackModel({ playback, datePoints, asOfDatePoint });
  const keys = datePoints.map((point) => point.key);
  const currentKey =
    playback.snapshot && playback.snapshot.status !== "idle"
      ? (playback.snapshot.datePoint ?? asOfDatePoint)
      : asOfDatePoint;
  const currentIndex = Math.max(
    0,
    keys.findIndex((key) => key === currentKey),
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const shownIndex = dragIndex ?? currentIndex;
  const shown = datePoints[shownIndex];
  const chapter = shown?.sourceChapters.at(-1);
  const chapterText = chapter ? chapterLabel(numbering, chapter) : "";
  const scrubbing = dragIndex !== null;
  const status = model.status;
  const label = scrubbing
    ? (shown?.label ?? "") + " · release to set"
    : status === "idle"
      ? (shown?.label ?? "") +
        " · " +
        (model.chipText.includes("Play from")
          ? "Play from here to Read through"
          : model.chipText)
      : model.chipText;
  const paused = status === "paused";
  const percent = keys.length <= 1 ? 0 : (shownIndex / (keys.length - 1)) * 100;

  const commit = (index: number) => {
    const key = keys[index];
    setDragIndex(null);
    onPreview(null);
    if (key) onCommitDate(key);
  };

  const ticks = useMemo(() => keys, [keys]);

  return (
    <div
      className={
        "phone-playback-bar" +
        (paused ? " is-paused" : "") +
        (status === "playing" ? " is-playing" : "")
      }
      data-testid="phone-playback"
      data-status={status}
      hidden={hidden}
    >
      <button
        type="button"
        className="phone-playback-bar-play"
        data-testid="phone-playback-pill"
        aria-label={model.pillLabel}
        disabled={status === "preparing"}
        onClick={playback.playPause}
      >
        <span aria-hidden="true">
          {status === "playing" ? "❚❚" : status === "ended" ? "↻" : "▶"}
        </span>
      </button>
      <button
        type="button"
        className="phone-playback-bar-step"
        aria-label="Previous date"
        disabled={shownIndex <= 0}
        onClick={() => onStep(-1)}
      >
        ‹
      </button>
      <div className="phone-playback-bar-track">
        <p
          className="phone-playback-bar-label"
          data-testid="phone-playback-bar-label"
        >
          {label}
        </p>
        {scrubbing && shown && (
          <div
            className="phone-playback-bar-bubble"
            style={{ left: percent + "%" }}
          >
            <strong>{shown.label}</strong>
            {chapterText && <span>{chapterText}</span>}
          </div>
        )}
        <div className="phone-playback-bar-slider">
          <span
            className="phone-playback-bar-fill"
            style={{ width: percent + "%" }}
          />
          {ticks.map((key, index) => (
            <span
              key={key}
              className="phone-playback-bar-tick"
              style={{
                left:
                  (keys.length <= 1 ? 0 : (index / (keys.length - 1)) * 100) +
                  "%",
              }}
            />
          ))}
          <input
            type="range"
            data-testid="phone-playback-slider"
            min={0}
            max={Math.max(0, keys.length - 1)}
            step={1}
            value={shownIndex}
            aria-label="Playback date"
            aria-valuetext={shown?.label ?? ""}
            onChange={(event) => {
              const index = Number(event.target.value);
              setDragIndex(index);
              onPreview(keys[index] ?? null);
            }}
            onPointerUp={(event) =>
              commit(Number((event.target as HTMLInputElement).value))
            }
            onKeyUp={(event) =>
              commit(Number((event.target as HTMLInputElement).value))
            }
          />
          <span className="phone-playback-bar-lock" aria-hidden="true">
            🔒
          </span>
        </div>
      </div>
      <button
        type="button"
        className="phone-playback-bar-step"
        aria-label="Next date"
        disabled={shownIndex >= keys.length - 1}
        onClick={() => onStep(1)}
      >
        ›
      </button>
    </div>
  );
}
