import { describe, expect, it } from "vitest";
import { parseJsonDocument } from "../../src/narrative/json-source-map";
import { formatSchemaDiagnostics } from "../../src/narrative/schema-diagnostics";
import {
  generateNarrativeWorld,
  introductionMetadataKeys,
  projectableIntroduction,
  narrativeSchemaErrors,
  parentSources,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// ADR-0039: parent_source is provenance of a record's parent_id. Fictional data.

const parent = "character:fixture-parent";
const child = "character:fixture-child";

type Writable = Record<string, unknown>;

function corpusWithParent(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  (corpus.zeroState.entities as Writable[]).push({
    id: parent,
    name: "Fixture Parent",
  });
  return corpus;
}

function introductions(corpus: NarrativeCorpus, index: number): Writable[] {
  const chapter = corpus.chapters[index]!;
  chapter.introducing ??= [];
  return chapter.introducing as Writable[];
}

function updates(corpus: NarrativeCorpus, index: number): Writable[] {
  const chapter = corpus.chapters[index]!;
  chapter.updates ??= [];
  return chapter.updates as Writable[];
}

function chapterWith(record: Writable, key = "introducing"): Writable {
  return {
    chapter: "1.1",
    title: "Fixture",
    summary: "Fixture summary.",
    date: "2133",
    location_id: "location:sol",
    [key]: [record],
  };
}

describe("parent_source (ADR-0039) schema", () => {
  it("lists the two sources", () => {
    expect(parentSources).toEqual(["chapter", "genealogy_supplement"]);
  });

  it("accepts both values beside parent_id on an introduction", () => {
    for (const source of parentSources)
      expect(
        narrativeSchemaErrors(
          "chapter_source",
          chapterWith({
            id: child,
            name: "Child",
            parent_id: parent,
            parent_source: source,
          }),
        ),
      ).toEqual([]);
  });

  it("rejects an unknown value and parent_source without parent_id", () => {
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapterWith({
          id: child,
          name: "Child",
          parent_id: parent,
          parent_source: "guess",
        }),
      ),
    ).not.toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapterWith({
          id: child,
          name: "Child",
          parent_source: "chapter",
        }),
      ),
    ).not.toEqual([]);
  });

  it("on an update needs a non-null parent_id beside it", () => {
    const update = (record: Writable) =>
      narrativeSchemaErrors(
        "chapter_source",
        chapterWith({ entity_id: child, ...record }, "updates"),
      );
    expect(
      update({ parent_id: parent, parent_source: "genealogy_supplement" }),
    ).toEqual([]);
    expect(update({ parent_source: "chapter" })).not.toEqual([]);
    expect(update({ parent_source: "chapter", name: "Child" })).not.toEqual([]);
    expect(update({ parent_id: null, parent_source: "chapter" })).not.toEqual(
      [],
    );
    expect(update({ parent_id: null })).toEqual([]);
  });
});

describe("parent_source (ADR-0039) is provenance only", () => {
  it("validates and never reaches the projected world", () => {
    const corpus = corpusWithParent();
    introductions(corpus, 0).push({
      id: child,
      name: "Fixture Child",
      parent_id: parent,
      parent_source: "genealogy_supplement",
    });
    updates(corpus, 1).push({
      entity_id: child,
      parent_id: parent,
      parent_source: "chapter",
    });
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
    const prepared = prepareNarrativeCorpus(corpus);
    for (const chapter of ["1.1", "1.2"]) {
      const world = generateNarrativeWorld(prepared, chapter);
      const projected = world.entities.find((entity) => entity.id === child);
      expect(projected?.parent_id).toBe(parent);
      expect(projected).not.toHaveProperty("parent_source");
    }
  });

  it("projects the same world with and without parent_source", () => {
    const build = (withSource: boolean) => {
      const corpus = corpusWithParent();
      introductions(corpus, 0).push({
        id: child,
        name: "Fixture Child",
        parent_id: parent,
        ...(withSource ? { parent_source: "genealogy_supplement" } : {}),
      });
      return generateNarrativeWorld(prepareNarrativeCorpus(corpus), "1.2");
    };
    expect(build(true)).toEqual(build(false));
  });
});

describe("parent_source (ADR-0039) review follow-ups", () => {
  it("accepts an omitted source beside a non-null parent_id, on both records", () => {
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapterWith({ id: child, name: "Child", parent_id: parent }),
      ),
    ).toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapterWith({ entity_id: child, parent_id: parent }, "updates"),
      ),
    ).toEqual([]);
  });

  it("rejects an invalid source on an update", () => {
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapterWith(
          { entity_id: child, parent_id: parent, parent_source: "guess" },
          "updates",
        ),
      ),
    ).not.toEqual([]);
  });

  it("keeps parent_source off a projected zero-state character", () => {
    const corpus = corpusWithParent();
    (corpus.zeroState.entities as Writable[]).push({
      id: child,
      name: "Fixture Zero Child",
      parent_id: parent,
      parent_source: "genealogy_supplement",
    });
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
    const world = generateNarrativeWorld(prepareNarrativeCorpus(corpus), "1.1");
    const projected = world.entities.find((entity) => entity.id === child);
    expect(projected?.parent_id).toBe(parent);
    expect(projected).not.toHaveProperty("parent_source");
  });

  it("projectableIntroduction drops only the metadata keys, on a copy", () => {
    const source = {
      id: child,
      name: "Fixture Child",
      parent_id: parent,
      parent_source: "chapter",
    };
    const copy = projectableIntroduction(source);
    expect(copy).toEqual({
      id: child,
      name: "Fixture Child",
      parent_id: parent,
    });
    expect(source).toHaveProperty("parent_source", "chapter");
    expect(introductionMetadataKeys).toEqual([
      "id",
      "parent_source",
      "initial_destination_location_id",
      "course_change",
    ]);
    // ADR-0040: a transit introduction's turn fields are metadata as well.
    expect(
      projectableIntroduction({
        id: "location:transit",
        kind: "transit",
        initial_destination_location_id: "location:alpha",
        course_change: { turn: "late" },
        destination_location_id: "location:beta",
      }),
    ).toEqual({
      id: "location:transit",
      kind: "transit",
      destination_location_id: "location:beta",
    });
  });

  it("schema diagnostics list parent_source among the character properties", () => {
    const document = parseJsonDocument(`{
  "chapter": "1.1",
  "title": "Fixture chapter",
  "summary": "A fictional fixture.",
  "date": "2200",
  "location_id": "location:earth",
  "introducing": [
    { "id": "character:fixture-child", "name": "Child", "parent_sourc": "chapter" }
  ]
}`);
    const messages = formatSchemaDiagnostics(
      narrativeSchemaErrors("chapter_source", document.value),
      document.value,
      document.locations,
    ).map((diagnostic) => diagnostic.message);
    expect(messages.join("\n")).toContain("parent_source");
  });
});
