# ADR-0041: locales that orbit within a star system

Status: Accepted
Date: 2026-12-06

Accepted 2026-12-06 by Maciej ("Accept both as recommended"),
relayed by the Piotr Developer Manager at 12:32 (Europe/Warsaw), as proposed at
`49c62e9` with these decisions:

1. Allowed parents of a `locale` with `parent_relation: "orbits"` are
   `star_system`, `star`, `planet`, `dwarf_planet` or `moon`. Belts and Oort
   clouds are never parents of a locale.
2. The validator enforces the whole documented parent table, closing the
   docs/code gap.
3. Orbiting locales get no `orbital_order`.

A later corpus census showed ten existing locale rows would fail the full table
as accepted. The Piotr Developer Manager decided, later on 2026-12-06:

1. Widen the table to also allow `megastructure` → `locale` with `located_on`,
   for inner-surface locales such as on the topopolis. That legalises the eight
   topopolis children with no data change.
2. `location:bill-skunkworks` (1.17) and `location:newholme` (4.41) will be
   re-parented by the Extractor to the body the source names, with `located_on`,
   or `orbits` for a station, falling back to `unmapped`. Until then they are
   temporarily allowlisted in the validator. The allowlist is removed by the
   migration queued after BE-32 (together with 4.16 and Maleb).

## Context

Chapter 4.16 introduces `location:vulcan-post-life-arcology`, a community of human
replicants on a station orbiting within the Omicron² Eridani system, just inward of
its Oort cloud (first mentioned in 4.9). It is an ordinary durable station, so it is
a `locale` (`docs/chapter-extraction.md` §Locations, ADR-0014).

The documented parent table lets a `locale` sit only on a `planet`, `dwarf_planet` or
`moon` (`located_on`), or inside a `megastructure` or another `locale`
(`contained_in`) (`docs/data-model-definition.md`, chapter-introduced locations).
A station in orbit around a star or in the system itself has no legal parent. The
Extractor therefore authored it as `map_status: "unmapped"` with no parent. That
field means "no map placement is known" (`unmapped_map_status`), which is not true
here: the system is known and only the position inside it is not.

What that costs today, from `data/narrative/chapters/4/16.json` and the code:

- The arcology is a root. Its breadcrumb has no system, and `mapped_system_ancestry`
  activity never reaches Omicron² Eridani for it, because
  `mappedSystemIdForLocation` (`src/narrative/map.ts`) and `mappedSystemForLocation`
  (`src/narrative/model.ts`) walk `parent_location_id` up to a mapped `star_system`.
- Steven Gilligan's only appearance is at the arcology, so it resolves to no system.
- The orbit lives only in the description.

Checks made on master `66c2832`, read-only:

- The chapter location schema encodes no parent-kind pairs, and no code in `src`
  or `scripts` checks them either. The table is documentation, and the zero-state
  schema is the only place that enforces any of it. A scratch copy of the data
  (outside the repo) with the arcology changed to `parent_location_id:
  "location:omicron2-eridani"` plus `parent_relation: "orbits"` passed
  `narrative:validate` after one other edit: the 4.16 mention of the system had to
  go, because the parent now makes it structural (ADR-0017). So the validator
  already accepts the shape; only the documented table forbids it.
- Of 32 chapter-introduced `locale` and `megastructure` records, 25 locales are
  `located_on`, 3 are `contained_in`, and the 2.39 Dyson sphere and 4.6 topopolis
  (megastructures) are `orbits` under a system or star. The only unmapped records are
  the arcology and the 4.30 megastructure Jovah. No other station orbits anything in
  the data. A later census against the full parent table, as first accepted, found
  ten violating locale rows (see Decision 3): eight topopolis children with
  `located_on`, plus `location:bill-skunkworks` and `location:newholme`.
- The guided system view recognises only planets, dwarf planets, moons and belts
  (`RECOGNIZED_ORBITAL_KINDS`; `docs/design/guided-system-view.md`). Other kinds
  are skipped while "the relative projected order of recognized orbital siblings"
  is kept, so a `locale` among `orbits` siblings draws nothing.

## Options

**A. Status quo: keep it unmapped.** No change. The system link stays in prose, and
every future orbital station repeats the workaround. Trade-off: it keeps the
misleading meaning of `unmapped`, and the app cannot tell that Gilligan is in
Omicron² Eridani.

**B. Allow `locale` children that orbit (recommended).** Add table rows so a
`locale` may have `orbits` under a `star_system`, `star`, `planet`, `dwarf_planet`
or `moon`. No new kind, field or relation. Trade-off: it extends the closed table
and adds locales to the `orbits` sibling order, so the rule needs one narrow
validator check (below).

**C. Call it a `megastructure`.** It is already allowed under a system with `orbits`.
Trade-off: no schema change, but ADR-0014 reserves the kind for structures
exceptional in physical scale, and a station of about 200 people is not that. The
label would mislead.

**D. A new kind (`station` or `habitat`).** Trade-off: changes the closed kind
vocabulary shared with the zero state, labels, schema and docs, for a kind
that `locale` already covers ("Use `locale` for an ordinary station or base").

## Decision

Option B, with the acceptance decisions above.

1. **Table.** `locale` may be a child of `star_system`, `star`, `planet`,
   `dwarf_planet` or `moon` with `parent_relation: "orbits"`. For a `planet`,
   `dwarf_planet` or `moon`, `located_on` (surface) stays valid, so one parent kind
   now has two relations that mean different things. A `star_system` or `star`
   parent allows only `orbits`. Belts and Oort clouds are never parents of a locale.
   A `megastructure` may have a `locale` child with `contained_in` or with
   `located_on` (inner-surface locales such as on the topopolis). A nested
   `megastructure` child still uses only `contained_in`.
