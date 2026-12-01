import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import type { NarrativeBrowserItem } from "../../src/narrative/browser";
import type { ChronicleView } from "../../src/narrative/chronicle";
import type {
  NarrativeEntity,
  NarrativeWorld,
} from "../../src/narrative/model";
import {
  defaultCharacterInspectorSectionState,
  type CharacterInspectorSectionState,
} from "../../src/narrative/progress";

// Synthetic, fictional records only: no book text (AGENTS.md).

const alex: NarrativeEntity = {
  id: "character:fixture-alex",
  entity_type: "character",
  name: "Fixture Alex",
  current_state: "Awake.",
};
const kai: NarrativeEntity = {
  id: "character:fixture-kai",
  entity_type: "character",
  name: "Fixture Kai",
  parent_id: "character:fixture-alex",
};
const guild: NarrativeEntity = {
  id: "organization:fixture-guild",
  entity_type: "organization",
  name: "Fixture guild",
  description: "A test guild.",
  current_state: "Recruiting.",
};
const world: NarrativeWorld = {
  entities: [alex, kai, guild],
  activity: [],
  view: { chapter: "1.2", display_date: "2200-03" },
};

function item(entity: NarrativeEntity): NarrativeBrowserItem {
  return {
    entity,
    name: String(entity.name),
    aliases: [],
    active: false,
    lastActivity: null,
  };
}

const chronicle: ChronicleView = {
  earlier: [
    {
      kind: "introduced",
      entityId: alex.id,
      sourceChapter: "1.1",
      date: "2200-01",
      datedByChapter: false,
      segments: [{ text: "Introduced" }],
      detail: "Awake in a fixture lab.",
    },
    {
      kind: "lineage",
      entityId: alex.id,
      sourceChapter: "1.2",
      date: "2200-03",
      datedByChapter: false,
      segments: [
        { text: "Child: " },
        { entityId: kai.id, name: "Fixture Kai" },
      ],
      detail: null,
    },
  ],
  later: [
    {
      kind: "event",
      entityId: alex.id,
      sourceChapter: "1.3",
      date: "2200-05",
      datedByChapter: true,
      segments: [
        { text: "Takes part in " },
        { entityId: "event:fixture-hidden", name: "Fixture landing" },
      ],
      detail: null,
    },
  ],
};

function renderCard(
  entity: NarrativeEntity,
  options: {
    sectionState?: CharacterInspectorSectionState;
    view?: ChronicleView | null;
  } = {},
) {
  const onChapterSelect = vi.fn();
  const onSelect = vi.fn();
  const onToggleSection = vi.fn();
  const view = options.view === undefined ? chronicle : options.view;
  const result = render(
    <ObjectInspector
      selection={{ kind: "narrative", id: entity.id }}
      narrativeItem={item(entity)}
      world={world}
      systems={[]}
      assets={{ assets: [] }}
      onSelect={onSelect}
      onChapterSelect={onChapterSelect}
      readThroughChapter="1.3"
      sectionState={
        options.sectionState ?? defaultCharacterInspectorSectionState()
      }
      onToggleSection={onToggleSection}
      chronicle={view}
    />,
  );
  return { ...result, onChapterSelect, onSelect, onToggleSection };
}

const expandedState: CharacterInspectorSectionState = {
  ...defaultCharacterInspectorSectionState(),
  lineage: true,
  chronicle: true,
};

describe("Chronicle section", () => {
  afterEach(cleanup);

  it("is collapsed by default and toggles through the section state (D5)", async () => {
    const user = userEvent.setup();
    const { onToggleSection } = renderCard(alex);
    const toggle = screen.getByRole("button", { name: "Chronicle" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Introduced")).toBeNull();
    await user.click(toggle);
    expect(onToggleSection).toHaveBeenCalledWith("chronicle");
  });

  it("sits after the overview and before Lineage on a character card", () => {
    const { container } = renderCard(kai, { sectionState: expandedState });
    const headings = [...container.querySelectorAll("h3")].map(
      (heading) => heading.textContent,
    );
    const chronicleAt = headings.indexOf("Chronicle");
    expect(chronicleAt).toBeGreaterThan(headings.indexOf("Overview"));
    expect(chronicleAt).toBeLessThan(headings.indexOf("Lineage"));
  });

  it("follows the description and Current state on other cards", () => {
    const { container } = renderCard(guild, { sectionState: expandedState });
    const headings = [...container.querySelectorAll("h3")].map(
      (heading) => heading.textContent,
    );
    expect(headings.indexOf("Chronicle")).toBeGreaterThan(
      headings.indexOf("Description"),
    );
    // BTD-39 order: Description, Current state, then the Chronicle.
    const state = screen.getByText("Recruiting.");
    const chronicleSection = container.querySelector(".chronicle-section")!;
    expect(
      state.compareDocumentPosition(chronicleSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const astronomyOrMap = container.querySelector(
      ".joined-astronomy, .map-context-section",
    );
    if (astronomyOrMap)
      expect(
        chronicleSection.compareDocumentPosition(astronomyOrMap) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
  });

  it("follows Current state in a character's Overview", () => {
    const { container } = renderCard(alex, { sectionState: expandedState });
    const state = screen.getByText("Awake.");
    const chronicleSection = container.querySelector(".chronicle-section")!;
    expect(
      state.compareDocumentPosition(chronicleSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("dims entries after the viewed point below a divider (D2)", () => {
    const { container } = renderCard(alex, { sectionState: expandedState });
    const divider = screen.getByRole("separator");
    expect(divider).toHaveTextContent("Later, as of Read through");
    const [earlier, later] = container.querySelectorAll("ol.chronicle");
    expect(earlier!.querySelectorAll("li")).toHaveLength(2);
    expect(later).toHaveClass("chronicle-later");
    expect(
      within(later as HTMLElement).getByText(/Takes part in/),
    ).toBeTruthy();
    expect(later).toHaveTextContent("(chapter date)");
  });

  it("links projected entities and leaves the rest as plain names", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderCard(alex, { sectionState: expandedState });
    await user.click(screen.getByRole("button", { name: "Fixture Kai" }));
    expect(onSelect).toHaveBeenCalledWith({
      kind: "narrative",
      id: kai.id,
    });
    expect(
      screen.queryByRole("button", { name: "Fixture landing" }),
    ).toBeNull();
    expect(screen.getByText("Fixture landing")).toBeInTheDocument();
  });

  it("chapter links call the card's chapter-select handler", async () => {
    const user = userEvent.setup();
    const { onChapterSelect, container } = renderCard(alex, {
      sectionState: expandedState,
    });
    const list = container.querySelector("ol.chronicle") as HTMLElement;
    await user.click(within(list).getByRole("button", { name: "Chapter 1.2" }));
    expect(onChapterSelect).toHaveBeenCalledWith("1.2");
  });

  it("shows the authored state sentence as entry detail", () => {
    renderCard(alex, { sectionState: expandedState });
    expect(screen.getByText(/Awake in a fixture lab\./)).toBeInTheDocument();
  });

  it("renders nothing without a Chronicle or entries", () => {
    renderCard(alex, { view: null });
    expect(screen.queryByRole("button", { name: "Chronicle" })).toBeNull();
    cleanup();
    renderCard(alex, { view: { earlier: [], later: [] } });
    expect(screen.queryByRole("button", { name: "Chronicle" })).toBeNull();
  });
});
