# BOB-20261204-47E4RX: aliases on every entity type

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-04

## Objective and user-visible outcome

Locations, species, technologies, organizations, vessels and events, and their
updates, accept the optional `aliases` array that characters already have. When the
book renames an entity, the old name stays searchable and is listed on its card. The
cases are Maciej's pre-reveal-name rule: Snarks becomes Quinlan, and Topopolis
becomes Heaven's River.

## Authorization

Maciej's pre-reveal-name modelling rule (2026-12-04, 10:42). The parent agent asked
for this on 2026-12-04, review branch `bob-20261204-entity-aliases` from `c09ee66`,
with no chapter data change, no landing and no deploy. It is an additive schema
extension of an existing field to more entity types. It changes no source authority,
identity model or spoiler semantics, so no ADR is needed (`docs/adrs/README.md`).

## Binding references

- `../design-principles.md` §1 and rule (f): identity fields follow Read through only.
- `../data-model-definition.md` §Character (`aliases`) and §Aliases on other entity types.
- `../adrs/0034-catalogued-star-mapping-guard.md`: location aliases enter the
  unmapped-star match path that was reserved for them.
- `../chapter-extraction.md` (renaming rule).

## In scope

1. `data/schema/narrative-data-model.schema.json`, mirrored in
   `docs/data-model-definition.md`: `aliases` on `location`, `species`,
   `technology`, `organization`, `vessel` and `event`. Each matching `*_update`
   gets `aliases` (array or `null`) and an `anyOf` branch for it.
2. `src/narrative/schema-diagnostics.ts`: add the property to each type.
3. No search, projection or inspector code change: `browser.ts` search,
   `ObjectInspector` and the Chronicle's "Also known as" already read
   `entity.aliases` for every type, and projection treats it as a hard-ceiling
   identity property.

## Out of scope

Chapter data. The Extractor authors the aliases.

## Acceptance criteria

- Existing data validates unchanged.
- The schema accepts aliases on every listed type and update, and rejects empty,
  duplicate or non-array values.
- A location (and a species) renamed by a later update with its old name in
  `aliases` is found by that old name.
- An alias written after Read through is neither projected nor searchable.

## Validation

The fast checks (`format:check`, `lint`, `typecheck`, `npm test`, `data:validate`,
`narrative:validate`, `data:test`, `build`, `git diff --check`,
`python3 scripts/tasks.py check`), plus a targeted Chromium e2e run of the search
specs. No runtime code changes, so the full three-browser e2e is not required.

## Log

- 2026-12-04: independent review approved `00f2386` and asked for diagnostics coverage of `aliases` on species, technology, vessel, event and location; `uniqueItems` tests on each update shape; the Read-through spoiler test extended to all six types; and a docs note that the Chronicle shows no alias entries for technology and event updates (confirmed in `chronicle.ts`, which `continue`s those types before alias entries). Those are added. Status is Done; landing on master follows this fold-in.
