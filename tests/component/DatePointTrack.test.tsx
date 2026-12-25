import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DatePointTrack } from "../../src/components/DatePointTrack";
import { deriveDatePoints } from "../../src/narrative/date-points";

afterEach(cleanup);

const points = deriveDatePoints([
  { date: "2016", source_chapters: ["1.1"] },
  { date: "2205-04", source_chapters: ["2.59"] },
]);

describe("DatePointTrack", () => {
  it("keeps scroll-snap suspended on button pointerdown/touchstart so clicks are not dropped, and resumes it on scroll gestures", () => {
    const onOpen = vi.fn();
    render(
      <DatePointTrack
        points={points}
        selectedKey="2205-04"
        eventCounts={new Map()}
        onOpen={onOpen}
      />,
    );

    const viewport = screen.getByRole("group", { name: "Story date points" });
    const button = screen.getByRole("button", { name: "April 2205" });

    // Simulate settle() having suspended mandatory snap to avoid clipping a label.
    viewport.style.scrollSnapType = "none";

    // Pressing or tapping a date point button must not re-enable snap before
    // pointerup/click, or Firefox snaps the track out from under the pointer.
    fireEvent.pointerDown(button);
    expect(viewport.style.scrollSnapType).toBe("none");
    fireEvent.touchStart(button);
    expect(viewport.style.scrollSnapType).toBe("none");
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledWith(
      expect.objectContaining({ key: "2205-04" }),
    );

    // Genuine scrolling gestures resume snapping.
    fireEvent.wheel(viewport);
    expect(viewport.style.scrollSnapType).toBe("");

    viewport.style.scrollSnapType = "none";
    fireEvent.touchMove(viewport);
    expect(viewport.style.scrollSnapType).toBe("");

    viewport.style.scrollSnapType = "none";
    fireEvent.pointerDown(viewport);
    expect(viewport.style.scrollSnapType).toBe("");
  });
});
