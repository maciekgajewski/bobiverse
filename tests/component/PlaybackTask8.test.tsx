import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DetailSheet } from "../../src/components/DetailSheet";
import { AsOfPill } from "../../src/components/AsOfPicker";
import { usePlaybackController } from "../../src/playback/usePlaybackController";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { deriveDatePoints } from "../../src/narrative/date-points";
import { meaningfulNarrativeDateOptions } from "../../src/narrative/model";
import { nearbySystems } from "../../src/domain/data";
import {
  emptyReaderProgress,
  type ReaderProgress,
} from "../../src/narrative/progress";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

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

describe("playback controller task 8 controls (ADR-0045 §8)", () => {
  it("keeps playing on an acknowledged As-of change and stops on a manual one", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(
      () => undefined,
    );
    const datePoints = deriveDatePoints(
      meaningfulNarrativeDateOptions(narrativeCorpus!, "2.20"),
    );
    let asOf = datePoints[0]!.key;
    const { result, rerender } = renderHook(
      ({ asOfDatePoint }: { asOfDatePoint: string }) =>
        usePlaybackController({
          enabled: true,
          corpus: narrativeCorpus!,
          positions,
          readThrough: "2.20",
          datePoints,
          asOfDatePoint,
          mode: "date",
        }),
      { initialProps: { asOfDatePoint: asOf } },
    );

    act(() => {
      result.current.playFromHere(datePoints[0]!.key);
      vi.runAllTimers();
    });
    expect(result.current.snapshot?.status).toBe("playing");

    // Acknowledged As-of change (made by playback itself) does not stop playback.
    asOf = datePoints[1]!.key;
    act(() => {
      result.current.acknowledgeAsOf(asOf);
    });
    rerender({ asOfDatePoint: asOf });
    act(() => {
      vi.runAllTimers();
    });
    expect(result.current.snapshot?.status).toBe("playing");

    // Unacknowledged (manual) As-of change stops playback to idle.
    asOf = datePoints[2]!.key;
    rerender({ asOfDatePoint: asOf });
    act(() => {
      vi.runAllTimers();
    });
    expect(result.current.snapshot?.status).toBe("idle");
  });

  it("pauses only while playing and stops from playing or paused", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(
      () => undefined,
    );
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

    // pause() and stop() are safe no-ops while idle.
    act(() => {
      result.current.pause();
      result.current.stop();
    });
    expect(result.current.snapshot).toBeNull();

    act(() => {
      result.current.playFromHere(datePoints[0]!.key);
      vi.runAllTimers();
    });
    expect(result.current.snapshot?.status).toBe("playing");

    act(() => {
      result.current.pause();
    });
    expect(result.current.snapshot?.status).toBe("paused");

    // Calling pause() again while paused keeps it paused.
    act(() => {
      result.current.pause();
    });
    expect(result.current.snapshot?.status).toBe("paused");

    // stop() returns to idle.
    act(() => {
      result.current.stop();
    });
    expect(result.current.snapshot?.status).toBe("idle");
  });
});

describe("DetailSheet pause-on-card-click capture (ADR-0045 §8)", () => {
  it("fires onClickCapture for card body clicks, not header or grabber taps", () => {
    const onPause = vi.fn();
    const onSnap = vi.fn();
    const ref = createRef<HTMLDivElement>();
    render(
      <DetailSheet
        sheetRef={ref}
        label="Selected object"
        snap="peek"
        following
        onClickCapture={onPause}
        onSnapChange={onSnap}
        header={
          <button type="button" data-testid="sheet-header-btn">
            Header toggle
          </button>
        }
      >
        <button type="button">Card link</button>
      </DetailSheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "Selected object" });
    expect(dialog.getAttribute("data-following")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Expand details" }));
    fireEvent.click(screen.getByTestId("sheet-header-btn"));
    expect(onPause).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Card link" }));
    expect(onPause).toHaveBeenCalledTimes(1);
  });
});

describe("AsOfPill following-playback marking (ADR-0045 §8)", () => {
  const progress: ReaderProgress = {
    ...emptyReaderProgress(),
    furthestChapterRead: "2.20",
    mode: "date",
    viewChapter: null,
    displayDate: "2150-01",
  };

  it("adds playback-following class only when following is true", () => {
    const ref = createRef<HTMLButtonElement>();
    const { rerender } = render(
      <AsOfPill
        progress={progress}
        open={false}
        hidden={false}
        pillRef={ref}
        onOpen={() => undefined}
        following={false}
      />,
    );
    expect(
      screen.getByTestId("as-of-pill").classList.contains("playback-following"),
    ).toBe(false);

    rerender(
      <AsOfPill
        progress={progress}
        open={false}
        hidden={false}
        pillRef={ref}
        onOpen={() => undefined}
        following
      />,
    );
    expect(
      screen.getByTestId("as-of-pill").classList.contains("playback-following"),
    ).toBe(true);
  });
});

describe("ended snapshot As of is OUT (ADR-0045 §8)", () => {
  it("reports OUT on the snapshot when the last animation point is linked earlier", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(
      () => undefined,
    );
    const datePoints = deriveDatePoints(
      meaningfulNarrativeDateOptions(narrativeCorpus!, "2.20"),
    );
    const july = datePoints.find((point) => point.key === "2133-07");
    const august = datePoints.find((point) => point.key === "2144-08");
    expect(july).toBeTruthy();
    expect(august).toBeTruthy();
    const { result } = renderHook(() =>
      usePlaybackController({
        enabled: true,
        corpus: narrativeCorpus!,
        positions,
        readThrough: "2.20",
        datePoints,
        asOfDatePoint: july!.key,
        mode: "date",
      }),
    );
    act(() => {
      result.current.playFromHere(july!.key);
      vi.runAllTimers();
    });
    act(() => {
      result.current.pause();
    });
    act(() => {
      result.current.playToHere(august!.key);
      vi.runAllTimers();
    });
    for (
      let i = 0;
      i < 40 && result.current.snapshot?.status !== "ended";
      i += 1
    ) {
      act(() => {
        result.current.stepForward();
      });
    }
    expect(result.current.snapshot?.status).toBe("ended");
    expect(result.current.range.outDatePoint).toBe("2144-08");
    expect(result.current.snapshot?.datePoint).toBe("2133-08");
    expect(result.current.snapshot?.asOfDatePoint).toBe("2144-08");
  });
});
