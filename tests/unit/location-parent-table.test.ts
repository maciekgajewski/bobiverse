import { describe, expect, it } from "vitest";
import {
  LOCATION_PARENT_TABLE,
  PENDING_LOCATION_PARENT_MIGRATIONS,
  carriesOrbitalOrder,
  locationParentViolation,
} from "../../src/narrative/location-parents";
import {
  generateNarrativeWorld,
  prepareNarrativeCorpus,
  preparedNarrativeChapters,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { createNarrativeFixtureCorpus } from "../fixtures/narrative";

// The shared semantic location parent table (docs/data-model-definition.md)
// with ADR-0041's orbiting locales. Fictional data except where a test names
// the two real allowlisted rows.

const kinds = [
  "star_system",
  "star",
  "planet",
  "dwarf_planet",
  "moon",
  "asteroid_belt",
  "kuiper_belt",
  "oort_cloud",
  "locale",
  "megastructure",
  "transit",
] as const;
const relations = [
  "member_of_system",
  "orbits",
  "located_on",
  "contained_in",
] as const;

// Expected allowed triples, written out as individual rows from
// docs/data-model-definition.md (shared semantic parent table) plus the
// accepted ADR-0041 locale-orbits rows and the megastructure inner-surface
// `located_on` decision. This is a flat list, not a grouping that follows
// LOCATION_PARENT_TABLE.
const allowed = new Set(
  [
    // Stars in a system
    ["star_system", "star", "member_of_system"],
    // Bodies that orbit a system or a star
    ["star_system", "planet", "orbits"],
    ["star_system", "dwarf_planet", "orbits"],
    ["star_system", "asteroid_belt", "orbits"],
    ["star_system", "kuiper_belt", "orbits"],
    ["star_system", "oort_cloud", "orbits"],
    ["star", "planet", "orbits"],
    ["star", "dwarf_planet", "orbits"],
    ["star", "asteroid_belt", "orbits"],
    ["star", "kuiper_belt", "orbits"],
    ["star", "oort_cloud", "orbits"],
    // Moons
    ["planet", "moon", "orbits"],
    ["dwarf_planet", "moon", "orbits"],
    // Megastructures
    ["star_system", "megastructure", "orbits"],
    ["star_system", "megastructure", "located_on"],
    ["star", "megastructure", "orbits"],
    ["star", "megastructure", "located_on"],
    ["planet", "megastructure", "orbits"],
    ["planet", "megastructure", "located_on"],
    ["dwarf_planet", "megastructure", "orbits"],
    ["dwarf_planet", "megastructure", "located_on"],
    ["moon", "megastructure", "orbits"],
    ["moon", "megastructure", "located_on"],
    ["asteroid_belt", "megastructure", "orbits"],
    ["asteroid_belt", "megastructure", "located_on"],
    ["kuiper_belt", "megastructure", "orbits"],
    ["kuiper_belt", "megastructure", "located_on"],
    ["oort_cloud", "megastructure", "orbits"],
    ["oort_cloud", "megastructure", "located_on"],
    ["megastructure", "megastructure", "contained_in"],
    // Locales (including ADR-0041 orbits, and located_on a megastructure)
    ["planet", "locale", "located_on"],
    ["planet", "locale", "orbits"],
    ["dwarf_planet", "locale", "located_on"],
    ["dwarf_planet", "locale", "orbits"],
    ["moon", "locale", "located_on"],
    ["moon", "locale", "orbits"],
    ["star_system", "locale", "orbits"],
    ["star", "locale", "orbits"],
    ["megastructure", "locale", "contained_in"],
    ["megastructure", "locale", "located_on"],
    ["locale", "locale", "contained_in"],
  ].map(([parent, child, relation]) => `${parent}|${child}|${relation}`),
);

describe("location parent table", () => {
  it("allows exactly the documented (parent kind, child kind, relation) triples", () => {
    let checked = 0;
    for (const parent of kinds)
      for (const child of kinds)
        for (const relation of relations) {
          const violation = locationParentViolation(
            {
              id: "location:fixture-child",
              kind: child,
              parent_relation: relation,
            },
            { id: "location:fixture-parent", kind: parent },
            [],
          );
          const expected = allowed.has(`${parent}|${child}|${relation}`);
          expect(violation === null, `${parent} → ${child} ${relation}`).toBe(
            expected,
          );
          checked += 1;
        }
    // 11 location kinds × 11 kinds × 4 relations = 484, not a larger product.
    expect(kinds).toHaveLength(11);
    expect(relations).toHaveLength(4);
    expect(checked).toBe(484);
    expect(LOCATION_PARENT_TABLE.length).toBeGreaterThan(0);
  });

  it("names the child, parent, kinds and the relation that would be valid", () => {
    expect(
      locationParentViolation(
        {
          id: "location:fixture-station",
          kind: "locale",
          parent_relation: "orbits",
        },
        { id: "location:fixture-belt", kind: "asteroid_belt" },
        [],
      ),
    ).toBe(
      "location:fixture-station (kind locale) cannot have parent location:fixture-belt (kind asteroid_belt) with parent_relation orbits: the location parent table has no asteroid_belt → locale row.",
    );
    expect(
      locationParentViolation(
        {
          id: "location:fixture-town",
          kind: "locale",
          parent_relation: "located_on",
        },
        { id: "location:fixture-ring", kind: "locale" },
        [],
      ),
    ).toBe(
      "location:fixture-town (kind locale) under location:fixture-ring (kind locale) must have parent_relation contained_in, not located_on.",
    );
  });

  it("exempts only orbiting locales from carrying an orbital_order", () => {
    const orbiting = {
      parent_relation: "orbits",
      parent_location_id: "location:sol",
    };
    expect(carriesOrbitalOrder({ ...orbiting, kind: "planet" })).toBe(true);
    expect(carriesOrbitalOrder({ ...orbiting, kind: "megastructure" })).toBe(
      true,
    );
    expect(carriesOrbitalOrder({ ...orbiting, kind: "locale" })).toBe(false);
    expect(
      carriesOrbitalOrder({
        kind: "planet",
        parent_relation: "located_on",
        parent_location_id: "location:sol",
      }),
    ).toBe(false);
  });
});

function withLocations(...locations: Record<string, unknown>[]) {
  const corpus = createNarrativeFixtureCorpus();
  corpus.chapters[0]!.introducing = [
    ...(corpus.chapters[0]!.introducing as unknown[]),
    ...locations,
  ];
  return corpus;
}

const fixtureDwarf = {
  id: "location:fixture-dwarf",
  name: "Fixture Dwarf",
  kind: "dwarf_planet",
  parent_location_id: "location:sol",
  parent_relation: "orbits",
};
const fixtureMega = {
  id: "location:fixture-mega",
  name: "Fixture Megastructure",
  kind: "megastructure",
  parent_location_id: "location:sol",
  parent_relation: "orbits",
};

function locale(
  id: string,
  parent: string,
  relation: string,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    name: id,
    kind: "locale",
    parent_location_id: parent,
    parent_relation: relation,
    ...extra,
  };
}