2. **No `orbital_order`.** An orbiting locale must not carry `orbital_order` and does
   not take part in the inner-to-outer sibling sequence of planets, moons and belts
   (ADR-0020). Its place in `child_ids` follows the same non-orbital rule as a
   `located_on` or `contained_in` child. Qualitative position stays in
   `description`.
3. **Validator.** `narrative:validate` enforces the whole documented parent table,
   not only the locale rows, closing the docs/code gap. A projected location's
   `(parent kind, parent_relation)` must be a table row. This is not a non-breaking
   check against today's data. A census on master `66c2832` found ten locale rows
   that failed the table as first accepted:

   | Chapter | Location | Parent | Relation | Resolution |
   | ------- | -------- | ------ | -------- | ---------- |
   | 4.17 | `location:garacks-spine` | `location:topopolis` (`megastructure`) | `located_on` | Table widened: `megastructure` → `locale` may be `located_on` |
   | 4.19 | `location:arcadia-river` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 4.21 | `location:galen-town` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 4.25 | `location:elbow` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 4.25 | `location:first-stop` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 4.25 | `location:gronk` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 4.27 | `location:utopia-river` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 4.27 | `location:three-lagoons` | `location:topopolis` (`megastructure`) | `located_on` | Same |
   | 1.17 | `location:bill-skunkworks` | `location:epsilon-eridani` (`star_system`) | `located_on` | Temporary validator allowlist; Extractor re-parents |
   | 4.41 | `location:newholme` | `location:gamma-pavonis` (`star_system`) | `contained_in` | Temporary validator allowlist; Extractor re-parents |

   Widening `megastructure` → `locale` to allow `located_on` legalises the eight
   topopolis rows with no data change. The other two stay illegal under the widened
   table. The validator allowlists only those two IDs until the Extractor re-parents
   each to the body the source names, with `located_on`, or `orbits` for a station,
   falling back to `unmapped`. The JSON Schema does not encode the pairs; the check
   is semantic.
4. **UI.** No component changes. The inspector breadcrumb and the parent's child
   list show it automatically. The guided view and map draw nothing for it, as for
   any `locale`. Selecting it keeps its own inspection and focuses its nearest
   recognised ancestor. Its appearances now resolve to the system's mapped ancestry,
   with no coordinate invented.
5. **Ceilings.** `parent_location_id` and `parent_relation` are structural, so the
   hard ceiling alone governs them (comment on `softCeilingProperties`,
   `src/narrative/model.ts`). The arcology exists for the map from its earliest
   known story date and appears under the system only once its introduction is
   within Read through. Nothing here is read earlier than today:
   `mapped_system_ancestry` activity for the system begins at the same chapter and
   date as the arcology's own. At a lower Read through, the system card is
   unchanged.
6. **Migration.** Chapter data is the Extractor's. One queued data PR after BE-32
   covers:
   - Chapter 4.16: replace `map_status: "unmapped"` with
     `parent_location_id: "location:omicron2-eridani"` and `parent_relation:
     "orbits"`, and remove the now-redundant `location:omicron2-eridani` mention.
     Do not author `orbital_order`. (A scratch run with exactly those two edits
     validated the corpus as it stood, because the parent-table check is not
     implemented yet.)
   - Re-parent `location:bill-skunkworks` (1.17) and `location:newholme` (4.41) as
     above, and remove their validator allowlist entries.
   - Maleb's `other_parent_id` (ADR-0042) travels in the same PR.
   The eight topopolis locales do not change. No other record changes for this ADR.
7. **Extractor.** Add to `docs/chapter-extraction.md` §Locations: a station or base
   that orbits is a `locale` with `parent_relation: "orbits"`, parented to the most
   specific body the source names (a planet or moon, else a star, else the system).
   Belts and Oort clouds are not parents. Author `unmapped` only when the source
   names no system or body. A locale on the inner surface of a megastructure uses
   `located_on`; a locale contained inside one uses `contained_in`. Never use
   `megastructure` for scale reasons it does not meet. Never author `orbital_order`
   on a locale; qualitative position stays in `description`.

## Consequences

- Orbital stations are placed under their system without a new kind or field.
- `unmapped` regains its meaning: no known system.
- A location's list of children can include a non-drawn locale among planets, so the
  inspector's child list and the guided view's recognised list differ. The view
  already filters by kind, and the locale has no `orbital_order`, so the recognised
  sibling sequence is unchanged.
- Documents change: the parent table and `locale` prose in
  `docs/data-model-definition.md` (two places), `docs/technical-design.md` (the
  locale and megastructure sentence, and the `orbital_order` rule), and
  `docs/chapter-extraction.md`.
- The docs already say the semantic layer "checks all table pairs"; the follow-up
  task must make the code do that.

## Alternatives considered

Options A, C and D above, rejected as stated. A further option, an `in_orbit_of`
field beside `parent_location_id`, would add a second parent reference next to the
tree and was not considered credible.

## Follow-up

- A task for the whole-table parent-pair check in `narrative:validate` (with a
  temporary allowlist of only `location:bill-skunkworks` and `location:newholme`),
  the locale `orbital_order` prohibition, docs already amended here, and tests.
  Enforcing the table is not non-breaking: those two rows fail the widened table
  until they are re-parented.
- A data PR from the Extractor, queued after BE-32, for chapter 4.16, the two
  re-parents and allowlist removal, and Maleb (ADR-0042).

The Extractor migration landed as BE-33 (`7d69bb2`). The validator allowlist
was then removed; the parent-table check now applies to every row.
