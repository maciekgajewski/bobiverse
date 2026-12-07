import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import type { NarrativeBrowserItem } from "../../src/narrative/browser";
import type {
  NarrativeEntity,
  NarrativeWorld,
} from "../../src/narrative/model";

// Location inspector parent row: show parent_relation in place of "Parent".
// Synthetic, fictional data.

const system: NarrativeEntity = {
  id: "location:fixture-system",
  entity_type: "location",
  name: "Fixture System",
  kind: "star_system",
};

const planet: NarrativeEntity = {
  id: "location:fixture-planet",
  entity_type: "location",
  name: "Fixture Planet",
  kind: "planet",
  parent_location_id: system.id,
  parent_relation: "orbits",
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
    />,
  );
  return { onSelect };
}

function locale(
  relation: string | undefined,
  parentId: string = system.id,
): NarrativeEntity {
  const entity: NarrativeEntity = {
    id: "location:fixture-locale",
    entity_type: "location",
    name: "Fixture Locale",
    kind: "locale",
    parent_location_id: parentId,
  };
  if (relation !== undefined) entity.parent_relation = relation;
  return entity;
}

describe("location inspector parent_relation label", () => {
  afterEach(cleanup);

  it.each([
    ["orbits", "Orbits"],
    ["located_on", "Located on"],
    ["contained_in", "Contained in"],
    ["member_of_system", "Member of system"],
  ] as const)(
    "labels the parent row %s as %s, with a clickable accessible name",
    async (relation, label) => {
      const user = userEvent.setup();
      const child = locale(relation);
      const { onSelect } = renderCard(child, worldOf(child, system));
      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.queryByText("Parent")).toBeNull();
      const link = screen.getByRole("button", {
        name: `${label}, location: Fixture System`,
      });
      expect(link).toHaveTextContent("Fixture System");
      await user.click(link);
      expect(onSelect).toHaveBeenCalledWith({
        kind: "narrative",
        id: system.id,
      });
    },
  );

  it("keeps Parent when a parent is present but no relation is projected", async () => {
    const user = userEvent.setup();
    const child = locale(undefined);
    const { onSelect } = renderCard(child, worldOf(child, system));
    expect(screen.getByText("Parent")).toBeInTheDocument();
    const link = screen.getByRole("button", {
      name: "Parent, location: Fixture System",
    });
    expect(link).toHaveTextContent("Fixture System");
    await user.click(link);
    expect(onSelect).toHaveBeenCalledWith({
      kind: "narrative",
      id: system.id,
    });
  });

  it("shows no parent row and no relation label when the parent is unread", () => {
    const child = locale("orbits");
    renderCard(child, worldOf(child));
    expect(screen.queryByText("Orbits")).toBeNull();
    expect(screen.queryByText("Parent")).toBeNull();
    expect(screen.queryByText("Fixture System")).toBeNull();
  });

  it("still labels an orbiting planet the same way", () => {
    renderCard(planet, worldOf(planet, system));
    expect(screen.getByText("Orbits")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Orbits, location: Fixture System",
      }),
    ).toBeInTheDocument();
  });
});
