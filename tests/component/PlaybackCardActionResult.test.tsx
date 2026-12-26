import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePlaybackController } from "../../src/playback/usePlaybackController";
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

describe("date-card actions report whether playback started", () => {
  it("returns false when dropped because a build is pending, true when queued", () => {
    vi.useFakeTimers();
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("coarse"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    try {
      const datePoints = deriveDatePoints(
        meaningfulNarrativeDateOptions(narrativeCorpus!, "2.20"),
      );
      const { result } = renderHook(() =>
        usePlaybackController({
          enabled: true,
          corpus: narrativeCorpus!,
          positions,
          readThrough: "2.20",
          datePoints,
          asOfDatePoint: datePoints[0]!.key,
          mode: "date",
        }),
      );
      const key = datePoints[1]!.key;
      let first = false;
      act(() => {
        first = result.current.playFromHere(key);
      });
      expect(first).toBe(true);
      let second = true;
      act(() => {
        second = result.current.playToHere(key);
      });
      expect(second).toBe(false);
      act(() => {
        vi.runAllTimers();
      });
    } finally {
      window.matchMedia = matchMedia;
      vi.useRealTimers();
    }
  });
});

describe("playback controller per-frame render budget (ADR-0045 task 7)", () => {
  it("does not re-render per frame during a transition, only on discrete changes", () => {
    vi.useFakeTimers();
    let now = 1000;
    const rafQueue: FrameRequestCallback[] = [];
    const origRaf = window.requestAnimationFrame;
    const origCancel = window.cancelAnimationFrame;
    const origNow = performance.now.bind(performance);
    window.requestAnimationFrame = (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    };
    window.cancelAnimationFrame = () => undefined;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      const datePoints = deriveDatePoints(
        meaningfulNarrativeDateOptions(narrativeCorpus!, "2.20"),
      );
      let renders = 0;
      const { result } = renderHook(() => {
        renders += 1;
        return usePlaybackController({
          enabled: true,
          corpus: narrativeCorpus!,
          positions,
          readThrough: "2.20",
          datePoints,
          asOfDatePoint: datePoints[0]!.key,
          mode: "date",
        });
      });
      // Build the chain and start playback.
      act(() => {
        result.current.playFromHere(datePoints[0]!.key);
        vi.runAllTimers();
      });
      expect(result.current.chain).not.toBeNull();
      expect(result.current.snapshot?.status).toBe("playing");
      const rendersAfterStart = renders;
      const startIndex = result.current.snapshot!.index;
      // Drive 8 frames of 50 ms each (400 ms < 1200 ms transition at 1x).
      for (let i = 0; i < 8; i += 1) {
        now += 50;
        const cb = rafQueue.shift();
        if (cb) act(() => cb(now));
      }
      expect(result.current.engineRef.current!.view().position).toBeGreaterThan(
        startIndex + 0.25,
      );
      expect(renders).toBe(rendersAfterStart);
      // Advance past the 1200 ms transition into the next animation point.
      now += 900;
      const cb = rafQueue.shift();
      if (cb) act(() => cb(now));
      expect(result.current.snapshot!.index).toBe(startIndex + 1);
      expect(renders).toBe(rendersAfterStart + 1);
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancel;
      vi.restoreAllMocks();
      vi.useRealTimers();
      void origNow;
    }
  });
});
