import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PhonePlaybackChip,
  PhonePlaybackControls,
} from "../../src/components/PhonePlaybackControls";
import { phonePlaybackModel } from "../../src/playback/phone-playback-model";
import { deriveDatePoints } from "../../src/narrative/date-points";
import type { PlaybackController } from "../../src/playback/usePlaybackController";

afterEach(() => cleanup());

const points = deriveDatePoints([
  { date: "2016", source_chapters: ["1.1"] },
  { date: "2205-04", source_chapters: ["2.59"] },
  { date: "2334-05", source_chapters: ["4.1"] },
]);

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
    readout: { primary: "", secondary: null },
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

function snapshot(
  status: "playing" | "paused" | "ended",
  position: number,
  datePoint: string,
) {
  return {
    status,
    speed: 1 as const,
    position,
    index: Math.floor(position),
    startIndex: 0,
    endIndex: 4,
    datePoint,
    nextDatePoint: null,
    transitionFraction: 0,
    asOfDatePoint: null,
  };
}

function renderPhone(
  playback: PlaybackController,
  asOfDatePoint: string | null = "2205-04",
) {
  return render(
    <PhonePlaybackControls
      playback={playback}
      datePoints={points}
      asOfDatePoint={asOfDatePoint}
      chipInSheet={false}
      hidden={false}
    />,
  );
}

describe("phone playback controls", () => {
  it("shows Play and a hint from As of to Read through while idle", () => {
    renderPhone(controller());
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(
      screen.getByText("Play from April 2205 to Read through"),
    ).toBeTruthy();
    expect(screen.queryByTestId("phone-playback-strip")).toBeNull();
    // The idle chip is not a toggle.
    expect(screen.queryByRole("button", { name: /playback/ })).toBeNull();
  });

  it("hints a replay from the start when As of is at Read through", () => {
    renderPhone(controller(), "2334-05");
    expect(
      screen.getByText("Replay from the start to Read through"),
    ).toBeTruthy();
  });

  it("shows Preparing playback on first Play while the chain is built", () => {
    renderPhone(controller({ preparing: true }));
    const chip = screen.getByTestId("phone-playback-chip");
    expect(chip.textContent).toBe("Preparing playback…");
    expect(chip.tagName).toBe("P");
  });

  it("turns the chip into a Pause toggle while playing, with the progress strip", () => {
    const playback = controller({
      snapshot: snapshot("playing", 1, "2205-04"),
    });
    renderPhone(playback);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    const chip = screen.getByRole("button", {
      name: "Pause playback, playing April 2205",
    });
    expect(chip.textContent).toContain("Playing · April 2205");
    expect(chip.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(chip);
    expect(playback.playPause).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("phone-playback-progress").dataset.progress).toBe(
      "0.2500",
    );
  });

  it("turns the chip into a Resume toggle while paused, and the pill plays", () => {
    const playback = controller({
      snapshot: snapshot("paused", 2, "2205-04"),
    });
    renderPhone(playback);
    const chip = screen.getByRole("button", {
      name: "Resume playback, paused at April 2205",
    });
    expect(chip.textContent).toContain("Paused · April 2205");
    fireEvent.click(chip);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(playback.playPause).toHaveBeenCalledTimes(2);
  });

  it("offers Replay after the end, and the chip is no longer a toggle", () => {
    renderPhone(controller({ snapshot: snapshot("ended", 4, "2334-05") }));
    expect(screen.getByRole("button", { name: "Replay" })).toBeTruthy();
    const chip = screen.getByTestId("phone-playback-chip");
    expect(chip.tagName).toBe("P");
    expect(chip.textContent).toBe("▶Finished · May 2334");
    expect(chip.querySelector(".phone-playback-icon")?.textContent).toBe("▶");
    expect(screen.getByTestId("phone-playback-progress").dataset.progress).toBe(
      "1.0000",
    );
  });

  it("leaves the map chip out while the toggle is shown in the full sheet", () => {
    const playback = controller({
      snapshot: snapshot("playing", 1, "2205-04"),
    });
    render(
      <PhonePlaybackControls
        playback={playback}
        datePoints={points}
        asOfDatePoint="2205-04"
        chipInSheet
        hidden={false}
      />,
    );
    expect(screen.queryByTestId("phone-playback-chip")).toBeNull();
    const model = phonePlaybackModel({
      playback,
      datePoints: points,
      asOfDatePoint: "2205-04",
    });
    render(
      <PhonePlaybackChip
        model={model}
        onToggle={playback.playPause}
        placement="sheet"
      />,
    );
    expect(
      screen
        .getByRole("button", { name: "Pause playback, playing April 2205" })
        .getAttribute("data-placement"),
    ).toBe("sheet");
  });
});
