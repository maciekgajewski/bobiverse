import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DatePointCard,
  type DatePointCardData,
} from "../../src/components/DatePointCard";
import { deriveDatePoints } from "../../src/narrative/date-points";

// Fixture points only (ADR-0044); no narrative text.
const points = deriveDatePoints([
  { date: "2016", source_chapters: ["1.1"] },
  { date: "2133-06-24", source_chapters: ["1.2"] },
  { date: "2144-08", source_chapters: ["2.1"] },
]);

function renderCard(data: Partial<DatePointCardData> = {}) {
  const handlers = {
    onSelect: vi.fn(),
    onChapterSelect: vi.fn(),
    onStep: vi.fn(),
  };
  render(
    <DatePointCard
      data={{
        point: points[1]!,
        previous: points[0]!,
        next: points[2]!,
        chapters: ["1.2", "1.3"],
        events: [],
        changes: [],
        ...data,
      }}
      headingId="card-heading"
      {...handlers}
    />,
  );
  return handlers;
}

describe("DatePointCard (ADR-0044)", () => {
  afterEach(cleanup);

  it("shows a quiet date with its chapters and empty events and changes", () => {
    renderCard();
    expect(screen.getByText("Date point")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "June 2133" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Chapter 1.2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No events recorded at this date."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No changes recorded at this date."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Last known date point up to Read through"),
    ).not.toBeInTheDocument();
  });

  it("links events and changed entities, and marks undated events", async () => {
    const user = userEvent.setup();
    const handlers = renderCard({
      events: [
        { id: "event:a", name: "Event A", datedByChapter: false },
        { id: "event:b", name: "Event B", datedByChapter: true },
      ],
      changes: [
        {
          entityId: "character:a",
          name: "Character A",
          summaries: ["Position changed"],
          sourceChapter: "1.3",
          linkable: true,
        },
        {
          entityId: "location:b",
          name: "Place B",
          summaries: ["Description updated"],
          sourceChapter: "1.3",
          linkable: false,
        },
      ],
    });
    await user.click(screen.getByRole("button", { name: "Event A" }));
    expect(handlers.onSelect).toHaveBeenCalledWith({
      kind: "narrative",
      id: "event:a",
    });
    expect(screen.getByText("(chapter date)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Character A" }));
    expect(handlers.onSelect).toHaveBeenLastCalledWith({
      kind: "narrative",
      id: "character:a",
    });
    expect(screen.getByText(/Position changed/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Character A" }).closest("li"),
    ).toHaveTextContent("Character A · Position changed");
    expect(
      screen.queryByRole("button", { name: "Place B" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Place B")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Chapter 1.3" }));
    expect(handlers.onChapterSelect).toHaveBeenCalledWith("1.3");
  });

  it("steps to the previous and next date points and stops at the ends", async () => {
    const user = userEvent.setup();
    const handlers = renderCard();
    await user.click(
      screen.getByRole("button", { name: "Previous date point, 2016" }),
    );
    expect(handlers.onStep).toHaveBeenCalledWith(points[0]);
    await user.click(
      screen.getByRole("button", { name: "Next date point, August 2144" }),
    );
    expect(handlers.onStep).toHaveBeenLastCalledWith(points[2]);

    cleanup();
    renderCard({ point: points[0]!, previous: null, next: points[1]! });
    const firstPrevious = screen.getByRole("button", {
      name: /Previous date point, unavailable/,
    });
    expect(firstPrevious).toBeDisabled();
    expect(firstPrevious).toHaveTextContent("‹");
    expect(firstPrevious.querySelector(".date-point-step-label")).toBeNull();
    const firstNext = screen.getByRole("button", {
      name: "Next date point, June 2133",
    });
    expect(firstNext).toBeEnabled();
    expect(firstNext).toHaveTextContent("June 2133");
    expect(firstNext).toHaveTextContent("›");

    cleanup();
    renderCard({ point: points[2]!, previous: points[1]!, next: null });
    expect(
      screen.getByRole("button", { name: /Next date point, unavailable/ }),
    ).toBeDisabled();
    expect(
      screen.getByText("Last known date point up to Read through"),
    ).toBeInTheDocument();
    const card = screen.getByRole("article");
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(
      "August 2144",
    );
  });
});
