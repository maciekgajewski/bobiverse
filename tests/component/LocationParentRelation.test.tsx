import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import {
  buildNarrativeBrowserGroups,
  type NarrativeBrowserItem,
} from "../../src/narrative/browser";
import {
  chapterSoftCeiling,
  generateNarrativeWorld,
  prepareNarrativeCorpus,
  type NarrativeEntity,
  type NarrativeWorld,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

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

describe("parent_relation follows the hard ceiling through a real projection", () => {
  afterEach(cleanup);

  const stationId = "location:fixture-station";

  function projectedWorld(readThrough: string, selectedChapter: string) {
    const corpus = createNarrativeFixtureCorpus();
    const first = corpus.chapters[0] as Record<string, unknown>;
    const introducing = [
      ...((first.introducing as unknown[]) ?? []),
      {
        id: stationId,
        name: "Fixture Station",
        kind: "locale",
        parent_location_id: "location:earth",
        parent_relation: "orbits",
      },
    ];
    first.introducing = introducing;
    const second = corpus.chapters[1] as Record<string, unknown>;
    const updates = [
      ...((second.updates as unknown[]) ?? []),
      {
        entity_id: stationId,
        parent_location_id: "location:venus",
        parent_relation: "located_on",
      },
    ];
    second.updates = updates;
    const prepared = prepareNarrativeCorpus(corpus);
    return generateNarrativeWorld(prepared, {
      readThrough,
      softCeiling: chapterSoftCeiling(prepared, selectedChapter),
      chapter: selectedChapter,
    });
  }

  function renderProjected(world: NarrativeWorld) {
    const narrativeItem = buildNarrativeBrowserGroups(world, "chapter")
      .flatMap((group) => group.items)
      .find((candidate) => candidate.entity.id === stationId);
    if (!narrativeItem) throw new Error("Fixture Station is not in the world");
    render(
      <ObjectInspector
        selection={{ kind: "narrative", id: stationId }}
        narrativeItem={narrativeItem}
        world={world}
        systems={[]}
        assets={{ assets: [] }}
        onSelect={vi.fn()}
        onChapterSelect={vi.fn()}
        readThroughChapter={world.view.chapter}
      />,
    );
  }

  function expectParentRow(label: string, parentName: string) {
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: `${label}, location: ${parentName}`,
      }),
    ).toHaveTextContent(parentName);
  }

  it("shows Orbits Earth at Read through 1.1", () => {
    renderProjected(projectedWorld("1.1", "1.1"));
    expectParentRow("Orbits", "Earth");
    expect(screen.queryByText("Located on")).toBeNull();
    expect(screen.queryByText("Venus")).toBeNull();
  });

  it("keeps Located on Venus at Read through 1.2 with chapter 1.1 selected", () => {
    // parent_location_id and parent_relation are structural, so they follow
    // the hard ceiling only (docs/design-principles.md §5.3: structural
    // fields take the latest write read; ADR-0041; softCeilingProperties).
    // Selecting chapter 1.1 only lowers the soft ceiling, not Read through.
    renderProjected(projectedWorld("1.2", "1.1"));
    expectParentRow("Located on", "Venus");
    expect(screen.queryByText("Orbits")).toBeNull();
    expect(screen.queryByText("Earth")).toBeNull();
  });

  it("shows Located on Venus at Read through 1.2 with the latest chapter selected", () => {
    renderProjected(projectedWorld("1.2", "1.2"));
    expectParentRow("Located on", "Venus");
    expect(screen.queryByText("Orbits")).toBeNull();
    expect(screen.queryByText("Earth")).toBeNull();
  });
});
