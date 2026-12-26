import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  compareNarrativeChapters,
  formatNarrativeDate,
} from "../narrative/model";
import {
  asOfPickerSubtitle,
  asOfPillValue,
  asOfUnlockedChapters,
  asOfView,
  revealedInLabel,
} from "../narrative/as-of-view";
import {
  bookChapterLabel,
  chapterLabel,
  chapterPartPosition,
  chapterShortLabel,
} from "../narrative/chapter-numbering";
import { useChapterNumbering } from "./ChapterNumberingContext";
import { datePointKey, deriveDatePoints } from "../narrative/date-points";
import {
  PRE_BOOK_LABEL,
  chapterBook,
  visibleChapterTitle,
  type NarrativeChapterSummary,
  type ReaderProgress,
} from "../narrative/progress";
import {
  BookGlyph,
  CalendarGlyph,
  CheckIcon,
  ChevronIcon,
  ChevronRightIcon,
  CloseIcon,
  EyeIcon,
  JumpToEndIcon,
  JumpToStartIcon,
  ShieldIcon,
} from "./icons";

// The compact "As of" selector (BOB-20261202-XXR0DP): a tappable pill on the
// map and a picker sheet built on the Read through picker's `.chapter-picker`
// shell (a bottom sheet in portrait, a right drawer on short landscape
// screens). It only moves the soft ceiling (the viewed chapter or story
// date); nothing here can write or raise Read through, and chapters after
// Read through are never rendered.

const DATES_TAB = "dates";
const FOCUSABLE_PICKER_ELEMENTS =
  'button:not(:disabled):not([tabindex="-1"]), [tabindex="0"]';

function safeFormatDate(date: string): string | null {
  try {
    return formatNarrativeDate(date);
  } catch {
    return null;
  }
}

interface AsOfPillProps {
  progress: ReaderProgress;
  open: boolean;
  hidden: boolean;
  pillRef: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
  /** Outlined cyan while playback moves As of (ADR-0045 §8). */
  following?: boolean;
  previewLabel?: string | null;
}

/**
 * The on-map As-of pill (compact layouts only). With no Read through yet
 * there is nothing to pick, so it is a static label rather than a button.
 */
export function AsOfPill({
  progress,
  open,
  hidden,
  pillRef,
  onOpen,
  following = false,
  previewLabel = null,
}: AsOfPillProps) {
  const numbering = useChapterNumbering();
  const value = previewLabel ?? asOfPillValue(progress, numbering);
  const text = (
    <span className="as-of-pill-text">
      <span className="as-of-pill-caption">As of</span>{" "}
      <span className="as-of-pill-value">{value}</span>
    </span>
  );
  if (!progress.furthestChapterRead)
    return (
      <span
        className={
          "as-of-pill is-static" + (following ? " playback-following" : "")
        }
        data-testid="as-of-pill"
        hidden={hidden}
      >
        {text}
      </span>
    );
  return (
    <button
      ref={pillRef}
      type="button"
      className={"as-of-pill" + (following ? " playback-following" : "")}
      data-testid="as-of-pill"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={`As of ${value}. Change`}
      hidden={hidden}
      onClick={onOpen}
    >
      {text}
      <ChevronIcon />
    </button>
  );
}

interface AsOfPickerProps {
  chapters: readonly NarrativeChapterSummary[];
  progress: ReaderProgress;
  /** Meaningful story dates up to Read through, in story order. */
  meaningfulDates: readonly string[];
  meaningfulDateSources: ReadonlyMap<string, readonly string[]>;
  /** A chapter row or Latest read: moves only the viewed chapter. */
  onChapter: (chapter: string) => void;
  /** Pre-book zero state: the zero view; Read through is unchanged. */
  onZeroState: () => void;
  /** A Timeline row: moves only the viewed story date. */
  onDate: (date: string) => void;
  /** Inspect ›: opens the viewed chapter's (or date's) card. */
  onInspect: () => void;
  /** Footer Change: opens the existing Read through picker. */
  onChangeReadThrough: () => void;
  onClose: () => void;
}

