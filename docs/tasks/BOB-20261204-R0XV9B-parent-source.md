# BOB-20261204-R0XV9B: parent_source provenance for parent_id

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-04

## Objective and user-visible outcome

Implement Proposed [ADR-0039](../adrs/0039-parent-source-provenance.md): an optional
`parent_source` (`chapter` | `genealogy_supplement`) on `character` and
`character_update`, recording where that record's `parent_id` comes from. There is
no user-visible change: the field is provenance only.

## Authorization

Maciej asked for the field (BE-25 follow-up 3a, relayed by the Piotr Developer
Manager, 2026-12-04). On 2026-12-04 at 09:33 (Warsaw) he decided that the genealogy
supplements the extraction and is not Book 4 narrative, so genealogy parents may be
backdated and need no gating. The manager asked for review branch
`bob-20261204-parent-source` from `c09ee66`, with no chapter data change, no
landing and no deploy. The ADR is Proposed and awaits Maciej's acceptance.

## Binding references

- `../adrs/0039-parent-source-provenance.md` (Proposed)
- `../adrs/0035-replicant-of-field.md` (precedent for a character identity field)
- `../data-model-definition.md` §Character
- `../chapter-extraction.md` §Lineage
- `../technical-design.md` §12

## In scope

1. Schema (`data/schema/narrative-data-model.schema.json`, mirrored in
   `docs/data-model-definition.md`): `parent_source` enum on `character` with
   `dependentRequired: { parent_source: [parent_id] }`. On `character_update`, an
   `if`/`then` requires a non-null `parent_id` beside it.
2. `src/narrative/model.ts`:
   - `parent_source` becomes an update metadata key;
   - introductions are projected without it (`projectableIntroduction`,
     `introductionMetadataKeys`);
   - add exported `parentSources` / `ParentSource`.
3. `src/narrative/schema-diagnostics.ts`: add the character property.
4. Docs: data model, technical design and extraction contract.

## Out of scope

- Any UI, spoiler gating, or chapter data change. The Extractor authors the field.

## Acceptance criteria

- Existing data validates unchanged, and the narrative-equivalence snapshot is
  unchanged.
- The schema accepts both values beside `parent_id`. It rejects other values,
  `parent_source` without `parent_id`, and `parent_source` beside `parent_id: null`.
- No projected world (chapter introductions or updates) carries `parent_source`,
  and `parent_id` projects as before.

## Validation

`npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`,
`npm run data:validate`, `npm run narrative:validate`, `npm run data:test`,
`npm run build`, `git diff --check`, `python3 scripts/tasks.py check`. This is a
runtime-code change in projection, so it also gets one full three-browser
`playwright test` plus the CSP suite.

## Risks and decisions

- ADR numbering: the transit follow-up also proposes ADR-0039. Whichever lands
  second renumbers.
