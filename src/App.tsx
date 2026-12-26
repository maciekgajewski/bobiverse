import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ABOUT_CAPTION_ENTITY_ID, AboutDialog } from "./components/AboutDialog";
import {
  WHATS_NEW_CAPTION_ENTITY_ID,
  WhatsNewDialog,
} from "./components/WhatsNewDialog";
import { useFocusAfterCommit } from "./components/useFocusAfterCommit";
import { markWhatsNewSeen, shouldAutoShowWhatsNew } from "./whats-new";
import {
  AppHistorySync,
  isAppHistoryState,
  loadHistoryGen,
  projectAppHistory,
  sameInspectorStack,
  stackFromState,
  storeHistoryGen,
  type AppDialog,
  type AppHistoryState,
} from "./app-history";
import { AsOfPicker, AsOfPill } from "./components/AsOfPicker";
import { DetailSheet } from "./components/DetailSheet";
import { InspectorBreadcrumb } from "./components/InspectorBreadcrumb";
import { StarMap, type MapScale } from "./components/MapScene";
import { LayersControl } from "./components/LayersControl";
import { bobExplorationCorridors } from "./narrative/map-layers";
import {
  journeyContextLegs,
  journeyIndex,
  travelHistoriesFor,
} from "./narrative/journeys";
import { journeyTooltip } from "./narrative/journey-copy";
import { ObjectBrowser } from "./components/ObjectBrowser";
import {
  ChapterLink,
  InspectorHistoryControls,
  ObjectInspector,
} from "./components/ObjectInspector";
import {
  CloseIcon,
  ResetViewIcon,
  SearchIcon,
  TopbarReadThrough,
} from "./components/ProgressControls";
import { TimelineDock } from "./components/TimelineDock";
import { nearbySystems, nearbySystemsResult } from "./domain/data";
import { mapDisplayConfig } from "./domain/config";
import {
  GALACTIC_STARFIELD_SOURCE_URL,
  GALACTIC_STARFIELD_SHORT_CREDIT,
  GALACTIC_STARFIELD_UI_CREDIT,
} from "./domain/galactic-starfield";
import type { SelectionIdentity } from "./domain/selection";
import {
  changesAtDatePoint,
  chaptersAtDatePoint,
  datePointForDate,
  datePointKey,
  deriveDatePoints,
  eventsAtDatePoint,
  type DatePoint,
} from "./narrative/date-points";
import type {
  DateCardPlaybackActions,
  DatePointCardData,
} from "./components/DatePointCard";
import type { SheetSnap } from "./domain/sheet-snap";
import type { StellarSystem } from "./domain/types";
import { DISPLAY_DISTANCE_UNIT } from "./domain/units";
import { inspectorBreadcrumbTrail } from "./narrative/breadcrumb";
import {
  buildNarrativeBrowserGroups,
  narrativeItemBeforeExistence,
} from "./narrative/browser";
import {
  focusSystemIdForSelection,
  isSelectionEligibleForMap,
  projectNarrativeMap,
} from "./narrative/map";
import { chronicleView } from "./narrative/chronicle";
import {
  systemViewEntryForNarrativeSelection,
  type SystemViewEntry,
} from "./system-view";
import {
  chapterSoftCeiling,
  generateNarrativeWorld,
  characterTravelLegs,
  meaningfulNarrativeDateOptions,
  projectNarrativeChapterDetail,
  formatNarrativeDate,
  preparedInlineLinkFallbackLabels,
  type MeaningfulNarrativeDate,
  type NarrativeChapterDetail,
  type NarrativeWorld,
} from "./narrative/model";
import {
  confirmReadThrough,
  forgetReaderProgress,
  loadReaderProgress,
  normalizeReaderProgress,
  persistReaderProgress,
  setBobTravelsLayer,
  setMapLayer,
  mapLayerOn,
  returnToZeroState,
  selectDisplayDate,
  selectKnowledgeChapter,
  selectZeroKnowledgeView,
  setTimelineViewport,
  type ReaderProgress,
} from "./narrative/progress";
import {
  narrativeChapterNumbering,
  narrativeChapters,
  narrativeCorpus,
  narrativePreparationError,
} from "./narrative/runtime";
import { chapterLabel } from "./narrative/chapter-numbering";
import { ChapterNumberingProvider } from "./components/ChapterNumberingContext";
import { resolveSpeciesPresentations } from "./narrative/species-presentation";
import { ENABLE_ENTER_SYSTEM } from "./features";
import { PlaybackTransport } from "./components/PlaybackTransport";
import {
  PhonePlaybackChip,
  PhonePlaybackControls,
} from "./components/PhonePlaybackControls";
import { phonePlaybackModel } from "./playback/phone-playback-model";
import { isSideDrawer } from "./domain/sheet-snap";
import { datePointForDateLink } from "./narrative/date-points";
import { usePlaybackController } from "./playback/usePlaybackController";
import { discoveredAt } from "./playback/discovery";
import {
  stepReducedMotion,
  type ReducedMotionState,
} from "./playback/reduced-motion";
import { LabelIconLegend } from "./components/LabelIconLegend";
import { PhonePlaybackBar } from "./components/PhonePlaybackBar";
import {
  eventDatingChapters,
  outsideEventLabels,
} from "./playback/outside-labels";
import type { PositionPc } from "./narrative/animation-points";
import "./styles.css";

const EMPTY_SYSTEMS: StellarSystem[] = [];
const EMPTY_NARRATIVE_WORLD: NarrativeWorld = {
  entities: [],
  activity: [],
  view: { chapter: null, display_date: null },
};
type NarrativeMapProjection = ReturnType<typeof projectNarrativeMap>;
interface ApplicationProjection {
  progress: ReaderProgress;
  dateOptions: readonly MeaningfulNarrativeDate[];
  /** ADR-0044: date points up to Read through, in story order. */
  datePoints: readonly DatePoint[];
  world: NarrativeWorld;
  chapterDetail: NarrativeChapterDetail | null;
  map: NarrativeMapProjection;
  error: string | null;
}
interface InspectorHistory {
  entries: readonly SelectionIdentity[];
  index: number;
  /**
   * The view (mode, viewed chapter, As of) each entry was shown in, aligned
   * with entries. Back/Forward restore it, so a date link that switches from
   * Chapter mode to Date mode keeps the originating card and Back returns to
   * it in Chapter mode. Absent after a reload, which restores the stack
   * without views.
   */
  views?: readonly HistoryView[];
}
interface HistoryView {
  mode: ReaderProgress["mode"];
  viewChapter: string | null;
  displayDate: string | null;
}
const historyViewOf = (progress: ReaderProgress): HistoryView => ({
  mode: progress.mode,
  viewChapter: progress.viewChapter,
  displayDate: progress.displayDate,
});
function sameHistoryView(left: HistoryView, right: HistoryView): boolean {
  return (
    left.mode === right.mode &&
    left.viewChapter === right.viewChapter &&
    left.displayDate === right.displayDate
  );
}
const EMPTY_INSPECTOR_HISTORY: InspectorHistory = {
  entries: [],
  index: -1,
};
const SYSTEM_VIEW_HISTORY_KEY = "bobiverse.system-view";
interface SystemMode {
  entry: SystemViewEntry;
}
type MobilePanel = "menu" | "browser" | "inspector";
/**
 * The full astronomy data credits: the catalogue line, the source
 * acknowledgements and the prescribed linked backdrop credit. Shared by the
 * desktop map-corner notice card and the compact menu.
 */
function AstronomyCreditDetails() {
  return (
    <>
      <p className="astronomy-notice-catalogues">{ASTRONOMY_CATALOGUE_LINE}</p>
      <p>
        {Object.values(nearbySystems?.metadata.sources ?? {})
          .map((source) => source.acknowledgement)
          .join(" ")}
      </p>
      <p>
        <a
          href={GALACTIC_STARFIELD_SOURCE_URL}
          target="_blank"
          rel="noreferrer"
        >
          {GALACTIC_STARFIELD_UI_CREDIT}
        </a>
      </p>
    </>
  );
}
const ASTRONOMY_CATALOGUE_LINE =
  "GCNS · CNS5 · Gaia DR3 · WDS · Kirkpatrick 20-pc census · VizieR IV/27A";
const FOCUSABLE_PANEL_ELEMENTS =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function projectionErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unknown narrative projection error.";
}

function emptyMapProjection(): NarrativeMapProjection {
  return {
    knownSystemIds: new Set(),
    missingAstronomySystemIds: new Set(),
    narrativeSystemIdsByAstronomyId: new Map(),
    activeSystemIds: new Set(),
    contextSystems: [],
    astronomySearchAliasesByNarrativeId: new Map(),
    systemStatuses: new Map(),
  };
}

function sameSelection(
  left: SelectionIdentity,
  right: SelectionIdentity,
): boolean {
  return (
    left.kind === right.kind &&
    left.id === right.id &&
    (left.kind !== "component" ||
      right.kind !== "component" ||
      left.systemId === right.systemId)
  );
}

function rootInspectorHistory(selection: SelectionIdentity): InspectorHistory {
  return { entries: [selection], index: 0 };
}

/**
 * The stack after following a link inside the open card to `next`: the
 * entries up to the current card that are still eligible, with adjacent
 * duplicates left by the pruning collapsed (so Back is never a no-op), then
 * `next` unless it is already on top. Any forward branch is discarded, as
 * for a relationship link. `rewritten` reports a dropped earlier entry,
 * which is a generation-guarded rewrite of browser history rather than one
 * step.
 */
function pushInspectorHistory(
  history: InspectorHistory,
  current: SelectionIdentity | null,
  next: SelectionIdentity,
  isEligible: (candidate: SelectionIdentity) => boolean,
  keepInHistory: (
    candidate: SelectionIdentity,
    index: number,
  ) => boolean = isEligible,
): { history: InspectorHistory; rewritten: boolean } {
  const top = history.entries[history.index];
  const prefix =
    current && top && sameSelection(top, current)
      ? history.entries.slice(0, history.index + 1)
      : current
        ? [current]
        : [];
  // Pruning can leave two visits to the same card side by side (Jacques,
  // Mario, Chapter 2.59, Mario -> Jacques, Mario, Mario); keep one.
  const kept: { entry: SelectionIdentity; index: number }[] = [];
  prefix.forEach((entry, index) => {
    if (!keepInHistory(entry, index)) return;
    const last = kept.at(-1);
    if (last && sameSelection(last.entry, entry)) return;
    kept.push({ entry, index });
  });
  const base = kept.map(({ entry }) => entry);
  const keptIndices = kept.map(({ index }) => index);
  const rewritten = base.length !== prefix.length;
  const last = base.at(-1);
  const keptViews = history.views
    ? keptIndices.map((index) => history.views![index]!)
    : undefined;
  if (last && sameSelection(last, next))
    return {
      history: {
        entries: base,
        index: base.length - 1,
        ...(keptViews ? { views: keptViews } : {}),
      },
      rewritten,
    };
  return {
    history: {
      entries: [...base, next],
      index: base.length,
      ...(keptViews ? { views: keptViews } : {}),
    },
    rewritten,
  };
}

/** A stored Read through chapter, or null when it is not a known chapter. */
function readThroughChapter(chapter: string | null): string | null {
  return chapter !== null &&
    narrativeChapters.some((candidate) => candidate.chapter === chapter)
    ? chapter
    : null;
}

function projectReaderProgress(
  next: ReaderProgress,
  systems: readonly StellarSystem[],
): ApplicationProjection {
  if (!narrativeCorpus) {
    throw new Error(
      narrativePreparationError ?? "Narrative corpus preparation failed.",
    );
  }
  // Read through is the knowledge bound (design principles §1, ADR-0031,
  // BOB-20261120-C3EY9W): the world and the date options use every chapter up
  // to it, and the selected chapter or date is only the soft ceiling.
  const readThrough = readThroughChapter(next.furthestChapterRead);
  const readThroughOptions = readThrough
    ? meaningfulNarrativeDateOptions(narrativeCorpus, readThrough)
    : [];
  const progress = normalizeReaderProgress(
    next,
    narrativeChapters,
    readThroughOptions.map(({ date }) => date),
  );
  const dateOptions = progress.viewChapter ? readThroughOptions : [];
  const datePoints = deriveDatePoints(dateOptions);
  const world = generateNarrativeWorld(
    narrativeCorpus,
    !progress.viewChapter
      ? { readThrough: null, softCeiling: null }
      : progress.mode === "date" && progress.displayDate
        ? {
            readThrough: progress.furthestChapterRead,
            softCeiling: progress.displayDate,
          }
        : {
            readThrough: progress.furthestChapterRead,
            softCeiling: chapterSoftCeiling(
              narrativeCorpus,
              progress.viewChapter,
            ),
            chapter: progress.viewChapter,
          },
  );
  const chapterDetail =
    progress.mode === "chapter" && progress.viewChapter
      ? projectNarrativeChapterDetail(
          narrativeCorpus,
          progress.viewChapter,
          world,
        )
      : null;
  return {
    progress,
    dateOptions,
    datePoints,
    world,
    chapterDetail,
    map: projectNarrativeMap(
      world,
      systems,
      mapDisplayConfig.context_radius_ly,
      progress.mode,
    ),
    error: null,
  };
}

function loadInitialProjection(
  systems: readonly StellarSystem[],
): ApplicationProjection {
  const preliminary = loadReaderProgress(narrativeChapters, []);
  try {
    if (!narrativeCorpus) {
      throw new Error(
        narrativePreparationError ?? "Narrative corpus preparation failed.",
      );
    }
    const readThrough = readThroughChapter(preliminary.furthestChapterRead);
    const initialOptions = readThrough
      ? meaningfulNarrativeDateOptions(narrativeCorpus, readThrough)
      : [];
    return projectReaderProgress(
      loadReaderProgress(
        narrativeChapters,
        initialOptions.map(({ date }) => date),
      ),
      systems,
    );
  } catch (error) {
    return {
      progress: preliminary,
      dateOptions: [],
      datePoints: [],
      world: EMPTY_NARRATIVE_WORLD,
      chapterDetail: null,
      map: emptyMapProjection(),
      error: projectionErrorMessage(error),
    };
  }
}

function canRenderWebgl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

