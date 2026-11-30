import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectInspector } from "../../src/components/ObjectInspector";
import type { NarrativeBrowserItem } from "../../src/narrative/browser";
import {
  replicantLineLabel,
  replicantLineLabels,
} from "../../src/narrative/entity-label";
import {
  generateNarrativeWorld,
  prepareNarrativeCorpus,
  type NarrativeEntity,
  type NarrativeWorld,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// ADR-0035: the inspector type label for replicants.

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
  render(
    <ObjectInspector
      selection={{ kind: "narrative", id: entity.id }}
      narrativeItem={item(entity)}
      world={world}
      systems={[]}
      assets={{ assets: [] }}
      onSelect={vi.fn()}
    />,
  );
}

function eyebrow(): string | null {
  return (
    document.querySelector(".inspector-header .eyebrow")?.textContent ?? null
  );
}

function handBuiltWorld(entities: NarrativeEntity[]): NarrativeWorld {
  return {
    entities,
    activity: [],
    view: { chapter: "1.1", display_date: "2200" },
  };
}

describe("replicant type label", () => {
  afterEach(cleanup);

  it("maps only Bob's original to 'a Bob'", () => {
    expect(replicantLineLabels.get("character:robert-johansson")).toBe("a Bob");
    expect(replicantLineLabel("character:robert-johansson")).toBe("a Bob");
    expect(replicantLineLabel("character:someone-else")).toBe("Replicant");
    expect(replicantLineLabel(undefined)).toBeNull();
    expect(replicantLineLabel(null)).toBeNull();
    expect(replicantLineLabel("")).toBeNull();
  });

  it("reads 'Character · a Bob' for a Bob", () => {
    const bob: NarrativeEntity = {
      id: "character:fixture-bob",
      entity_type: "character",
      name: "Fixture Bob",
      replicant_of: "character:robert-johansson",
    };
    renderCard(bob, handBuiltWorld([bob]));
    expect(eyebrow()).toBe("Character · a Bob");
    expect(screen.getByText("Character · a Bob")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Fixture Bob" }),
    ).toBeInTheDocument();
  });

  it("reads 'Character · Replicant' for another replicant line", () => {
    const copy: NarrativeEntity = {
      id: "character:fixture-copy",
      entity_type: "character",
      name: "Fixture Copy",
      replicant_of: "character:fixture-original",
    };
    renderCard(copy, handBuiltWorld([copy]));
    expect(eyebrow()).toBe("Character · Replicant");
  });

  it("reads 'Character' without replicant_of, even with a parent", () => {
    const parent: NarrativeEntity = {
      id: "character:fixture-parent",
      entity_type: "character",
      name: "Fixture Parent",
      replicant_of: "character:robert-johansson",
    };
    const child: NarrativeEntity = {
      id: "character:fixture-child",
      entity_type: "character",
      name: "Fixture Child",
      parent_id: parent.id,
    };
    renderCard(child, handBuiltWorld([child, parent]));
    expect(eyebrow()).toBe("Character");
  });

  it("ignores replicant_of on other entity types", () => {
    const vessel: NarrativeEntity = {
      id: "vessel:fixture",
      entity_type: "vessel",
      name: "Fixture Vessel",
      replicant_of: "character:robert-johansson",
    };
    renderCard(vessel, handBuiltWorld([vessel]));
    expect(eyebrow()).toBe("Vessel");
  });

  it("follows Read through: plain before the revealing chapter, labelled after, at an earlier soft ceiling too", () => {
    const corpus = createNarrativeFixtureCorpus();
    (corpus.zeroState.entities as Array<Record<string, unknown>>).push({
      id: "character:robert-johansson",
      name: "Fixture Robert",
    });
    const update = (
      corpus.chapters[1]!.updates as Array<Record<string, unknown>>
    ).find((entry) => entry.entity_id === "character:fixture-alex")!;
    update.replicant_of = "character:robert-johansson";
    const prepared = prepareNarrativeCorpus(corpus);

    const before = generateNarrativeWorld(prepared, "1.1");
    const alexBefore = before.entities.find(
      (entity) => entity.id === "character:fixture-alex",
    )!;
    renderCard(alexBefore, before);
    expect(eyebrow()).toBe("Character");
    cleanup();

    const earlierView = generateNarrativeWorld(prepared, {
      readThrough: "1.2",
      softCeiling: "2200.0",
    });
    const alexAfter = earlierView.entities.find(
      (entity) => entity.id === "character:fixture-alex",
    )!;
    renderCard(alexAfter, earlierView);
    expect(eyebrow()).toBe("Character · a Bob");
  });
});
