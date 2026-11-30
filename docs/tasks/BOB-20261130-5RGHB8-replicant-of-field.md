# BOB-20261130-5RGHB8: replicant_of field and "Character · a Bob" label

Status: Ready
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-11-30

## Objective and user-visible outcome

Implement accepted [ADR-0035](../adrs/0035-replicant-of-field.md): an explicit
`replicant_of` character field, its validator checks, and the inspector type label.

User-visible outcome, once the Extractor has filled the data:

- A Bob (`replicant_of: "character:robert-johansson"`) whose Bob-ness is revealed at
  or before Read through shows "Character · a Bob" above his name: Jacques, Riker,
  Bill and the rest.
- A replicant of anyone else shows "Character · Replicant".
- Every other character still shows "Character".
- Before the revealing chapter is read the label is plain "Character". Once it is
  read, the label shows at every chapter or date viewed, earlier ones included.

Until the data lands, no character carries the field, so the live app does not
change.

## Authorization

Maciej accepted ADR-0035 on 2026-11-30, relayed by the Piotr Developer Manager. The
label is worded "Character · a Bob", and `replicant_of` (gated by Read through only)
and "Character · Replicant" are as designed. The manager asked for this
implementation on review branch `bob-20261130-replicant-of-field` from `origin/master`,
with no chapter data changes, no deploy and no landing.

## Binding references

- `../adrs/0035-replicant-of-field.md`
- `../design-principles.md` §2.5, rule (f) (identity is hard-ceiling only)
- `../adrs/0033-character-life-status.md` (a new replicant is a new character)
- `../data-model-definition.md` §Character (`parent_id`, `replicant_of`)
- `../chapter-extraction.md` §Lineage
- `../technical-design.md` §12 (character lineage, inspector)

## In scope

1. Schema: optional `replicant_of` (`character_id`) on `character`, and
   `character_id` or `null` on `character_update`, in
   `data/schema/narrative-data-model.schema.json`, mirrored in
   `docs/data-model-definition.md`; `replicant_of` added to the schema-diagnostics
   character property list.
2. Semantic validation in `src/narrative/model.ts` (`narrative:validate`):
   - the target resolves like `parent_id`: zero state by whole snapshot,
     introductions against earlier entities and earlier introductions in the same
     chapter, updates against everything available after the chapter's
     introductions;
   - after the zero state and after each chapter, on reading-order `parent_id` and
     `replicant_of`: not self; the target carries no `replicant_of`; a child whose
     parent carries `replicant_of` carries the same value.
3. Projection: an ordinary identity field (not in `softCeilingProperties`), so it
   is the latest write read at Read through, whatever the soft ceiling. `null`
   clears it.
4. Inspector (`ObjectInspector.tsx`, shared by the wide and compact inspector): the
   eyebrow reads `Character · a Bob` for `character:robert-johansson`,
   `Character · Replicant` for any other target, else the bare type. The map lives
   in `src/narrative/entity-label.ts` (`replicantLineLabels`, `replicantLineLabel`).
5. Docs: data model, technical design §12, chapter-extraction §Lineage.

## Out of scope

- Authoring any chapter data. The Extractor retrofits existing chapters and includes
  the field in new ones, as data-only PRs after this lands. No character carries the
  field until then, so every check is inert and the code can land first.
- Setting `parent_id` for Jacques or anyone else; browser grouping or search by
  line; the Bob genealogical tree; the Chronicle.

## Interpretation recorded

`replicant_of` is **not** a structural reference for the supplemental-mention rule
(ADR-0017). This changes the Draft wording, which proposed treating it as one. It
classifies the character and is not a reference the chapter makes. If it counted,
retrofitting it would make every existing mention of Robert Johansson in a chapter
that introduces a Bob invalid, and those mentions would have to go. Its target still
has to resolve. Raise this with the manager if the structural reading is wanted.

## Migration plan (Extractor, after landing)

Counts on master `1615e26` (through 3.50): 28 characters reach
`character:bob-replicant` through `parent_id`, 11 have a chain rooted elsewhere, and
99 have no parent (listed in ADR-0035). The Extractor:

1. sets `replicant_of: "character:robert-johansson"` on `bob-replicant` and the 27
   descendants in one data PR, in the chapter whose evidence establishes it
   (normally the introduction). A partial set fails the inheritance check;
2. reviews the 110 others against the book (Jacques is known to be a Bob) and
   authors the field only with evidence;
3. includes the field in batches 3.51–3.76, retrofitting any that landed earlier.

## Acceptance criteria

- Schema and validator accept a Bob with or without `parent_id`, a copy that carries
  the inherited value, and a later clear. They reject a missing or later target,
  self reference, a target that is a replicant (at once or later), and a child of a
  `replicant_of` parent without the same value by the end of that chapter.
- Projection: absent at Read through before the revealing chapter; present from it
  at every soft ceiling, including one earlier than the revealing chapter's date.
- Labels: "Character · a Bob", "Character · Replicant", "Character"; no suffix on
  other entity types.
- No file under `data/narrative/` changes; `narrative:validate` passes on the real
  corpus.

## Tests

- `tests/unit/replicant-of.test.ts`: every validator rule (accept and reject),
  zero state, schema shape, and projection at two Read throughs and an earlier soft
  ceiling.
- `tests/component/ReplicantLabel.test.tsx`: the three labels, a non-character,
  a child without the field, and the label following Read through on a generated
  world.

## Validation

`python3 scripts/tasks.py check`, `npm run format:check`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run data:test`, `npm run data:validate`,
`npm run narrative:validate`, `npm run build`, `git diff --check`. Full e2e is not
run for this change (piotr is busy). The label is a text change in the inspector
header, covered by the component tests.

## Manual test checklist (after the Extractor's data lands)

1. Set Read through past chapter 2.63 and open Jacques: the header reads
   "Character · a Bob".
2. Open Riker and Bill: "Character · a Bob". Open Robert Johansson (the human
   original): "Character".
3. Open a non-Bob character (for example a Deltan): "Character".
4. With Read through set before the chapter that reveals a character is a Bob, the
   card reads "Character". Advance Read through past it, then select an earlier
   chapter or date: the card still reads "Character · a Bob".
5. Repeat 1 on a phone-width window (compact inspector).

## Documentation and generated artifacts

Listed in scope items 1 and 5. No generated artifacts.

## Known risks

- Evidence: some Bobs may have Bob-ness only implied in the book. The Extractor
  raises those as reconciliation questions rather than inferring them.
- A future biological child of a replicant would fail the inheritance check. The
  check is correct for copies; revisit the rule if the books produce such a case.
