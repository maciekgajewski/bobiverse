import { describe, expect, it } from "vitest";
import {
  chronicleEntries,
  type ChronicleEntry,
} from "../../src/narrative/chronicle";
import {
  characterAncestors,
  characterOtherParent,
  generateNarrativeWorld,
  narrativeSchemaErrors,
  prepareNarrativeCorpus,
  validateNarrativeCorpus,
  type NarrativeCorpus,
  type NarrativeEntity,
} from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// ADR-0042: optional `other_parent_id`, the second direct biological parent.
// Every fixture is fictional; the parents are zero-state characters.

const kal = "character:fixture-kal";
const gina = "character:fixture-gina";
const maleb = "character:fixture-maleb";
const original = "character:fixture-original";

type Writable = Record<string, unknown>;

function corpusWithParents(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  (corpus.zeroState.entities as Writable[]).push(
    { id: kal, name: "Fixture Kal" },
    { id: gina, name: "Fixture Gina" },
    { id: original, name: "Fixture Original" },
  );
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

function withMaleb(extra: Writable = {}): NarrativeCorpus {
  const corpus = corpusWithParents();
  introductions(corpus, 0).push({
    id: maleb,
    name: "Fixture Maleb",
    parent_id: kal,
    other_parent_id: gina,
    ...extra,
  });
  return corpus;
}

function projected(
  corpus: NarrativeCorpus,
  readThrough: string,
  id: string,
): NarrativeEntity | undefined {
  return generateNarrativeWorld(
    prepareNarrativeCorpus(corpus),
    readThrough,
  ).entities.find((entity) => entity.id === id);
}

describe("other_parent_id (ADR-0042) schema", () => {
  const base = { id: maleb, name: "Fixture Maleb" };

  it("accepts it beside parent_id on an introduction", () => {
    expect(
      narrativeSchemaErrors("character", {
        ...base,
        parent_id: kal,
        other_parent_id: gina,
      }),
    ).toEqual([]);
  });

  it("rejects it without parent_id, and a malformed id", () => {
    expect(
      narrativeSchemaErrors("character", { ...base, other_parent_id: gina }),
    ).not.toEqual([]);
    expect(
      narrativeSchemaErrors("character", {
        ...base,
        parent_id: kal,
        other_parent_id: "technology:not-a-character",
      }),
    ).not.toEqual([]);
  });

  it("is always chapter-sourced: rejects it beside the genealogy supplement", () => {
    for (const source of ["chapter", "genealogy_supplement"]) {
      const errors = narrativeSchemaErrors("character", {
        ...base,
        parent_id: kal,
        parent_source: source,
        other_parent_id: gina,
      });
      expect(errors.length === 0, source).toBe(source === "chapter");
    }
    for (const source of ["chapter", "genealogy_supplement"]) {
      const errors = narrativeSchemaErrors("character_update", {
        entity_id: maleb,
        parent_id: kal,
        parent_source: source,
        other_parent_id: gina,
      });
      expect(errors.length === 0, source).toBe(source === "chapter");
    }
  });

  it("is nullable on an update, which counts as a change on its own", () => {
    expect(
      narrativeSchemaErrors("character_update", {
        entity_id: maleb,
        other_parent_id: null,
      }),
    ).toEqual([]);
    expect(
      narrativeSchemaErrors("character_update", {
        entity_id: maleb,
        other_parent_id: gina,
      }),
    ).toEqual([]);
    expect(
      narrativeSchemaErrors("character_update", {
        entity_id: maleb,
        other_parent_id: "location:earth",
      }),
    ).not.toEqual([]);
  });
});

describe("other_parent_id (ADR-0042) validation", () => {
  it("accepts two distinct parents on an introduction", () => {
    expect(() => validateNarrativeCorpus(withMaleb())).not.toThrow();
  });

  it("accepts a parent introduced earlier in the same chapter, and a later update", () => {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push(
      { id: gina + "-2", name: "Fixture Gina Two" },
      { id: maleb, name: "Fixture Maleb", parent_id: kal },
    );
    updates(corpus, 1).push({
      entity_id: maleb,
      other_parent_id: gina + "-2",
    });
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("rejects a target that does not exist", () => {
    const corpus = withMaleb({ other_parent_id: "character:fixture-nobody" });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Introduction ${maleb} references unavailable entity character:fixture-nobody.`,
    );
  });

  it("rejects an update target introduced in a later chapter", () => {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push({
      id: maleb,
      name: "Fixture Maleb",
      parent_id: kal,
    });
    updates(corpus, 1).push({
      entity_id: maleb,
      other_parent_id: "character:fixture-later",
    });
    introductions(corpus, 2).push({
      id: "character:fixture-later",
      name: "Later",
    });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Update ${maleb} references unavailable entity character:fixture-later.`,
    );
  });

  it("rejects it equal to parent_id or to the character", () => {
    expect(() =>
      validateNarrativeCorpus(withMaleb({ other_parent_id: kal })),
    ).toThrow(
      `Chapter 1.1: ${maleb} other_parent_id ${kal} must differ from the character and from its parent_id (ADR-0042).`,
    );
    // Itself, by an update (an introduction cannot name itself: unresolved).
    const self = withMaleb();
    updates(self, 1).push({ entity_id: maleb, other_parent_id: maleb });
    expect(() => validateNarrativeCorpus(self)).toThrow(
      `Chapter 1.2: ${maleb} other_parent_id ${maleb} must differ from the character and from its parent_id (ADR-0042).`,
    );
  });

  it("rejects an update that makes the two parents equal", () => {
    const corpus = withMaleb();
    updates(corpus, 1).push({ entity_id: maleb, parent_id: gina });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `Chapter 1.2: ${maleb} other_parent_id ${gina} must differ`,
    );
  });

  it("rejects it on a replicant, however the replicant_of arrives", () => {
    expect(() =>
      validateNarrativeCorpus(withMaleb({ replicant_of: original })),
    ).toThrow(
      `Chapter 1.1: ${maleb} is replicant_of ${original} and cannot have other_parent_id; a copy has one source state (ADR-0042).`,
    );
    const later = withMaleb();
    updates(later, 1).push({ entity_id: maleb, replicant_of: original });
    expect(() => validateNarrativeCorpus(later)).toThrow(
      `Chapter 1.2: ${maleb} is replicant_of ${original} and cannot have other_parent_id`,
    );
  });

  it("accepts it again once replicant_of is cleared", () => {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push({
      id: maleb,
      name: "Fixture Maleb",
      parent_id: kal,
      replicant_of: original,
    });
    updates(corpus, 1).push({
      entity_id: maleb,
      replicant_of: null,
      other_parent_id: gina,
    });
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("needs an effective parent_id: clearing parent_id alone fails, clearing both passes", () => {
    const alone = withMaleb();
    updates(alone, 1).push({ entity_id: maleb, parent_id: null });
    expect(() => validateNarrativeCorpus(alone)).toThrow(
      `Chapter 1.2: ${maleb} has other_parent_id ${gina} but no parent_id`,
    );
    const both = withMaleb();
    updates(both, 1).push({
      entity_id: maleb,
      parent_id: null,
      other_parent_id: null,
    });
    expect(() => validateNarrativeCorpus(both)).not.toThrow();
    const otherOnly = withMaleb();
    updates(otherOnly, 1).push({ entity_id: maleb, other_parent_id: null });
    expect(() => validateNarrativeCorpus(otherOnly)).not.toThrow();
  });

  it("rejects it on a zero-state character without parent_id, and accepts it with one", () => {
    const bad = corpusWithParents();
    (bad.zeroState.entities as Writable[]).push({
      id: "character:fixture-zero-child",
      name: "Zero Child",
      other_parent_id: gina,
    });
    expect(() => validateNarrativeCorpus(bad)).toThrow(
      "/entities/5 must have property parent_id when property other_parent_id is present",
    );
    const good = corpusWithParents();
    (good.zeroState.entities as Writable[]).push({
      id: "character:fixture-zero-child",
      name: "Zero Child",
      parent_id: kal,
      other_parent_id: gina,
    });
    expect(() => validateNarrativeCorpus(good)).not.toThrow();
  });

  it("is not inherited: a replicant parent or other parent forces nothing on its own", () => {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push(
      { id: "character:fixture-copy", name: "Copy", replicant_of: original },
      // The other parent is a replicant; the child needs no replicant_of.
      {
        id: maleb,
        name: "Fixture Maleb",
        parent_id: kal,
        other_parent_id: "character:fixture-copy",
      },
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
    // The ADR-0035 rule still keys on parent_id alone.
    const forced = corpusWithParents();
    introductions(forced, 0).push(
      { id: "character:fixture-copy", name: "Copy", replicant_of: original },
      {
        id: maleb,
        name: "Fixture Maleb",
        parent_id: "character:fixture-copy",
        other_parent_id: kal,
      },
    );
    expect(() => validateNarrativeCorpus(forced)).toThrow(
      `${maleb} has parent character:fixture-copy, which is replicant_of ${original}`,
    );
  });

  it("is a structural reference: a supplemental mention of the other parent is redundant", () => {
    // Structural-mention redundancy applies from chapter 1.14 on.
    const corpus = corpusWithParents();
    corpus.chapters.push({
      chapter: "1.14",
      title: "Fixture lineage",
      summary: "A fictional chapter for lineage tests.",
      date: "2200.9",
      location_id: "location:earth",
      introducing: [
        {
          id: maleb,
          name: "Fixture Maleb",
          parent_id: kal,
          other_parent_id: gina,
        },
      ],
      mentions: [gina],
    });
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      `supplemental mention target is already represented structurally in this chapter: ${gina}.`,
    );
    // Without other_parent_id the same mention is a legitimate supplement.
    delete (corpus.chapters[3]!.introducing as Writable[])[0]!.other_parent_id;
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });
});

describe("other_parent_id (ADR-0042) projection and ceilings", () => {
  it("follows Read through: absent before the chapter, written at it, replaced and cleared later", () => {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push({
      id: maleb,
      name: "Fixture Maleb",
      parent_id: kal,
    });
    updates(corpus, 1).push({ entity_id: maleb, other_parent_id: gina });
    updates(corpus, 2).push({ entity_id: maleb, other_parent_id: null });
    expect(projected(corpus, "1.1", maleb)).not.toHaveProperty(
      "other_parent_id",
    );
    expect(projected(corpus, "1.2", maleb)?.other_parent_id).toBe(gina);
    expect(projected(corpus, "1.3", maleb)).toHaveProperty(
      "other_parent_id",
      null,
    );
    // Identity, not condition: the soft ceiling does not cut it (2200.1 is
    // before 1.2's date 2200.2, yet a read 1.2 shows the write).
    const world = generateNarrativeWorld(
      prepareNarrativeCorpus(corpus),
      "1.2",
      "2200.0",
    );
    expect(
      world.entities.find((entity) => entity.id === maleb)?.other_parent_id,
    ).toBe(gina);
  });

  it("characterOtherParent returns only a resolvable second parent of a character with parent_id", () => {
    const corpus = withMaleb();
    const world = generateNarrativeWorld(prepareNarrativeCorpus(corpus), "1.1");
    expect(characterOtherParent(world, maleb)?.id).toBe(gina);
    expect(characterOtherParent(world, kal)).toBeUndefined();
    expect(
      characterOtherParent(world, "character:fixture-nobody"),
    ).toBeUndefined();
    // The other parent never joins the parent_id chain.
    expect(characterAncestors(world, maleb).map((entity) => entity.id)).toEqual(
      [kal],
    );

    const hand = (entities: NarrativeEntity[]) => ({
      entities,
      activity: [],
      view: { chapter: "1.1", display_date: "2200" },
    });
    const parent: NarrativeEntity = {
      id: kal,
      entity_type: "character",
      name: "Kal",
    };
    const child = (extra: Writable): NarrativeEntity => ({
      id: maleb,
      entity_type: "character",
      name: "Maleb",
      ...extra,
    });
    // A target not in the world (not read yet), no parent_id, equal ids and
    // a non-character target all show nothing.
    expect(
      characterOtherParent(
        hand([child({ parent_id: kal, other_parent_id: gina }), parent]),
        maleb,
      ),
    ).toBeUndefined();
    expect(
      characterOtherParent(
        hand([child({ other_parent_id: kal }), parent]),
        maleb,
      ),
    ).toBeUndefined();
    expect(
      characterOtherParent(
        hand([child({ parent_id: kal, other_parent_id: kal }), parent]),
        maleb,
      ),
    ).toBeUndefined();
    expect(
      characterOtherParent(
        hand([
          child({ parent_id: kal, other_parent_id: "location:earth" }),
          parent,
          {
            id: "location:earth",
            entity_type: "location",
            name: "Earth",
          },
        ]),
        maleb,
      ),
    ).toBeUndefined();
  });
});

describe("other_parent_id (ADR-0042) Chronicle", () => {
  function lines(entries: readonly ChronicleEntry[]): string[] {
    return entries.map(
      (entry) =>
        `${entry.sourceChapter ?? "-"} ${entry.date ?? "-"} ${entry.segments
          .map((segment) =>
            "text" in segment ? segment.text : `[${segment.name}]`,
          )
          .join("")}`,
    );
  }

  function prepared(birthDate?: string) {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push({
      id: maleb,
      name: "Fixture Maleb",
      parent_id: kal,
      other_parent_id: gina,
      ...(birthDate ? { birth_date: birthDate } : {}),
    });
    const lateChild = "character:fixture-late";
    introductions(corpus, 1).push({
      id: lateChild,
      name: "Fixture Late",
      parent_id: kal,
    });
    updates(corpus, 2).push({ entity_id: lateChild, other_parent_id: gina });
    return prepareNarrativeCorpus(corpus);
  }

  it("gives the child a second 'Child of' entry and the other parent a 'Child:' entry", () => {
    const corpus = prepared();
    const child = lines(chronicleEntries(corpus, "1.1", maleb)).filter((line) =>
      /Child of/.test(line),
    );
    expect(child).toEqual([
      "1.1 2200.0 Child of [Fixture Kal]",
      "1.1 2200.0 Child of [Fixture Gina]",
    ]);
    expect(
      lines(chronicleEntries(corpus, "1.1", gina)).filter((line) =>
        /Child:/.test(line),
      ),
    ).toEqual(["1.1 2200.0 Child: [Fixture Maleb]"]);
    expect(
      lines(chronicleEntries(corpus, "1.1", kal)).filter((line) =>
        /Child:/.test(line),
      ),
    ).toEqual(["1.1 2200.0 Child: [Fixture Maleb]"]);
  });

  it("dates both entries by birth_date when the child has one", () => {
    const corpus = prepared("2190-05");
    expect(
      lines(chronicleEntries(corpus, "1.1", maleb)).filter((line) =>
        /Child of/.test(line),
      ),
    ).toEqual([
      "1.1 2190-05 Child of [Fixture Kal]",
      "1.1 2190-05 Child of [Fixture Gina]",
    ]);
  });

  it("respects Read through: an other parent written by a later update shows only from then", () => {
    const corpus = prepared();
    const ginaChildren = (readThrough: string) =>
      lines(chronicleEntries(corpus, readThrough, gina)).filter((line) =>
        /Child:/.test(line),
      );
    expect(ginaChildren("1.2")).toEqual(["1.1 2200.0 Child: [Fixture Maleb]"]);
    expect(ginaChildren("1.3")).toEqual([
      "1.1 2200.0 Child: [Fixture Maleb]",
      expect.stringMatching(/^1\.3 .* Child: \[Fixture Late\]$/),
    ]);
  });

  it("does not add a duplicate entry when an update restates parent_id or other_parent_id", () => {
    const corpus = corpusWithParents();
    introductions(corpus, 0).push({
      id: maleb,
      name: "Fixture Maleb",
      parent_id: kal,
      other_parent_id: gina,
    });
    updates(corpus, 1).push({
      entity_id: maleb,
      parent_id: kal,
      other_parent_id: gina,
      current_state: "Unchanged lineage restated.",
    });
    const preparedCorpus = prepareNarrativeCorpus(corpus);
    expect(
      lines(chronicleEntries(preparedCorpus, "1.2", maleb)).filter((line) =>
        /Child of/.test(line),
      ),
    ).toEqual([
      "1.1 2200.0 Child of [Fixture Kal]",
      "1.1 2200.0 Child of [Fixture Gina]",
    ]);
    expect(
      lines(chronicleEntries(preparedCorpus, "1.2", kal)).filter((line) =>
        /Child:/.test(line),
      ),
    ).toEqual(["1.1 2200.0 Child: [Fixture Maleb]"]);
    expect(
      lines(chronicleEntries(preparedCorpus, "1.2", gina)).filter((line) =>
        /Child:/.test(line),
      ),
    ).toEqual(["1.1 2200.0 Child: [Fixture Maleb]"]);
  });

  it("adds a new entry when either parent field changes, and again after a clear", () => {
    const later = "character:fixture-later-parent";
    const corpus = corpusWithParents();
    introductions(corpus, 0).push(
      { id: later, name: "Fixture Later Parent" },
      {
        id: maleb,
        name: "Fixture Maleb",
        parent_id: kal,
        other_parent_id: gina,
      },
    );
    updates(corpus, 1).push({ entity_id: maleb, parent_id: later });
    updates(corpus, 2).push({
      entity_id: maleb,
      other_parent_id: null,
    });
    corpus.chapters.push({
      chapter: "1.4",
      title: "Fixture other parent again",
      summary: "A fictional chapter restores a second parent.",
      date: "2200.3",
      location_id: "location:earth",
      updates: [{ entity_id: maleb, other_parent_id: gina }],
    });
    const preparedCorpus = prepareNarrativeCorpus(corpus);
    expect(
      lines(chronicleEntries(preparedCorpus, "1.4", maleb)).filter((line) =>
        /Child of/.test(line),
      ),
    ).toEqual([
      "1.1 2200.0 Child of [Fixture Kal]",
      "1.1 2200.0 Child of [Fixture Gina]",
      "1.2 2200.2 Child of [Fixture Later Parent]",
      "1.4 2200.3 Child of [Fixture Gina]",
    ]);
    expect(
      lines(chronicleEntries(preparedCorpus, "1.4", later)).filter((line) =>
        /Child:/.test(line),
      ),
    ).toEqual(["1.2 2200.2 Child: [Fixture Maleb]"]);
  });
});
