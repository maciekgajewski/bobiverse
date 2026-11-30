# BOB-20261130-5RGHB8: replicant_of field and "Character · Bob" label

Status: Draft
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-11-30

## Objective and user-visible outcome

Implement [ADR-0035](../adrs/0035-replicant-of-field.md) once Maciej accepts it: an
explicit `replicant_of` character field, its validator checks, and the inspector
eyebrow "Character · Bob" for every Bob whose Bob-ness is revealed at or before
Read through (Jacques, Riker, Bill and the rest).

Draft: it waits on the three decisions listed in ADR-0035. It is not authorized for
implementation.

## Authorization

Maciej's decision (b) on bug item 3 (bobiverse.space v0.9.1), relayed by the Piotr
Developer Manager on 2026-11-30, asked for an ADR and design for review before code.
Implementation needs the ADR accepted and the manager's go.

## Binding references

- `../adrs/0035-replicant-of-field.md`
- `../design-principles.md` §2.5, rule (f) (identity is hard-ceiling only)
- `../adrs/0033-character-life-status.md` (a new replicant is a new character)
- `../data-model-definition.md` §Character (`parent_id`)
- `../chapter-extraction.md` §Lineage
- `../technical-design.md` §12 (character lineage, inspector)

## In scope

1. Schema: `replicant_of` (`character_id`) on `character` and `character_update`
   in `data/schema/narrative-data-model.schema.json`, mirrored in
   `docs/data-model-definition.md`.
2. Semantic validation in `src/narrative/model.ts`: target resolves and is not
   self; target carries no `replicant_of`; the inheritance check from projected
   parents at the end of each chapter. Include `replicant_of` in structural
   references (no supplemental mention needed for the target).
3. Projection: an ordinary hard-ceiling field (not in `softCeilingProperties`).
4. Inspector: eyebrow `Character · Bob` from a presentation map
   (`character:robert-johansson` → "Bob"), else `Character · Replicant`; same text
   in the compact inspector and accessible name.
5. Docs: data model, technical design §12, chapter-extraction §Lineage (when to
   author it, with evidence; never inferred from names), ADR-0035 status.

## Out of scope

- Authoring the data. The Extractor retrofits existing chapters and includes the
  field in new ones, as data-only PRs after this lands. No character carries the
  field until then, so every check is inert and the code can land first.
- Setting `parent_id` for Jacques or anyone else; browser grouping or search by
  line; the Bob genealogical tree.

## Migration plan

Counts on master `1615e26` (through 3.50): 28 characters reach
`character:bob-replicant` through `parent_id`, 11 have a chain rooted elsewhere, 99
have no parent (ADR-0035 lists them). The Extractor:

1. sets `replicant_of: "character:robert-johansson"` on `bob-replicant` and the 27
   descendants, in the chapter whose evidence establishes it (normally the
   introduction);
2. reviews the 110 others against the book (Jacques is known to be a Bob) and
   authors the field only with evidence;
3. includes the field in batches 3.51–3.76, retrofitting any that landed earlier.

## Acceptance criteria

- Schema and validator reject an unknown target, self reference, a replicant
  target, and a child of a `replicant_of` parent without the same value.
- With a fixture where the field is revealed by an update in a later chapter, the
  eyebrow reads "Character" at Read through before it and "Character · Bob" at or
  after it, at every soft ceiling.
- Characters without the field are unchanged.

## Tests

- Unit: schema and each validator rule (accept and reject); projection at two
  read-throughs; inheritance across a chain of three.
- Component: eyebrow text and accessible name for Bob, other replicant, and
  ordinary character.
- Data: after the retrofit, `narrative:validate` on the real corpus (the
  inheritance check covers all 27 chain descendants).

## Validation

`python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run data:test`, `npm run narrative:validate`,
`npm run build`, `git diff --check`; e2e only for the label smoke.

## Documentation and generated artifacts

Listed in scope item 5. No generated artifacts.

## Known risks and open decisions

- The three ADR-0035 decisions (shape, gating, non-Bob label).
- Sequencing: the retrofit must set `bob-replicant` and all 27 descendants in one
  data PR, or the inheritance check fails on the partial set.
- Evidence: some Bobs may have Bob-ness only implied in the book. The Extractor
  raises those as reconciliation questions rather than inferring them.
