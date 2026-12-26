import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlaybackTransport } from "../../src/components/PlaybackTransport";
import { DatePointTrack } from "../../src/components/DatePointTrack";
import { deriveDatePoints } from "../../src/narrative/date-points";
import type { PlaybackController } from "../../src/playback/usePlaybackController";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function controller(
  overrides: Partial<PlaybackController> = {},
): PlaybackController {
  return {
    enabled: true,
    preparing: false,
    rangeMode: false,
    range: { inDatePoint: null, outDatePoint: null },
    hasRange: false,
    chain: null,
    geometry: null,
    engineRef: { current: null },
    subscribeFrame: () => () => undefined,
    snapshot: null,
    readout: {
      primary: "Drag across the dates to set a range",
      secondary: null,
    },
    toggleRangeMode: vi.fn(),
    setRange: vi.fn(),
    moveHandle: vi.fn(),
    clearRange: vi.fn(),
    setSpeed: vi.fn(),
    playPause: vi.fn(),
    pause: vi.fn(),
    stop: vi.fn(),
    acknowledgeAsOf: vi.fn(),
    stepBack: vi.fn(),
    stepForward: vi.fn(),
    readThroughDatePoint: null,
    playFromHere: vi.fn(),
    playToHere: vi.fn(),
    ...overrides,
  };
}

const points = deriveDatePoints([
  { date: "2016", source_chapters: ["1.1"] },
  { date: "2205-04", source_chapters: ["2.59"] },
  { date: "2334-05", source_chapters: ["4.1"] },
]);