describe("location parent table in the corpus (ADR-0041)", () => {
  it("accepts an orbiting locale under a system, star, planet, dwarf planet and moon", () => {
    for (const parent of [
      "location:solar-system",
      "location:sol",
      "location:earth",
      "location:moon",
      "location:fixture-dwarf",
    ]) {
      const corpus = withLocations(
        fixtureDwarf,
        locale("location:fixture-station", parent, "orbits"),
      );
      expect(() => validateNarrativeCorpus(corpus), parent).not.toThrow();
    }
  });

  it("keeps located_on valid for a locale on a planet or moon, and contained_in for a locale", () => {
    const corpus = withLocations(
      locale("location:fixture-surface", "location:earth", "located_on"),
      locale("location:fixture-lunar", "location:moon", "located_on"),
      locale(
        "location:fixture-room",
        "location:fixture-surface",
        "contained_in",
      ),
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("accepts a locale on a megastructure's inner surface (located_on) or inside it (contained_in)", () => {
    const corpus = withLocations(
      fixtureMega,
      locale("location:fixture-inner", "location:fixture-mega", "located_on"),
      locale("location:fixture-hall", "location:fixture-mega", "contained_in"),
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("gives an orbiting locale no orbital_order and leaves its siblings' sequence alone", () => {
    const corpus = withLocations(
      locale("location:fixture-station", "location:sol", "orbits"),
      {
        id: "location:fixture-planet",
        name: "Fixture Planet",
        kind: "planet",
        parent_location_id: "location:sol",
        parent_relation: "orbits",
      },
    );
    const prepared = prepareNarrativeCorpus(corpus);
    validateNarrativeCorpus(corpus);
    const world = generateNarrativeWorld(prepared, "1.1");
    const byId = new Map(world.entities.map((entity) => [entity.id, entity]));
    const station = byId.get("location:fixture-station")!;
    expect(station.parent_relation).toBe("orbits");
    expect(Object.hasOwn(station, "orbital_order")).toBe(false);
    // The planet follows the eleven seeded orbital children: 11 × 1024 + 1024.
    const orders = (byId.get("location:sol")!.child_ids as string[]).map(
      (id) => byId.get(id)!.orbital_order,
    );
    expect(orders.filter((order) => order === undefined)).toHaveLength(1);
    expect(byId.get("location:fixture-planet")?.orbital_order).toBe(12 * 1024);
    expect(byId.get("location:sol")!.child_ids).toContain(
      "location:fixture-station",
    );
  });

  it("drops a retained orbital_order when a planet becomes an orbiting locale", () => {
    const corpus = withLocations({
      id: "location:fixture-body",
      name: "Fixture Body",
      kind: "planet",
      parent_location_id: "location:sol",
      parent_relation: "orbits",
    });
    corpus.chapters[1]!.updates = [
      { entity_id: "location:fixture-body", kind: "locale" },
    ];
    validateNarrativeCorpus(corpus);
    const world = generateNarrativeWorld(prepareNarrativeCorpus(corpus), "1.2");
    const body = world.entities.find(
      (entity) => entity.id === "location:fixture-body",
    )!;
    expect(body.kind).toBe("locale");
    expect(Object.hasOwn(body, "orbital_order")).toBe(false);
  });

  it("rejects an explicit orbital_order on an orbiting locale", () => {
    const corpus = withLocations(
      locale("location:fixture-station", "location:sol", "orbits", {
        orbital_order: 2048,
      }),
    );
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      "orbital_order is not allowed on orbiting locale location:fixture-station",
    );
  });

  it.each([
    ["a belt", "location:asteroid-belt", "orbits"],
    ["the Oort cloud", "location:oort-cloud", "orbits"],
    ["a star", "location:sol", "located_on"],
    ["a star", "location:sol", "contained_in"],
    ["a system", "location:solar-system", "located_on"],
    ["a planet", "location:earth", "contained_in"],
    ["a locale", "location:fixture-surface", "orbits"],
    ["a locale", "location:fixture-surface", "located_on"],
  ])("rejects a locale under %s with %s", (_label, parent, relation) => {
    const corpus = withLocations(
      locale("location:fixture-surface", "location:earth", "located_on"),
      locale("location:fixture-bad", parent, relation),
    );
    // A locale cannot be its own sibling's duplicate; the surface locale is
    // only a parent here.
    if (parent === "location:fixture-surface" && relation === "located_on")
      expect(() => validateNarrativeCorpus(corpus)).toThrow(
        "location:fixture-bad (kind locale) under location:fixture-surface (kind locale) must have parent_relation contained_in, not located_on.",
      );
    else expect(() => validateNarrativeCorpus(corpus)).toThrow(/fixture-bad/);
  });

  it("rejects the other non-locale rows that were documented but unenforced", () => {
    const planetOnPlanet = withLocations({
      id: "location:fixture-bad",
      name: "Fixture Bad",
      kind: "moon",
      parent_location_id: "location:sol",
      parent_relation: "orbits",
    });
    expect(() => validateNarrativeCorpus(planetOnPlanet)).toThrow(
      "location:fixture-bad (kind moon) cannot have parent location:sol (kind star) with parent_relation orbits: the location parent table has no star → moon row.",
    );
    const planetUnderPlanet = withLocations({
      id: "location:fixture-bad",
      name: "Fixture Bad",
      kind: "planet",
      parent_location_id: "location:earth",
      parent_relation: "orbits",
    });
    expect(() => validateNarrativeCorpus(planetUnderPlanet)).toThrow(
      "location:fixture-bad (kind planet) cannot have parent location:earth (kind planet)",
    );
    const wrongRelation = withLocations({
      id: "location:fixture-bad",
      name: "Fixture Bad",
      kind: "planet",
      parent_location_id: "location:sol",
      parent_relation: "located_on",
    });
    expect(() => validateNarrativeCorpus(wrongRelation)).toThrow(
      "location:fixture-bad (kind planet) under location:sol (kind star) must have parent_relation orbits, not located_on.",
    );
  });

  it("checks a kind or parent change made by an update", () => {
    const corpus = withLocations(
      locale("location:fixture-station", "location:sol", "orbits"),
    );
    corpus.chapters[1]!.updates = [
      {
        entity_id: "location:fixture-station",
        parent_location_id: "location:asteroid-belt",
        parent_relation: "orbits",
      },
    ];
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      "Chapter 1.2 /locations: projection at",
    );
  });

  it("rejects existing children when an update changes the parent's kind", () => {
    const corpus = withLocations(
      {
        id: "location:fixture-body",
        name: "Fixture Body",
        kind: "planet",
        parent_location_id: "location:sol",
        parent_relation: "orbits",
      },
      locale("location:fixture-station", "location:fixture-body", "located_on"),
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
    corpus.chapters[1]!.updates = [
      { entity_id: "location:fixture-body", kind: "asteroid_belt" },
    ];
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      "location:fixture-station (kind locale) cannot have parent location:fixture-body (kind asteroid_belt) with parent_relation located_on: the location parent table has no asteroid_belt → locale row.",
    );
  });
});

describe("pending location parent migrations (temporary allowlist)", () => {
  const bill = "location:bill-skunkworks";
  const newholme = "location:newholme";
  const epsilon = "location:epsilon-eridani";
  const pavonis = "location:gamma-pavonis";

  function corpusWithSystems(): NarrativeCorpus {
    const corpus = createNarrativeFixtureCorpus();
    corpus.knownAstronomyObjectIds = [
      "sol",
      "epsilon-eridani",
      "gamma-pavonis",
    ];
    corpus.chapters[0]!.introducing = [
      ...(corpus.chapters[0]!.introducing as unknown[]),
      {
        id: epsilon,
        name: "Epsilon Eridani",
        kind: "star_system",
        astronomy_object_id: "epsilon-eridani",
      },
      {
        id: pavonis,
        name: "Gamma Pavonis",
        kind: "star_system",
        astronomy_object_id: "gamma-pavonis",
      },
      {
        id: "location:fixture-mapped-system",
        name: "Fixture Mapped System",
        kind: "star_system",
        astronomy_object_id: "sol",
      },
    ];
    return corpus;
  }
  function plus(
    corpus: NarrativeCorpus,
    ...locations: Record<string, unknown>[]
  ) {
    corpus.chapters[0]!.introducing = [
      ...(corpus.chapters[0]!.introducing as unknown[]),
      ...locations,
    ];
    return corpus;
  }

  it("lists exactly the two known rows, each still a table violation", () => {
    expect(
      PENDING_LOCATION_PARENT_MIGRATIONS.map(
        ({ id, parent_location_id, parent_relation }) => [
          id,
          parent_location_id,
          parent_relation,
        ],
      ),
    ).toEqual([
      [bill, epsilon, "located_on"],
      [newholme, pavonis, "contained_in"],
    ]);
    // Without the allowlist both rows break the table, so it hides real
    // violations only for those two entities.
    expect(
      locationParentViolation(
        { id: bill, kind: "locale", parent_relation: "located_on" },
        { id: epsilon, kind: "star_system" },
        [],
      ),
    ).not.toBeNull();
    expect(
      locationParentViolation(
        { id: newholme, kind: "locale", parent_relation: "contained_in" },
        { id: pavonis, kind: "star_system" },
        [],
      ),
    ).not.toBeNull();
  });

  it("accepts the two rows exactly as they stand in the data", () => {
    const corpus = plus(
      corpusWithSystems(),
      locale(bill, epsilon, "located_on"),
      locale(newholme, pavonis, "contained_in"),
    );
    expect(() => validateNarrativeCorpus(corpus)).not.toThrow();
  });

  it("hides nothing else: other parent, relation, entity or kind still fail", () => {
    const rejected: Array<[string, Record<string, unknown>[]]> = [
      [
        "same entity, other system",
        [locale(bill, "location:fixture-mapped-system", "located_on")],
      ],
      ["same entity, other relation", [locale(bill, epsilon, "contained_in")]],
      [
        "same entity, orbit relation under another system",
        [locale(newholme, epsilon, "contained_in")],
      ],
      [
        "other entity, same parent and relation",
        [locale("location:fixture-other", epsilon, "located_on")],
      ],
      [
        "other entity under the other system",
        [locale("location:fixture-other", pavonis, "contained_in")],
      ],
      [
        "same id and parent but another kind",
        [
          {
            id: bill,
            name: "Bill",
            kind: "planet",
            parent_location_id: epsilon,
            parent_relation: "located_on",
          },
        ],
      ],
    ];
    for (const [label, locations] of rejected) {
      const corpus = plus(corpusWithSystems(), ...locations);
      expect(() => validateNarrativeCorpus(corpus), label).toThrow(
        /parent_relation|cannot have parent|must have parent_relation/,
      );
    }
  });

  it("has no stale entry: each row still suppresses a real violation in the latest projection", () => {
    // An introduction-only check would stay green if an update re-parented
    // the row and left the allowlist entry dead. The latest-chapter
    // projection is the effective parent and relation; those must still
    // match the entry and still violate the table without the allowlist.
    const corpus = narrativeCorpus!;
    const last = preparedNarrativeChapters(corpus).at(-1);
    expect(last?.chapter, "latest chapter").toBeTruthy();
    const world = generateNarrativeWorld(corpus, String(last!.chapter));
    const byId = new Map(world.entities.map((entity) => [entity.id, entity]));
    expect(PENDING_LOCATION_PARENT_MIGRATIONS.length).toBeGreaterThan(0);
    for (const entry of PENDING_LOCATION_PARENT_MIGRATIONS) {
      const child = byId.get(entry.id);
      const parent = byId.get(entry.parent_location_id);
      expect(child, entry.id).toMatchObject({
        kind: entry.kind,
        parent_location_id: entry.parent_location_id,
        parent_relation: entry.parent_relation,
      });
      expect(parent, entry.parent_location_id).toMatchObject({
        kind: entry.parent_kind,
      });
      expect(
        locationParentViolation(child!, parent!, []),
        `${entry.id} should still violate the table`,
      ).not.toBeNull();
    }
  });
});
