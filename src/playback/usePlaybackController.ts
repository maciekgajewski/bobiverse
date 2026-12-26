import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AnimationChainStore,
  type AnimationPointsResult,
  scheduleAnimationChainBuild,
  type PlaybackGeometrySources,
  type PositionPc,
} from "../narrative/animation-points";
import type { EventLabel, StarDiscovery } from "./discovery";
import { buildAnimationChainInWorker } from "./animation-chain-worker-client";
import { narrativeCorpus } from "../narrative/runtime";
import type { DatePoint } from "../narrative/date-points";
import type { NarrativeCorpus } from "../narrative/model";
import {
  PlaybackEngine,
  TRANSITION_MS_AT_1X,
  emptyRange,
  preparePlaybackChain,
  resolvePlayFromHere,
  resolvePlayToHere,
  resolveTransportPlay,
  type DateRange,
  type ResolvedPlayback,
  type PlaybackSpeed,
  type PlaybackStatus,
  type PreparedPlaybackChain,
} from "../narrative/playback-engine";

const noDiscoveries: readonly StarDiscovery[] = [];
const noEventLabels: readonly EventLabel[] = [];

export interface PlaybackSnapshot {
  readonly status: PlaybackStatus;
  readonly speed: PlaybackSpeed;
  readonly position: number;
  readonly index: number;
  readonly startIndex: number | null;
  readonly endIndex: number | null;
  readonly datePoint: string | null;
  readonly nextDatePoint: string | null;
  readonly transitionFraction: number;
  /**
   * As of that follows the playhead. While playing or paused this is the
   * linked date point; after a normal end it is OUT (the range OUT, or
   * Read through when no OUT is set).
   */
  readonly asOfDatePoint: string | null;
}

function onChainReady(
  result: AnimationPointsResult | Promise<AnimationPointsResult>,
  callback: (built: AnimationPointsResult) => void,
): void {
  if ("then" in result) void result.then(callback);
  else callback(result);
}

export interface PlaybackController {
  readonly enabled: boolean;
  readonly preparing: boolean;
  readonly rangeMode: boolean;
  readonly range: DateRange;
  readonly hasRange: boolean;
  readonly chain: PreparedPlaybackChain | null;
  /** Leg paths and star-system mapping built alongside the chain (no second world build). */
  readonly geometry: PlaybackGeometrySources | null;
  /** Task B: discovery positions and event labels built with the chain. */
  readonly discovery?: readonly StarDiscovery[];
  readonly eventLabels?: readonly EventLabel[];
  /** The live engine, read by the map layers and ref-driven UI each frame without React state. */
  readonly engineRef: { readonly current: PlaybackEngine | null };
  /** Subscribe to per-frame playback ticks for ref-driven DOM updates without React re-renders. */
  subscribeFrame: (listener: () => void) => () => void;
  readonly snapshot: PlaybackSnapshot | null;
  readonly readout: { primary: string; secondary: string | null };
  toggleRangeMode: () => void;
  setRange: (fromKey: string, toKey: string) => void;
  moveHandle: (handle: "in" | "out", key: string) => void;
  clearRange: () => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  playPause: () => void;
  /** Pauses only while playing (a card or map click mid-play). */
  pause: () => void;
  /** Stops playback to idle, leaving the app's As of alone (Back during playback). */
  stop: () => void;
  /**
   * Marks the next As of change as made by playback itself (As of following
   * the playhead), so it does not stop playback.
   */
  acknowledgeAsOf: (datePoint: string | null) => void;
  stepBack: () => void;
  stepForward: () => void;
  seekDatePoint?: (datePoint: string) => void;
  /** The last date point at Read through. */
  readonly readThroughDatePoint: string | null;
  /** Date-card Play from here (rules 5, 7, 8). */
  playFromHere: (datePoint: string) => boolean;
  /** Date-card Play to here (rules 6, 7, 8). */
  playToHere: (datePoint: string) => boolean;
}

const idleSnapshot: PlaybackSnapshot = {
  status: "idle",
  speed: 1,
  position: 0,
  index: 0,
  startIndex: null,
  endIndex: null,
  datePoint: null,
  nextDatePoint: null,
  transitionFraction: 0,
  asOfDatePoint: null,
};

function orderKey(key: string): string {
  return key.length === 4 ? key + "-00" : key;
}

function labelOf(points: readonly DatePoint[], key: string | null): string {
  if (key === null) return "";
  return points.find((point) => point.key === key)?.label ?? key;
}

