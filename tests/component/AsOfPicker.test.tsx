import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AsOfPicker } from "../../src/components/AsOfPicker";
import { defaultBrowserGroupState } from "../../src/narrative/browser";
import type {
  NarrativeChapterSummary,
  ReaderProgress,
} from "../../src/narrative/progress";

// Fixture chapters only (BOB-20261202-XXR0DP): Book 1 has six chapters and
// Book 2 two; "1.2" is titled. Real titles never appear here.
const chapter = (
  id: string,
  date: string,
  title = id.split(".")[1]!,
): NarrativeChapterSummary => ({
  chapter: id,
  title,
  date,
  bookTitle: `Fixture book ${id.split(".")[0]}`,
});
const chapters = [
  chapter("1.1", "2016"),
  chapter("1.2", "2133-06-24", "2 - Fixture Title"),
  chapter("1.3", "2133-08"),
  chapter("1.4", "2133-08-17"),
  chapter("1.5", "2144-09-30", "5 - Locked Fixture Title"),
  chapter("1.6", "2145"),
  chapter("2.1", "2150"),
  chapter("2.2", "2151"),
];
const progressAt = (
  overrides: Partial<ReaderProgress> = {},
): ReaderProgress => ({
  furthestChapterRead: "1.4",
  viewChapter: "1.3",
  displayDate: "2133-08",
  mode: "chapter",
  timelineZoom: 1,
  timelinePan: 0,
  browserGroups: defaultBrowserGroupState(),
  characterInspectorSections: {
    overview: true,
    lineage: false,
    travelHistory: false,
  },
  ...overrides,
});
const dates = ["2016", "2133-06-24", "2133-08", "2133-08-17"];
const sources = new Map<string, readonly string[]>([
  ["2016", ["1.1"]],
  ["2133-06-24", ["1.2"]],
  ["2133-08", ["1.3"]],
  // A later source must never be named (defence in depth).
  ["2133-08-17", ["1.4", "1.5"]],
]);

function renderPicker(progress = progressAt()) {
  const handlers = {
    onChapter: vi.fn(),
    onZeroState: vi.fn(),
    onDate: vi.fn(),
    onInspect: vi.fn(),
    onChangeReadThrough: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <AsOfPicker
      chapters={chapters}
      progress={progress}
      meaningfulDates={dates}
      meaningfulDateSources={sources}
      {...handlers}
    />,
  );
  return { handlers, dialog: screen.getByRole("dialog", { name: "As of" }) };
}