describe("PlaybackTransport", () => {
  it("shows Play, Range, speeds and the idle hint, with no chapter-order switch or steps", () => {
    render(<PlaybackTransport playback={controller()} />);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Range" })).toBeTruthy();
    for (const label of ["1×", "2×", "4×"])
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    expect(
      screen.getByText("Drag across the dates to set a range"),
    ).toBeTruthy();
    expect(screen.queryByText(/By chapter/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Step back" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear range" })).toBeNull();
  });

  it("shows Pause while playing, with step buttons", () => {
    const playback = controller({
      snapshot: {
        status: "playing",
        speed: 2,
        position: 1,
        index: 1,
        startIndex: 0,
        endIndex: 3,
        datePoint: "2205-04",
        nextDatePoint: null,
        transitionFraction: 0,
        asOfDatePoint: null,
      },
    });
    render(<PlaybackTransport playback={playback} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(playback.playPause).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Step forward" }));
    expect(playback.stepForward).toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "2×" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("offers Replay range and clear when a range is set and playback ended", () => {
    const playback = controller({
      hasRange: true,
      range: { inDatePoint: "2016", outDatePoint: "2205-04" },
      snapshot: {
        status: "ended",
        speed: 1,
        position: 2,
        index: 2,
        startIndex: 0,
        endIndex: 2,
        datePoint: "2205-04",
        nextDatePoint: null,
        transitionFraction: 0,
        asOfDatePoint: null,
      },
    });
    render(<PlaybackTransport playback={playback} />);
    expect(screen.getByRole("button", { name: "Replay range" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear range" }));
    expect(playback.clearRange).toHaveBeenCalled();
  });

  it("shows the preparing state", () => {
    render(
      <PlaybackTransport
        playback={controller({
          preparing: true,
          readout: { primary: "Preparing playback…", secondary: null },
        })}
      />,
    );
    expect(screen.getByText("Preparing playback…")).toBeTruthy();
    expect(screen.getByTestId("playback-transport").dataset.status).toBe(
      "preparing",
    );
  });

  it("changes speed from the segmented control", () => {
    const playback = controller();
    render(<PlaybackTransport playback={playback} />);
    fireEvent.click(screen.getByRole("button", { name: "4×" }));
    expect(playback.setSpeed).toHaveBeenCalledWith(4);
  });
});

it("announces the primary status politely, but not the secondary counts", () => {
  render(
    <PlaybackTransport
      playback={controller({
        preparing: true,
        readout: { primary: "Preparing playback…", secondary: "1 of 4" },
      })}
    />,
  );
  const primary = screen.getByText("Preparing playback…");
  expect(primary.getAttribute("aria-live")).toBe("polite");
  expect(screen.getByText("1 of 4").getAttribute("aria-live")).toBe("off");
});

describe("DatePointTrack range handles", () => {
  it("draws IN/OUT handles as sliders and moves them with the keyboard", () => {
    const playback = controller({
      hasRange: true,
      range: { inDatePoint: "2016", outDatePoint: "2334-05" },
    });
    render(
      <DatePointTrack
        points={points}
        selectedKey={null}
        eventCounts={new Map()}
        onOpen={() => undefined}
        playback={playback}
      />,
    );
    const inHandle = screen.getByRole("slider", { name: "Range start (IN)" });
    const outHandle = screen.getByRole("slider", { name: "Range end (OUT)" });
    expect(inHandle.getAttribute("aria-valuetext")).toBe(points[0]!.label);
    expect(outHandle.getAttribute("aria-valuenow")).toBe("3");
    fireEvent.keyDown(inHandle, { key: "ArrowRight" });
    expect(playback.moveHandle).toHaveBeenCalledWith("in", "2205-04");
    fireEvent.keyDown(outHandle, { key: "ArrowLeft" });
    expect(playback.moveHandle).toHaveBeenCalledWith("out", "2205-04");
    fireEvent.keyDown(outHandle, { key: "Home" });
    expect(playback.moveHandle).toHaveBeenCalledWith("out", "2016");
    fireEvent.keyDown(inHandle, { key: "End" });
    expect(playback.moveHandle).toHaveBeenCalledWith("in", "2334-05");
  });

  it("keeps the range overlay outside the date-point list", () => {
    const { container } = render(
      <DatePointTrack
        points={points}
        selectedKey={null}
        eventCounts={new Map()}
        onOpen={() => undefined}
        playback={controller({
          hasRange: true,
          range: { inDatePoint: "2016", outDatePoint: "2334-05" },
        })}
      />,
    );
    const layer = screen.getByTestId("playback-range-layer");
    expect(layer.closest("ol")).toBeNull();
    expect(container.querySelectorAll("ol > li")).toHaveLength(points.length);
    expect(container.querySelector(".playback-range-host")).toBeNull();
  });

  it("marks the overlay with range-mode only while Range is on", () => {
    const { rerender } = render(
      <DatePointTrack
        points={points}
        selectedKey={null}
        eventCounts={new Map()}
        onOpen={() => undefined}
        playback={controller({
          hasRange: true,
          rangeMode: false,
          range: { inDatePoint: "2016", outDatePoint: "2334-05" },
        })}
      />,
    );
    expect(
      screen
        .getByTestId("playback-range-layer")
        .classList.contains("range-mode"),
    ).toBe(false);
    rerender(
      <DatePointTrack
        points={points}
        selectedKey={null}
        eventCounts={new Map()}
        onOpen={() => undefined}
        playback={controller({
          hasRange: true,
          rangeMode: true,
          range: { inDatePoint: "2016", outDatePoint: "2334-05" },
        })}
      />,
    );
    expect(
      screen
        .getByTestId("playback-range-layer")
        .classList.contains("range-mode"),
    ).toBe(true);
  });

  it("draws no handles without a range, and no overlay without playback", () => {
    const { rerender } = render(
      <DatePointTrack
        points={points}
        selectedKey={null}
        eventCounts={new Map()}
        onOpen={() => undefined}
        playback={controller()}
      />,
    );
    expect(screen.queryByRole("slider")).toBeNull();
    rerender(
      <DatePointTrack
        points={points}
        selectedKey={null}
        eventCounts={new Map()}
        onOpen={() => undefined}
      />,
    );
    expect(screen.queryByTestId("playback-range-layer")).toBeNull();
  });
});