export function AsOfPicker({
  chapters,
  progress,
  meaningfulDates,
  meaningfulDateSources,
  onChapter,
  onZeroState,
  onDate,
  onInspect,
  onChangeReadThrough,
  onClose,
}: AsOfPickerProps) {
  const numbering = useChapterNumbering();
  const dialog = useRef<HTMLDivElement>(null);
  const idBase = useId();
  const readThrough = progress.furthestChapterRead;
  const view = asOfView(progress);
  const unlocked = useMemo(
    () => asOfUnlockedChapters(chapters, readThrough),
    [chapters, readThrough],
  );
  const books = useMemo(() => {
    const grouped = new Map<string, NarrativeChapterSummary[]>();
    for (const chapter of unlocked) {
      const book = chapterBook(chapter.chapter);
      grouped.set(book, [...(grouped.get(book) ?? []), chapter]);
    }
    return [...grouped].map(([book, bookChapters]) => ({
      book,
      chapters: bookChapters,
    }));
  }, [unlocked]);
  // Timeline rows follow the Date mode rule: none in the zero view.
  const datesAvailable =
    progress.viewChapter !== null && meaningfulDates.length > 0;
  const tabs = [
    ...books.map(({ book }) => book),
    ...(datesAvailable ? [DATES_TAB] : []),
  ];
  const [activeTab, setActiveTab] = useState(() =>
    view.kind === "date" && datesAvailable
      ? DATES_TAB
      : view.kind === "chapter"
        ? chapterBook(view.chapter)
        : (books[books.length - 1]?.book ?? DATES_TAB),
  );
  // ADR-0044: Timeline rows are date points; a day As of marks its month.
  const datePoints = useMemo(
    () =>
      deriveDatePoints(
        meaningfulDates.map((date) => ({
          date,
          source_chapters: meaningfulDateSources.get(date) ?? [],
        })),
      ),
    [meaningfulDates, meaningfulDateSources],
  );
  const activeKey =
    view.kind === "chapter"
      ? view.chapter
      : view.kind === "date"
        ? datePointKey(view.date)
        : null;
  const rowKeys =
    activeTab === DATES_TAB
      ? datePoints.map((point) => point.key)
      : (books
          .find(({ book }) => book === activeTab)
          ?.chapters.map(({ chapter }) => chapter) ?? []);
  const [focusKey, setFocusKey] = useState<string | null>(() =>
    activeKey && rowKeys.includes(activeKey) ? activeKey : null,
  );
  const tabbableKey =
    focusKey && rowKeys.includes(focusKey)
      ? focusKey
      : activeKey && rowKeys.includes(activeKey)
        ? activeKey
        : (rowKeys[0] ?? null);

  const rowFor = (key: string) =>
    [
      ...(dialog.current?.querySelectorAll<HTMLElement>(
        '[role="radio"][data-key]',
      ) ?? []),
    ].find((element) => element.dataset.key === key);

  // Initial focus: the active row, centred; otherwise the pressed quick jump.
  // Set in the opening commit's layout phase, not on a timer, so the browser
  // keeps the modality of the tap or key press that opened the picker.
  useLayoutEffect(() => {
    const row = tabbableKey ? rowFor(tabbableKey) : undefined;
    if (row && tabbableKey === activeKey) {
      row.focus();
      row.scrollIntoView?.({ block: "center" });
      return;
    }
    (
      dialog.current?.querySelector<HTMLElement>(
        '.as-of-jump[aria-pressed="true"]',
      ) ?? row
    )?.focus();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape closes; Tab and Shift+Tab stay inside the sheet. Browser Back
  // closes it too: it has no history entry of its own (as the Read through
  // picker, BOB-20261116-ZBZF9F).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialog.current?.querySelectorAll<HTMLElement>("*") ?? [],
      ).filter((element) => element.matches(FOCUSABLE_PICKER_ELEMENTS));
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      const inside = focusable.includes(active as HTMLElement);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("popstate", onClose);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("popstate", onClose);
    };
  }, [onClose]);

  const moveFocus = (key: string) => {
    setFocusKey(key);
    const row = rowFor(key);
    row?.focus();
    row?.scrollIntoView?.({ block: "nearest" });
  };

  const onRowKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const index = tabbableKey ? rowKeys.indexOf(tabbableKey) : -1;
    let next: string | undefined;
    switch (event.key) {
      case "ArrowDown":
        next = rowKeys[Math.min(index + 1, rowKeys.length - 1)];
        break;
      case "ArrowUp":
        next = rowKeys[Math.max(index - 1, 0)];
        break;
      case "Home":
        next = rowKeys[0];
        break;
      case "End":
        next = rowKeys[rowKeys.length - 1];
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next !== undefined) moveFocus(next);
  };

  const selectTab = (tab: string) => {
    setActiveTab(tab);
    setFocusKey(null);
  };

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const index = tabs.indexOf(activeTab);
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = (index + 1) % tabs.length;
        break;
      case "ArrowLeft":
        next = (index - 1 + tabs.length) % tabs.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const tab = tabs[next]!;
    selectTab(tab);
    dialog.current
      ?.querySelector<HTMLElement>(`[role="tab"][data-tab="${tab}"]`)
      ?.focus();
  };

  const row = (key: string) => ({
    role: "radio" as const,
    type: "button" as const,
    "aria-checked": key === activeKey,
    "data-key": key,
    tabIndex: key === tabbableKey ? 0 : -1,
    onFocus: () => setFocusKey(key),
    onKeyDown: onRowKeyDown,
  });

  const titleId = `${idBase}-title`;
  const panelId = `${idBase}-panel`;
  const latestPressed = view.kind === "chapter" && view.chapter === readThrough;
  const pointsByYear = useMemo(() => {
    const groups: { year: string; points: typeof datePoints }[] = [];
    for (const point of datePoints) {
      const last = groups[groups.length - 1];
      if (last?.year === point.year)
        groups[groups.length - 1] = {
          year: point.year,
          points: [...last.points, point],
        };
      else groups.push({ year: point.year, points: [point] });
    }
    return groups;
  }, [datePoints]);
  // Source chapters are shown only up to Read through (defence in depth: the
  // date options are already bounded by it).
  const visibleSources = (date: string) =>
    (meaningfulDateSources.get(date) ?? []).filter(
      (chapter) =>
        readThrough !== null &&
        compareNarrativeChapters(chapter, readThrough) <= 0,
    );

  return createPortal(
    <>
      <div
        className="chapter-picker-backdrop"
        aria-hidden="true"
        data-testid="as-of-picker-backdrop"
        onClick={onClose}
      />
      <div
        ref={dialog}
        className="chapter-picker as-of-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="as-of-header">
          <EyeIcon />
          <div className="as-of-title">
            <h2 id={titleId}>As of</h2>
            <p>{asOfPickerSubtitle(progress, numbering)}</p>
          </div>
          {view.kind !== "zero" && (
            <button
              type="button"
              className="as-of-inspect"
              aria-label={
                view.kind === "chapter"
                  ? `Inspect ${chapterLabel(numbering, view.chapter)}`
                  : `Inspect ${formatNarrativeDate(datePointKey(view.date))}`
              }
              onClick={onInspect}
            >
              Inspect
              <ChevronRightIcon />
            </button>
          )}
          <button
            type="button"
            className="button chapter-picker-close"
            aria-label="Close"
            title="Close"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        <div className="as-of-body">
          <div
            className="chapter-picker-tabs as-of-tabs"
            role="tablist"
            aria-label="As of views"
          >
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`${idBase}-tab-${tab}`}
                data-tab={tab}
                aria-selected={tab === activeTab}
                aria-controls={panelId}
                tabIndex={tab === activeTab ? 0 : -1}
                onClick={() => selectTab(tab)}
                onKeyDown={onTabKeyDown}
              >
                {tab === DATES_TAB ? <CalendarGlyph /> : <BookGlyph />}
                <span className="chapter-picker-tab-title">
                  {tab === DATES_TAB ? "Timeline" : `Book ${tab}`}
                </span>
              </button>
            ))}
          </div>
          <div className="as-of-jumps">
            {readThrough && (
              <button
                type="button"
                className="as-of-jump"
                aria-label={`Latest read, ${chapterLabel(numbering, readThrough)}`}
                aria-pressed={latestPressed}
                onClick={() => onChapter(readThrough)}
              >
                <JumpToEndIcon />
                Latest read
                <small>· {chapterShortLabel(numbering, readThrough)}</small>
              </button>
            )}
            <button
              type="button"
              className="as-of-jump"
              aria-label={PRE_BOOK_LABEL}
              aria-pressed={view.kind === "zero"}
              onClick={onZeroState}
            >
              <JumpToStartIcon />
              Pre-book
              <small>zero state</small>
            </button>
          </div>
          <div className="as-of-listwrap">
            <div
              className="as-of-list"
              role="radiogroup"
              id={panelId}
              aria-labelledby={`${idBase}-tab-${activeTab}`}
            >
              {activeTab === DATES_TAB
                ? pointsByYear.map(({ year, points }) => (
                    <div className="as-of-year-group" key={year}>
                      <p className="as-of-year" aria-hidden="true">
                        {year}
                      </p>
                      {points.map((point) => {
                        const tag =
                          point.precision === "year"
                            ? "year only"
                            : point.includesDays
                              ? "includes days"
                              : null;
                        const sourceId = `${idBase}-date-${point.key}`;
                        const sources = [
                          ...new Set(
                            point.dates.flatMap((date) => visibleSources(date)),
                          ),
                        ].sort(compareNarrativeChapters);
                        return (
                          <button
                            key={point.key}
                            className="as-of-row as-of-date-row"
                            aria-label={
                              tag ? `${point.label}, ${tag}` : point.label
                            }
                            aria-describedby={sourceId}
                            data-date-point={point.key}
                            {...row(point.key)}
                            onClick={() => onDate(point.ceilingDate)}
                          >
                            <span className="as-of-row-main">
                              <span className="as-of-row-name">
                                {point.label}
                                {tag && (
                                  <span className="as-of-date-tag">{tag}</span>
                                )}
                              </span>
                              <span className="as-of-row-title" id={sourceId}>
                                {revealedInLabel(sources, numbering)}
                              </span>
                            </span>
                            <span className="as-of-row-mark">
                              {point.key === activeKey && <CheckIcon />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                : (
                    books.find(({ book }) => book === activeTab)?.chapters ?? []
                  ).map((summary) => {
                    const chapter = summary.chapter;
                    const title = visibleChapterTitle(
                      chapters,
                      chapter,
                      readThrough,
                    );
                    const date = safeFormatDate(summary.date);
                    const detailId = `${idBase}-chapter-${chapter}`;
                    return (
                      <button
                        key={chapter}
                        className="as-of-row as-of-chapter-row"
                        aria-label={`Book ${chapterBook(chapter)}, ${bookChapterLabel(numbering, chapter)}`}
                        aria-describedby={
                          [
                            date ? `${detailId}-date` : null,
                            title ? `${detailId}-title` : null,
                          ]
                            .filter(Boolean)
                            .join(" ") || undefined
                        }
                        {...row(chapter)}
                        onClick={() => onChapter(chapter)}
                      >
                        <span className="as-of-row-main">
                          <span className="as-of-row-name">
                            {chapterPartPosition(numbering, chapter)
                              ? bookChapterLabel(numbering, chapter)
                              : chapterLabel(numbering, chapter)}
                          </span>
                          {title && (
                            <span
                              className="as-of-row-title"
                              id={`${detailId}-title`}
                            >
                              {title}
                            </span>
                          )}
                        </span>
                        {date && (
                          <span
                            className="as-of-row-date"
                            id={`${detailId}-date`}
                          >
                            {date}
                          </span>
                        )}
                        <span className="as-of-row-mark">
                          {chapter === activeKey ? (
                            <CheckIcon />
                          ) : chapter === readThrough ? (
                            <ShieldIcon />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
            </div>
            <span className="as-of-fade top" aria-hidden="true" />
            <span className="as-of-fade" aria-hidden="true" />
          </div>
        </div>
        <footer className="as-of-footer">
          <ShieldIcon />
          <p>
            <strong>
              Read through ·{" "}
              {readThrough
                ? `Book ${chapterBook(readThrough)} · ${chapterShortLabel(numbering, readThrough)}`
                : "Pre-book"}
            </strong>
            Spoiler-free limit. Nothing here changes it.
          </p>
          <button
            type="button"
            aria-label="Change Read through"
            onClick={onChangeReadThrough}
          >
            Change
          </button>
        </footer>
      </div>
    </>,
    document.body,
  );
}