// Whether a selection may be shown in a projection: the rule
// `updateProgress` applies to the open card and its history.
function isSelectionEligibleInProjection(
  candidate: SelectionIdentity,
  projection: Pick<
    ApplicationProjection,
    "progress" | "world" | "chapterDetail" | "map" | "datePoints"
  >,
): boolean {
  if (candidate.kind === "chapter")
    return (
      projection.progress.mode === "chapter" &&
      projection.progress.viewChapter === candidate.id &&
      projection.chapterDetail?.chapter === candidate.id
    );
  if (candidate.kind === "component") return false;
  // ADR-0044: a date card stays open while its point is known up to Read
  // through, whatever date is As of and in either mode, so Back returns to
  // it after a chapter link from the card (which moves to Chapter mode).
  // Switching to Chapter mode with the mode toggle closes it explicitly.
  if (candidate.kind === "date")
    return projection.datePoints.some((point) => point.key === candidate.id);
  // ADR-0038: a journey exists exactly while its leg is in the projected
  // travel histories (both ceilings).
  if (candidate.kind === "travel")
    return narrativeCorpus
      ? journeyIndex(
          projection.world,
          travelHistoriesFor(narrativeCorpus, projection.world),
        ).has(candidate.id)
      : false;
  // Rule (g): a read entity's card still opens before it exists at the soft
  // ceiling (BOB-20261120-73F83F).
  if (
    candidate.kind === "narrative" &&
    narrativeItemBeforeExistence(projection.world, candidate.id)
  )
    return true;
  return isSelectionEligibleForMap(
    candidate,
    projection.world,
    new Set(projection.map.contextSystems.map((system) => system.id)),
  );
}

// A history entry can be returned to when it is eligible now, or when it is
// eligible in the view it was shown in (a chapter card left behind by a date
// link that switched to Date mode, or a journey not visible at the new As of).
function isHistoryEntryRestorable(
  candidate: SelectionIdentity,
  index: number,
  history: InspectorHistory,
  projection: ApplicationProjection,
  systems: readonly StellarSystem[],
): boolean {
  if (isSelectionEligibleInProjection(candidate, projection)) return true;
  const view = history.views?.[index];
  if (!view || sameHistoryView(view, historyViewOf(projection.progress)))
    return false;
  try {
    return isSelectionEligibleInProjection(
      candidate,
      projectReaderProgress({ ...projection.progress, ...view }, systems),
    );
  } catch {
    return false;
  }
}

interface HistoryBoot {
  projection: ApplicationProjection;
  gen: number;
  stack: InspectorHistory;
  /** What the browser holds from the base entry up to the current one. */
  model: AppHistoryState[];
}

/** The last start-up generation bump, so a repeated boot does not redo it. */
let lastBootBump: { staleGen: number; gen: number } | null = null;

// On reload the browser keeps `history.state`. The card stack is restored
// only when the entry is from this tab's current generation and every
// selection is still eligible; otherwise a new generation starts and the
// first sync walks back to the base entry and rewrites it. Restoring never
// touches reader progress (BOB-20261116-ZBZF9F).
function bootHistory(projection: ApplicationProjection): HistoryBoot {
  const gen = loadHistoryGen();
  const state: unknown = window.history.state;
  if (!isAppHistoryState(state))
    return { projection, gen, stack: EMPTY_INSPECTOR_HISTORY, model: [] };
  const stack = stackFromState(state);
  if (
    state.gen === gen &&
    !projection.error &&
    stack.entries.every((entry) =>
      isSelectionEligibleInProjection(entry, projection),
    )
  ) {
    const model = projectAppHistory(stack, null, gen);
    // About and What's new are not restored; the first sync steps off the
    // dialog entry.
    if (state.layer === "dialog") model.push(state);
    return {
      projection,
      gen,
      stack: stack.index >= 0 ? stack : EMPTY_INSPECTOR_HISTORY,
      model,
    };
  }
  const below = Math.max(
    0,
    Math.min(state.depth, (window.history.length || 1) - 1),
  );
  // StrictMode runs this twice in development; the second run must not bump
  // the generation again, or the stored one would run ahead of the app's.
  const repeat =
    lastBootBump !== null &&
    lastBootBump.staleGen === state.gen &&
    lastBootBump.gen === gen;
  const nextGen = repeat ? gen : storeHistoryGen(gen + 1);
  lastBootBump = { staleGen: state.gen, gen: nextGen };
  return {
    projection,
    gen: nextGen,
    stack: EMPTY_INSPECTOR_HISTORY,
    model: Array.from({ length: below + 1 }, () => state),
  };
}

function isCompactLayout(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 1199px)").matches
  );
}