function seconds(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Desktop playback state (ADR-0045 task 4): owns the task 2 chain store and
 * the task 3 engine, the range and the transport actions. It never changes
 * the app's As of; As of following the playhead belongs to task 8.
 */
export function usePlaybackController(options: {
  enabled: boolean;
  corpus: NarrativeCorpus | null;
  positions: ReadonlyMap<string, PositionPc>;
  readThrough: string | null;
  datePoints: readonly DatePoint[];
  asOfDatePoint: string | null;
  mode: string;
}): PlaybackController {
  const { enabled, corpus, positions, readThrough, datePoints, mode } = options;
  const store = useMemo(
    () =>
      corpus
        ? new AnimationChainStore(
            corpus,
            { positions },
            corpus === narrativeCorpus
              ? buildAnimationChainInWorker
              : undefined,
          )
        : null,
    [corpus, positions],
  );
  const [chainVersion, setChainVersion] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [rangeMode, setRangeMode] = useState(false);
  const [range, setRangeState] = useState<DateRange>(emptyRange);
  const [speed, setSpeedState] = useState<PlaybackSpeed>(1);
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null);
  const engine = useRef<PlaybackEngine | null>(null);
  // A first-Play (or card-action) build waiting for its chain. Each request
  // gets a new id; resetPlayback and unmount bump the counter, so a Worker
  // result for an earlier request (for example an older Read through) is
  // dropped instead of starting the wrong chain.
  const pendingRequest = useRef(0);
  const requestCounter = useRef(0);
  const pendingPlayTimer = useRef<number | null>(null);
  const pendingCardAction = useRef<{
    kind: "from" | "to";
    datePoint: string;
  } | null>(null);
  const frame = useRef(0);

  const dateKeys = useMemo(
    () => datePoints.map((point) => point.key),
    [datePoints],
  );
  const readThroughDatePoint = dateKeys.at(-1) ?? null;
  const asOf =
    options.asOfDatePoint ?? dateKeys[0] ?? readThroughDatePoint ?? "";

  const ready = useMemo(() => {
    void chainVersion;
    if (!store || !enabled || readThrough === null) return null;
    if (store.status(readThrough) !== "ready") return null;
    const built = store.demand(readThrough);
    return {
      chain: preparePlaybackChain(built.document.points, dateKeys),
      geometry: built.geometry,
      discovery: built.discovery,
      eventLabels: built.eventLabels,
    };
  }, [store, enabled, readThrough, dateKeys, chainVersion]);
  // Playback itself only uses the chain in Date mode; outside playback the
  // chain still supplies event labels (chapter mode included).
  const chain = enabled ? (ready?.chain ?? null) : null;
  const geometry = enabled ? (ready?.geometry ?? null) : null;
  const discovery = ready?.discovery ?? noDiscoveries;
  const eventLabels = ready?.eventLabels ?? noEventLabels;

  const stopClock = useCallback(() => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, []);

  const lastDiscrete = useRef<{
    status: PlaybackStatus;
    speed: PlaybackSpeed;
    index: number;
    startIndex: number | null;
    endIndex: number | null;
    datePoint: string | null;
    asOfDatePoint: string | null;
  } | null>(null);
  const frameListeners = useRef(new Set<() => void>());
  const subscribeFrame = useCallback((listener: () => void) => {
    frameListeners.current.add(listener);
    return () => {
      frameListeners.current.delete(listener);
    };
  }, []);
  const notifyFrame = useCallback(() => {
    for (const listener of frameListeners.current) listener();
  }, []);

  const publish = useCallback(
    (force = true) => {
      const current = engine.current;
      if (!current) {
        lastDiscrete.current = null;
        setSnapshot(null);
        notifyFrame();
        return;
      }
      const view = current.view();
      notifyFrame();
      const prev = lastDiscrete.current;
      const discreteChanged =
        force ||
        !prev ||
        prev.status !== view.status ||
        prev.speed !== view.speed ||
        prev.index !== view.index ||
        prev.startIndex !== view.startIndex ||
        prev.endIndex !== view.endIndex ||
        prev.datePoint !== view.datePoint ||
        prev.asOfDatePoint !== view.asOfDatePoint;
      if (!discreteChanged) return;
      lastDiscrete.current = {
        status: view.status,
        speed: view.speed,
        index: view.index,
        startIndex: view.startIndex,
        endIndex: view.endIndex,
        datePoint: view.datePoint,
        asOfDatePoint: view.asOfDatePoint,
      };
      setSnapshot({
        status: view.status,
        speed: view.speed,
        position: view.position,
        index: view.index,
        startIndex: view.startIndex,
        endIndex: view.endIndex,
        datePoint: view.datePoint,
        nextDatePoint: view.nextDatePoint,
        transitionFraction: view.transitionFraction,
        asOfDatePoint: view.asOfDatePoint,
      });
    },
    [notifyFrame],
  );

  const runClock = useCallback(() => {
    stopClock();
    let last = performance.now();
    const tick = (now: number) => {
      const current = engine.current;
      if (!current || current.currentStatus !== "playing") {
        frame.current = 0;
        return;
      }
      current.advance(now - last);
      last = now;
      publish(false);
      if (current.currentStatus === "playing")
        frame.current = requestAnimationFrame(tick);
      else frame.current = 0;
    };
    frame.current = requestAnimationFrame(tick);
  }, [publish, stopClock]);

  // Idle build on desktop; coarse-pointer devices skip it (task 2).
  useEffect(() => {
    if (!store || !enabled || readThrough === null) return;
    if (store.status(readThrough) === "ready") return;
    let cancelled = false;
    const cancel = scheduleAnimationChainBuild(() => {
      onChainReady(store.demandOrAsync(readThrough), () => {
        if (!cancelled) setChainVersion((value) => value + 1);
      });
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [store, enabled, readThrough]);

  const resetPlayback = useCallback(() => {
    stopClock();
    pendingRequest.current = 0;
    requestCounter.current += 1;
    pendingCardAction.current = null;
    lastDiscrete.current = null;
    engine.current?.reset();
    setSnapshot(null);
    setPreparing(false);
    notifyFrame();
  }, [stopClock, notifyFrame]);

  // The range readout counts animation points, so setting a range builds the
  // chain on demand if the idle build has not run (or was skipped).
  const hasRangeNow = range.inDatePoint !== null || range.outDatePoint !== null;
  useEffect(() => {
    if (!store || !enabled || readThrough === null || !hasRangeNow) return;
    if (store.status(readThrough) === "ready") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      onChainReady(store.demandOrAsync(readThrough), () => {
        if (!cancelled) setChainVersion((value) => value + 1);
      });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [store, enabled, readThrough, hasRangeNow]);

  // Changing Read through or the timeline mode stops playback. A new Read
  // through also clears the range, whose ends may no longer exist.
  const previousSession = useRef({ readThrough, mode });
  useEffect(() => {
    const previous = previousSession.current;
    if (previous.readThrough === readThrough && previous.mode === mode) return;
    previousSession.current = { readThrough, mode };
    const timer = window.setTimeout(() => {
      resetPlayback();
      engine.current = null;
      if (previous.readThrough !== readThrough) {
        setRangeState(emptyRange);
        setRangeMode(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [readThrough, mode, resetPlayback]);

  // Changing As of by hand stops playback. As of moved by playback itself
  // (task 8) is acknowledged first and does not.
  const previousAsOf = useRef(options.asOfDatePoint);
  const acknowledgedAsOf = useRef<{ key: string | null } | null>(null);
  const acknowledgeAsOf = useCallback((datePoint: string | null) => {
    acknowledgedAsOf.current = { key: datePoint };
  }, []);
  useEffect(() => {
    if (previousAsOf.current === options.asOfDatePoint) return;
    previousAsOf.current = options.asOfDatePoint;
    const acknowledged = acknowledgedAsOf.current;
    acknowledgedAsOf.current = null;
    if (acknowledged && acknowledged.key === options.asOfDatePoint) return;
    const timer = window.setTimeout(() => {
      if (engine.current && engine.current.currentStatus !== "idle")
        resetPlayback();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [options.asOfDatePoint, resetPlayback]);

  useEffect(() => stopClock, [stopClock]);

  // Drop a pending first-Play build if the component unmounts.
  useEffect(
    () => () => {
      if (pendingPlayTimer.current !== null) {
        window.clearTimeout(pendingPlayTimer.current);
        pendingPlayTimer.current = null;
      }
      pendingRequest.current = 0;
      requestCounter.current += 1;
      pendingCardAction.current = null;
    },
    [],
  );

  const startResolved = useCallback(
    (prepared: PreparedPlaybackChain) => {
      const current = new PlaybackEngine(prepared);
      current.setSpeed(speed);
      engine.current = current;
      current.start(
        resolveTransportPlay({
          chain: prepared,
          asOfDatePoint: asOf,
          readThroughDatePoint: readThroughDatePoint ?? asOf,
          range,
        }),
      );
      publish();
      if ((current.currentStatus as string) === "playing") runClock();
    },
    [speed, asOf, readThroughDatePoint, range, publish, runClock],
  );

  const pause = useCallback(() => {
    const current = engine.current;
    if (current?.currentStatus !== "playing") return;
    stopClock();
    current.pause();
    publish();
  }, [stopClock, publish]);

  const stop = useCallback(() => {
    if (engine.current && engine.current.currentStatus !== "idle")
      resetPlayback();
  }, [resetPlayback]);

  const playPause = useCallback(() => {
    if (!store || readThrough === null) return;
    const current = engine.current;
    if (current?.currentStatus === "playing") {
      stopClock();
      current.pause();
      publish();
      return;
    }
    if (current?.currentStatus === "paused") {
      current.play(
        resolveTransportPlay({
          chain: current.chain,
          asOfDatePoint: asOf,
          readThroughDatePoint: readThroughDatePoint ?? asOf,
          range,
        }),
      );
      publish();
      if ((current.currentStatus as string) === "playing") runClock();
      return;
    }
    if (chain) {
      startResolved(chain);
      return;
    }
    // First demand: build behind "Preparing…", yielding so it can paint.
    if (pendingRequest.current !== 0) return;
    const requestId = ++requestCounter.current;
    pendingRequest.current = requestId;
    setPreparing(true);
    pendingPlayTimer.current = window.setTimeout(() => {
      pendingPlayTimer.current = null;
      if (pendingRequest.current !== requestId) return;
      onChainReady(store.demandOrAsync(readThrough), (result) => {
        if (pendingRequest.current !== requestId) return;
        pendingRequest.current = 0;
        const prepared = preparePlaybackChain(result.document.points, dateKeys);
        setChainVersion((value) => value + 1);
        setPreparing(false);
        startResolved(prepared);
      });
    }, 0);
  }, [
    store,
    readThrough,
    stopClock,
    publish,
    asOf,
    readThroughDatePoint,
    range,
    runClock,
    chain,
    startResolved,
    dateKeys,
  ]);

  // Date-card actions (ADR-0045 task 6): resolve with the task 3 rules,
  // keep the resulting range for Replay, and start at once.
  const startCardAction = useCallback(
    (
      prepared: PreparedPlaybackChain,
      action: { kind: "from" | "to"; datePoint: string },
    ) => {
      const context = {
        chain: prepared,
        asOfDatePoint: asOf,
        readThroughDatePoint: readThroughDatePoint ?? asOf,
        range,
      };
      const resolved: ResolvedPlayback =
        action.kind === "from"
          ? resolvePlayFromHere(context, action.datePoint)
          : resolvePlayToHere(context, action.datePoint);
      if (!resolved.enabled) return false;
      stopClock();
      setRangeState(resolved.range);
      const current = new PlaybackEngine(prepared);
      current.setSpeed(speed);
      engine.current = current;
      current.start(resolved, asOf);
      publish();
      if ((current.currentStatus as string) === "playing") runClock();
      return true;
    },
    [asOf, readThroughDatePoint, range, speed, stopClock, publish, runClock],
  );

  const cardAction = useCallback(
    (kind: "from" | "to", datePoint: string): boolean => {
      if (!store || !enabled || readThrough === null) return false;
      if (
        kind === "from" &&
        readThroughDatePoint !== null &&
        orderKey(datePoint) >= orderKey(readThroughDatePoint)
      )
        return false;
      if (chain) return startCardAction(chain, { kind, datePoint });
      // First demand on coarse-pointer devices: build behind "Preparing…".
      if (pendingRequest.current !== 0) return false;
      const requestId = ++requestCounter.current;
      pendingRequest.current = requestId;
      pendingCardAction.current = { kind, datePoint };
      setPreparing(true);
      pendingPlayTimer.current = window.setTimeout(() => {
        pendingPlayTimer.current = null;
        if (pendingRequest.current !== requestId || !pendingCardAction.current)
          return;
        onChainReady(store.demandOrAsync(readThrough), (result) => {
          const action = pendingCardAction.current;
          if (pendingRequest.current !== requestId || !action) return;
          pendingRequest.current = 0;
          pendingCardAction.current = null;
          const prepared = preparePlaybackChain(
            result.document.points,
            dateKeys,
          );
          setChainVersion((value) => value + 1);
          setPreparing(false);
          startCardAction(prepared, action);
        });
      }, 0);
      return true;
    },
    [
      store,
      enabled,
      readThrough,
      readThroughDatePoint,
      chain,
      startCardAction,
      dateKeys,
    ],
  );

  const step = (direction: 1 | -1) => {
    const current = engine.current;
    if (!current) return;
    stopClock();
    if (direction === 1) current.stepForward();
    else current.stepBack();
    publish();
  };

  const hasRange = range.inDatePoint !== null || range.outDatePoint !== null;

  const setRange = (fromKey: string, toKey: string) => {
    const [a, b] =
      orderKey(fromKey) <= orderKey(toKey)
        ? [fromKey, toKey]
        : [toKey, fromKey];
    resetPlayback();
    setRangeState({ inDatePoint: a, outDatePoint: b });
  };

  const moveHandle = (handle: "in" | "out", key: string) => {
    resetPlayback();
    setRangeState((previous) => {
      const inKey = previous.inDatePoint ?? dateKeys[0] ?? key;
      const outKey = previous.outDatePoint ?? readThroughDatePoint ?? key;
      if (handle === "in")
        return orderKey(key) > orderKey(outKey)
          ? { inDatePoint: outKey, outDatePoint: key }
          : { inDatePoint: key, outDatePoint: outKey };
      return orderKey(key) < orderKey(inKey)
        ? { inDatePoint: key, outDatePoint: inKey }
        : { inDatePoint: inKey, outDatePoint: key };
    });
  };

  const clearRange = () => {
    resetPlayback();
    setRangeState(emptyRange);
    setRangeMode(false);
  };

  const setSpeed = (next: PlaybackSpeed) => {
    setSpeedState(next);
    engine.current?.setSpeed(next);
    publish();
  };

  const readout = useMemo(() => {
    if (preparing) return { primary: "Preparing playback…", secondary: null };
    const status = snapshot?.status ?? "idle";
    const inLabel = labelOf(
      datePoints,
      range.inDatePoint ?? (hasRange ? (dateKeys[0] ?? null) : null),
    );
    const outLabel = labelOf(
      datePoints,
      range.outDatePoint ?? readThroughDatePoint,
    );
    let count: number | null = null;
    if (chain) {
      const resolved = resolveTransportPlay({
        chain,
        asOfDatePoint: asOf,
        readThroughDatePoint: readThroughDatePoint ?? asOf,
        range,
      });
      if (resolved.startIndex !== null && resolved.endIndex !== null)
        count = resolved.empty
          ? 0
          : resolved.endIndex - resolved.startIndex + 1;
    }
    const span = hasRange ? inLabel + " → " + outLabel : null;
    if (status === "playing" || status === "paused" || status === "ended") {
      const dateLabel = labelOf(datePoints, snapshot?.datePoint ?? null);
      const primary =
        status === "playing"
          ? "Playing · " + dateLabel
          : status === "paused"
            ? "Paused at " + dateLabel
            : "Paused at out · " +
              labelOf(datePoints, range.outDatePoint ?? readThroughDatePoint);
      const done =
        snapshot && snapshot.startIndex !== null
          ? Math.max(0, snapshot.index - snapshot.startIndex + 1)
          : 0;
      const secondary =
        count === null
          ? span
          : String(Math.min(done, count)) +
            " of " +
            String(count) +
            (span ? " · " + span : "");
      return { primary, secondary };
    }
    if (hasRange) {
      const transitions = count === null ? null : Math.max(0, count - 1);
      const secondary =
        count === null
          ? null
          : String(count) +
            (count === 1 ? " animation point" : " animation points") +
            " · about " +
            seconds(((transitions ?? 0) * TRANSITION_MS_AT_1X) / 1000 / speed) +
            " s at " +
            String(speed) +
            "×";
      return { primary: span ?? "", secondary };
    }
    return { primary: "Drag across the dates to set a range", secondary: null };
  }, [
    preparing,
    snapshot,
    datePoints,
    range,
    hasRange,
    dateKeys,
    readThroughDatePoint,
    chain,
    asOf,
    speed,
  ]);

  return {
    enabled,
    preparing,
    rangeMode,
    range,
    hasRange,
    chain,
    geometry,
    discovery,
    eventLabels,
    engineRef: engine,
    subscribeFrame,
    snapshot: snapshot ?? (chain ? idleSnapshot : null),
    readout,
    toggleRangeMode: () => setRangeMode((value) => !value),
    setRange,
    moveHandle,
    clearRange,
    setSpeed,
    playPause,
    pause,
    stop,
    acknowledgeAsOf,
    stepBack: () => step(-1),
    stepForward: () => step(1),
    seekDatePoint: (datePoint: string) => {
      const current = engine.current;
      if (!current || current.currentStatus === "idle") return;
      current.jumpToDatePoint(datePoint);
      publish();
    },
    readThroughDatePoint,
    playFromHere: (datePoint: string) => cardAction("from", datePoint),
    playToHere: (datePoint: string) => cardAction("to", datePoint),
  };
}
