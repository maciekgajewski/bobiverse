import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChapterNumberingProvider } from "../../src/components/ChapterNumberingContext";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import {
  NO_PARTS,
  chapterNumberingFromBooks,
} from "../../src/narrative/chapter-numbering";
import type {
  NarrativeChapterDetail,
  NarrativeWorld,
} from "../../src/narrative/model";

// BOB-20261204-6ZZE3V and BOB-20261206-C74S5X: the chapter card reads
// "Part N · Chapter M" with the number within the part when the book has
// parts; the chapter ID stays continuous.

afterEach(cleanup);

// Fixture Book 4: part 1 starts at chapter 1, part 2 at chapter 3.
const numbering = chapterNumberingFromBooks({
  "4": {
    parts: [
      { number: 1, first_chapter: 1 },
      { number: 2, first_chapter: 3 },
    ],
  },
});

const world: NarrativeWorld = {
  entities: [
    { id: "location:fixture-town", entity_type: "location", name: "Town" },
  ],
  activity: [],
  view: { chapter: "4.3", display_date: "2200" },
};

function detail(
  chapter: string,
  title = "Fixture title",
): NarrativeChapterDetail {
  const [bookNumber, localNumber] = chapter.split(".");
  return {
    chapter,
    bookNumber: bookNumber!,
    bookTitle: "Fixture volume",
    localNumber: localNumber!,
    partNumber: null,
    title,
    date: "2200",
    summary: "Fixture summary.",
    pictureId: null,
    location: { id: "location:fixture-town", name: "Town" },
    leadCharacters: [],
    events: [],
    vessels: [],
    technologies: [],
    appearingCharacters: [],
  };
}

function renderCard(
  chapterDetail: NarrativeChapterDetail,
  parts = numbering,
  assets: Record<string, unknown> = { assets: [] },
) {
  return render(
    <ChapterNumberingProvider numbering={parts}>
      <ObjectInspector
        selection={{ kind: "chapter", id: chapterDetail.chapter }}
        narrativeItem={null}
        chapterDetail={chapterDetail}
        world={world}
        systems={[]}
        assets={assets}
        onSelect={() => {}}
      />
    </ChapterNumberingProvider>,
  );
}

describe("chapter card part label", () => {
  it("shows Chapter and the part.chapter number without a separate Part prefix", () => {
    // 4.3 is the first chapter of part 2.
    const { container } = renderCard(detail("4.3"));
    const eyebrow = container.querySelector(".chapter-title-label")!;
    expect(eyebrow.querySelector(".chapter-part-label")).toBeNull();
    expect(
      eyebrow.querySelector(".chapter-seq-eyebrow-word"),
    ).toHaveTextContent("Chapter");
    expect(
      eyebrow.querySelector(".chapter-seq-current")!.textContent!.trim(),
    ).toBe("2.1");
    expect(
      container.querySelector("article")!.getAttribute("data-chapter"),
    ).toBe("4.3");
  });

  it("numbers the last chapter of a part in part.chapter notation", () => {
    const { container } = renderCard(detail("4.2"));
    expect(container.querySelector(".chapter-part-label")).toBeNull();
    expect(
      container.querySelector(".chapter-seq-current")!.textContent!.trim(),
    ).toBe("1.2");
  });

  it("keeps the usual label and book-wide number when the book has no parts", () => {
    const { container } = renderCard(detail("4.3"), NO_PARTS);
    expect(container.querySelector(".chapter-part-label")).toBeNull();
    expect(
      container.querySelector(".chapter-seq-eyebrow-word"),
    ).toHaveTextContent("Chapter");
    expect(
      container.querySelector(".chapter-seq-current")!.textContent!.trim(),
    ).toBe("4.3");
  });

  it("strips the stored continuous number from the heading", () => {
    renderCard(detail("4.3", "3 - Fixture Heading"));
    expect(
      screen.getByRole("heading", { level: 2, name: "Fixture Heading" }),
    ).toBeInTheDocument();
  });

  it("headlines an untitled chapter in a part by its part-local number", () => {
    renderCard(detail("4.4", "4"));
    expect(
      screen.getByRole("heading", { level: 2, name: "2.2" }),
    ).toBeInTheDocument();
  });

  it("includes the part and part-local number in the illustration alternative text", () => {
    renderCard(
      { ...detail("4.3", "3 - Fixture Title"), pictureId: "asset:fixture" },
      numbering,
      {
        assets: [
          {
            id: "asset:fixture",
            path: "assets/fixture-chapter.webp",
            role: "illustration",
            source: "Test-only chapter illustration.",
          },
        ],
      },
    );
    expect(
      screen.getByRole("img", {
        name: "Illustration for Book 4, Chapter 2.1, Fixture Title",
      }),
    ).toBeInTheDocument();
  });

  it("keeps the book-wide alternative text without parts", () => {
    renderCard(
      { ...detail("4.3", "Fixture Title"), pictureId: "asset:fixture" },
      NO_PARTS,
      {
        assets: [
          {
            id: "asset:fixture",
            path: "assets/fixture-chapter.webp",
            role: "illustration",
            source: "Test-only chapter illustration.",
          },
        ],
      },
    );
    expect(
      screen.getByRole("img", {
        name: "Illustration for Book 4, Chapter 3, Fixture Title",
      }),
    ).toBeInTheDocument();
  });
});