function subscribeCompactLayout(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia("(max-width: 1199px)");
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/**
 * Whether the compact layout (<= 1199px) is active. The compact As-of pill
 * replaces the map badge only there, so the desktop DOM stays unchanged
 * (BOB-20261202-XXR0DP).
 */
function useCompactLayout(): boolean {
  return useSyncExternalStore(
    subscribeCompactLayout,
    isCompactLayout,
    () => false,
  );
}

function isSideDrawerLayout(): boolean {
  return typeof window.matchMedia === "function" && isSideDrawer();
}

function subscribeSideDrawer(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(
    "(max-width: 1199px) and (max-height: 500px)",
  );
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/** Landscape phones show the detail sheet as a right-hand drawer. */
function useSideDrawer(): boolean {
  return useSyncExternalStore(
    subscribeSideDrawer,
    isSideDrawerLayout,
    () => false,
  );
}

// Task B: chapter header dates, for undated events shown outside playback.
const narrativeChapterDates = new Map<string, string>(
  (narrativeCorpus?.chapters ?? []).map((chapter) => [
    String(chapter.chapter),
    String(chapter.date),
  ]),
);

export default function App() {
  return (
    <ChapterNumberingProvider numbering={narrativeChapterNumbering}>
      <AppShell />
    </ChapterNumberingProvider>
  );
}

function AppShell() {
  const systems = nearbySystems?.systems ?? EMPTY_SYSTEMS;
  const [boot] = useState(() => bootHistory(loadInitialProjection(systems)));
  const [selection, setSelection] = useState<SelectionIdentity | null>(
    () => boot.stack.entries[boot.stack.index] ?? null,
  );
  const [systemMode, setSystemMode] = useState<SystemMode | null>(null);
  const systemModeRef = useRef<SystemMode | null>(null);
  const pendingSystemExitReason = useRef<string | null>(null);
  const [inspectorHistory, setInspectorHistory] = useState<InspectorHistory>(
    boot.stack,
  );
  // Browser history projects the card stack plus one dialog
  // (src/app-history.ts). `historyGen` changes whenever the stack is cleared
  // or replaced rather than stepped.
  const [historyGen, setHistoryGen] = useState(boot.gen);
  const [historySync] = useState(() => new AppHistorySync(window.history));
  const popStateHandler = useRef<(state: unknown) => void>(() => undefined);
  const [browserQuery, setBrowserQuery] = useState("");
  const [selectionStatus, setSelectionStatus] = useState("");
  const [mobilePanel, setMobilePanel] = useState<MobilePanel | null>(null);
  // Compact detail sheet height. Map taps open it at peek so the map stays
  // in view; the browser and menu open it at half.
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("half");
  const menuButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchOrigin = useRef<"pill" | "menu" | null>(null);
  const mobilePanelElement = useRef<HTMLDivElement>(null);
  const [astronomyNoticeOpen, setAstronomyNoticeOpen] = useState(false);
  const astronomyNoticeButton = useRef<HTMLButtonElement>(null);
  const aboutLink = useRef<HTMLButtonElement>(null);
  const [aboutOrigin, setAboutOrigin] = useState<"topbar" | "menu" | null>(
    null,
  );
  const whatsNewLink = useRef<HTMLButtonElement>(null);
  // Decided before any reader state is loaded or written, so a first visit is
  // told apart from a returning reader (src/whats-new.ts).
  const [whatsNewOrigin, setWhatsNewOrigin] = useState<
    "auto" | "topbar" | "menu" | null
  >(() => (shouldAutoShowWhatsNew() ? "auto" : null));
  const [webgl, setWebgl] = useState<"checking" | "ready" | "unsupported">(
    "checking",
  );
  const [resetToken, setResetToken] = useState(0);
  const [applicationProjection, setApplicationProjection] = useState(
    () => boot.projection,
  );
  const progress = applicationProjection.progress;
  const [pendingReadThrough, setPendingReadThrough] = useState<string | null>(
    null,
  );
  // Which Read through control opened the pending confirmation. The top-bar
  // control renders its own dialog because the desktop dock is hidden on
  // compact layouts.
  const [readThroughOrigin, setReadThroughOrigin] = useState<"topbar" | "dock">(
    "dock",
  );
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);
  // The compact As-of picker (BOB-20261202-XXR0DP). Its footer **Change**
  // asks the top-bar Read through chip to open its own picker.
  const [asOfPickerOpen, setAsOfPickerOpen] = useState(false);
  const [readThroughPickerRequest, setReadThroughPickerRequest] = useState(0);
  const asOfPill = useRef<HTMLButtonElement>(null);
  const compactLayout = useCompactLayout();
  const playbackPositions = useMemo(
    () =>
      new Map<string, PositionPc>(
        systems.map((system) => [
          system.id,
          {
            x: system.position_pc.xg,
            y: system.position_pc.yg,
            z: system.position_pc.zg,
          },
        ]),
      ),
    [systems],
  );
  // About, What's new, the Read through picker and the As-of picker make the
  // shell inert. Focus goes back to their opener once the close has
  // committed and the shell can take focus again, not on a timer
  // (useFocusAfterCommit).
  const shellInert =
    aboutOrigin !== null ||
    whatsNewOrigin !== null ||
    chapterPickerOpen ||
    (asOfPickerOpen && compactLayout);
  const focusAfterCommit = useFocusAfterCommit(shellInert);
  const [mapScale, setMapScale] = useState<MapScale>({
    label: `1 ${DISPLAY_DISTANCE_UNIT}`,
    pixelWidth: 50,
  });
  const meaningfulDateOptions = applicationProjection.dateOptions;
  const meaningfulDates = useMemo(
    () => meaningfulDateOptions.map(({ date }) => date),
    [meaningfulDateOptions],
  );
  const meaningfulDateSources = useMemo(
    () =>
      new Map(
        meaningfulDateOptions.map(({ date, source_chapters }) => [
          date,
          source_chapters,
        ]),
      ),
    [meaningfulDateOptions],
  );
  const narrativeWorld = applicationProjection.world;
  // ADR-0045 tasks 4 and 5: desktop transport on the wide layout, phone
  // controls on compact layouts, both in Date mode only.
  const playbackDatePoints = applicationProjection.datePoints;
  const playbackAsOfDatePoint =
    datePointForDate(playbackDatePoints, progress.displayDate)?.key ??
    datePointForDateLink(playbackDatePoints, progress.displayDate)?.key ??
    null;
  const playback = usePlaybackController({
    enabled:
      progress.mode === "date" &&
      progress.furthestChapterRead !== null &&
      playbackDatePoints.length > 0,
    corpus: narrativeCorpus,
    positions: playbackPositions,
    readThrough: progress.furthestChapterRead,
    datePoints: playbackDatePoints,
    asOfDatePoint: playbackAsOfDatePoint,
    mode: progress.mode,
  });
  const phonePlayback = playback.enabled && compactLayout;
  const [scrubPreview, setScrubPreview] = useState<string | null>(null);
  const commitPhoneDate = (key: string) => {
    const point = playbackDatePoints.find((candidate) => candidate.key === key);
    if (!point) return;
    const status = playback.snapshot?.status ?? "idle";
    if (status !== "idle") {
      playback.seekDatePoint?.(key);
      followAsOf(key);
      return;
    }
    try {
      const next = selectDisplayDate(
        progress,
        point.ceilingDate,
        meaningfulDates,
      );
      setApplicationProjection(projectReaderProgress(next, systems));
    } catch {
      // Keep the current As of if the point no longer projects.
    }
  };
  const stepPhoneDate = (direction: 1 | -1) => {
    const keys = playbackDatePoints.map((point) => point.key);
    const status = playback.snapshot?.status ?? "idle";
    const current =
      status !== "idle"
        ? (playback.snapshot?.datePoint ?? playbackAsOfDatePoint)
        : playbackAsOfDatePoint;
    const index = Math.max(
      0,
      keys.findIndex((key) => key === current),
    );
    const nextIndex = Math.min(keys.length - 1, Math.max(0, index + direction));
    const key = keys[nextIndex];
    if (key) commitPhoneDate(key);
  };
  // ADR-0045 task 6: date-card Play from here / Play to here.
  const dateCardPlayback: DateCardPlaybackActions = {
    range: playback.range,
    preparing: playback.preparing,
    status: playback.snapshot?.status ?? "idle",
    readThroughDatePoint: playback.readThroughDatePoint,
    datePoints: playbackDatePoints,
    playFromHere: (datePoint: string) => {
      setApplicationProjection((current) => ({
        ...current,
        progress: setMapLayer(current.progress, "playbackControls", true),
      }));
      return playback.playFromHere(datePoint);
    },
    playToHere: (datePoint: string) => {
      setApplicationProjection((current) => ({
        ...current,
        progress: setMapLayer(current.progress, "playbackControls", true),
      }));
      return playback.playToHere(datePoint);
    },
  };
  // On phones, starting playback from a date card closes the sheet so the
  // map is visible (ADR-0045 §3). The selection and history stay as they are.
  const closePhoneSheetForPlayback = () => {
    if (mobilePanel === "inspector") setMobilePanel(null);
  };
  const phoneDateCardPlayback: DateCardPlaybackActions = {
    ...dateCardPlayback,
    playFromHere: (datePoint: string) => {
      // Close the sheet only when playback started or was queued; a tap
      // dropped while a build is pending leaves the sheet open.
      const started = playback.playFromHere(datePoint);
      if (started) {
        // Only a card start that begins a new session keeps the sheet closed.
        // A card action while a session is already playing or paused does not.
        const status = playback.snapshot?.status ?? "idle";
        if (
          mobilePanel === "inspector" &&
          status !== "playing" &&
          status !== "paused"
        )
          phoneCardStart.current = true;
        closePhoneSheetForPlayback();
      }
      return started;
    },
    playToHere: (datePoint: string) => {
      const started = playback.playToHere(datePoint);
      if (started) {
        const status = playback.snapshot?.status ?? "idle";
        if (
          mobilePanel === "inspector" &&
          status !== "playing" &&
          status !== "paused"
        )
          phoneCardStart.current = true;
        closePhoneSheetForPlayback();
      }
      return started;
    },
  };
  // ADR-0045 task 7: leg paths and star-system mapping come from the chain
  // store (built once per Read through alongside the chain).
  const playbackOutside = useMemo(
    () => ({
      mode:
        progress.mode === "chapter" ? ("chapter" as const) : ("date" as const),
      asOfDatePoint: playbackAsOfDatePoint,
      viewChapter: progress.viewChapter,
    }),
    [progress.mode, playbackAsOfDatePoint, progress.viewChapter],
  );
  const playbackEventLabels = playback.eventLabels;
  const playbackLayers = useMemo(
    () =>
      playback.enabled && playback.chain && playback.geometry
        ? {
            chain: playback.chain,
            engineRef: playback.engineRef,
            legs: playback.geometry.legs,
            astronomyByLocation: playback.geometry.astronomyByLocation,
            eventLabels: playbackEventLabels,
          }
        : undefined,
    [
      playback.enabled,
      playback.chain,
      playback.geometry,
      playback.engineRef,
      playbackEventLabels,
    ],
  );
  // Task B: outside playback, event labels and settled effects come from the
  // world already projected for the current As of or chapter, plus the
  // chapter records; no chain build and no extra world.
  const eventDating = useMemo(
    () =>
      narrativeCorpus
        ? eventDatingChapters(narrativeCorpus, progress.furthestChapterRead)
        : new Map<string, string>(),
    [progress.furthestChapterRead],
  );
  const outsideLabels = useMemo(
    () =>
      outsideEventLabels(
        narrativeWorld,
        eventDating,
        playbackDatePoints,
        narrativeChapterDates,
      ),
    [narrativeWorld, eventDating, playbackDatePoints],
  );
  const outsideEventLayers = useMemo(
    () => ({
      labels: outsideLabels,
      outside: playbackOutside,
      engineRef: playback.engineRef,
    }),
    [outsideLabels, playbackOutside, playback.engineRef],
  );
  // ADR-0045 task 8 (§8): while playback is playing or paused, the info card
  // shows the date card linked to the current animation point, replacing the
  // inspector content in place without history entries. As of follows the
  // same linked date point and stays at OUT after a normal end.
  const playbackStatus = playback.snapshot?.status ?? "idle";
  const playbackLinkedDatePoint = playback.snapshot?.datePoint ?? null;
  // After a normal end the engine's As of is OUT, which can be later than the
  // date point linked to the last animation point.
  const playbackFollowDatePoint =
    playbackStatus === "ended"
      ? (playback.snapshot?.asOfDatePoint ?? playbackLinkedDatePoint)
      : playbackLinkedDatePoint;
  const [followCardKey, setFollowCardKey] = useState<string | null>(null);
  const followCardRef = useRef<string | null>(null);
  const followSession = useRef<{
    before: SelectionIdentity | null;
    skipCommit: boolean;
  } | null>(null);
  const previousPlaybackStatus = useRef(playbackStatus);
  const lastCardShownAt = useRef(0);
  const pendingCardKey = useRef<string | null>(null);
  const cardTimer = useRef<number | null>(null);
  const phoneSheetDismissed = useRef(false);
  const phoneCardStart = useRef(false);
  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const followingPlayback =
    followCardKey !== null &&
    (playbackStatus === "playing" || playbackStatus === "paused");
  const inspectorSelection: SelectionIdentity | null = followingPlayback
    ? { kind: "date", id: followCardKey }
    : selection;

  const showFollowCard = (key: string) => {
    followCardRef.current = key;
    setFollowCardKey(key);
    lastCardShownAt.current = performance.now();
  };
  const clearCardTimer = () => {
    if (cardTimer.current !== null) window.clearTimeout(cardTimer.current);
    cardTimer.current = null;
    pendingCardKey.current = null;
  };
  // At most one card change per 250 ms; faster crossings show only the latest.
  const requestFollowCard = (key: string) => {
    if (followCardRef.current === key) {
      pendingCardKey.current = null;
      return;
    }
    const elapsed = performance.now() - lastCardShownAt.current;
    if (elapsed >= 250 && cardTimer.current === null) {
      showFollowCard(key);
      return;
    }
    pendingCardKey.current = key;
    if (cardTimer.current !== null) return;
    cardTimer.current = window.setTimeout(
      () => {
        cardTimer.current = null;
        const latest = pendingCardKey.current;
        pendingCardKey.current = null;
        if (latest !== null && followSession.current) showFollowCard(latest);
      },
      Math.max(0, 250 - elapsed),
    );
  };

  // Moves As of to a date point without touching the card or history.
  const followAsOf = (key: string) => {
    if (progress.mode !== "date" || playbackAsOfDatePoint === key) return;
    const point = playbackDatePoints.find((candidate) => candidate.key === key);
    if (!point) return;
    try {
      const next = selectDisplayDate(
        progress,
        point.ceilingDate,
        meaningfulDates,
      );
      const projected = projectReaderProgress(next, systems);
      playback.acknowledgeAsOf(
        datePointForDate(playbackDatePoints, projected.progress.displayDate)
          ?.key ?? key,
      );
      setApplicationProjection(projected);
    } catch {
      // Keep the current As of if the point no longer projects.
    }
  };

  // When playback stops or ends, the shown date card becomes the normal
  // selection. One history entry is added only if it differs from the card
  // open before playback, so Back returns to that earlier card.
  const commitFollowCard = (key: string | null) => {
    const session = followSession.current;
    followSession.current = null;
    clearCardTimer();
    followCardRef.current = null;
    setFollowCardKey(null);
    if (!session || key === null || session.skipCommit) return;
    const target: SelectionIdentity = { kind: "date", id: key };
    const before = session.before;
    if (before && sameSelection(before, target)) {
      if (!selectionRef.current || !sameSelection(selectionRef.current, target))
        setSelection(target);
      return;
    }
    const view = historyViewOf(progress);
    if (before) {
      const pushed = pushInspectorHistory(
        inspectorHistory,
        before,
        target,
        () => true,
      );
      const views = pushed.history.entries.map((_, index) =>
        index === pushed.history.index
          ? view
          : (inspectorHistory.views?.[index] ?? view),
      );
      setInspectorHistory({ ...pushed.history, views });
    } else {
      setInspectorHistory({
        ...rootInspectorHistory(target),
        views: [view],
      });
    }
    setSelection(target);
  };

  useEffect(() => {
    const previous = previousPlaybackStatus.current;
    previousPlaybackStatus.current = playbackStatus;
    const active = playbackStatus === "playing" || playbackStatus === "paused";
    if (active && !followSession.current) {
      followSession.current = {
        before: selectionRef.current,
        skipCommit: false,
      };
      phoneSheetDismissed.current = phoneCardStart.current;
      phoneCardStart.current = false;
      lastCardShownAt.current = 0;
      if (playbackLinkedDatePoint) showFollowCard(playbackLinkedDatePoint);
      if (
        compactLayout &&
        !phoneSheetDismissed.current &&
        mobilePanel === null
      ) {
        setSheetSnap("peek");
        setMobilePanel("inspector");
      } else if (
        compactLayout &&
        !phoneSheetDismissed.current &&
        mobilePanel === "inspector"
      ) {
        setSheetSnap("peek");
      }
    }
    if (active && followSession.current && playbackLinkedDatePoint) {
      if (playbackStatus === "paused") {
        clearCardTimer();
        if (followCardRef.current !== playbackLinkedDatePoint)
          showFollowCard(playbackLinkedDatePoint);
      } else requestFollowCard(playbackLinkedDatePoint);
    }
    if (playbackStatus === "ended" && previous !== "ended") {
      phoneCardStart.current = false;
      const key = playbackFollowDatePoint ?? followCardRef.current;
      if (followSession.current) commitFollowCard(key);
    }
    if (playbackStatus === "idle" && previous !== "idle") {
      phoneCardStart.current = false;
      if (followSession.current) commitFollowCard(followCardRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackStatus, playbackLinkedDatePoint]);

  // As of follows the playhead while playing or paused, and stays at OUT
  // after a normal end.
  useEffect(() => {
    if (
      playbackStatus !== "playing" &&
      playbackStatus !== "paused" &&
      playbackStatus !== "ended"
    )
      return;
    if (playbackFollowDatePoint) followAsOf(playbackFollowDatePoint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackStatus, playbackLinkedDatePoint, playbackFollowDatePoint]);

  // A reader who navigates away from the followed card while paused (a card
  // link, a map marker) takes over: the followed card is dropped uncommitted.
  useEffect(() => {
    if (!followSession.current || playbackStatus !== "paused") return;
    if (followCardRef.current === null) return;
    const shown: SelectionIdentity = {
      kind: "date",
      id: followCardRef.current,
    };
    if (selection && sameSelection(selection, shown)) return;
    if (selection === followSession.current.before) return;
    followSession.current = null;
    clearCardTimer();
    followCardRef.current = null;
    setFollowCardKey(null);
  }, [selection, playbackStatus]);

  // The reader closing the phone sheet during playback keeps it closed.
  const previousMobilePanel = useRef(mobilePanel);
  useEffect(() => {
    const previous = previousMobilePanel.current;
    previousMobilePanel.current = mobilePanel;
    if (previous === "inspector" && mobilePanel === null && followingPlayback)
      phoneSheetDismissed.current = true;
  }, [mobilePanel, followingPlayback]);

  useEffect(() => clearCardTimer, []);

  // A click on the card mid-play pauses playback first.
  const pauseForCardClick = () => {
    if (playbackRef.current.snapshot?.status === "playing")
      playbackRef.current.pause();
  };
  // A map click mid-play pauses playback and opens that marker as usual.
  const pauseForMapClick = () => {
    if (playbackRef.current.snapshot?.status === "playing")
      playbackRef.current.pause();
  };
  // Back during playback stops playback, leaves As of where the playhead
  // stopped, and then performs the normal Back.
  const stopPlaybackForBack = () => {
    const status = playbackRef.current.snapshot?.status;
    if (status !== "playing" && status !== "paused") return;
    if (followSession.current) followSession.current.skipCommit = true;
    playbackRef.current.stop();
  };

  const desktopPlayback = playback.enabled && !compactLayout;
  // Phones play at 1x (ADR-0045 default 13). A speed chosen on the desktop
  // transport does not carry over to the compact layout.
  const playbackSpeed = playback.snapshot?.speed ?? 1;
  const setPlaybackSpeed = playback.setSpeed;
  useEffect(() => {
    if (phonePlayback && playbackSpeed !== 1) setPlaybackSpeed(1);
  }, [phonePlayback, playbackSpeed, setPlaybackSpeed]);
  const sideDrawer = useSideDrawer();
  // At the full snap the portrait sheet covers the map chrome, and on
  // landscape phones the right-hand drawer covers the bottom-right chip,
  // so the active toggle chip moves into the sheet header.
  const phoneChipInSheet =
    phonePlayback &&
    mobilePanel === "inspector" &&
    (sheetSnap === "full" || sideDrawer) &&
    (playbackStatus === "playing" || playbackStatus === "paused");
  const phonePlaybackStatus = phonePlayback
    ? (playback.snapshot?.status ?? "idle")
    : "idle";
  const previousPhoneStatus = useRef(phonePlaybackStatus);
  useEffect(() => {
    const previous = previousPhoneStatus.current;
    previousPhoneStatus.current = phonePlaybackStatus;
    if (previous === phonePlaybackStatus) return;
    if (phonePlaybackStatus === "paused" && previous === "playing")
      setSelectionStatus(
        "Paused at " +
          phonePlaybackModel({
            playback,
            datePoints: playbackDatePoints,
            asOfDatePoint: playbackAsOfDatePoint,
          }).dateLabel +
          ".",
      );
    else if (phonePlaybackStatus === "playing" && previous === "paused")
      setSelectionStatus("Playback resumed.");
  }, [
    phonePlaybackStatus,
    playback,
    playbackDatePoints,
    playbackAsOfDatePoint,
  ]);
  // ADR-0044: event counts under the date points, and the open date card.
  const datePointEventCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!narrativeCorpus) return counts;
    for (const point of applicationProjection.datePoints)
      counts.set(
        point.key,
        eventsAtDatePoint(
          narrativeCorpus,
          narrativeWorld,
          progress.furthestChapterRead,
          point,
        ).length,
      );
    return counts;
  }, [
    applicationProjection.datePoints,
    narrativeWorld,
    progress.furthestChapterRead,
  ]);
  const selectedDatePointKey =
    inspectorSelection?.kind === "date" ? inspectorSelection.id : null;
  const selectedDatePoint: DatePointCardData | null = useMemo(() => {
    if (selectedDatePointKey === null || !narrativeCorpus) return null;
    const points = applicationProjection.datePoints;
    const index = points.findIndex(
      (point) => point.key === selectedDatePointKey,
    );
    if (index < 0) return null;
    const point = points[index]!;
    return {
      point,
      previous: points[index - 1] ?? null,
      next: points[index + 1] ?? null,
      chapters: chaptersAtDatePoint(
        narrativeCorpus,
        progress.furthestChapterRead,
        point,
      ),
      events: eventsAtDatePoint(
        narrativeCorpus,
        narrativeWorld,
        progress.furthestChapterRead,
        point,
      ),
      changes: changesAtDatePoint(
        narrativeCorpus,
        narrativeWorld,
        progress.furthestChapterRead,
        point,
      ),
    };
  }, [
    selectedDatePointKey,
    applicationProjection.datePoints,
    progress.furthestChapterRead,
    narrativeWorld,
  ]);
  const selectedChapterDetail =
    selection?.kind === "chapter" &&
    applicationProjection.chapterDetail?.chapter === selection.id
      ? applicationProjection.chapterDetail
      : null;
  const mapProjection = applicationProjection.map;
  // Task B: during playback the known stars follow continuous discovery,
  // bounded by the playhead. The set changes React state only when a star is
  // discovered or hidden again.
  const playbackDiscovery = playback.discovery;
  const [discoveredIds, setDiscoveredIds] =
    useState<ReadonlySet<string> | null>(null);
  const discoveryReduced = useRef<ReducedMotionState>({
    shownReduced: false,
    shownIndex: null,
  });
  const subscribePlaybackFrame = playback.subscribeFrame;
  const playbackEngineRef = playback.engineRef;
  const playbackSnapshot = playback.snapshot;
  useEffect(() => {
    const update = () => {
      const engine = playbackEngineRef.current;
      const status = engine?.currentStatus ?? "idle";
      if (
        !playback.enabled ||
        !engine ||
        status === "idle" ||
        !playbackDiscovery ||
        playbackDiscovery.length === 0
      ) {
        setDiscoveredIds((previous) => (previous === null ? previous : null));
        return;
      }
      // With reduced motion the map shows the still frame of the current
      // animation point, so discovery follows that still frame.
      const prefersReduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const stepped = stepReducedMotion(
        discoveryReduced.current,
        true,
        engine.view().position,
        prefersReduced,
      );
      discoveryReduced.current = stepped.state;
      const position = stepped.sampledPosition ?? engine.view().position;
      let count = 0;
      for (const star of playbackDiscovery) {
        if (position >= star.revealIndex) count += 1;
      }
      if (import.meta.env.DEV || import.meta.env.MODE === "test") {
        const w = window as unknown as { __bobDiscoveryHistory?: number[] };
        const history = (w.__bobDiscoveryHistory ??= []);
        if (history.at(-1) !== count) history.push(count);
      }
      setDiscoveredIds((previous) => {
        if (previous !== null && previous.size === count) {
          let same = true;
          for (const star of playbackDiscovery) {
            if (
              position >= star.revealIndex &&
              !previous.has(star.astronomyId)
            ) {
              same = false;
              break;
            }
          }
          if (same) return previous;
        }
        return discoveredAt(playbackDiscovery, position);
      });
    };
    update();
    return subscribePlaybackFrame(update);
  }, [
    playback.enabled,
    playbackDiscovery,
    playbackEngineRef,
    playbackSnapshot,
    subscribePlaybackFrame,
  ]);
  const mapKnownSystemIds = useMemo(() => {
    if (discoveredIds === null || !playbackDiscovery)
      return mapProjection.knownSystemIds;
    // Only stars the discovery list has revealed are shown. Every mapped star
    // known at Read through is listed (checked corpus-wide), so a star missing
    // from the list is not taken from the As-of set, which steps by date point
    // and could show it before its discovery moment.
    return new Set(discoveredIds);
  }, [discoveredIds, playbackDiscovery, mapProjection.knownSystemIds]);
  const speciesPresentations = useMemo(
    () =>
      narrativeCorpus
        ? resolveSpeciesPresentations(narrativeCorpus, narrativeWorld)
        : new Map(),
    [narrativeWorld],
  );
  const allBrowserGroups = useMemo(
    () =>
      buildNarrativeBrowserGroups(
        narrativeWorld,
        progress.mode,
        "",
        mapProjection.astronomySearchAliasesByNarrativeId,
        speciesPresentations,
      ),
    [
      mapProjection.astronomySearchAliasesByNarrativeId,
      narrativeWorld,
      progress.mode,
      speciesPresentations,
    ],
  );
  const visibleBrowserGroups = useMemo(
    () =>
      buildNarrativeBrowserGroups(
        narrativeWorld,
        progress.mode,
        browserQuery,
        mapProjection.astronomySearchAliasesByNarrativeId,
        speciesPresentations,
      ),
    [
      browserQuery,
      mapProjection.astronomySearchAliasesByNarrativeId,
      narrativeWorld,
      progress.mode,
      speciesPresentations,
    ],
  );
  const contextSystemIds = useMemo(
    () => new Set(mapProjection.contextSystems.map((system) => system.id)),
    [mapProjection.contextSystems],
  );
  const astronomySearchSystems = useMemo(
    () =>
      mapProjection.contextSystems.filter(
        (system) => !mapProjection.knownSystemIds.has(system.id),
      ),
    [mapProjection.contextSystems, mapProjection.knownSystemIds],
  );
  // The badge names the soft ceiling (design principles §1, §5 item 8): the
  // selected chapter in chapter view (its soft ceiling is the chapter's latest
  // date, §3.1, but the label names the chapter) and the selected date in Date
  // view. The world itself is built from everything up to Read through.
  const viewStatus =
    progress.viewChapter && progress.displayDate
      ? progress.mode === "chapter"
        ? `As of ${chapterLabel(narrativeChapterNumbering, progress.viewChapter)}`
        : `As of ${formatNarrativeDate(
            datePointForDate(
              applicationProjection.datePoints,
              progress.displayDate,
            )?.key ?? progress.displayDate,
          )}`
      : "Pre-book zero state";
  const selectedNarrativeItem =
    selection?.kind === "narrative"
      ? (allBrowserGroups
          .flatMap((group) => group.items)
          .find((item) => item.entity.id === selection.id) ??
        narrativeItemBeforeExistence(narrativeWorld, selection.id))
      : null;
  const selectedMapId = systemMode
    ? systemMode.entry.astronomySystemId
    : focusSystemIdForSelection(selection, narrativeWorld, contextSystemIds);
  const characterTravelHistories = useMemo(
    () =>
      narrativeCorpus
        ? travelHistoriesFor(narrativeCorpus, narrativeWorld)
        : new Map(),
    [narrativeWorld],
  );
  // ADR-0038: journeys of this projection, and the open journey card's.
  const journeys = useMemo(
    () => journeyIndex(narrativeWorld, characterTravelHistories),
    [characterTravelHistories, narrativeWorld],
  );
  const selectedJourney =
    !systemMode && selection?.kind === "travel"
      ? journeys.resolve(selection.id)
      : null;
  const selectedCharacterTravel = useMemo(() => {
    // Decision 6: an open journey draws its traveller's route as context,
    // with the journey's own traversal highlighted.
    if (selectedJourney) {
      const stops = characterTravelHistories.get(selectedJourney.characterId);
      return {
        characterId: selectedJourney.characterId,
        stops: stops ?? [],
        legs: journeyContextLegs(stops ?? [], selectedJourney),
      };
    }
    if (
      systemMode ||
      selection?.kind !== "narrative" ||
      !narrativeWorld.entities.some(
        (entity) =>
          entity.id === selection.id && entity.entity_type === "character",
      )
    ) {
      return { characterId: null, stops: [], legs: [] };
    }
    const stops = characterTravelHistories.get(selection.id) ?? [];
    return {
      characterId: selection.id,
      stops,
      legs: characterTravelLegs(stops),
    };
  }, [
    characterTravelHistories,
    narrativeWorld,
    selection,
    selectedJourney,
    systemMode,
  ]);
  const journeySystemName = (astronomyId: string): string => {
    const narrativeId =
      mapProjection.narrativeSystemIdsByAstronomyId.get(astronomyId);
    const name = narrativeId
      ? narrativeWorld.entities.find((entity) => entity.id === narrativeId)
          ?.name
      : undefined;
    return typeof name === "string"
      ? name
      : (systems.find((system) => system.id === astronomyId)?.name ??
          astronomyId);
  };
  const narrativeEntitiesById = useMemo(
    () => new Map(narrativeWorld.entities.map((entity) => [entity.id, entity])),
    [narrativeWorld],
  );
  const describeTravel = (id: string, layer: "route" | "exploration") => {
    const journey = journeys.resolve(id);
    return journey
      ? journeyTooltip(
          journey,
          narrativeEntitiesById,
          journeySystemName,
          layer,
          narrativeChapterNumbering,
        )
      : null;
  };
  // PDM-33 "Bob travels": the Bob exploration tree, from the same projection
  // as the selected character's route, so both ceilings apply.
  const bobTravelsLayer = progress.mapLayers?.bobTravels === true;
  const explorationCorridors = useMemo(
    () =>
      bobTravelsLayer && !systemMode
        ? bobExplorationCorridors(narrativeWorld, characterTravelHistories)
        : [],
    [bobTravelsLayer, characterTravelHistories, narrativeWorld, systemMode],
  );
  // The Chronicle is built for the open card only (docs/design/chronicle.md).
  const selectedChronicle = useMemo(
    () =>
      narrativeCorpus && !systemMode && selection?.kind === "narrative"
        ? chronicleView(narrativeCorpus, narrativeWorld, selection.id)
        : null,
    [narrativeWorld, selection, systemMode],
  );
  const selectedSystemEntry = systemViewEntryForNarrativeSelection(
    narrativeWorld,
    mapProjection.contextSystems,
    selection?.kind === "narrative" ? selection.id : null,
  );
  const enteredSystem = systemMode
    ? (mapProjection.contextSystems.find(
        (system) => system.id === systemMode.entry.astronomySystemId,
      ) ?? null)
    : null;
  const updateMapScale = useCallback((nextScale: MapScale) => {
    setMapScale((current) =>
      current.label === nextScale.label &&
      current.pixelWidth === nextScale.pixelWidth
        ? current
        : nextScale,
    );
  }, []);

  useEffect(() => {
    const check = window.setTimeout(
      () => setWebgl(canRenderWebgl() ? "ready" : "unsupported"),
      0,
    );
    return () => window.clearTimeout(check);
  }, []);
  // The atlas is a fixed full-screen app and the document never scrolls
  // (styles.css clips the root). If something still scrolls it vertically,
  // such as a browser scrolling a focused element into view, snap back so
  // the top bar stays on screen (BOB-20261115-HT8509). While a text field is
  // focused the browser may scroll it above the on-screen keyboard (iOS
  // Safari does), so the snap-back waits until focus leaves the field.
  useEffect(() => {
    const editableFocused = () => {
      const active = document.activeElement;
      return (
        active instanceof HTMLElement &&
        (active.isContentEditable || active.matches("input, textarea, select"))
      );
    };
    const keepTopBarOnScreen = () => {
      if (window.scrollY !== 0 && !editableFocused())
        window.scrollTo(window.scrollX, 0);
    };
    const afterFocusLeaves = () => window.setTimeout(keepTopBarOnScreen, 0);
    window.addEventListener("scroll", keepTopBarOnScreen, { passive: true });
    document.addEventListener("focusout", afterFocusLeaves);
    return () => {
      window.removeEventListener("scroll", keepTopBarOnScreen);
      document.removeEventListener("focusout", afterFocusLeaves);
    };
  }, []);
  useEffect(() => {
    persistReaderProgress(progress);
  }, [progress]);
  useEffect(() => {
    systemModeRef.current = systemMode;
  }, [systemMode]);
  const restoreSystemMode = useCallback(
    (reason: string, fromHistory = false) => {
      const current = systemModeRef.current;
      if (!current) return;
      if (
        !fromHistory &&
        window.history.state?.[SYSTEM_VIEW_HISTORY_KEY] ===
          current.entry.astronomySystemId
      ) {
        pendingSystemExitReason.current = reason;
        window.history.back();
        return;
      }
      pendingSystemExitReason.current = null;
      setSystemMode(null);
      setSelection({ kind: "narrative", id: current.entry.narrativeSystemId });
      setInspectorHistory(
        rootInspectorHistory({
          kind: "narrative",
          id: current.entry.narrativeSystemId,
        }),
      );
      setSelectionStatus(reason);
    },
    [],
  );
  useEffect(() => {
    const onPopState = () => {
      if (!systemModeRef.current) return;
      restoreSystemMode(
        pendingSystemExitReason.current ?? "Returned to the interstellar map.",
        true,
      );
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [restoreSystemMode]);
  useEffect(() => {
    const current = systemMode;
    if (
      current &&
      !systemViewEntryForNarrativeSelection(
        narrativeWorld,
        mapProjection.contextSystems,
        current.entry.narrativeSystemId,
      )
    ) {
      restoreSystemMode(
        "Returned to the interstellar map because this system is no longer available.",
      );
    }
  }, [
    mapProjection.contextSystems,
    narrativeWorld,
    restoreSystemMode,
    systemMode,
  ]);

  // Menu and Search-from-menu return focus to the Menu button.
  // Search opened from the map pill returns focus to the pill.
  // X and Escape on the detail sheet fully dismiss the card, as an empty map
  // tap does; browser history then walks back to the base entry
  // (BOB-20261116-ZBZF9F).
  const closeMobilePanel = useCallback(() => {
    if (!mobilePanel) return;
    const panel = mobilePanel;
    const origin = searchOrigin.current;
    searchOrigin.current = null;
    setMobilePanel(null);
    if (panel === "inspector" && followingPlayback) {
      // During playback the sheet only hides; the card and history stay.
      phoneSheetDismissed.current = true;
    } else if (panel === "inspector") {
      setInspectorHistory(EMPTY_INSPECTOR_HISTORY);
      if (selection) {
        setSelection(null);
        setSelectionStatus("Selection cleared.");
      }
    }
    // Focus returns in the commit that closes the panel, not on a timer, so
    // the browser keeps the pointer or keyboard modality of the dismissal
    // (a touch tap on the X paints no focus ring on the opener).
    focusAfterCommit(() =>
      panel === "browser" && origin === "pill"
        ? searchButton.current
        : menuButton.current,
    );
  }, [focusAfterCommit, mobilePanel, selection, followingPlayback]);
  const openSearch = (origin: "pill" | "menu") => {
    searchOrigin.current = origin;
    setMobilePanel("browser");
  };
  const closeAstronomyNotice = useCallback(() => {
    setAstronomyNoticeOpen(false);
    focusAfterCommit(() => astronomyNoticeButton.current);
  }, [focusAfterCommit]);
  const resetView = () => setResetToken((value) => value + 1);
  // The compact menu closes when About opens, so focus returns to the Menu
  // button (as for every compact panel); on desktop it returns to the
  // "What is this?" link. If the layout crossed the breakpoint while the
  // dialog was open, focus goes to whichever of the two is visible.
  const closeAbout = useCallback(() => {
    const origin = aboutOrigin;
    setAboutOrigin(null);
    focusAfterCommit(() => {
      const compact =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(max-width: 1199px)").matches
          : origin === "menu";
      return compact ? menuButton.current : aboutLink.current;
    });
  }, [aboutOrigin, focusAfterCommit]);

  // What's new records the newest notes as seen when it closes. Focus returns
  // to whatever opened it; after the start-up auto-show there is no opener.
  const closeWhatsNew = useCallback(() => {
    const origin = whatsNewOrigin;
    markWhatsNewSeen();
    setWhatsNewOrigin(null);
    if (origin === "auto") return;
    focusAfterCommit(() => {
      const compact =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(max-width: 1199px)").matches
          : origin === "menu";
      return compact ? menuButton.current : whatsNewLink.current;
    });
  }, [focusAfterCommit, whatsNewOrigin]);

  // The About caption names GUPPI. It opens GUPPI's card only while GUPPI is
  // a reader-visible entity at the knowledge chapter, and never in the
  // pre-book zero state, so the caption cannot reveal or open a hidden card.
  const aboutCaptionEntityKnown =
    progress.viewChapter !== null &&
    isSelectionEligibleForMap(
      { kind: "narrative", id: ABOUT_CAPTION_ENTITY_ID },
      narrativeWorld,
      contextSystemIds,
    );

  // The What's new caption names Jeeves, with the same rule as GUPPI above.
  const whatsNewCaptionEntityKnown =
    progress.viewChapter !== null &&
    isSelectionEligibleForMap(
      { kind: "narrative", id: WHATS_NEW_CAPTION_ENTITY_ID },
      narrativeWorld,
      contextSystemIds,
    );

  // Initial focus on open goes to the panel container itself (tabIndex -1,
  // no focus ring), as WAI-ARIA APG advises for a content dialog: the dialog
  // is announced with its name, Tab reaches its first control, and a touch
  // tap never paints a ring on the X. It runs in the layout phase of the
  // commit that opens the panel, not on a timer, so the browser keeps the
  // modality of the opening tap or key press.
  useLayoutEffect(() => {
    if (!mobilePanel) return;
    mobilePanelElement.current?.focus({ preventScroll: true });
  }, [mobilePanel]);

  useEffect(() => {
    if (!mobilePanel) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && pendingReadThrough === null) {
        event.preventDefault();
        closeMobilePanel();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [closeMobilePanel, mobilePanel, pendingReadThrough]);

  // Crossing to the desktop layout closes the compact As-of picker; the
  // desktop dock then holds As of.
  useEffect(() => {
    if (!asOfPickerOpen || typeof window.matchMedia !== "function") return;
    const compactQuery = window.matchMedia("(max-width: 1199px)");
    const closeAtDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) return;
      setAsOfPickerOpen(false);
      focusAfterCommit(() => document.getElementById("topbar-read-through"));
    };
    compactQuery.addEventListener("change", closeAtDesktop);
    return () => compactQuery.removeEventListener("change", closeAtDesktop);
  }, [asOfPickerOpen, focusAfterCommit]);

  useEffect(() => {
    if (!mobilePanel || typeof window.matchMedia !== "function") return;
    const compactLayout = window.matchMedia("(max-width: 1199px)");
    const closeAtDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) return;
      const panel = mobilePanel;
      setPendingReadThrough(null);
      setMobilePanel(null);
      focusAfterCommit(() =>
        panel === "browser"
          ? document.querySelector<HTMLElement>(".left-rail input")
          : panel === "menu"
            ? document.getElementById("topbar-read-through")
            : document.querySelector<HTMLElement>(
                ".right-rail button, .right-rail a, #topbar-read-through",
              ),
      );
    };
    compactLayout.addEventListener("change", closeAtDesktop);
    return () => compactLayout.removeEventListener("change", closeAtDesktop);
  }, [focusAfterCommit, mobilePanel]);
  // Whether focus is (or, after the chip was removed, was) inside the desktop
  // credits notice. Removing a focused element fires no focusout, so the flag
  // survives the chip unmounting and is cleared by the next focus elsewhere.
  const focusInAstronomyNotice = useRef(false);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      focusInAstronomyNotice.current =
        target instanceof Element &&
        target.closest(".astronomy-notice") !== null;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);
  // Entering the compact layout removes the desktop credits chip. Close an
  // open credits card so it does not reappear open on returning to desktop,
  // and if focus was inside the chip or card (it would otherwise drop to
  // body), move it to the Menu button.
  const previousCompactLayout = useRef(compactLayout);
  useLayoutEffect(() => {
    const enteredCompact = compactLayout && !previousCompactLayout.current;
    previousCompactLayout.current = compactLayout;
    if (!enteredCompact) return;
    setAstronomyNoticeOpen(false);
    if (
      focusInAstronomyNotice.current &&
      (document.activeElement === document.body ||
        document.activeElement === null)
    ) {
      focusInAstronomyNotice.current = false;
      menuButton.current?.focus({ preventScroll: true });
    }
  }, [compactLayout]);

  // Every compact panel, the non-modal detail sheet included, keeps Tab and
  // Shift+Tab inside itself so focus never disappears behind it.
  const containPanelFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    // jsdom groups querySelectorAll matches by selector, so the credits link
    // (the only link in the compact menu) would come before the buttons.
    // Sort into tree order so the first control stays Close and the last is
    // the credits link, which follows every button.
    const focusable = Array.from(
      mobilePanelElement.current?.querySelectorAll<HTMLElement>(
        FOCUSABLE_PANEL_ELEMENTS,
      ) ?? [],
    ).sort((left, right) =>
      left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1,
    );
    if (!focusable?.length) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const active = document.activeElement;
    // Focus starts on the panel container (initial focus on open). Natively,
    // Shift+Tab from it would leave the panel backwards, so wrap to the last
    // control; Tab goes to the first, as it would natively.
    const onContainer = active === mobilePanelElement.current;
    if (event.shiftKey && (active === first || onContainer)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || onContainer)) {
      event.preventDefault();
      first.focus();
    }
  };
  const selectionName = (nextSelection: SelectionIdentity): string => {
    const name =
      nextSelection.kind === "astronomy"
        ? systems.find((system) => system.id === nextSelection.id)?.name
        : nextSelection.kind === "component"
          ? systems
              .find((system) => system.id === nextSelection.systemId)
              ?.components.find(
                (component) => component.id === nextSelection.id,
              )?.designation
          : nextSelection.kind === "travel"
            ? (() => {
                const journey = journeys.resolve(nextSelection.id);
                return journey
                  ? `Journey ${journeySystemName(journey.leg.from_astronomy_system_id)} → ${journeySystemName(journey.leg.to_astronomy_system_id)}`
                  : "Journey";
              })()
            : nextSelection.kind === "narrative"
              ? (narrativeWorld.entities.find(
                  (entity) => entity.id === nextSelection.id,
                )?.name ??
                narrativeItemBeforeExistence(narrativeWorld, nextSelection.id)
                  ?.name)
              : nextSelection.kind === "date"
                ? formatNarrativeDate(nextSelection.id)
                : chapterLabel(narrativeChapterNumbering, nextSelection.id);
    return String(name ?? "Object");
  };
  const enterSystemMode = (entry: SystemViewEntry) => {
    // The flag hides the inspector entry point; this guard keeps any other
    // caller from starting the disabled flow.
    if (!ENABLE_ENTER_SYSTEM || systemMode) return;
    window.history.pushState(
      {
        ...(window.history.state ?? {}),
        [SYSTEM_VIEW_HISTORY_KEY]: entry.astronomySystemId,
      },
      "",
    );
    setSystemMode({ entry });
    setSelection({ kind: "narrative", id: entry.narrativeSystemId });
    setInspectorHistory(
      rootInspectorHistory({ kind: "narrative", id: entry.narrativeSystemId }),
    );
    setSelectionStatus("Entered stellar-system view.");
  };
  const selectSystemComponent = (componentId: string) => {
    const current = systemModeRef.current;
    const system = current
      ? systems.find(
          (candidate) => candidate.id === current.entry.astronomySystemId,
        )
      : null;
    if (!current || !system?.components.some((item) => item.id === componentId))
      return;
    setSelection({
      kind: "component",
      systemId: system.id,
      id: componentId,
    });
    setSelectionStatus(
      `${system.components.find((item) => item.id === componentId)?.designation ?? "Component"} selected.`,
    );
  };
  // Opens the compact detail sheet at the given snap; a sheet that is
  // already open keeps the height the reader chose.
  const openInspectorSheet = (snap: SheetSnap) => {
    if (mobilePanel !== "inspector") setSheetSnap(snap);
    setMobilePanel("inspector");
  };
  const showSelection = (
    nextSelection: SelectionIdentity,
    openSnap: SheetSnap = "half",
  ) => {
    setSelection(nextSelection);
    setSelectionStatus(`${selectionName(nextSelection) || "Object"} selected.`);
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1199px)").matches
    )
      openInspectorSheet(openSnap);
  };
  const bumpHistoryGen = () =>
    setHistoryGen((current) => storeHistoryGen(current + 1));
  const selectExternalObject = (
    nextSelection: SelectionIdentity,
    openSnap: SheetSnap = "half",
  ) => {
    const next = rootInspectorHistory(nextSelection);
    // A fresh root over an open card or dialog replaces the stack: the old
    // entries leave browser history and the new root is pushed once.
    if (
      (inspectorHistory.index >= 0 &&
        !sameInspectorStack(inspectorHistory, next)) ||
      aboutOrigin !== null ||
      whatsNewOrigin !== null
    )
      bumpHistoryGen();
    setInspectorHistory(next);
    showSelection(nextSelection, openSnap);
  };
  const selectInspectorRelationship = (nextSelection: SelectionIdentity) => {
    const view = historyViewOf(progress);
    setInspectorHistory((current) => {
      const currentEntry = current.entries[current.index];
      const fromTop =
        !!selection && !!currentEntry && sameSelection(currentEntry, selection);
      const base = fromTop
        ? current.entries.slice(0, current.index + 1)
        : selection
          ? [selection]
          : [];
      const baseViews = current.views
        ? fromTop
          ? current.views.slice(0, current.index + 1)
          : selection
            ? [current.views[current.index] ?? view]
            : []
        : undefined;
      const previous = base.at(-1);
      if (previous && sameSelection(previous, nextSelection))
        return {
          entries: base,
          index: base.length - 1,
          ...(baseViews ? { views: baseViews } : {}),
        };
      return {
        entries: [...base, nextSelection],
        index: base.length,
        ...(baseViews ? { views: [...baseViews, view] } : {}),
      };
    });
    showSelection(nextSelection);
  };
  // Closes About and selects GUPPI as a fresh inspector root, as a browser
  // pick does. The compact detail sheet then focuses its X; on desktop focus
  // returns to the "What is this?" link and the inspector updates in place.
  const forgetProgress = () => {
    const next = forgetReaderProgress();
    try {
      setApplicationProjection(projectReaderProgress(next, systems));
    } catch (error) {
      setApplicationProjection({
        progress: next,
        dateOptions: [],
        datePoints: [],
        world: EMPTY_NARRATIVE_WORLD,
        chapterDetail: null,
        map: emptyMapProjection(),
        error: projectionErrorMessage(error),
      });
    }
    setSelection(null);
    setSystemMode(null);
    // Never backable: the cleared stack leaves browser history too.
    bumpHistoryGen();
    setInspectorHistory(EMPTY_INSPECTOR_HISTORY);
    setPendingReadThrough(null);
    setBrowserQuery("");
  };

  const openAboutCaptionEntity = () => {
    if (!aboutCaptionEntityKnown) return;
    setAboutOrigin(null);
    selectExternalObject({ kind: "narrative", id: ABOUT_CAPTION_ENTITY_ID });
    const compact =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1199px)").matches;
    if (!compact) focusAfterCommit(() => aboutLink.current);
  };
  const openWhatsNewCaptionEntity = () => {
    if (!whatsNewCaptionEntityKnown) return;
    markWhatsNewSeen();
    setWhatsNewOrigin(null);
    selectExternalObject({
      kind: "narrative",
      id: WHATS_NEW_CAPTION_ENTITY_ID,
    });
    const compact =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1199px)").matches;
    if (!compact) focusAfterCommit(() => whatsNewLink.current);
  };
  // The notes' "What is this?" swaps What's new for About; About's close then
  // returns focus to the Menu button or the title link as usual.
  const openAboutFromWhatsNew = () => {
    markWhatsNewSeen();
    const compact =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1199px)").matches;
    setWhatsNewOrigin(null);
    setAboutOrigin(compact ? "menu" : "topbar");
  };
  // Browsers skip history entries pushed before the reader has interacted
  // with the page (Chrome's history-manipulation intervention, Firefox's
  // user-interaction requirement), and the entry it was pushed from with
  // them. The auto-shown What's new entry is therefore pushed only after the
  // first user activation; before that, Back behaves as it did without it.
  // A touch pointerdown and Escape are not activations, so the listeners
  // wait for pointerup, click or another key, and defer to
  // `navigator.userActivation` where the browser has it.
  const [userActivated, setUserActivated] = useState(
    () => navigator.userActivation?.hasBeenActive ?? false,
  );
  useEffect(() => {
    if (userActivated) return;
    const activate = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === "Escape") return;
      if (navigator.userActivation?.hasBeenActive === false) return;
      setUserActivated(true);
    };
    const events = ["pointerup", "click", "keydown"] as const;
    for (const type of events) window.addEventListener(type, activate, true);
    return () => {
      for (const type of events)
        window.removeEventListener(type, activate, true);
    };
  }, [userActivated]);
  const openDialog: AppDialog | null = aboutOrigin
    ? "about"
    : whatsNewOrigin && (whatsNewOrigin !== "auto" || userActivated)
      ? "whats-new"
      : null;
  const desiredHistory = useMemo(
    () => projectAppHistory(inspectorHistory, openDialog, historyGen),
    [historyGen, inspectorHistory, openDialog],
  );
  useEffect(() => {
    historySync.start(boot.model);
  }, [boot.model, historySync]);
  useEffect(() => {
    // The disabled Enter system flow keeps its own history entry.
    if (systemMode) return;
    historySync.sync(desiredHistory);
    if (!historySync.pending) return;
    const fallback = window.setTimeout(
      () => historySync.abandonPending(),
      3000,
    );
    return () => window.clearTimeout(fallback);
  }, [desiredHistory, historySync, systemMode]);
  const isLiveHistoryState = (state: AppHistoryState) =>
    state.gen === historyGen &&
    stackFromState(state).entries.every(
      (entry, index) =>
        sameSelection(entry, inspectorHistory.entries[index] ?? entry) &&
        isHistoryEntryRestorable(
          entry,
          index,
          inspectorHistory,
          applicationProjection,
          systems,
        ),
    );
  // Shows a live browser entry: the card stack at its index (or no card) and
  // its dialog, if any. Menu, Search, Timeline, the read-through
  // confirmation and the astronomy notice are not in history; they close as
  // a side effect.
  // Back/Forward land on a card in the view it was shown in.
  const restoreHistoryView = (index: number) => {
    // Only steps that start on, end on or jump over a date card, and Forward
    // steps from the base (empty-map) entry, restore the stored view (browser
    // history.go can skip entries); other Back/Forward
    // steps leave reader progress unchanged, as before.
    const fromIndex = inspectorHistory.index;
    // Leaving the base entry forwards restores the destination view: the
    // base keeps whatever mode was current, which may differ from it.
    let crossesDate = fromIndex < 0;
    for (
      let cursor = Math.max(Math.min(fromIndex, index), 0);
      cursor <= Math.max(fromIndex, index);
      cursor += 1
    )
      if (inspectorHistory.entries[cursor]?.kind === "date") crossesDate = true;
    if (!crossesDate) return;
    const view = inspectorHistory.views?.[index];
    if (!view || sameHistoryView(view, historyViewOf(progress))) return;
    try {
      setApplicationProjection(
        projectReaderProgress({ ...progress, ...view }, systems),
      );
    } catch {
      // Keep the current view if the stored one no longer projects.
    }
  };
  const showHistoryState = (state: AppHistoryState) => {
    setAstronomyNoticeOpen(false);
    setPendingReadThrough(null);
    const compact = isCompactLayout();
    const dialog = state.layer === "dialog" ? state.dialog : null;
    if (aboutOrigin && dialog !== "about") closeAbout();
    if (whatsNewOrigin && dialog !== "whats-new") closeWhatsNew();
    if (dialog === "about" && !aboutOrigin)
      setAboutOrigin(compact ? "menu" : "topbar");
    if (dialog === "whats-new" && !whatsNewOrigin)
      setWhatsNewOrigin(compact ? "menu" : "topbar");
    if (mobilePanel && mobilePanel !== "inspector") setMobilePanel(null);
    const target = stackFromState(state);
    if (target.index < 0) {
      // Keep the stack and its recorded views for the Forward entries.
      setInspectorHistory({ ...inspectorHistory, index: -1 });
      if (mobilePanel) setMobilePanel(null);
      if (selection) {
        setSelection(null);
        setSelectionStatus("Selection cleared.");
      }
      return;
    }
    const keepsForward =
      inspectorHistory.entries.length > target.index &&
      target.entries.every((entry, index) =>
        sameSelection(entry, inspectorHistory.entries[index]!),
      );
    const entries = keepsForward ? inspectorHistory.entries : target.entries;
    const nextSelection = entries[target.index]!;
    if (
      inspectorHistory.index === target.index &&
      keepsForward &&
      selection &&
      sameSelection(selection, nextSelection)
    )
      return;
    setInspectorHistory({
      entries,
      index: target.index,
      views: inspectorHistory.views,
    });
    restoreHistoryView(target.index);
    setSelection(nextSelection);
    setSelectionStatus(
      `${selectionName(nextSelection) || "Object"} restored from inspector history.`,
    );
    if (compact) openInspectorSheet("half");
  };
  useEffect(() => {
    popStateHandler.current = (state: unknown) => {
      if (systemModeRef.current) return;
      const outcome = historySync.handlePop(state, isLiveHistoryState);
      if (outcome.kind === "navigate") {
        stopPlaybackForBack();
        showHistoryState(outcome.state);
      }
    };
  });
  useEffect(() => {
    const onPopState = (event: PopStateEvent) =>
      popStateHandler.current(event.state);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const navigateInspectorHistory = (offset: -1 | 1) => {
    const nextIndex = inspectorHistory.index + offset;
    const nextSelection = inspectorHistory.entries[nextIndex];
    if (!nextSelection) return;
    // Soft Back and Forward walk browser history, and the popstate handler
    // is the only writer, so device Back equals soft Back. The direct update
    // below is only a fallback when the browser has no matching entry.
    if (
      !systemMode &&
      !historySync.pending &&
      (offset < 0 ? historySync.depth > 0 : historySync.canGoForward)
    ) {
      if (offset < 0) window.history.back();
      else window.history.forward();
      return;
    }
    if (offset < 0) stopPlaybackForBack();
    setInspectorHistory((current) => ({ ...current, index: nextIndex }));
    restoreHistoryView(nextIndex);
    setSelection(nextSelection);
    setSelectionStatus(
      `${selectionName(nextSelection) || "Object"} restored from inspector history.`,
    );
  };
  // `clearHistory` is the never-backable read-through change: the card
  // closes and the whole stack, browser entries included, is cleared.
  // `pushSelection` makes the requested selection one step on top of the
  // open card (a chapter link inside a card) instead of a new stack root.
  const updateProgress = (
    next: ReaderProgress,
    requestedSelection?: SelectionIdentity | null,
    {
      clearHistory = false,
      pushSelection = false,
    }: { clearHistory?: boolean; pushSelection?: boolean } = {},
  ) => {
    try {
      const projected = projectReaderProgress(next, systems);
      if (clearHistory) {
        bumpHistoryGen();
        setInspectorHistory(EMPTY_INSPECTOR_HISTORY);
        if (selection)
          setSelectionStatus(
            isSelectionEligibleInProjection(selection, projected)
              ? "Selection cleared."
              : selection.kind === "travel"
                ? "Journey closed because it is not visible in this view."
                : "Selection cleared because the object is not eligible in this view.",
          );
        if (mobilePanel === "inspector") setMobilePanel(null);
        setSelection(null);
        setApplicationProjection(projected);
        return;
      }
      let nextSelection =
        requestedSelection === undefined ? selection : requestedSelection;
      const isEligible = (candidate: SelectionIdentity): boolean =>
        isSelectionEligibleInProjection(candidate, projected);
      if (nextSelection) {
        if (!isEligible(nextSelection)) {
          const closedInDateMode =
            nextSelection.kind === "chapter" &&
            projected.progress.mode === "date";
          const journeyClosed = nextSelection.kind === "travel";
          nextSelection = null;
          setSelectionStatus(
            closedInDateMode
              ? "Chapter inspection closed in Date mode."
              : journeyClosed
                ? "Journey closed because it is not visible in this view."
                : "Selection cleared because the object is not eligible in this view.",
          );
        }
      }
      if (requestedSelection !== undefined && pushSelection && nextSelection) {
        const pushed = pushInspectorHistory(
          inspectorHistory,
          selection,
          nextSelection,
          isEligible,
          // Only a date link keeps cards that the new view no longer
          // allows (a chapter card, a journey); other pushes prune as before.
          nextSelection.kind === "date"
            ? (entry, index) =>
                isHistoryEntryRestorable(
                  entry,
                  index,
                  inspectorHistory,
                  applicationProjection,
                  systems,
                )
            : isEligible,
        );
        if (pushed.rewritten) bumpHistoryGen();
        const pushedHistory = pushed.history;
        const before = historyViewOf(progress);
        const after = historyViewOf(projected.progress);
        // Record the view each entry is shown in: earlier entries keep
        // theirs (the originating card keeps the view it was left in), and
        // the new top takes the new view.
        const views = pushedHistory.entries.map((_, index) =>
          index === pushedHistory.index
            ? after
            : (pushedHistory.views?.[index] ?? before),
        );
        if (
          selection &&
          pushedHistory.index > 0 &&
          sameSelection(
            pushedHistory.entries[pushedHistory.index - 1]!,
            selection,
          )
        )
          views[pushedHistory.index - 1] = before;
        setInspectorHistory({ ...pushedHistory, views });
      } else if (requestedSelection !== undefined) {
        setInspectorHistory(
          nextSelection
            ? rootInspectorHistory(nextSelection)
            : EMPTY_INSPECTOR_HISTORY,
        );
      } else if (nextSelection) {
        const retained = inspectorHistory.entries
          .map((entry, originalIndex) => ({ entry, originalIndex }))
          .filter(
            ({ entry, originalIndex }) =>
              isEligible(entry) ||
              (nextSelection.kind === "date" &&
                originalIndex !== inspectorHistory.index &&
                isHistoryEntryRestorable(
                  entry,
                  originalIndex,
                  inspectorHistory,
                  projected,
                  systems,
                )),
          );
        let retainedIndex = retained.findIndex(
          ({ originalIndex }) => originalIndex === inspectorHistory.index,
        );
        if (
          retainedIndex < 0 ||
          !sameSelection(retained[retainedIndex]!.entry, nextSelection)
        ) {
          retainedIndex = -1;
          for (let index = retained.length - 1; index >= 0; index -= 1) {
            if (sameSelection(retained[index]!.entry, nextSelection)) {
              retainedIndex = index;
              break;
            }
          }
        }
        const nextHistory: InspectorHistory =
          retainedIndex >= 0
            ? {
                entries: retained.map(({ entry }) => entry),
                index: retainedIndex,
                ...(inspectorHistory.views
                  ? {
                      views: retained.map(({ originalIndex }, index) =>
                        index === retainedIndex
                          ? historyViewOf(projected.progress)
                          : inspectorHistory.views![originalIndex]!,
                      ),
                    }
                  : {}),
              }
            : {
                ...rootInspectorHistory(nextSelection),
                views: [historyViewOf(projected.progress)],
              };
        // Dropped entries are a rewrite, not a step.
        if (!sameInspectorStack(nextHistory, inspectorHistory))
          bumpHistoryGen();
        setInspectorHistory(nextHistory);
      } else {
        if (inspectorHistory.index >= 0) bumpHistoryGen();
        setInspectorHistory(EMPTY_INSPECTOR_HISTORY);
      }
      setSelection(nextSelection);
      setApplicationProjection(projected);
    } catch (error) {
      setApplicationProjection((current) => ({
        ...current,
        error: projectionErrorMessage(error),
      }));
    }
  };
  const selectKnowledge = (chapter: string) => {
    const next = selectKnowledgeChapter(progress, chapter, narrativeChapters);
    if (next === progress) return;
    updateProgress(next);
  };
  const selectTimelineChapter = (chapter: string) => {
    const next = selectKnowledgeChapter(progress, chapter, narrativeChapters);
    const chapterSelection: SelectionIdentity = {
      kind: "chapter",
      id: chapter,
    };
    if (next === progress) {
      if (progress.mode !== "chapter" || progress.viewChapter !== chapter)
        return;
      setSelection(chapterSelection);
      setInspectorHistory(rootInspectorHistory(chapterSelection));
    } else {
      updateProgress(next, chapterSelection);
    }
    setSelectionStatus(
      `${chapterLabel(narrativeChapterNumbering, chapter)} selected.`,
    );
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1199px)").matches
    ) {
      openInspectorSheet("half");
    }
  };
  // A chapter link inside a card (recency, first mention, lineage birth
  // chapter, travel stop) is one inspector history step, like a
  // relationship link, so Back returns to the card it was followed from
  // (BOB-20261130-PTEHZH). The timeline, the stepper and the map badge keep
  // `selectTimelineChapter`; the chapter picker goes through `selectKnowledge`
  // and the read-through confirmation. Read through never moves here.
  // Entries the new view makes ineligible are pruned under the
  // generation-guarded rewrite (`pushInspectorHistory`).
  const selectCardChapter = (chapter: string) => {
    const next = selectKnowledgeChapter(progress, chapter, narrativeChapters);
    const chapterSelection: SelectionIdentity = {
      kind: "chapter",
      id: chapter,
    };
    if (next === progress) {
      if (progress.mode !== "chapter" || progress.viewChapter !== chapter)
        return;
      selectInspectorRelationship(chapterSelection);
    } else {
      updateProgress(next, chapterSelection, { pushSelection: true });
      if (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 1199px)").matches
      ) {
        openInspectorSheet("half");
      }
    }
    setSelectionStatus(
      `${chapterLabel(narrativeChapterNumbering, chapter)} selected.`,
    );
  };
  // ADR-0044: opens a date point's card. Opening sets As of to the point
  // (its latest known date) unless As of is already a date inside it, so a
  // day chosen earlier stays the soft ceiling while the month point shows.
  // `step` pushes the card onto the open card's history (previous/next).
  const openDatePoint = (point: DatePoint, step = false) => {
    const inside =
      progress.mode === "date" &&
      progress.displayDate !== null &&
      datePointForDate(applicationProjection.datePoints, progress.displayDate)
        ?.key === point.key;
    const next = inside
      ? progress
      : selectDisplayDate(progress, point.ceilingDate, meaningfulDates);
    const dateSelection: SelectionIdentity = { kind: "date", id: point.key };
    if (step && selection) {
      if (next === progress) selectInspectorRelationship(dateSelection);
      else updateProgress(next, dateSelection, { pushSelection: true });
    } else if (selection && !sameSelection(selection, dateSelection)) {
      updateProgress(next, dateSelection, { pushSelection: true });
    } else {
      updateProgress(next, dateSelection);
    }
    setSelectionStatus(`${point.label} selected.`);
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 1199px)").matches
    ) {
      openInspectorSheet("half");
    }
  };
  // A phone Timeline row is a date point: it moves As of to the point
  // without opening its card. A day already inside the point is kept.
  const selectDatePoint = (date: string) => {
    if (
      progress.mode === "date" &&
      progress.displayDate &&
      datePointKey(progress.displayDate) === datePointKey(date)
    )
      return;
    selectDate(date);
  };
  const selectDate = (date: string) => {
    updateProgress(selectDisplayDate(progress, date, meaningfulDates));
  };
  const toggleBrowserGroup = (group: keyof ReaderProgress["browserGroups"]) =>
    setApplicationProjection((current) => ({
      ...current,
      progress: {
        ...current.progress,
        browserGroups: {
          ...current.progress.browserGroups,
          [group]: !current.progress.browserGroups[group],
        },
      },
    }));
  const confirmPendingReadThrough = () => {
    if (pendingReadThrough === null) return;
    updateProgress(
      pendingReadThrough === ""
        ? returnToZeroState(progress)
        : confirmReadThrough(progress, pendingReadThrough, narrativeChapters),
      undefined,
      { clearHistory: true },
    );
    setPendingReadThrough(null);
  };
  const returnToZeroKnowledge = () => {
    updateProgress(selectZeroKnowledgeView(progress));
    setPendingReadThrough(null);
  };
  const returnToChapterMode = () => {
    if (!progress.viewChapter) return;
    // The mode toggle closes an open date card, so plain Chapter mode is
    // unchanged (ADR-0044 decision, 24 December 2026).
    if (selection?.kind === "date") {
      bumpHistoryGen();
      if (mobilePanel === "inspector") setMobilePanel(null);
      updateProgress(
        selectKnowledgeChapter(
          { ...progress, mode: "chapter" },
          progress.viewChapter,
          narrativeChapters,
        ),
        null,
      );
      return;
    }
    updateProgress(
      selectKnowledgeChapter(
        { ...progress, mode: "chapter" },
        progress.viewChapter,
        narrativeChapters,
      ),
    );
  };
  // The compact As-of picker only moves the soft ceiling: a chapter row and
  // Latest read go through `selectKnowledge`, Pre-book through
  // `returnToZeroKnowledge` and a story date through `selectDate`, so none of
  // them writes Read through or opens a card. Each
  // closes the sheet and returns focus to the pill (BOB-20261202-XXR0DP).
  const asOfPickerShown = asOfPickerOpen && compactLayout;
  const closeAsOfPicker = useCallback(() => {
    setAsOfPickerOpen(false);
    focusAfterCommit(() => asOfPill.current);
  }, [focusAfterCommit]);
  const pickAsOf = (apply: () => void) => {
    apply();
    closeAsOfPicker();
  };
  // Inspect › opens today's chapter card (or the date card) at half
  // snap, as the badge link did; the sheet closes without moving focus to
  // the pill, because the card takes it.
  const inspectAsOf = () => {
    setAsOfPickerOpen(false);
    if (!progress.viewChapter || !progress.displayDate) return;
    if (progress.mode === "date") {
      const point = datePointForDate(
        applicationProjection.datePoints,
        progress.displayDate,
      );
      if (point) openDatePoint(point);
      return;
    } else selectTimelineChapter(progress.viewChapter);
  };
  // Footer Change opens the existing Read through picker, whose choice still
  // goes through the shared confirmation.
  const changeReadThroughFromAsOf = () => {
    setAsOfPickerOpen(false);
    setReadThroughPickerRequest((request) => request + 1);
    setChapterPickerOpen(true);
  };
  const zoomTimeline = (zoom: number, pan: number) =>
    setApplicationProjection((current) => ({
      ...current,
      progress: setTimelineViewport(current.progress, zoom, pan),
    }));
  const panTimeline = (delta: number) =>
    setApplicationProjection((current) => ({
      ...current,
      progress: setTimelineViewport(
        current.progress,
        current.progress.timelineZoom,
        current.progress.timelinePan + delta,
      ),
    }));

  if (nearbySystemsResult.error || !nearbySystems)
    return (
      <main className="terminal-state error-state">
        <h1>Catalogue data error</h1>
        <p>
          {nearbySystemsResult.error ?? "The map dataset could not be loaded."}
        </p>
        <p>
          Reload the application. If the problem persists, report this message.
        </p>
      </main>
    );
  if (systems.length === 0)
    return (
      <main className="terminal-state">
        <h1>No stellar systems available</h1>
        <p>
          The validated dataset contains no map markers. Regenerate the
          astronomy catalogue before opening the atlas again.
        </p>
      </main>
    );
  const projectionError = applicationProjection.error;
  if (projectionError)
    return (
      <main className="terminal-state error-state">
        <h1>Narrative projection unavailable</h1>
        <p>{projectionError}</p>
        <p>
          Reload the application. If the problem persists, report this message.
        </p>
      </main>
    );
  if (!narrativeCorpus)
    throw new Error("Narrative corpus is unavailable after preparation.");
  const inlineLinkFallbacks = preparedInlineLinkFallbackLabels(narrativeCorpus);

  return (
    <main
      className={
        "app-shell" +
        (mapLayerOn(progress.mapLayers, "starNames")
          ? ""
          : " hide-star-names") +
        (mapLayerOn(progress.mapLayers, "starLabels")
          ? ""
          : " hide-star-labels") +
        (mapLayerOn(progress.mapLayers, "playbackControls")
          ? ""
          : " hide-playback-controls")
      }
      inert={shellInert}
    >
      <a className="skip-link" href="#map-stage">
        Skip to star map
      </a>
      <header className="topbar">
        <div className="topbar-title">
          <p className="eyebrow">
            <span className="eyebrow-brand">Bobiverse</span>
            <span className="eyebrow-detail"> · astronomy atlas</span>
          </p>
          <nav className="map-breadcrumb" aria-label="Star map breadcrumb">
            {systemMode ? (
              <button
                type="button"
                className="link-button"
                onClick={() =>
                  restoreSystemMode("Returned to the interstellar map.")
                }
              >
                Star Map
              </button>
            ) : (
              <h1>Star Map</h1>
            )}
            {enteredSystem && (
              <span aria-current="page">/ {enteredSystem.name}</span>
            )}
          </nav>
          <button
            ref={aboutLink}
            type="button"
            className="about-link"
            aria-haspopup="dialog"
            onClick={() => setAboutOrigin("topbar")}
          >
            What is this?
          </button>
          <button
            ref={whatsNewLink}
            type="button"
            className="about-link whats-new-link"
            aria-haspopup="dialog"
            onClick={() => setWhatsNewOrigin("topbar")}
          >
            What&rsquo;s new
          </button>
        </div>
        <div className="topbar-actions">
          <p className="view-status" aria-live="polite">
            {viewStatus}
          </p>
          <TopbarReadThrough
            chapters={narrativeChapters}
            progress={progress}
            pendingReadThrough={pendingReadThrough}
            ownsConfirmation={readThroughOrigin === "topbar"}
            onReadThroughChoice={(chapter) => {
              setReadThroughOrigin("topbar");
              setPendingReadThrough(chapter);
            }}
            onConfirmReadThrough={confirmPendingReadThrough}
            onCancelReadThrough={() => setPendingReadThrough(null)}
            onPickerOpenChange={setChapterPickerOpen}
            openRequest={readThroughPickerRequest}
          />
          {systemMode && (
            <button
              className="button return-to-map"
              type="button"
              onClick={() =>
                restoreSystemMode("Returned to the interstellar map.")
              }
            >
              Return to map
            </button>
          )}
          <button
            ref={menuButton}
            type="button"
            className="button menu-button"
            aria-label="Menu"
            aria-haspopup="dialog"
            aria-expanded={mobilePanel === "menu"}
            onClick={() => setMobilePanel("menu")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 7h14M5 12h14M5 17h14" />
            </svg>
          </button>
        </div>
      </header>
      <p className="selection-status" role="status" aria-live="polite">
        {selectionStatus}
      </p>
      <section className="atlas-grid" aria-label="Narrative atlas workspace">
        <aside className="left-rail" aria-label="Object browser">
          <div className="rail-heading">
            <p className="eyebrow">Spoiler-safe projection</p>
            <h2>Object browser</h2>
          </div>
          <ObjectBrowser
            groups={visibleBrowserGroups}
            astronomySystems={astronomySearchSystems}
            mode={progress.mode}
            query={browserQuery}
            idPrefix="desktop"
            expanded={progress.browserGroups}
            selection={selection}
            onQuery={setBrowserQuery}
            onToggle={toggleBrowserGroup}
            onSelect={selectExternalObject}
          />
        </aside>
        <section
          id="map-stage"
          className={`map-frame${systemMode ? " system-mode" : ""}`}
          aria-label="Interactive three dimensional nearby stellar-system map"
        >
          {mapProjection.missingAstronomySystemIds.size > 0 ? (
            <div className="map-state error-state">
              <h2>Astronomy coverage unavailable</h2>
              <p>
                The validated catalogue is missing{" "}
                {[...mapProjection.missingAstronomySystemIds].join(", ")}. The
                object browser and reader-safe details remain available.
              </p>
            </div>
          ) : (
            <>
              {webgl === "checking" && (
                <div className="map-state">Preparing WebGL map…</div>
              )}
              {webgl === "unsupported" && (
                <div className="map-state error-state">
                  <h2>WebGL unavailable</h2>
                  <p>
                    This browser cannot display the 3D map. You can still select
                    and inspect systems in the object browser.
                  </p>
                </div>
              )}
              {webgl === "ready" && (
                <StarMap
                  playbackLayers={playbackLayers}
                  outsideEventLayers={outsideEventLayers}
                  systems={mapProjection.contextSystems}
                  selectedId={selectedMapId}
                  knownSystemIds={mapKnownSystemIds}
                  systemStatuses={mapProjection.systemStatuses}
                  speciesPresentations={speciesPresentations}
                  activeSystemIds={mapProjection.activeSystemIds}
                  travelLegs={selectedCharacterTravel.legs}
                  travelCharacterId={selectedCharacterTravel.characterId}
                  highlightedTravelId={selectedJourney?.id ?? null}
                  onTravelSelect={(id) => {
                    pauseForMapClick();
                    selectExternalObject({ kind: "travel", id }, "peek");
                  }}
                  describeTravel={describeTravel}
                  explorationCorridors={explorationCorridors}
                  travelSystems={systems}
                  resetToken={resetToken}
                  zoomedSystemId={systemMode?.entry.astronomySystemId ?? null}
                  onSelect={(id) => {
                    const narrativeId =
                      mapProjection.narrativeSystemIdsByAstronomyId.get(id);
                    pauseForMapClick();
                    selectExternalObject(
                      narrativeId
                        ? { kind: "narrative", id: narrativeId }
                        : { kind: "astronomy", id },
                      "peek",
                    );
                  }}
                  onDeselect={() => {
                    if (systemMode) return;
                    setSelection(null);
                    setInspectorHistory(EMPTY_INSPECTOR_HISTORY);
                    setSelectionStatus("Selection cleared.");
                    // The detail sheet leaves the map tappable; an empty
                    // tap clears the selection and closes the sheet.
                    if (mobilePanel === "inspector") setMobilePanel(null);
                  }}
                  onReady={() => undefined}
                  onScaleChange={updateMapScale}
                  onComponentSelect={selectSystemComponent}
                />
              )}
            </>
          )}
          <div className="map-top-chrome">
            {/* Compact layouts (<= 1199px) get the tappable As-of pill,
                which opens the As-of picker; desktop keeps the badge and its
                chapter-card link (BOB-20261202-XXR0DP). The top bar's
                visually hidden view status stays the live region. */}
            {compactLayout ? (
              <AsOfPill
                progress={progress}
                open={asOfPickerShown}
                hidden={
                  asOfPickerShown ||
                  Boolean(mobilePanel && mobilePanel !== "inspector")
                }
                pillRef={asOfPill}
                onOpen={() => setAsOfPickerOpen(true)}
                following={playbackStatus === "playing"}
                previewLabel={
                  scrubPreview
                    ? (playbackDatePoints.find(
                        (point) => point.key === scrubPreview,
                      )?.label ?? null)
                    : null
                }
              />
            ) : (
              <span
                className={`map-narrative-badge${playbackStatus === "playing" ? " playback-following" : ""}`}
                aria-live="polite"
              >
                {progress.viewChapter &&
                progress.displayDate &&
                progress.mode === "chapter" ? (
                  <>
                    {"As of "}
                    <ChapterLink
                      chapter={progress.viewChapter}
                      readThroughChapter={progress.furthestChapterRead}
                      onChapterSelect={selectTimelineChapter}
                      chapters={narrativeChapters}
                    />
                  </>
                ) : (
                  viewStatus
                )}
              </span>
            )}
            <button
              ref={searchButton}
              type="button"
              className="search-pill"
              aria-label="Search"
              aria-haspopup="dialog"
              aria-expanded={mobilePanel === "browser"}
              hidden={Boolean(mobilePanel && mobilePanel !== "inspector")}
              onClick={() => openSearch("pill")}
            >
              <SearchIcon />
              Search
            </button>
            <div className="map-controls">
              <div className="map-control">
                <button
                  type="button"
                  className="reset-view"
                  aria-label="Reset view"
                  onClick={resetView}
                  disabled={Boolean(systemMode)}
                >
                  <ResetViewIcon />
                </button>
                <span className="reset-view-tooltip" role="tooltip">
                  Reset view
                </span>
              </div>
              <LayersControl
                bobTravels={bobTravelsLayer}
                starNames={mapLayerOn(progress.mapLayers, "starNames")}
                starLabels={mapLayerOn(progress.mapLayers, "starLabels")}
                labelIconLegend={mapLayerOn(
                  progress.mapLayers,
                  "labelIconLegend",
                )}
                playbackControls={mapLayerOn(
                  progress.mapLayers,
                  "playbackControls",
                )}
                onLayerChange={(name, on) => {
                  setApplicationProjection((current) => ({
                    ...current,
                    progress: setMapLayer(current.progress, name, on),
                  }));
                  if (name === "playbackControls" && !on) {
                    const status = playback.snapshot?.status ?? "idle";
                    if (status === "playing") playback.pause();
                    setSelectionStatus(
                      status === "playing"
                        ? "Playback controls hidden, playback paused."
                        : "Playback controls hidden.",
                    );
                    return;
                  }
                  const titles = {
                    starNames: "Star names",
                    starLabels: "Star labels",
                    labelIconLegend: "Label-icon legend",
                    playbackControls: "Playback controls",
                  } as const;
                  setSelectionStatus(
                    titles[name] + (on ? " shown." : " hidden."),
                  );
                }}
                onBobTravelsChange={(on) => {
                  // Never moves the camera or either ceiling (PDM-33).
                  setApplicationProjection((current) => ({
                    ...current,
                    progress: setBobTravelsLayer(current.progress, on),
                  }));
                  setSelectionStatus(
                    on ? "Bob exploration shown." : "Bob exploration hidden.",
                  );
                }}
              />
            </div>
          </div>
          <LabelIconLegend
            enabled={mapLayerOn(progress.mapLayers, "labelIconLegend")}
            starLabels={mapLayerOn(progress.mapLayers, "starLabels")}
            compact={compactLayout}
            statuses={mapProjection.systemStatuses}
            knownSystemIds={mapKnownSystemIds}
            speciesPresentations={speciesPresentations}
          />
          {desktopPlayback && <PlaybackTransport playback={playback} />}
          {phonePlayback && (
            <PhonePlaybackBar
              playback={playback}
              datePoints={playbackDatePoints}
              asOfDatePoint={playbackAsOfDatePoint}
              numbering={narrativeChapterNumbering}
              hidden={
                Boolean(systemMode) ||
                Boolean(mobilePanel && mobilePanel !== "inspector") ||
                (asOfPickerOpen && compactLayout) ||
                (mobilePanel === "inspector" && !sideDrawer)
              }
              onPreview={setScrubPreview}
              onCommitDate={commitPhoneDate}
              onStep={stepPhoneDate}
            />
          )}
          {phonePlayback && mobilePanel === "inspector" && !sideDrawer && (
            <PhonePlaybackControls
              playback={playback}
              datePoints={playbackDatePoints}
              asOfDatePoint={playbackAsOfDatePoint}
              chipInSheet={phoneChipInSheet}
              hidden={
                Boolean(systemMode) ||
                Boolean(mobilePanel && mobilePanel !== "inspector") ||
                (asOfPickerOpen && compactLayout)
              }
            />
          )}
          <div className="map-overlay">
            <span
              className="scale-line"
              style={{ width: `${mapScale.pixelWidth}px` }}
            />
            <span data-testid="map-scale-label">{mapScale.label}</span>
            <span className="orientation">
              Galactic plane · true linear scale
            </span>
            <span className="narrative-projection-status">
              {narrativeWorld.view.chapter
                ? `${narrativeWorld.entities.length} projected narrative records`
                : "Pre-book projection"}
            </span>
          </div>
          {/* Compact layouts (<= 1199px) show the credits in the menu instead,
              so the map keeps the space (Maciej, 24 Dec 2026). */}
          {!compactLayout && (
            <footer
              className={`astronomy-notice${astronomyNoticeOpen ? " expanded" : ""}`}
              onKeyDown={(event) => {
                if (event.key === "Escape" && astronomyNoticeOpen) {
                  event.preventDefault();
                  event.stopPropagation();
                  closeAstronomyNotice();
                }
              }}
            >
              {astronomyNoticeOpen && (
                <div
                  id="astronomy-notice-card"
                  className="astronomy-notice-card"
                  role="region"
                  aria-label="Astronomy data credits"
                >
                  <AstronomyCreditDetails />
                </div>
              )}
              <button
                ref={astronomyNoticeButton}
                type="button"
                className="astronomy-notice-chip"
                aria-expanded={astronomyNoticeOpen}
                aria-controls={
                  astronomyNoticeOpen ? "astronomy-notice-card" : undefined
                }
                onClick={() => setAstronomyNoticeOpen((open) => !open)}
              >
                <span className="astronomy-notice-icon" aria-hidden="true">
                  i
                </span>
                <span className="visually-hidden">Astronomy data credits:</span>{" "}
                <span className="astronomy-notice-summary">
                  {GALACTIC_STARFIELD_SHORT_CREDIT}
                </span>
              </button>
            </footer>
          )}
        </section>
        <aside
          className={`right-rail${followingPlayback ? " playback-following" : ""}`}
          aria-label="Object inspector"
          onClickCapture={pauseForCardClick}
        >
          <ObjectInspector
            selection={inspectorSelection}
            narrativeItem={selectedNarrativeItem}
            chapterDetail={selectedChapterDetail}
            datePoint={selectedDatePoint}
            dateCardPlayback={desktopPlayback ? dateCardPlayback : undefined}
            datePoints={applicationProjection.datePoints}
            onDatePointSelect={(point) => openDatePoint(point, true)}
            dateModeAsOf={
              progress.mode === "date" ? progress.displayDate : null
            }
            onDatePointStep={(point) => openDatePoint(point, true)}
            world={narrativeWorld}
            systems={mapProjection.contextSystems}
            knownAstronomySystemIds={mapProjection.knownSystemIds}
            assets={narrativeCorpus.assets}
            inlineLinkFallbacks={inlineLinkFallbacks}
            headingId="desktop-object-details-heading"
            canGoBack={inspectorHistory.index > 0}
            canGoForward={
              inspectorHistory.index >= 0 &&
              inspectorHistory.index < inspectorHistory.entries.length - 1
            }
            onBack={() => navigateInspectorHistory(-1)}
            onForward={() => navigateInspectorHistory(1)}
            onSelect={selectInspectorRelationship}
            onChapterSelect={selectCardChapter}
            onChapterStep={selectTimelineChapter}
            readThroughChapter={progress.furthestChapterRead}
            chapters={narrativeChapters}
            travelStops={selectedCharacterTravel.stops}
            chronicle={selectedChronicle}
            journey={selectedJourney}
            journeySystems={systems}
            narrativeSystemIdsByAstronomyId={
              mapProjection.narrativeSystemIdsByAstronomyId
            }
            isJourneyAvailable={journeys.has}
            sectionState={progress.characterInspectorSections}
            onToggleSection={(section) =>
              setApplicationProjection((current) => ({
                ...current,
                progress: {
                  ...current.progress,
                  characterInspectorSections: {
                    ...current.progress.characterInspectorSections,
                    [section]:
                      !current.progress.characterInspectorSections[section],
                  },
                },
              }))
            }
            systemEntry={selectedSystemEntry}
            enteredSystem={enteredSystem}
            onEnterSystem={enterSystemMode}
            onComponentSelect={selectSystemComponent}
          />
        </aside>
      </section>
      <TimelineDock
        idPrefix="desktop"
        chapters={narrativeChapters}
        progress={progress}
        meaningfulDates={meaningfulDates}
        meaningfulDateSources={meaningfulDateSources}
        pendingReadThrough={
          readThroughOrigin === "topbar" ? null : pendingReadThrough
        }
        onReadThroughChoice={(chapter) => {
          setReadThroughOrigin("dock");
          setPendingReadThrough(chapter);
        }}
        onConfirmReadThrough={confirmPendingReadThrough}
        onCancelReadThrough={() => setPendingReadThrough(null)}
        onReturnToZeroState={returnToZeroKnowledge}
        onKnowledgeChapter={selectKnowledge}
        onChapterTimeline={selectTimelineChapter}
        onDate={selectDate}
        datePoints={applicationProjection.datePoints}
        datePointEventCounts={datePointEventCounts}
        onOpenDatePoint={(point) => openDatePoint(point)}
        onChapterMode={returnToChapterMode}
        onZoom={zoomTimeline}
        onPan={panTimeline}
        playback={desktopPlayback ? playback : undefined}
      />
      {mobilePanel === "inspector" && (
        <DetailSheet
          sheetRef={mobilePanelElement}
          label="Selected object"
          snap={sheetSnap}
          following={followingPlayback}
          onClickCapture={pauseForCardClick}
          onSnapChange={setSheetSnap}
          onKeyDown={containPanelFocus}
          scrollResetKey={
            inspectorSelection ? JSON.stringify(inspectorSelection) : ""
          }
          header={
            <>
              {phoneChipInSheet && (
                <PhonePlaybackChip
                  model={phonePlaybackModel({
                    playback,
                    datePoints: playbackDatePoints,
                    asOfDatePoint: playbackAsOfDatePoint,
                  })}
                  onToggle={playback.playPause}
                  placement="sheet"
                />
              )}
              {/* Matches ObjectInspector: history shows for a selection.
                  DOM order follows the visual
                  order (history, trail, X); the sheet itself takes
                  initial focus, not the X. */}
              {selection && (
                <>
                  <InspectorHistoryControls
                    canGoBack={inspectorHistory.index > 0}
                    canGoForward={
                      inspectorHistory.index >= 0 &&
                      inspectorHistory.index <
                        inspectorHistory.entries.length - 1
                    }
                    onBack={() => navigateInspectorHistory(-1)}
                    onForward={() => navigateInspectorHistory(1)}
                  />
                  <InspectorBreadcrumb
                    trail={inspectorBreadcrumbTrail(
                      selection,
                      narrativeWorld,
                      mapProjection.contextSystems,
                      narrativeChapterNumbering,
                    )}
                    onSelect={selectInspectorRelationship}
                  />
                </>
              )}
              <button
                type="button"
                className="button quiet close-panel"
                aria-label="Close"
                title="Close"
                onClick={closeMobilePanel}
              >
                <CloseIcon />
              </button>
            </>
          }
        >
          <ObjectInspector
            selection={inspectorSelection}
            narrativeItem={selectedNarrativeItem}
            chapterDetail={selectedChapterDetail}
            datePoint={selectedDatePoint}
            dateCardPlayback={phonePlayback ? phoneDateCardPlayback : undefined}
            datePoints={applicationProjection.datePoints}
            onDatePointSelect={(point) => openDatePoint(point, true)}
            dateModeAsOf={
              progress.mode === "date" ? progress.displayDate : null
            }
            onDatePointStep={(point) => openDatePoint(point, true)}
            world={narrativeWorld}
            systems={mapProjection.contextSystems}
            knownAstronomySystemIds={mapProjection.knownSystemIds}
            assets={narrativeCorpus.assets}
            inlineLinkFallbacks={inlineLinkFallbacks}
            headingId="compact-object-details-heading"
            showHistoryControls={false}
            canGoBack={inspectorHistory.index > 0}
            canGoForward={
              inspectorHistory.index >= 0 &&
              inspectorHistory.index < inspectorHistory.entries.length - 1
            }
            onBack={() => navigateInspectorHistory(-1)}
            onForward={() => navigateInspectorHistory(1)}
            onSelect={selectInspectorRelationship}
            onChapterSelect={selectCardChapter}
            onChapterStep={selectTimelineChapter}
            readThroughChapter={progress.furthestChapterRead}
            chapters={narrativeChapters}
            travelStops={selectedCharacterTravel.stops}
            chronicle={selectedChronicle}
            journey={selectedJourney}
            journeySystems={systems}
            narrativeSystemIdsByAstronomyId={
              mapProjection.narrativeSystemIdsByAstronomyId
            }
            isJourneyAvailable={journeys.has}
            sectionState={progress.characterInspectorSections}
            onToggleSection={(section) =>
              setApplicationProjection((current) => ({
                ...current,
                progress: {
                  ...current.progress,
                  characterInspectorSections: {
                    ...current.progress.characterInspectorSections,
                    [section]:
                      !current.progress.characterInspectorSections[section],
                  },
                },
              }))
            }
            systemEntry={selectedSystemEntry}
            enteredSystem={enteredSystem}
            onEnterSystem={enterSystemMode}
            onComponentSelect={selectSystemComponent}
          />
        </DetailSheet>
      )}
      {mobilePanel && mobilePanel !== "inspector" && (
        <>
          <div
            className="compact-panel-backdrop"
            aria-hidden="true"
            onClick={closeMobilePanel}
          />
          <div
            className={`mobile-panel ${mobilePanel}`}
            ref={mobilePanelElement}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={mobilePanel === "menu" ? "Menu" : "Search"}
            onKeyDown={containPanelFocus}
          >
            <div className="compact-panel-header">
              <button
                type="button"
                className="button quiet close-panel"
                aria-label="Close"
                title="Close"
                onClick={closeMobilePanel}
              >
                <CloseIcon />
              </button>
            </div>
            {mobilePanel === "menu" ? (
              <nav className="compact-menu" aria-label="Atlas menu">
                <div className="compact-menu-heading">
                  <p className="eyebrow">Bobiverse · astronomy atlas</p>
                  <h2>Star Map</h2>
                </div>
                <button
                  type="button"
                  className="button menu-row menu-search"
                  onClick={() => openSearch("menu")}
                >
                  <SearchIcon />
                  Search
                </button>
                {selection && (
                  <button
                    type="button"
                    className="button menu-row inspect-command"
                    onClick={() => openInspectorSheet("half")}
                  >
                    Inspect selection
                  </button>
                )}
                <button
                  type="button"
                  className="button menu-row menu-reset-view"
                  disabled={Boolean(systemMode)}
                  onClick={() => {
                    resetView();
                    closeMobilePanel();
                  }}
                >
                  <ResetViewIcon />
                  Reset view
                </button>
                <button
                  type="button"
                  className="button menu-row menu-about menu-whats-new"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setMobilePanel(null);
                    setWhatsNewOrigin("menu");
                  }}
                >
                  What&rsquo;s new
                </button>
                <button
                  type="button"
                  className="button menu-row menu-about"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setMobilePanel(null);
                    setAboutOrigin("menu");
                  }}
                >
                  What is this?
                </button>
                <section
                  className="menu-astronomy-credits"
                  aria-labelledby="menu-astronomy-credits-heading"
                >
                  <h3 id="menu-astronomy-credits-heading">
                    Astronomy data credits
                  </h3>
                  <p className="menu-astronomy-credits-short">
                    {GALACTIC_STARFIELD_SHORT_CREDIT}
                  </p>
                  <AstronomyCreditDetails />
                </section>
              </nav>
            ) : (
              <ObjectBrowser
                groups={visibleBrowserGroups}
                astronomySystems={astronomySearchSystems}
                mode={progress.mode}
                query={browserQuery}
                idPrefix="compact"
                expanded={progress.browserGroups}
                selection={selection}
                onQuery={setBrowserQuery}
                onToggle={toggleBrowserGroup}
                onSelect={selectExternalObject}
              />
            )}
          </div>
        </>
      )}
      {asOfPickerShown && (
        <AsOfPicker
          chapters={narrativeChapters}
          progress={progress}
          meaningfulDates={meaningfulDates}
          meaningfulDateSources={meaningfulDateSources}
          onChapter={(chapter) => pickAsOf(() => selectKnowledge(chapter))}
          onZeroState={() => pickAsOf(returnToZeroKnowledge)}
          onDate={(date) => pickAsOf(() => selectDatePoint(date))}
          onInspect={inspectAsOf}
          onChangeReadThrough={changeReadThroughFromAsOf}
          onClose={closeAsOfPicker}
        />
      )}
      {aboutOrigin && (
        <AboutDialog
          onClose={closeAbout}
          onOpenGuppi={aboutCaptionEntityKnown ? openAboutCaptionEntity : null}
          onForgetProgress={forgetProgress}
        />
      )}
      {whatsNewOrigin && !aboutOrigin && (
        <WhatsNewDialog
          onClose={closeWhatsNew}
          onOpenJeeves={
            whatsNewCaptionEntityKnown ? openWhatsNewCaptionEntity : null
          }
          onOpenAbout={openAboutFromWhatsNew}
        />
      )}
    </main>
  );
}
