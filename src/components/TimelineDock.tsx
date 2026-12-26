import { Fragment, useRef } from "react";
import { DatePointTrack } from "./DatePointTrack";
import type { PlaybackController } from "../playback/usePlaybackController";
import { datePointForDate, type DatePoint } from "../narrative/date-points";
import {
  KnowledgeThroughSelect,
  ReadThroughConfirmation,
  ReadThroughOptions,
  ShieldIcon,
  TimelineModeToggle,
} from "./ProgressControls";
import { useReadThroughConfirmationFocus } from "./useReadThroughConfirmationFocus";
import type {
  NarrativeChapterSummary,
  ReaderProgress,
} from "../narrative/progress";
import {
  chapterDisplayTitle,
  chapterTimelineLabel,
} from "../narrative/progress";
import {
  bookChapterLabel,
  chapterPartPosition,
} from "../narrative/chapter-numbering";
import { useChapterNumbering } from "./ChapterNumberingContext";
import { compareNarrativeChapters } from "../narrative/model";

interface TimelineDockProps {
  idPrefix?: string;
  renderConfirmation?: boolean;
  chapters: readonly NarrativeChapterSummary[];
  progress: ReaderProgress;
  meaningfulDates: readonly string[];
  meaningfulDateSources: ReadonlyMap<string, readonly string[]>;
  pendingReadThrough: string | null;
  onReadThroughChoice: (chapter: string) => void;
  onConfirmReadThrough: () => void;
  onCancelReadThrough: () => void;
  onReturnToZeroState: () => void;
  onKnowledgeChapter: (chapter: string) => void;
  onChapterTimeline?: (chapter: string) => void;
  onDate: (date: string) => void;
  /** ADR-0044: date points up to Read through, in story order. */
  datePoints?: readonly DatePoint[];
  datePointEventCounts?: ReadonlyMap<string, number>;
  /** Opens a date point: sets As of to it and opens its date card. */
  onOpenDatePoint?: (point: DatePoint) => void;
  onChapterMode: () => void;
  onZoom: (zoom: number, pan: number) => void;
  onPan: (delta: number) => void;
  playback?: PlaybackController;
}

