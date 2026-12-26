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
