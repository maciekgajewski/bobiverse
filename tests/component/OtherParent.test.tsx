import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import type { NarrativeBrowserItem } from "../../src/narrative/browser";
import type {
  NarrativeEntity,
  NarrativeWorld,
} from "../../src/narrative/model";
import {
  defaultCharacterInspectorSectionState,
  type CharacterInspectorSectionState,
} from "../../src/narrative/progress";

// ADR-0042: the Lineage card's "Other parent" row. Synthetic, fictional data.

const grandparent: NarrativeEntity = {
  id: "character:fixture-grandparent",
  entity_type: "character",
  name: "Fixture Grandparent",
};
const kal: NarrativeEntity = {
  id: "character:fixture-kal",
  entity_type: "character",
  name: "Fixture Kal",
  parent_id: grandparent.id,
};
const gina: NarrativeEntity = {
  id: "character:fixture-gina",
  entity_type: "character",
  name: "Fixture Gina",
  // Her own ancestors must not appear: the row does not walk them.
  parent_id: "character:fixture-gina-mother",
};
const ginaMother: NarrativeEntity = {
  id: "character:fixture-gina-mother",
  entity_type: "character",
  name: "Fixture Gina Mother",
};
const maleb: NarrativeEntity = {
  id: "character:fixture-maleb",
  entity_type: "character",
  name: "Fixture Maleb",
  parent_id: kal.id,
  other_parent_id: gina.id,
};

function worldOf(...entities: NarrativeEntity[]): NarrativeWorld {
  return {
    entities,
    activity: [],
    view: { chapter: "1.2", display_date: "2200-03" },
  };
}

function item(entity: NarrativeEntity): NarrativeBrowserItem {
  return {
    entity,
    name: String(entity.name),
    aliases: [],
    active: false,
    lastActivity: null,
  };
}

const expanded: CharacterInspectorSectionState = {
  ...defaultCharacterInspectorSectionState(),
  lineage: true,
};

function renderCard(entity: NarrativeEntity, world: NarrativeWorld) {
  const onSelect = vi.fn();
  render(
    <ObjectInspector
      selection={{ kind: "narrative", id: entity.id }}
      narrativeItem={item(entity)}
      world={world}
      systems={[]}
      assets={{ assets: [] }}
      onSelect={onSelect}
      onChapterSelect={vi.fn()}
      readThroughChapter="1.2"
      sectionState={expanded}
      onToggleSection={vi.fn()}
      chronicle={null}
    />,
  );
  return { onSelect };
}

describe("Lineage 'Other parent' row", () => {
  afterEach(cleanup);

  it("shows the parent chain plus one labelled row, without the other parent's ancestors", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderCard(
      maleb,
      worldOf(maleb, kal, gina, ginaMother, grandparent),
    );
    const section = screen
      .getByRole("heading", { name: "Lineage" })
      .closest("section, div")!.parentElement!;
    const names = [...section.querySelectorAll(".ancestor-name")].map(
      (node) => node.textContent,
    );
    expect(names).toEqual([
      "Fixture Kal",
      "Fixture Grandparent",
      "Fixture Gina",
    ]);
    expect(screen.queryByText("Fixture Gina Mother")).toBeNull();
    expect(within(section).getAllByText("Other parent")).toHaveLength(1);
    // Only the parent chain draws arrows between rows.
    expect(section.querySelectorAll(".ancestor-arrow")).toHaveLength(1);
    await user.click(
      screen.getByRole("button", {
        name: "Other parent, character: Fixture Gina",
      }),
    );
    expect(onSelect).toHaveBeenCalledWith({
      kind: "narrative",
      id: gina.id,
    });
  });

  it("shows the row on its own when the first parent is not in the world yet", () => {
    renderCard(maleb, worldOf(maleb, gina));
    expect(
      screen.getByRole("heading", { name: "Lineage" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Other parent")).toBeInTheDocument();
    expect(screen.queryByText("Fixture Kal")).toBeNull();
  });

  it("shows no row without an other parent, and none for an unread target", () => {
    renderCard(kal, worldOf(kal, grandparent, gina));
    expect(screen.queryByText("Other parent")).toBeNull();
    cleanup();
    // The other parent is not in the world yet (not read): nothing leaks.
    renderCard(maleb, worldOf(maleb, kal, grandparent));
    expect(screen.queryByText("Other parent")).toBeNull();
    expect(screen.queryByText("Fixture Gina")).toBeNull();
  });

  it("keeps the Lineage section hidden for a character with neither", () => {
    renderCard(grandparent, worldOf(grandparent));
    expect(screen.queryByRole("heading", { name: "Lineage" })).toBeNull();
  });
});
