import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AsOfPicker } from "../../src/components/AsOfPicker";
import { ChapterNumberingProvider } from "../../src/components/ChapterNumberingContext";
import { ChapterStepper } from "../../src/components/ChapterStepper";
import { ChapterLink } from "../../src/components/ObjectInspector";
import {
  KnowledgeThroughSelect,
  ReadThroughConfirmation,
  ReadThroughOptions,
  TopbarReadThrough,
} from "../../src/components/ProgressControls";
import { TimelineDock } from "../../src/components/TimelineDock";
import { defaultBrowserGroupState } from "../../src/narrative/browser";
import { chapterNumberingFromBooks } from "../../src/narrative/chapter-numbering";
import type {
  NarrativeChapterSummary,
  ReaderProgress,
} from "../../src/narrative/progress";

// BOB-20261206-C74S5X: part-local chapter numbers in every reader-facing
// list and label. Fixture Book 4 has four chapters: part 1 is 4.1-4.2 and
// part 2 starts at 4.3. Book 1 has no parts. IDs stay continuous.

afterEach(cleanup);

const numbering = chapterNumberingFromBooks({
  "1": { title: "Plain" },
  "4": {
    title: "Parted",
    parts: [
      { number: 1, first_chapter: 1 },
      { number: 2, first_chapter: 3 },
    ],
  },
});
const withParts = (ui: ReactNode) => (
  <ChapterNumberingProvider numbering={numbering}>
    {ui}
  </ChapterNumberingProvider>
);

const summary = (id: string, title: string): NarrativeChapterSummary => ({
  chapter: id,
  title,
  date: "2200",
  bookTitle: `Fixture book ${id.split(".")[0]}`,
});
const chapters = [
  summary("1.1", "1 - Plain One"),
  summary("4.1", "1 - First Part"),
  summary("4.2", "2 - Second"),
  summary("4.3", "3 - Escape Fixture"),
  summary("4.4", "4 - Locked Fixture Title"),
];
const progressAt = (
  furthest: string | null,
  view: string | null = furthest,
): ReaderProgress => ({
  furthestChapterRead: furthest,
  viewChapter: view,
  displayDate: furthest ? "2200-01-02" : null,
  mode: "chapter",
  timelineZoom: 1,
  timelinePan: 0,
  browserGroups: defaultBrowserGroupState(),
  characterInspectorSections: {
    overview: true,
    lineage: false,
    travelHistory: false,
  },
});

describe("stepper", () => {
  it("shows the part-local number and names neighbours by part", () => {
    render(
      withParts(
        <ChapterStepper
          chapter="4.3"
          chapters={chapters}
          readThroughChapter="4.3"
          onChapterSelect={vi.fn()}
        />,
      ),
    );
    expect(screen.getByText("2.1")).toHaveClass("chapter-seq-current");
    expect(
      screen.getByRole("button", {
        name: "Previous chapter, Book 4 · Chapter 1.2 · Second",
      }),
    ).toBeEnabled();
    // The next chapter is past Read through: disabled, and no part leaks.
    expect(
      screen.getByRole("button", {
        name: "Next chapter, unavailable, at your read-through chapter",
      }),
    ).toBeDisabled();
    expect(document.body.textContent).not.toContain("4.3");
  });

  it("keeps the book-wide ID without parts", () => {
    render(
      <ChapterStepper
        chapter="4.3"
        chapters={chapters}
        readThroughChapter="4.3"
        onChapterSelect={vi.fn()}
      />,
    );
    expect(screen.getByText("4.3")).toHaveClass("chapter-seq-current");
    expect(
      screen.getByRole("button", {
        name: "Previous chapter, Chapter 4.2 · Second",
      }),
    ).toBeEnabled();
  });
});

