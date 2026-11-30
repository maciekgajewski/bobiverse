import { describe, expect, it } from "vitest";
import {
  generateNarrativeWorld,
  narrativeSchemaErrors,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type NarrativeCorpus,
  type NarrativeEntity,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// ADR-0035: `replicant_of` names the original a character is a replicant of.
// Every fixture here is fictional; the original is a zero-state character.

const original = "character:fixture-original";
const first = "character:fixture-first-copy";
const second = "character:fixture-second-copy";
const alex = "character:fixture-alex";

type Writable = Record<string, unknown>;

function corpusWithOriginal(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  (corpus.zeroState.entities as Writable[]).push({
    id: original,
    name: "Fixture Original",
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

function alexUpdate(corpus: NarrativeCorpus, index: number): Writable {
  const existing = updates(corpus, index).find(
    (update) => update.entity_id === alex,
  );
  if (existing) return existing;
  const update: Writable = { entity_id: alex };
  updates(corpus, index).push(update);
  return update;
}

function projected(
  world: { entities: NarrativeEntity[] },
  id: string,
): NarrativeEntity | undefined {
  return world.entities.find((entity) => entity.id === id);
}

describe("replicant_of (ADR-0035) validation", () => {
  it("accepts a replicant without parent_id and a copy that inherits the line", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).push(
      // Like Jacques: a replicant whose copy source the book does not name.
      { id: first, name: "Fixture First Copy", replicant_of: original },
      {
        id: second,
        name: "Fixture Second Copy",
        parent_id: first,
        replicant_of: original,
      },
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("accepts a copy whose parent is the original itself", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).push({
      id: first,
      name: "Fixture First Copy",
      parent_id: original,
      replicant_of: original,
    });
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("leaves characters without replicant_of unchanged, including parent chains", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).push({
      id: first,
      name: "Fixture Biological Child",
      parent_id: original,
    });
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("rejects a missing target", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).find(
      (entity) => entity.id === alex,
    )!.replicant_of = "character:fixture-nobody";
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      "Introduction character:fixture-alex references unavailable entity character:fixture-nobody.",
    );
  });

  it("rejects a target introduced later in reading order", () => {
    const corpus = corpusWithOriginal();
    alexUpdate(corpus, 1).replicant_of = first;
    introductions(corpus, 2).push({ id: first, name: "Fixture Later" });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Update ${alex} references unavailable entity ${first}.`,
    );
  });

  it("accepts a target introduced earlier in the same chapter", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 1).push({ id: first, name: "Fixture Same Chapter" });
    alexUpdate(corpus, 1).replicant_of = first;
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("rejects a character that is replicant_of itself", () => {
    const corpus = corpusWithOriginal();
    alexUpdate(corpus, 1).replicant_of = alex;
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Chapter 1.2: ${alex} cannot be replicant_of itself (ADR-0035).`,
    );
  });

  it("rejects a target that is itself a replicant", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).push(
      { id: first, name: "Fixture First Copy", replicant_of: original },
      { id: second, name: "Fixture Second Copy", replicant_of: first },
    );
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Chapter 1.1: ${second} is replicant_of ${first}, which is itself replicant_of ${original}; the target must be an original (ADR-0035).`,
    );
  });

  it("rejects a target that becomes a replicant in a later chapter", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).push({ id: first, name: "Fixture First" });
    alexUpdate(corpus, 1).replicant_of = first;
    updates(corpus, 2).push({ entity_id: first, replicant_of: original });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Chapter 1.3: ${alex} is replicant_of ${first}, which is itself replicant_of ${original}; the target must be an original (ADR-0035).`,
    );
  });

  it("rejects a copy of a replicant without the inherited replicant_of", () => {
    const corpus = corpusWithOriginal();
    introductions(corpus, 0).push(
      { id: first, name: "Fixture First Copy", replicant_of: original },
      { id: second, name: "Fixture Second Copy", parent_id: first },
    );
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Chapter 1.1: ${second} has parent ${first}, which is replicant_of ${original}, so ${second} must also be replicant_of ${original} (ADR-0035).`,
    );
  });

  it("rejects a copy of a replicant with a different replicant_of", () => {
    const corpus = corpusWithOriginal();
    (corpus.zeroState.entities as Writable[]).push({
      id: "character:fixture-other-original",
      name: "Fixture Other Original",
    });
    introductions(corpus, 0).push(
      { id: first, name: "Fixture First Copy", replicant_of: original },
      {
        id: second,
        name: "Fixture Second Copy",
        parent_id: first,
        replicant_of: "character:fixture-other-original",
      },
    );
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `${second} has parent ${first}, which is replicant_of ${original}`,
    );
  });

  it("requires children to carry a line revealed later by the end of that chapter", () => {
    const missing = corpusWithOriginal();
    // The parent is introduced first in 1.1, before alex names it.
    introductions(missing, 0).unshift({ id: first, name: "Fixture First" });
    introductions(missing, 0).find((entity) => entity.id === alex)!.parent_id =
      first;
    updates(missing, 1).push({ entity_id: first, replicant_of: original });
    expect(() => validateNarrativeCorpus(missing)).toThrow(
      `Chapter 1.2: ${alex} has parent ${first}, which is replicant_of ${original}, so ${alex} must also be replicant_of ${original} (ADR-0035).`,
    );

    const fixed = structuredClone(missing);
    alexUpdate(fixed, 1).replicant_of = original;
    expect(() => validateNarrativeCorpus(fixed)).not.toThrow();
  });

  it("validates zero-state replicant_of with whole-snapshot resolution", () => {
    const corpus = createNarrativeFixtureCorpus();
    (corpus.zeroState.entities as Writable[]).push(
      { id: first, name: "Fixture First", replicant_of: original },
      { id: original, name: "Fixture Original" },
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();

    const self = createNarrativeFixtureCorpus();
    (self.zeroState.entities as Writable[]).push({
      id: first,
      name: "Fixture First",
      replicant_of: first,
    });
    expect(() => validateNarrativeCorpus(self)).toThrow(
      `Zero state: ${first} cannot be replicant_of itself (ADR-0035).`,
    );
  });

  it("does not make the original a structural mention target", () => {
    const corpus = corpusWithOriginal();
    // Chapter 1.14+ rules are not exercised by the fixture, so assert the
    // weaker contract: a mention of the original beside a replicant_of write
    // still validates.
    introductions(corpus, 0).push({
      id: first,
      name: "Fixture First",
      replicant_of: original,
    });
    corpus.chapters[0]!.mentions = [original];
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("enforces the schema shape", () => {
    const chapter = (introduced: Writable, update?: Writable) => ({
      chapter: "1.1",
      title: "Fixture schema",
      summary: "A fictional schema-validation fixture.",
      date: "2200",
      location_id: "location:earth",
      introducing: [introduced],
      ...(update ? { updates: [update] } : {}),
    });
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapter({
          id: first,
          name: "Fixture",
          replicant_of: "technology:not-a-character",
        }),
      ),
    ).not.toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapter({ id: first, name: "Fixture", replicant_of: original }),
      ),
    ).toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapter(
          { id: second, name: "Fixture" },
          { entity_id: first, replicant_of: original },
        ),
      ),
    ).toEqual([]);
    expect(
      narrativeSchemaErrors(
        "chapter_source",
        chapter(
          { id: second, name: "Fixture" },
          { entity_id: first, replicant_of: null },
        ),
      ),
    ).toEqual([]);
  });
});

describe("replicant_of (ADR-0035) projection", () => {
  function revealedInChapter12(): NarrativeCorpus {
    const corpus = corpusWithOriginal();
    alexUpdate(corpus, 1).replicant_of = original;
    validateNarrativeCorpus(corpus);
    return corpus;
  }

  it("is hidden at a Read through before the revealing chapter", () => {
    const prepared = prepareNarrativeCorpus(revealedInChapter12());
    const world = generateNarrativeWorld(prepared, "1.1");
    expect(projected(world, alex)).toBeDefined();
    expect(projected(world, alex)!.replicant_of).toBeUndefined();
  });

  it("shows from the revealing chapter at every soft ceiling (hard ceiling only)", () => {
    const prepared = prepareNarrativeCorpus(revealedInChapter12());
    expect(
      projected(generateNarrativeWorld(prepared, "1.2"), alex)!.replicant_of,
    ).toBe(original);
    // Chapter 1.3 is set before 1.2's date (2200.1 < 2200.2).
    expect(
      projected(generateNarrativeWorld(prepared, "1.3"), alex)!.replicant_of,
    ).toBe(original);
    // An earlier soft ceiling than the revealing chapter's date.
    expect(
      projected(
        generateNarrativeWorld(prepared, {
          readThrough: "1.2",
          softCeiling: "2200.0",
        }),
        alex,
      )!.replicant_of,
    ).toBe(original);
  });

  it("can be cleared by a later update", () => {
    const corpus = revealedInChapter12();
    alexUpdate(corpus, 2).replicant_of = null;
    validateNarrativeCorpus(corpus);
    const prepared = prepareNarrativeCorpus(corpus);
    expect(
      projected(generateNarrativeWorld(prepared, "1.3"), alex)!.replicant_of ??
        null,
    ).toBeNull();
  });
});
