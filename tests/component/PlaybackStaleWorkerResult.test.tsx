import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePlaybackController } from "../../src/playback/usePlaybackController";
import {
  buildAnimationChain,
  type AnimationPointsResult,
} from "../../src/narrative/animation-points";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { deriveDatePoints } from "../../src/narrative/date-points";
import { meaningfulNarrativeDateOptions } from "../../src/narrative/model";
import { nearbySystems } from "../../src/domain/data";

const positions = new Map(
  (nearbySystems?.systems ?? []).map((system) => [
    system.id,
    {
      x: system.position_pc.xg,
      y: system.position_pc.yg,
      z: system.position_pc.zg,
    },
  ]),
);

type Listener = (event: { data: unknown }) => void;

/** Fake module Worker: records requests; the test delivers results in any order. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  readonly requests: { id: number; readThrough: string | null }[] = [];
  private readonly listeners: Listener[] = [];
  constructor() {
    FakeWorker.instances.push(this);
  }
  addEventListener(type: string, listener: Listener) {
    if (type === "message") this.listeners.push(listener);
  }
  postMessage(data: { id: number; readThrough: string | null }) {
    this.requests.push(data);
  }
  deliver(readThrough: string) {
    const request = this.requests.find(
      (item) =>
        item.readThrough === readThrough && !this.delivered.has(item.id),
    );
    if (!request) throw new Error("no pending request for " + readThrough);
    this.delivered.add(request.id);
    const result: AnimationPointsResult = buildAnimationChain(
      narrativeCorpus!,
      readThrough,
      { positions },
    );
    for (const listener of this.listeners)
      listener({ data: { id: request.id, result } });
  }
  private readonly delivered = new Set<number>();
}

const pointsFor = (readThrough: string) =>
  deriveDatePoints(
    meaningfulNarrativeDateOptions(narrativeCorpus!, readThrough),
  );

describe("stale Worker chain results", () => {
  const originalWorker = (globalThis as { Worker?: unknown }).Worker;
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = originalWorker;
    vi.useRealTimers();
  });

  it("does not start the old Read through chain when its result arrives after a reset and a new Play", async () => {
    vi.useFakeTimers();
    FakeWorker.instances = [];
    (globalThis as { Worker?: unknown }).Worker = FakeWorker;
    const matchMedia = window.matchMedia;
    // Coarse pointer: no idle build, so Play is the first demand.
    window.matchMedia = ((query: string) => ({
      matches: query.includes("coarse"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    try {
      let readThrough = "4.67";
      const { result, rerender } = renderHook(() =>
        usePlaybackController({
          enabled: true,
          corpus: narrativeCorpus!,
          positions,
          readThrough,
          datePoints: pointsFor(readThrough),
          asOfDatePoint: pointsFor(readThrough)[0]!.key,
          mode: "date",
        }),
      );
      // 1. Play at 4.67 is queued in the Worker.
      act(() => result.current.playPause());
      act(() => {
        vi.advanceTimersToNextTimer();
      });
      const worker = FakeWorker.instances[0]!;
      expect(worker.requests.map((r) => r.readThrough)).toEqual(["4.67"]);

      // 2. Read through drops to 2.20; the reset runs.
      readThrough = "2.20";
      rerender();
      await act(async () => {
        vi.runOnlyPendingTimers();
      });
      expect(result.current.preparing).toBe(false);

      // 3. Play again at 2.20.
      act(() => result.current.playPause());
      act(() => {
        vi.advanceTimersToNextTimer();
      });
      expect(worker.requests.map((r) => r.readThrough)).toEqual([
        "4.67",
        "2.20",
      ]);

      // 4. The stale 4.67 result arrives first.
      await act(async () => {
        worker.deliver("4.67");
      });
      expect(result.current.snapshot?.status ?? "idle").toBe("idle");
      expect(result.current.preparing).toBe(true);

      // The 2.20 result then starts the 2.20 chain.
      await act(async () => {
        worker.deliver("2.20");
      });
      expect(result.current.snapshot?.status).toBe("playing");
      const expected = buildAnimationChain(narrativeCorpus!, "2.20", {
        positions,
      }).document.points.length;
      expect(result.current.chain?.points.length).toBe(expected);
    } finally {
      window.matchMedia = matchMedia;
    }
  });
});
