/**
 * The shared semantic location parent table (`docs/data-model-definition.md`,
 * "shared semantic parent table"; ADR-0041 for orbiting locales). Every
 * effective non-root location's `(parent kind, child kind, parent_relation)`
 * must be one of its rows. The chapter schema does not encode these pairs, so
 * the projection check in `model.ts` enforces them at every Read through.
 */

export type LocationParentRelation =
  "member_of_system" | "orbits" | "located_on" | "contained_in";

interface LocationParentRule {
  readonly parents: readonly string[];
  readonly children: readonly string[];
  readonly relations: readonly LocationParentRelation[];
}

const belts = ["asteroid_belt", "kuiper_belt", "oort_cloud"] as const;

export const LOCATION_PARENT_TABLE: readonly LocationParentRule[] = [
  {
    parents: ["star_system"],
    children: ["star"],
    relations: ["member_of_system"],
  },
  {
    parents: ["star_system", "star"],
    children: ["planet", "dwarf_planet", ...belts],
    relations: ["orbits"],
  },
  {
    parents: ["star_system", "star"],
    children: ["megastructure"],
    relations: ["orbits", "located_on"],
  },
  {
    parents: ["planet", "dwarf_planet"],
    children: ["moon"],
    relations: ["orbits"],
  },
  {
    parents: ["planet", "dwarf_planet", "moon", ...belts],
    children: ["megastructure"],
    relations: ["orbits", "located_on"],
  },
  // ADR-0041: a locale may orbit a system, star, planet, dwarf planet or moon
  // (never a belt or Oort cloud); `located_on` stays valid for the bodies.
  {
    parents: ["star_system", "star"],
    children: ["locale"],
    relations: ["orbits"],
  },
  {
    parents: ["planet", "dwarf_planet", "moon"],
    children: ["locale"],
    relations: ["located_on", "orbits"],
  },
  {
    parents: ["megastructure"],
    children: ["locale", "megastructure"],
    relations: ["contained_in"],
  },
  // A locale on the inner surface of a megastructure (the 4.x topopolis
  // locales) may also be `located_on` it.
  {
    parents: ["megastructure"],
    children: ["locale"],
    relations: ["located_on"],
  },
  { parents: ["locale"], children: ["locale"], relations: ["contained_in"] },
];

/**
 * TEMPORARY allowlist of the two existing rows that break the table. Each
 * entry names the child, its exact violating parent and relation, so it hides
 * nothing else (not another parent, relation or entity). The Extractor
 * re-parents both in the data migration that follows BE-32 (together with the
 * 4.16 orbits and Maleb's `other_parent_id` edits); that change removes this
 * list.
 */
export const PENDING_LOCATION_PARENT_MIGRATIONS: readonly {
  readonly id: string;
  readonly kind: string;
  readonly parent_location_id: string;
  readonly parent_kind: string;
  readonly parent_relation: LocationParentRelation;
  readonly reason: string;
}[] = [
  {
    // 1.17: a locale `located_on` a star system.
    id: "location:bill-skunkworks",
    kind: "locale",
    parent_location_id: "location:epsilon-eridani",
    parent_kind: "star_system",
    parent_relation: "located_on",
    reason: "pending Extractor re-parent (ADR-0041 follow-up)",
  },
  {
    // 4.41: a locale `contained_in` a star system.
    id: "location:newholme",
    kind: "locale",
    parent_location_id: "location:gamma-pavonis",
    parent_kind: "star_system",
    parent_relation: "contained_in",
    reason: "pending Extractor re-parent (ADR-0041 follow-up)",
  },
];

/** A message for a parent/child pair the table forbids, or null when it is allowed. */
export function locationParentViolation(
  child: Readonly<Record<string, unknown>> & { id: string },
  parent: Readonly<Record<string, unknown>> & { id: string },
  pending: typeof PENDING_LOCATION_PARENT_MIGRATIONS = PENDING_LOCATION_PARENT_MIGRATIONS,
): string | null {
  const relation = child.parent_relation;
  if (
    pending.some(
      (entry) =>
        entry.id === child.id &&
        entry.kind === child.kind &&
        entry.parent_location_id === parent.id &&
        entry.parent_kind === parent.kind &&
        entry.parent_relation === relation,
    )
  )
    return null;
  const rows = LOCATION_PARENT_TABLE.filter(
    (rule) =>
      rule.parents.includes(String(parent.kind)) &&
      rule.children.includes(String(child.kind)),
  );
  if (
    rows.some((rule) => rule.relations.some((allowed) => allowed === relation))
  )
    return null;
  const allowed = rows.flatMap((rule) => rule.relations);
  return allowed.length === 0
    ? `${child.id} (kind ${String(child.kind)}) cannot have parent ${parent.id} (kind ${String(parent.kind)}) with parent_relation ${String(relation)}: the location parent table has no ${String(parent.kind)} → ${String(child.kind)} row.`
    : `${child.id} (kind ${String(child.kind)}) under ${parent.id} (kind ${String(parent.kind)}) must have parent_relation ${[...new Set(allowed)].join(" or ")}, not ${String(relation)}.`;
}

/**
 * ADR-0041: an orbiting locale has no `orbital_order`, so it never shares the
 * orbital sequence of the planets and belts beside it. Every other orbiting
 * kind keeps one.
 */
export function carriesOrbitalOrder(
  location: Readonly<Record<string, unknown>>,
): boolean {
  return (
    location.parent_relation === "orbits" &&
    typeof location.parent_location_id === "string" &&
    location.kind !== "locale"
  );
}
