import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TimelineDock } from "../../src/components/TimelineDock";
import { deriveDatePoints } from "../../src/narrative/date-points";
import { defaultBrowserGroupState } from "../../src/narrative/browser";
import { chapterTimelineLabel } from "../../src/narrative/progress";
import type {
  NarrativeChapterSummary,
  ReaderProgress,
} from "../../src/narrative/progress";

const chapters: NarrativeChapterSummary[] = [
  {
    chapter: "1.1",
    title: "Visible chapter",
    date: "2000",
    bookTitle: "Fixture",
  },
  {
    chapter: "1.2",
    title: "Future chapter",
    date: "2010",
    bookTitle: "Fixture",
  },
  {
    chapter: "1.3",
    title: "Much later chapter",
    date: "2110",
    bookTitle: "Fixture",
  },
];
const progress: ReaderProgress = {
  furthestChapterRead: "1.1",
  viewChapter: "1.1",
  displayDate: "2000",
  mode: "chapter",
  timelineZoom: 1,
  timelinePan: 0,
  browserGroups: defaultBrowserGroupState(),
  characterInspectorSections: {
    overview: true,
    lineage: false,
    travelHistory: false,
  },
};
const noDateSources = new Map<string, readonly string[]>();

describe("timeline dock", () => {
  afterEach(cleanup);

  it("keeps locked chapter metadata out of accessible UI", () => {
    render(
      <TimelineDock
        chapters={chapters}
        progress={progress}
        meaningfulDates={["2000"]}
        meaningfulDateSources={noDateSources}
        pendingReadThrough={null}
        onReadThroughChoice={vi.fn()}
        onConfirmReadThrough={vi.fn()}
        onCancelReadThrough={vi.fn()}
        onReturnToZeroState={vi.fn()}
        onKnowledgeChapter={vi.fn()}
        onDate={vi.fn()}
        onChapterMode={vi.fn()}
        onZoom={vi.fn()}
        onPan={vi.fn()}
      />,
    );
    expect(screen.getByText("1 — Visible chapter")).toBeInTheDocument();
    expect(screen.queryByText("Future chapter")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Book 1, Chapter 2, locked" }),
    ).toBeDisabled();
  });

  it("formats concise chapter labels without duplicated numeric prefixes", () => {
    expect(chapterTimelineLabel({ chapter: "1.3", title: " 3 " })).toBe("3");
    for (const separator of ["-", "–", "—", ":"]) {
      expect(
        chapterTimelineLabel({
          chapter: "1.3",
          title: ` 3 ${separator} Descriptive fixture `,
        }),
      ).toBe("3 — Descriptive fixture");
    }
    expect(
      chapterTimelineLabel({
        chapter: "1.3",
        title: "Unprefixed fixture",
      }),
    ).toBe("3 — Unprefixed fixture");
  });

  it("removes story years and chronology notes from unlocked chapter entries", () => {
    render(
      <TimelineDock
        chapters={chapters}
        progress={{ ...progress, furthestChapterRead: "1.3" }}
        meaningfulDates={["2000"]}
        meaningfulDateSources={noDateSources}
        pendingReadThrough={null}
        onReadThroughChoice={vi.fn()}
        onConfirmReadThrough={vi.fn()}
        onCancelReadThrough={vi.fn()}
        onReturnToZeroState={vi.fn()}
        onKnowledgeChapter={vi.fn()}
        onDate={vi.fn()}
        onChapterMode={vi.fn()}
        onZoom={vi.fn()}
        onPan={vi.fn()}
      />,
    );
    const timeline = screen.getByRole("list", {
      name: "Reading-order chapter timeline",
    });
    expect(within(timeline).queryByText("2000")).not.toBeInTheDocument();
    expect(within(timeline).queryByText("2010")).not.toBeInTheDocument();
    expect(
      within(timeline).queryByText(/story time|story year/i),
    ).not.toBeInTheDocument();
  });

  it("uses the read-through selector itself as the confirmation gate", async () => {
    const user = userEvent.setup();
    const choice = vi.fn();
    render(
      <TimelineDock
        chapters={chapters}
        progress={progress}
        meaningfulDates={["2000"]}
        meaningfulDateSources={noDateSources}
        pendingReadThrough={null}
        onReadThroughChoice={choice}
        onConfirmReadThrough={vi.fn()}
        onCancelReadThrough={vi.fn()}
        onReturnToZeroState={vi.fn()}
        onKnowledgeChapter={vi.fn()}
        onDate={vi.fn()}
        onChapterMode={vi.fn()}
        onZoom={vi.fn()}
        onPan={vi.fn()}
      />,
    );
    await user.selectOptions(screen.getByLabelText("Read through"), "1.2");
    expect(choice).toHaveBeenCalledWith("1.2");
    expect(
      screen.getByRole("option", { name: "Pre-book zero state" }),
    ).toBeInTheDocument();
  });

  it("shows the pre-book option when no spoiler ceiling is confirmed", () => {
    render(
      <TimelineDock
        chapters={chapters}
        progress={{
          ...progress,
          furthestChapterRead: null,
          viewChapter: null,
          displayDate: null,
        }}
        meaningfulDates={[]}
        meaningfulDateSources={noDateSources}
        pendingReadThrough={null}
        onReadThroughChoice={vi.fn()}
        onConfirmReadThrough={vi.fn()}
        onCancelReadThrough={vi.fn()}
        onReturnToZeroState={vi.fn()}
        onKnowledgeChapter={vi.fn()}
        onDate={vi.fn()}
        onChapterMode={vi.fn()}
        onZoom={vi.fn()}
        onPan={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Read through")).toHaveValue("");
  });

  it("returns to zero state directly from the chapter timeline", async () => {
    const user = userEvent.setup();
    const chooseReadThrough = vi.fn();
    const returnToZeroState = vi.fn();
    render(
      <TimelineDock
        chapters={chapters}
        progress={progress}
        meaningfulDates={["2000"]}
        meaningfulDateSources={noDateSources}
        pendingReadThrough={null}
        onReadThroughChoice={chooseReadThrough}
        onConfirmReadThrough={vi.fn()}
        onCancelReadThrough={vi.fn()}
        onReturnToZeroState={returnToZeroState}
        onKnowledgeChapter={vi.fn()}
        onDate={vi.fn()}
        onChapterMode={vi.fn()}
        onZoom={vi.fn()}
        onPan={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Zero state" }));
    expect(returnToZeroState).toHaveBeenCalledOnce();
    expect(chooseReadThrough).not.toHaveBeenCalled();
  });

  it("shows Date mode as evenly spaced date points, days grouped into months (ADR-0044)", async () => {
    const user = userEvent.setup();
    const openDatePoint = vi.fn();
    const { container } = render(
      <TimelineDock
        chapters={chapters}
        progress={{ ...progress, mode: "date", displayDate: "2133-06-24" }}
        meaningfulDates={["2000", "2133-06-24", "2133-06-25", "2133-07"]}
        meaningfulDateSources={noDateSources}
        datePoints={deriveDatePoints([
          { date: "2000", source_chapters: ["1.1"] },
          { date: "2133-06-24", source_chapters: ["1.2"] },
          { date: "2133-06-25", source_chapters: ["1.3"] },
          { date: "2133-07", source_chapters: ["1.4"] },
        ])}
        datePointEventCounts={new Map([["2133-07", 2]])}
        onOpenDatePoint={openDatePoint}
        pendingReadThrough={null}
        onReadThroughChoice={vi.fn()}
        onConfirmReadThrough={vi.fn()}
        onCancelReadThrough={vi.fn()}
        onReturnToZeroState={vi.fn()}
        onKnowledgeChapter={vi.fn()}
        onDate={vi.fn()}
        onChapterMode={vi.fn()}
        onZoom={vi.fn()}
        onPan={vi.fn()}
      />,
    );
    expect(container.querySelector(".date-axis-line")).toBeNull();
    const track = screen.getByRole("group", { name: "Story date points" });
    const points = within(track).getAllByRole("button");
    expect(points.map((point) => point.dataset.datePoint)).toEqual([
      "2000",
      "2133-06",
      "2133-07",
    ]);
    expect(points[0]).toHaveClass("year-only");
    expect(points[1]).toHaveAttribute("aria-current", "true");
    expect(points[2]).toHaveAccessibleName("July 2133, 2 events");
    expect(within(track).getByText("2 events")).toBeInTheDocument();
    expect(container.querySelectorAll(".date-point-year-marker")).toHaveLength(
      1,
    );
    // No locked or future placeholders.
    expect(within(track).queryByText(/locked/i)).toBeNull();

    await user.click(points[2]!);
    expect(openDatePoint).toHaveBeenCalledOnce();
    expect(openDatePoint.mock.calls[0]?.[0]).toMatchObject({
      key: "2133-07",
      ceilingDate: "2133-07",
    });
  });
});
