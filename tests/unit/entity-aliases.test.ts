import { describe, expect, it } from "vitest";
import { buildNarrativeBrowserGroups } from "../../src/narrative/browser";
import {
  generateNarrativeWorld,
  narrativeSchemaErrors,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type NarrativeCorpus,
  type NarrativeWorld,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// BOB-20261204-47E4RX: aliases on every chapter-authored entity type, so a
// renamed entity keeps its earlier, pre-reveal name searchable. Fictional data.

type Writable = Record<string, unknown>;

const place = "location:fixture-tube";
const species = "species:fixture-snarks";

function list(corpus: NarrativeCorpus, index: number, key: string) {
  const chapter = corpus.chapters[index]! as Writable;
  chapter[key] ??= [];
  return chapter[key] as Writable[];
}

function renamedCorpus(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  list(corpus, 0, "introducing").push(
    {
      id: place,
      name: "Fixture Tube",
      kind: "megastructure",
      map_status: "unmapped",
    },
    { id: species, name: "Fixture Snarks" },
  );
  list(corpus, 1, "updates").push(
    { entity_id: place, name: "Fixture River", aliases: ["Fixture Tube"] },
    { entity_id: species, name: "Fixture Folk", aliases: ["Fixture Snarks"] },
  );
  list(corpus, 2, "updates").push({
    entity_id: place,
    aliases: ["Fixture Tube", "Fixture Late Name"],
  });
  return corpus;
}

function found(world: NarrativeWorld, query: string): string[] {
  return buildNarrativeBrowserGroups(world, "chapter", query).flatMap((group) =>
    group.items.map((item) => item.entity.id),
  );
}

function chapterWith(record: Writable, key: string): Writable {
  return {
    chapter: "1.1",
    title: "Fixture",
    summary: "Fixture summary.",
    date: "2133",
    location_id: "location:sol",
    [key]: [record],
  };
}

describe("entity aliases schema", () => {
  const introductions: Writable[] = [
    { id: place, name: "Place", kind: "megastructure", map_status: "unmapped" },
    { id: species, name: "Species" },
    { id: "technology:fixture-tech", name: "Tech" },
    { id: "organization:fixture-org", name: "Org" },
    { id: "vessel:fixture-ship", name: "Ship" },
    { id: "event:fixture-event", name: "Event", date: "2133" },
  ];

  it("accepts aliases on every introduced entity type and its update", () => {
    for (const record of introductions) {
      expect(
        narrativeSchemaErrors(
          "chapter_source",
          chapterWith({ ...record, aliases: ["Old name"] }, "introducing"),
        ),
        String(record.id),
      ).toEqual([]);
      for (const aliases of [["Old name"], null])
        expect(
          narrativeSchemaErrors(
            "chapter_source",
            chapterWith({ entity_id: record.id, aliases }, "updates"),
          ),
          `${String(record.id)} update`,
        ).toEqual([]);
    }
  });

  it("rejects empty and duplicate aliases like a character's", () => {
    for (const record of introductions) {
      for (const aliases of [[""], ["Same", "Same"], "Not a list"])
        expect(
          narrativeSchemaErrors(
            "chapter_source",
            chapterWith({ ...record, aliases }, "introducing"),
          ),
          String(record.id),
        ).not.toEqual([]);
    }
  });
});

describe("aliases on renamed non-character entities", () => {
  it("keeps a renamed location and species findable by the old name", () => {
    const corpus = renamedCorpus();
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
    const world = generateNarrativeWorld(prepareNarrativeCorpus(corpus), "1.2");
    const river = world.entities.find((entity) => entity.id === place)!;
    expect(river.name).toBe("Fixture River");
    expect(river.aliases).toEqual(["Fixture Tube"]);
    expect(found(world, "fixture tube")).toEqual([place]);
    expect(found(world, "Fixture River")).toEqual([place]);
    expect(found(world, "snarks")).toEqual([species]);
  });

  it("respects Read through: a later alias is neither shown nor searchable", () => {
    const prepared = prepareNarrativeCorpus(renamedCorpus());
    const before = generateNarrativeWorld(prepared, "1.1");
    const tube = before.entities.find((entity) => entity.id === place)!;
    expect(tube.name).toBe("Fixture Tube");
    expect(tube).not.toHaveProperty("aliases");
    expect(found(before, "Fixture River")).toEqual([]);
    expect(found(before, "Fixture Folk")).toEqual([]);

    const atRename = generateNarrativeWorld(prepared, "1.2");
    expect(found(atRename, "late name")).toEqual([]);
    const later = generateNarrativeWorld(prepared, "1.3");
    expect(found(later, "late name")).toEqual([place]);
  });
});
