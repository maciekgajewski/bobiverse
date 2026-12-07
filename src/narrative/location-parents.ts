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

/** A message for a parent/child pair the table forbids, or null when it is allowed. */
export function locationParentViolation(
  child: Readonly<Record<string, unknown>> & { id: string },
  parent: Readonly<Record<string, unknown>> & { id: string },
): string | null {
  const relation = child.parent_relation;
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

const LOCATION_PARENT_RELATION_LABELS = {
  orbits: "Orbits",
  located_on: "Located on",
  contained_in: "Contained in",
  member_of_system: "Member of system",
} as const satisfies Record<LocationParentRelation, string>;

/**
 * Inspector row label for a location's `parent_relation`. The four documented
 * relations (data-model parent table and ADR-0041) get their vocabulary as
 * sentence-case labels: "Orbits", "Located on", "Contained in", and
 * "Member of system". A new `LocationParentRelation` value fails typecheck
 * until it has a label here. Any missing or unknown runtime value still falls
 * back to "Parent", so a fixture or a defensive render never invents a
 * relation the projection did not supply.
 */
export function locationParentRelationLabel(relation: unknown): string {
  if (
    typeof relation === "string" &&
    relation in LOCATION_PARENT_RELATION_LABELS
  ) {
    return LOCATION_PARENT_RELATION_LABELS[relation as LocationParentRelation];
  }
  return "Parent";
}