describe("Read through controls", () => {
  const renderChip = (furthest: string) =>
    render(
      withParts(
        <TopbarReadThrough
          chapters={chapters}
          progress={progressAt(furthest)}
          pendingReadThrough={null}
          ownsConfirmation={false}
          onReadThroughChoice={vi.fn()}
          onConfirmReadThrough={vi.fn()}
          onCancelReadThrough={vi.fn()}
          onPickerOpenChange={vi.fn()}
        />,
      ),
    );

  it("labels the chip by part and leaves unparted books alone", () => {
    renderChip("4.3");
    const chip = screen.getByRole("button", {
      name: "Read through, Book 4 Chapter 2.1",
    });
    expect(chip.textContent?.replace(/\s+/g, " ").trim()).toBe("4 · Ch 2.1");
    cleanup();
    renderChip("1.1");
    expect(
      screen
        .getByRole("button", { name: "Read through, Book 1 Chapter 1" })
        .textContent?.replace(/\s+/g, " ")
        .trim(),
    ).toBe("1 · Ch 1");
  });

  it("numbers picker cells within their part and tags where a part starts", async () => {
    const user = userEvent.setup();
    renderChip("4.2");
    await user.click(document.getElementById("topbar-read-through")!);
    const dialog = screen.getByRole("dialog", { name: "Read through" });
    await user.click(within(dialog).getByRole("tab", { name: /Book 4/ }));
    const cells = within(dialog).getAllByRole("radio", { name: /^Book 4/ });
    // Every cell uses part.chapter notation directly, with no P1/P2 corner
    // tag. Titles stay hidden past Read through (4.2).
    expect(cells.map((cell) => cell.getAttribute("aria-label"))).toEqual([
      "Book 4 · Chapter 1.1",
      "Book 4 · Chapter 1.2",
      "Book 4 · Chapter 2.1",
      "Book 4 · Chapter 2.2",
    ]);
    expect(cells.map((cell) => cell.textContent)).toEqual([
      "1.1",
      "1.2",
      "2.1",
      "2.2",
    ]);
    expect(dialog.querySelector(".chapter-picker-cell-part")).toBeNull();
    expect(cells[0]).not.toHaveAttribute("data-part-start");
    expect(cells[2]).not.toHaveAttribute("data-part-start");
    // Cells keep their continuous ID for selection and focus.
    expect(cells.map((cell) => cell.getAttribute("data-chapter"))).toEqual([
      "4.1",
      "4.2",
      "4.3",
      "4.4",
    ]);
    expect(cells[1]).toHaveAttribute("title", "Second");
    expect(cells[2]).not.toHaveAttribute("title");
    expect(cells[3]).not.toHaveAttribute("title");
    expect(cells[2].textContent).not.toMatch(/Escape Fixture|Locked/);
    expect(cells[3].textContent).not.toMatch(/Escape Fixture|Locked/);
    await user.click(within(dialog).getByRole("tab", { name: /Book 1/ }));
    const plain = within(dialog).getByRole("radio", {
      name: "Book 1 · Chapter 1",
    });
    expect(plain.textContent).toBe("1");
    expect(plain).not.toHaveAttribute("data-part-start");
  });

  it("lists every chapter by part in the native Read through options", () => {
    render(
      withParts(
        <select>
          <ReadThroughOptions chapters={chapters} readThroughChapter="4.2" />
        </select>,
      ),
    );
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([
      "Pre-book zero state",
      "Book 1 · Chapter 1 · Plain One",
      "Book 4 · Chapter 1.1 · First Part",
      "Book 4 · Chapter 1.2 · Second",
      "Book 4 · Chapter 2.1",
      "Book 4 · Chapter 2.2",
    ]);
    // Unread options are part-local numbers only: no title is appended.
    expect(
      screen.getByRole("option", { name: "Book 4 · Chapter 2.1" }),
    ).not.toHaveAttribute("title");
    expect(
      screen.getByRole("option", { name: "Book 4 · Chapter 2.2" }),
    ).not.toHaveAttribute("title");
    expect(
      screen.getByRole("option", {
        name: "Book 4 · Chapter 1.2 · Second",
      }),
    ).toHaveAttribute("title", expect.stringContaining("Second"));
  });

  it("never reveals an unread chapter title in the Read-through picker", async () => {
    const user = userEvent.setup();
    renderChip("4.2");
    await user.click(document.getElementById("topbar-read-through")!);
    const dialog = screen.getByRole("dialog", { name: "Read through" });
    await user.click(within(dialog).getByRole("tab", { name: /Book 4/ }));
    const unread = within(dialog).getByRole("radio", {
      name: "Book 4 · Chapter 2.1",
    });
    expect(unread).toHaveAttribute("data-chapter", "4.3");
    expect(unread).toHaveTextContent("2.1");
    expect(unread).not.toHaveAttribute("data-part-start");
    expect(unread).not.toHaveAttribute("title");
    expect(unread).not.toHaveAccessibleDescription();
    expect(dialog.textContent).not.toContain("Escape Fixture");
    expect(dialog.textContent).not.toContain("Locked Fixture Title");
  });

  it("names a chapter by part in the As of select and the confirmation", () => {
    render(
      withParts(
        <>
          <KnowledgeThroughSelect
            id="as-of"
            chapters={chapters}
            progress={progressAt("4.3", "4.2")}
            onKnowledgeChapter={vi.fn()}
            onReturnToZeroState={vi.fn()}
          />
          <ReadThroughConfirmation
            headingId="confirm"
            pendingReadThrough="4.3"
            confirmButton={{ current: null }}
            onConfirm={vi.fn()}
            onCancel={vi.fn()}
          />
        </>,
      ),
    );
    const options = within(screen.getByRole("combobox")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Zero state",
      "Chapter 1.1 · Plain One",
      "Book 4 · Chapter 1.1 · First Part",
      "Book 4 · Chapter 1.2 · Second",
      "Book 4 · Chapter 2.1 · Escape Fixture",
    ]);
    expect(
      screen.getByText(
        "Set spoiler progress through Book 4 · Chapter 2.1? This reveals its chapter information.",
      ),
    ).toBeInTheDocument();
  });
});