describe("AsOfPicker", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders only chapters at or before Read through, with unlocked titles", () => {
    const { dialog } = renderPicker();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(dialog)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Book 1", "Story dates"]);
    expect(
      within(dialog)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("aria-label")),
    ).toEqual([
      "Book 1, Chapter 1",
      "Book 1, Chapter 2",
      "Book 1, Chapter 3",
      "Book 1, Chapter 4",
    ]);
    expect(dialog).not.toHaveTextContent(/1\.5|1\.6|2\.1|Locked Fixture/);
    expect(
      within(dialog).getByRole("radio", { name: "Book 1, Chapter 2" }),
    ).toHaveAccessibleDescription("24 June 2133 Fixture Title");
    const active = within(dialog).getByRole("radio", {
      name: "Book 1, Chapter 3",
    });
    expect(active).toHaveAttribute("aria-checked", "true");
    expect(active).toHaveAttribute("tabindex", "0");
    expect(active).toHaveFocus();
    expect(active.querySelector(".check-icon")).not.toBeNull();
    expect(
      within(dialog)
        .getByRole("radio", { name: "Book 1, Chapter 4" })
        .querySelector(".shield-icon"),
    ).not.toBeNull();
    expect(within(dialog).getByText("Chapter 1.3 · August 2133")).toBeVisible();
  });

  it("moves focus with the arrow keys, Home and End and applies a row", async () => {
    const user = userEvent.setup();
    const { dialog, handlers } = renderPicker();
    await user.keyboard("{ArrowDown}");
    expect(
      within(dialog).getByRole("radio", { name: "Book 1, Chapter 4" }),
    ).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(
      within(dialog).getByRole("radio", { name: "Book 1, Chapter 4" }),
    ).toHaveFocus();
    await user.keyboard("{Home}");
    expect(
      within(dialog).getByRole("radio", { name: "Book 1, Chapter 1" }),
    ).toHaveFocus();
    await user.keyboard("{End}{ArrowUp}{Enter}");
    expect(handlers.onChapter).toHaveBeenCalledExactlyOnceWith("1.3");
    expect(handlers.onDate).not.toHaveBeenCalled();
  });

  it("lists Story dates by year with sources capped at Read through", async () => {
    const user = userEvent.setup();
    const { dialog, handlers } = renderPicker();
    await user.click(within(dialog).getByRole("tab", { name: "Story dates" }));
    expect(
      [...dialog.querySelectorAll(".as-of-year")].map(
        (year) => year.textContent,
      ),
    ).toEqual(["2016", "2133"]);
    expect(
      within(dialog)
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("aria-label")),
    ).toEqual([
      "2016, year only",
      "June 2133, includes days",
      "August 2133, includes days",
    ]);
    expect(
      within(dialog).getByRole("radio", { name: "August 2133, includes days" }),
    ).toHaveAccessibleDescription("Revealed in Chapters 1.3, 1.4");
    expect(dialog).not.toHaveTextContent("1.5");
    await user.click(
      within(dialog).getByRole("radio", { name: "2016, year only" }),
    );
    expect(handlers.onDate).toHaveBeenCalledExactlyOnceWith("2016");
    expect(handlers.onChapter).not.toHaveBeenCalled();
  });

  it("opens on Story dates in Date mode with the date checked", () => {
    const { dialog } = renderPicker(
      progressAt({ mode: "date", displayDate: "2133-06-24" }),
    );
    expect(
      within(dialog).getByRole("tab", { name: "Story dates" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(dialog).getByRole("radio", { name: "June 2133, includes days" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByText("Story date · June 2133")).toBeVisible();
    expect(
      within(dialog).getByRole("button", { name: "Inspect June 2133" }),
    ).toBeVisible();
  });

  it("wires the quick jumps, Inspect, Change and Close", async () => {
    const user = userEvent.setup();
    const { dialog, handlers } = renderPicker();
    await user.click(
      within(dialog).getByRole("button", { name: "Latest read, Chapter 1.4" }),
    );
    expect(handlers.onChapter).toHaveBeenCalledExactlyOnceWith("1.4");
    await user.click(
      within(dialog).getByRole("button", { name: "Pre-book zero state" }),
    );
    expect(handlers.onZeroState).toHaveBeenCalledOnce();
    await user.click(
      within(dialog).getByRole("button", { name: "Inspect Chapter 1.3" }),
    );
    expect(handlers.onInspect).toHaveBeenCalledOnce();
    await user.click(
      within(dialog).getByRole("button", { name: "Change Read through" }),
    );
    expect(handlers.onChangeReadThrough).toHaveBeenCalledOnce();
    expect(
      within(dialog).getByText("Read through · Book 1 · Ch 4"),
    ).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await user.click(screen.getByTestId("as-of-picker-backdrop"));
    await user.keyboard("{Escape}");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(handlers.onClose).toHaveBeenCalledTimes(4);
  });

  it("keeps Tab inside the sheet", async () => {
    const user = userEvent.setup();
    const { dialog } = renderPicker();
    const inspect = within(dialog).getByRole("button", {
      name: "Inspect Chapter 1.3",
    });
    const change = within(dialog).getByRole("button", {
      name: "Change Read through",
    });
    change.focus();
    await user.keyboard("{Tab}");
    expect(inspect).toHaveFocus();
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(change).toHaveFocus();
  });

  it("has no Inspect or Story dates in the zero view and presses Pre-book", () => {
    const { dialog } = renderPicker(
      progressAt({ viewChapter: null, displayDate: null }),
    );
    expect(
      within(dialog).queryByRole("button", { name: /^Inspect/ }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("tab", { name: "Story dates" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Pre-book zero state" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(dialog).getByRole("button", { name: "Pre-book zero state" }),
    ).toHaveFocus();
    expect(within(dialog).getAllByRole("radio")).toHaveLength(4);
  });
});
