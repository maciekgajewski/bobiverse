# ADR-0039: parent_source provenance for parent_id

Status: Accepted
Date: 2026-12-04

## Context

Book 4 (Heaven's River) opens with a Bob genealogy. The Extractor uses it to fill
`parent_id` for Bobs whose copy source the chapters never name (BE-25,
`scripts/check_bob_genealogy.py` on the BE-25 branch). Maciej decided on
2026-12-04 at 09:33 (Warsaw), relayed by the Piotr Developer Manager, that the
genealogy supplements the extraction and is not Book 4 narrative. Genealogy parents
may therefore be backdated onto the records that introduce those Bobs in Books 1–3,
and a parent link is not a Book 4 plot fact.

`parent_id` has no record of its source. `docs/chapter-extraction.md` §Lineage says
a parent is set only where the source says so. Reviewers and tooling need to tell a
parent the chapter text establishes from one taken from the genealogy. Maciej asked
(relayed by the manager, BE-25 follow-up 3a) for a `parent_source` field with values
`chapter` and `genealogy_supplement` on `$defs.character` and `character_update`.
It is a narrative-schema change about the authority of a fact, so it needs an ADR
(ADR-0035 precedent).

## Decision

1. **Field.** `character` and `character_update` gain optional
   `parent_source: "chapter" | "genealogy_supplement"`. It names where that
   record's `parent_id` comes from. Absent reads as `chapter`, which describes all
   data written before this ADR.
2. **Only with a parent.** On a character, `dependentRequired` requires
   `parent_id`. On an update, an `if`/`then` requires a non-null `parent_id` (a
   clear has nothing to attribute). `parent_source` alone is never a valid update.
3. **Provenance only, with no gating.** It describes the write, like `supersedes`,
   and not the character. It is an update metadata key, and introductions are
   projected without it. So no world, card, map, search or Chronicle carries or
   reads it, and it never changes what either ceiling shows. Per Maciej's 09:33
   decision, a genealogy parent follows the same hard- and soft-ceiling rules as
   any other `parent_id`: it is visible from the record that carries it.
4. **Replacement.** A later write that sets `parent_id` states its own provenance.
   For example, a chapter that confirms a genealogy parent restates `parent_id`
   with `parent_source: "chapter"`.
5. **No migration.** Existing data validates unchanged, and no UI changes.

## Consequences

- Extraction review and tools (for example the genealogy check) can tell
  genealogy-derived parents from chapter-derived ones without a side list.
- Because it is not projected, a future UI that wants to show provenance needs a
  new decision and projection rules. That is deliberately left out.
- `docs/chapter-extraction.md` §Lineage tells the Extractor when to author it.

## Alternatives considered

- **Projected identity property.** Rejected. A later `parent_id` write without
  `parent_source` would leave stale provenance on the projected character, and
  nothing reads it.
- **Boolean `parent_from_genealogy`.** Closed to other supplements. The requested
  enum names both cases.
- **A side list of genealogy edges outside chapter data.** That would be a second
  lineage source beside `parent_id`.

## Follow-up

- Task `BOB-20261204-R0XV9B-parent-source.md`: schema, metadata handling,
  schema diagnostics, docs and tests.
- Extractor: author `genealogy_supplement` on the BE-25 genealogy parents once this
  ADR is accepted.
- Numbering: the follow-up `bob-20261204-transit-initial-destination` also
  proposes an ADR-0039. Whichever lands second is renumbered to 0040.
