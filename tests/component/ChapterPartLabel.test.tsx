import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import type {
  NarrativeChapterDetail,
  NarrativeWorld,
} from "../../src/narrative/model";

// BOB-20261204-6ZZE3V: the chapter card reads "Part N · Chapter" when known.

afterEach(cleanup);

const world: NarrativeWorld = {
  entities: [
    { id: "location:fixture-town", entity_type: "location", name: "Town" },
  ],
  activity: [],
  view: { chapter: "4.3", display_date: "2200" },
};

function detail(partNumber: number | null): NarrativeChapterDetail {
  return {
    chapter: "4.3",
    bookNumber: "4",
    bookTitle: "Fixture volume",
    localNumber: "3",
    partNumber,
    title: "Fixture title",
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

function renderCard(partNumber: number | null) {
  return render(
    <ObjectInspector
      selection={{ kind: "chapter", id: "4.3" }}
      narrativeItem={null}
      chapterDetail={detail(partNumber)}
      world={world}
      systems={[]}
      assets={{ assets: [] }}
      onSelect={() => {}}
    />,
  );
}

describe("chapter card part label", () => {
  it("shows Part N before Chapter when the part is known", () => {
    const { container } = renderCard(1);
    const eyebrow = container.querySelector(".chapter-title-label")!;
    expect(eyebrow.querySelector(".chapter-part-label")).toHaveTextContent(
      "Part 1 ·",
    );
    expect(eyebrow.textContent).toMatch(/^Part 1 ·\s*Chapter/);
  });

  it("keeps the usual label when no part is known", () => {
    const { container } = renderCard(null);
    expect(container.querySelector(".chapter-part-label")).toBeNull();
    expect(
      container.querySelector(".chapter-seq-eyebrow-word"),
    ).toHaveTextContent("Chapter");
  });

  it("includes the part in the illustration alternative text", () => {
    render(
      <ObjectInspector
        selection={{ kind: "chapter", id: "4.3" }}
        narrativeItem={null}
        chapterDetail={{
          ...detail(2),
          title: "3",
          pictureId: "asset:fixture-chapter",
        }}
        world={world}
        systems={[]}
        assets={{
          assets: [
            {
              id: "asset:fixture-chapter",
              path: "assets/fixture-chapter.webp",
              role: "illustration",
              source: "Test-only chapter illustration.",
            },
          ],
        }}
        onSelect={() => {}}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "Illustration for Book 4, Part 2, Chapter 3",
      }),
    ).toBeInTheDocument();
  });
});
