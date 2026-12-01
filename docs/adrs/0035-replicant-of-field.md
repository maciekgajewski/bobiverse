# ADR-0035: explicit replicant_of field for Bobs and other replicant lines

Status: Accepted
Date: 2026-11-30

## Context

Maciej reported (bobiverse.space v0.9.1) that Jacques, a Bob, is labelled only
"Character". The app never labels anyone a Bob, not even Riker or Bill: the
inspector eyebrow is the bare entity type (`typeLabels` in
`src/components/ObjectInspector.tsx`), and the data has no Bob marker.

`parent_id` cannot stand in for one. It is the direct copy source (or biological
parent) and is set only where the book says so (`docs/chapter-extraction.md`
§Lineage), so many Bobs have none. On master `1615e26` (188 chapter files, through
3.50; zero state has no characters), of 138 characters:

- 28 reach `character:bob-replicant` through `parent_id` (Bob himself plus 27:
  riker, bill, milo, mario, garfield, homer, calvin, goku, linus, marvin, luke,
  bender, charles, arthur, howard, mulder, skinner, jonny, bashful, dopey, sleepy,
  hungry, pete, victor, oliver, daedalus, icarus). `bob-replicant`'s own parent is
  `character:robert-johansson`, the human original.
- 11 have a chain rooted elsewhere (bridget, buster, donald, howard-brodeur, isaac,
  justin-hendricks, lianne, loki, pete-deltan, rosa, rosie): biological genealogy or
  copies of a character with no recorded parent.
- 99 have no `parent_id` at all, `character:jacques` among them.

Maciej decided (relayed by the Piotr Developer Manager, 2026-11-30): option (b), an
explicit Bob/replicant field; the Extractor fills it for all Bobs including Jacques;
`parent_id` stays copy-source only, set only where the book says; the inspector shows
"Character · Bob" (worded "Character · a Bob" on acceptance). This is a schema
change, so it needs this ADR.

## Decision

1. **Field.** Add optional `replicant_of: character_id` to `character` and
   `character_update`. It names the person whose mind the character is a replicant
   of, not the copy source. Every Bob carries `"character:robert-johansson"`,
   whatever his `parent_id`. The original himself does not carry it.
2. **Timing.** It is identity, like `parent_id` and `description`, not state. It is
   not in `softCeilingProperties`. The hard ceiling governs it: a character's label
   reads "Character · a Bob" from the Read through that reveals it, at every soft
   ceiling (rule (f) by analogy). No `effective_date` semantics are added. A new
   replicant is a new character (ADR-0033), so a character never _becomes_ a Bob at a
   story date. Only the reveal is timed.
3. **Validation** (`narrative:validate`, per chapter in reading order, on the
   projected characters after each chapter):
   - the target resolves to a character seeded or introduced by then, and is not
     the character itself;
   - the target does not itself carry `replicant_of` (originals are not replicants);
   - **inheritance:** if a character's projected parent carries
     `replicant_of: X`, the child must carry `replicant_of: X` by the end of that
     chapter.
     A copy of a Bob is a Bob, so a `parent_id` chain to `bob-replicant` implies the
     field.
   - no reverse rule: a Bob without `parent_id` (Jacques) is valid.
   - The default update policy applies (replace or clear with `null` for
     corrections), subject to the inheritance check.
4. **Display.** The eyebrow reads `Character · <label>` when the projected character
   carries `replicant_of` and the target is in a small presentation map
   (`character:robert-johansson` → "a Bob"). A target not in the map reads
   "Character · Replicant". The compact (phone) inspector shows the same eyebrow.
   The card's accessible name is unchanged: the section is labelled by its heading,
   the entity name, alone (`aria-labelledby` in `ObjectInspector.tsx`), so the
   eyebrow text, including the suffix, is read as content, not as part of the name.
   No other surface changes in this ADR.

## Consequences

- One reviewed fact replaces guessing from names or lineage. The inheritance check
  makes 27 of the 28 chain-derived values mechanical, which the Extractor still
  authors and the validator confirms.
- Other replicant lines (other nations' probes, copies of non-Bob replicants) fit
  without a schema change. They need only a map entry if they ever get a label.
- The Extractor must review all 110 characters outside the Bob chain against the
  book, and add the field to every later Bob introduction.
- Chapter batches 3.51–3.76 extracted before the schema lands cannot carry the
  field; they are retrofitted with the others.

## Alternatives considered

- **Boolean `is_bob`.** Simplest, but closed: a second replicant line would need a
  new field, and "Bob" would be hard-coded into the schema.
- **Enum `replicant_line: "bob"`.** Open and readable, but it adds a controlled
  vocabulary beside the existing character IDs, and the validator cannot check the
  line against an entity.
- **Derive it from `parent_id` chains.** Rejected by Maciej (decision (b)): it misses
  every Bob whose copy source the book does not name, and lineage must not be
  inferred.
- **Soft-ceiling (dated) field.** Rejected: identity does not change in story time,
  and dating it would make the label flicker when the reader moves the soft ceiling.

## Acceptance

Maciej accepted this ADR on 2026-11-30, relayed by the Piotr Developer Manager:

1. Shape: `replicant_of: character_id`, as proposed.
2. Gating: Read through (hard ceiling) only, as proposed.
3. Labels: "Character · a Bob" for `character:robert-johansson` (changed from the
   proposed "Character · Bob"), "Character · Replicant" for any other target, as
   proposed.

## Follow-up

- Task `BOB-20261130-5RGHB8-replicant-of-field.md`: schema, validator, projection,
  inspector label, tests and the data-model, technical-design and extraction-contract
  text.
- Extractor data work: retrofit the field for existing Bobs, then include it in new
  chapters.