describe("As of picker", () => {
  it("names unlocked chapters by part and never offers or names a locked one", () => {
    render(
      withParts(
        <AsOfPicker
          chapters={chapters}
          progress={progressAt("4.3", "4.2")}
          meaningfulDates={["2200-01-02"]}
          meaningfulDateSources={new Map([["2200-01-02", ["4.3"]]])}
          onChapter={vi.fn()}
          onZeroState={vi.fn()}
          onDate={vi.fn()}
          onInspect={vi.fn()}
          onChangeReadThrough={vi.fn()}
          onClose={vi.fn()}
        />,
      ),
    );
    const dialog = screen.getByRole("dialog", { name: "As of" });
    expect(within(dialog).getByText(/^Book 4 · Chapter 1\.2 · /)).toBeVisible();
    expect(
      within(dialog).getByRole("button", {
        name: "Inspect Book 4 · Chapter 1.2",
      }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", {
        name: "Latest read, Book 4 · Chapter 2.1",
      }),
    ).toHaveTextContent("· Ch 2.1");
    expect(within(dialog).getByText(/Read through ·/).textContent).toBe(
      "Read through · Book 4 · Ch 2.1",
    );
    const rowButtons = within(dialog).getAllByRole("radio", {
      name: /^Book 4, /,
    });
    expect(rowButtons.map((row) => row.getAttribute("aria-label"))).toEqual([
      "Book 4, Chapter 1.1",
      "Book 4, Chapter 1.2",
      "Book 4, Chapter 2.1",
    ]);
    // Inside the Book 4 tab the visible row uses the short form ("Chapter 2.1")
    // rather than repeating "Book 4 · ".
    expect(
      rowButtons.map(
        (row) => row.querySelector(".as-of-row-name")?.textContent,
      ),
    ).toEqual(["Chapter 1.1", "Chapter 1.2", "Chapter 2.1"]);
    // Chapter 4.4 is past Read through: nothing names it or its part.
    expect(dialog.textContent).not.toMatch(/Chapter 2\.2|4\.4|Locked/);
  });
});

describe("timeline dock", () => {
  const renderDock = () =>
    render(
      withParts(
        <TimelineDock
          chapters={chapters}
          progress={progressAt("4.3")}
          meaningfulDates={[]}
          meaningfulDateSources={new Map()}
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
      ),
    );

  it("labels read chapters by part and keeps locked ones to their plain ID", () => {
    renderDock();
    const readButton = screen.getByRole("button", {
      name: "Book 4, Chapter 2.1 — Escape Fixture",
    });
    expect(readButton).toBeEnabled();
    expect(readButton).toHaveTextContent("4 · Ch 2.1 — Escape Fixture");
    expect(
      screen.getByRole("button", { name: "Book 4, Chapter 1.2 — Second" }),
    ).toBeEnabled();
    const locked = screen.getByRole("button", {
      name: "Book 4, Chapter 4, locked",
    });
    expect(locked).toBeDisabled();
    expect(locked.textContent).toBe("Chapter 4.4");
    expect(locked.textContent).not.toMatch(/Part/);
    expect(screen.queryByText(/Locked Fixture Title/)).toBeNull();
    // Book 1 keeps its per-book number.
    expect(screen.getByText("1 — Plain One")).toBeInTheDocument();
  });
});

describe("chapter links", () => {
  it("names a read chapter by part and an unread one by its plain ID", () => {
    render(
      withParts(
        <>
          <p data-testid="read">
            <ChapterLink
              chapter="4.3"
              readThroughChapter="4.3"
              onChapterSelect={vi.fn()}
              chapters={chapters}
            />
          </p>
          <p data-testid="unread">
            <ChapterLink
              chapter="4.4"
              readThroughChapter="4.3"
              onChapterSelect={vi.fn()}
              chapters={chapters}
            />
          </p>
        </>,
      ),
    );
    const link = within(screen.getByTestId("read")).getByRole("button", {
      name: "Book 4 · Chapter 2.1 · Escape Fixture",
    });
    expect(link).toHaveAttribute(
      "title",
      "Book 4 · Chapter 2.1 · Escape Fixture",
    );
    expect(screen.getByTestId("unread").innerHTML).toBe("Chapter 4.4");
  });
});
