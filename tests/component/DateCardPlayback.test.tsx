import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DatePointCard,
  type DateCardPlaybackActions,
} from "../../src/components/DatePointCard";
import { deriveDatePoints } from "../../src/narrative/date-points";

const points = deriveDatePoints([
  { date: "2016", source_chapters: ["1.1"] },
  { date: "2133-06-24", source_chapters: ["1.2"] },
  { date: "2144-08", source_chapters: ["2.1"] },
]);

afterEach(cleanup);

function actions(
  overrides: Partial<DateCardPlaybackActions> = {},
): DateCardPlaybackActions {
  return {
    range: { inDatePoint: null, outDatePoint: null },
    preparing: false,
    status: "idle",
    readThroughDatePoint: "2144-08",
    datePoints: points,
    playFromHere: vi.fn(),
    playToHere: vi.fn(),
    ...overrides,
  };
}

function renderCard(playback: DateCardPlaybackActions | undefined, index = 1) {
  render(
    <DatePointCard
      data={{
        point: points[index]!,
        previous: points[index - 1] ?? null,
        next: points[index + 1] ?? null,
        chapters: [],
        events: [],
        changes: [],
      }}
      headingId="card-heading"
      onSelect={vi.fn()}
      onChapterSelect={vi.fn()}
      onStep={vi.fn()}
      playback={playback}
    />,
  );
}

describe("date-card playback actions (ADR-0045 task 6)", () => {
  it("shows no actions without playback", () => {
    renderCard(undefined);
    expect(screen.queryByTestId("date-card-playback")).toBeNull();
  });

  it("offers Play from here and Play to here for this date point", () => {
    const playback = actions();
    renderCard(playback);
    fireEvent.click(screen.getByRole("button", { name: "Play from here" }));
    expect(playback.playFromHere).toHaveBeenCalledWith("2133-06");
    fireEvent.click(screen.getByRole("button", { name: "Play to here" }));
    expect(playback.playToHere).toHaveBeenCalledWith("2133-06");
  });

  it("disables Play from here at Read through, but not Play to here", () => {
    const playback = actions();
    renderCard(playback, 2);
    const from = screen.getByRole("button", { name: "Play from here" });
    expect((from as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(from);
    expect(playback.playFromHere).not.toHaveBeenCalled();
    expect(
      (
        screen.getByRole("button", {
          name: "Play to here",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("marks the card's range ends and shows the range", () => {
    renderCard(
      actions({
        range: { inDatePoint: "2133-06", outDatePoint: "2144-08" },
        status: "playing",
      }),
    );
    expect(screen.getByText("IN")).toBeTruthy();
    expect(screen.queryByText("OUT")).toBeNull();
    expect(screen.getByTestId("date-card-playback-status").textContent).toBe(
      "Playing June 2133 → August 2144",
    );
  });

  it("shows Preparing playback while the chain is built", () => {
    renderCard(actions({ preparing: true }));
    expect(screen.getByTestId("date-card-playback-status").textContent).toBe(
      "Preparing playback…",
    );
  });

  it("reads Finished after playback ends", () => {
    renderCard(
      actions({
        range: { inDatePoint: "2133-06", outDatePoint: "2144-08" },
        status: "ended",
      }),
    );
    expect(screen.getByTestId("date-card-playback-status").textContent).toBe(
      "Finished · June 2133 → August 2144",
    );
  });

  it("reads Paused while playback is paused", () => {
    renderCard(
      actions({
        range: { inDatePoint: "2133-06", outDatePoint: "2144-08" },
        status: "paused",
      }),
    );
    expect(screen.getByTestId("date-card-playback-status").textContent).toBe(
      "Paused · June 2133 → August 2144",
    );
  });
});