export function TimelineDock({
  idPrefix = "desktop",
  renderConfirmation = true,
  chapters,
  progress,
  meaningfulDates,
  pendingReadThrough,
  onReadThroughChoice,
  onConfirmReadThrough,
  onCancelReadThrough,
  onReturnToZeroState,
  onKnowledgeChapter,
  onChapterTimeline,
  onDate,
  datePoints = [],
  datePointEventCounts = new Map(),
  onOpenDatePoint = () => undefined,
  onChapterMode,
  playback,
}: TimelineDockProps) {
  const numbering = useChapterNumbering();
  const readThroughId = `${idPrefix}-read-through`;
  const knowledgeThroughId = `${idPrefix}-knowledge-through`;
  const confirmationHeadingId = `${idPrefix}-read-through-confirmation`;
  const selectedReadThrough =
    pendingReadThrough ?? progress.furthestChapterRead ?? "";
  const readThroughSelect = useRef<HTMLSelectElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  useReadThroughConfirmationFocus(
    renderConfirmation,
    pendingReadThrough,
    confirmButton,
    readThroughSelect,
  );

  return (
    <section
      className="timeline-dock"
      aria-label="Reader progress and temporal navigation"
    >
      <div className="progress-control spoiler-limit">
        <label htmlFor={readThroughId}>
          <ShieldIcon />
          Read through
        </label>
        <select
          ref={readThroughSelect}
          id={readThroughId}
          value={selectedReadThrough}
          onChange={(event) => onReadThroughChoice(event.target.value)}
        >
          <ReadThroughOptions
            chapters={chapters}
            readThroughChapter={progress.furthestChapterRead}
          />
        </select>
        <p>
          <strong>Spoiler-free limit.</strong> Confirm before revealing more.
        </p>
      </div>

      <TimelineModeToggle
        progress={progress}
        meaningfulDates={meaningfulDates}
        onDate={onDate}
        onChapterMode={onChapterMode}
      />

      {progress.mode === "chapter" ? (
        <div className="chapter-navigation">
          <KnowledgeThroughSelect
            id={knowledgeThroughId}
            chapters={chapters}
            progress={progress}
            onKnowledgeChapter={onKnowledgeChapter}
            onReturnToZeroState={onReturnToZeroState}
          />
          <ol
            className="chapter-track"
            aria-label="Reading-order chapter timeline"
          >
            <li className="chapter-track-zero">
              <button
                className={!progress.viewChapter ? "selected" : ""}
                aria-current={!progress.viewChapter ? "true" : undefined}
                aria-label="Zero state"
                onClick={onReturnToZeroState}
              >
                <span className="chapter-above">Zero state</span>
                <span className="chapter-dot" />
                <span className="chapter-details">Pre-book view</span>
              </button>
            </li>
            {chapters.map((chapter, index) => {
              const locked =
                !progress.furthestChapterRead ||
                compareNarrativeChapters(
                  chapter.chapter,
                  progress.furthestChapterRead,
                ) > 0;
              const selected = chapter.chapter === progress.viewChapter;
              // A locked chapter keeps its plain ID: its part is not revealed
              // before it is read (docs/data-model-definition.md, parts
              // paragraph).
              const label = chapterTimelineLabel(chapter, numbering);
              // A titled entry ellipsizes; its full label is the tooltip.
              // Locked entries never show a title (spoiler gate).
              const displayTitle = chapterDisplayTitle(chapter);
              const titled = !locked && displayTitle !== null;
              const bookNumber = chapter.chapter.split(".")[0]!;
              const localNumber = chapter.chapter.split(".")[1]!;
              const accessibleLabel = chapterPartPosition(
                numbering,
                chapter.chapter,
              )
                ? `${bookChapterLabel(numbering, chapter.chapter)}${displayTitle ? ` — ${displayTitle}` : ""}`
                : label;
              return (
                <Fragment key={chapter.chapter}>
                  {(index === 0 ||
                    chapter.chapter.split(".")[0] !==
                      chapters[index - 1]!.chapter.split(".")[0]) && (
                    <li
                      className="chapter-book-divider"
                      key={`book-${chapter.chapter.split(".")[0]}`}
                      title={chapter.bookTitle || undefined}
                    >
                      <span>Book {chapter.chapter.split(".")[0]}</span>
                    </li>
                  )}
                  <li key={chapter.chapter} className="chapter-track-entry">
                    <button
                      data-chapter={chapter.chapter}
                      className={`${selected ? "selected" : ""} ${locked ? "locked" : ""}`}
                      disabled={locked}
                      aria-current={selected ? "true" : undefined}
                      aria-label={
                        locked
                          ? `Book ${bookNumber}, Chapter ${localNumber}, locked`
                          : `Book ${bookNumber}, ${accessibleLabel}`
                      }
                      onClick={() =>
                        (onChapterTimeline ?? onKnowledgeChapter)(
                          chapter.chapter,
                        )
                      }
                    >
                      <span
                        className={`chapter-above${titled ? " titled" : ""}`}
                        title={titled ? label : undefined}
                      >
                        {locked ? `Chapter ${chapter.chapter}` : label}
                      </span>
                      <span className="chapter-dot" />
                    </button>
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </div>
      ) : (
        <DatePointTrack
          points={datePoints}
          selectedKey={
            datePointForDate(datePoints, progress.displayDate)?.key ?? null
          }
          eventCounts={datePointEventCounts}
          onOpen={onOpenDatePoint}
          playback={playback}
        />
      )}

      {renderConfirmation && pendingReadThrough !== null && (
        <ReadThroughConfirmation
          headingId={confirmationHeadingId}
          pendingReadThrough={pendingReadThrough}
          confirmButton={confirmButton}
          onConfirm={onConfirmReadThrough}
          onCancel={onCancelReadThrough}
        />
      )}
    </section>
  );
}
