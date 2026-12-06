# ADR-0042: a second biological parent

Status: Proposed
Date: 2026-12-06

## Context

A character carries one optional `parent_id`: "one source-supported direct parent
character" (`docs/data-model-definition.md`, character fields). The same field holds
a replicant's copy source and a biological parent (ADR-0035, ADR-0039). The model
states the limit on purpose: it imposes no "multiple-parent form"
(`docs/data-model-definition.md` §Character lineage; `docs/technical-design.md`;
task BOB-20260731-6A6ZX0 listed multiple parents as out of scope).

Chapter 4.20 breaks that assumption. It introduces Maleb as the grown child of Kal
and Gina, who were introduced in 3.3 as friends of Marcus. The Extractor can set only
one as `parent_id` (it chose Kal) and names Gina in the description. The two choices
are equal in the source, so picking one is arbitrary and loses information:

- Maleb's Lineage shows Kal only, and Chronicle says "Child of Kal".
- Gina's Chronicle has no child entry.

State of the corpus on master `66c2832` (156 characters), read-only:

- 55 have a parent and `replicant_of` (copy source, always one).
- 5 have a parent and no `replicant_of`: Maleb, plus four Deltan children
  (Buster, Donald, Rosa, Pete) whose other parent is not recorded. A parent update
  also exists for Justin Hendricks, whose record names his mother.
- Only Maleb's source names two parents. No other record is affected today.

Code that reads the single value, so a change must stay compatible with it:
`characterAncestors` (`src/narrative/model.ts`; walks the `parent_id` chain upward,
and the Lineage section renders it), the reading-order identity check
`applyReplicantIdentityWrites` / `assertReplicantIdentity` (ADR-0035 inheritance),
`collectReferences` (structural reference for mentions), the Chronicle `lineage`
helper (`src/narrative/chronicle.ts`), `src/narrative/schema-diagnostics.ts`, and
`scripts/check_bob_genealogy.py` (Bob copy lines only; it does not care).

## Options

**A. Status quo.** One `parent_id`; the other parent appears in prose. No migration,
and no change anywhere. Trade-off: lineage is wrong by omission, and the choice of
"the" parent is arbitrary. Every future two-parent child repeats it.

**B. One optional second field, `other_parent_id` (recommended).** `parent_id` stays
as is, with the same meaning for replicants. Biological children whose source names
both parents also carry `other_parent_id`. Trade-off: the pair is asymmetric
(`parent_id` is first named, not "primary"), and it caps at two, which fits biology
and the data. The change is additive: existing data and consumers keep working.

**C. Replace `parent_id` with `parent_ids` (one or two).** Symmetric and clean.
Trade-off: a breaking change to every reader and writer of `parent_id` (60 records,
schema, `characterAncestors`, Chronicle, the ADR-0035 inheritance rule,
`check_bob_genealogy.py`), and ADR-0039's `parent_source` was designed for one
value. The Extractor would rewrite data to gain nothing for the 55 copy lines.

Rejected without detail: a relationship or kinship entity (a new entity type for one
case), and `parent_ids` beside `parent_id` (two sources of truth; ADR-0039 rejected
the same shape for provenance).

## Decision

Option B.

1. **Field.** `character` and `character_update` gain optional
   `other_parent_id: character_id`. On an update it is nullable (a clear), like
   `parent_id`. It is the second direct biological parent when the source names two.
   `parent_id` is the one named first in the source. Neither order nor wording implies
   mother, father or primary.
2. **Rules.** The schema adds `dependentRequired: other_parent_id → parent_id` on a
   character. The reading-order semantic check, with the ADR-0035 identity check,
   runs after the zero state and after each chapter on the projected values and
   rejects:
   - `other_parent_id` without an effective `parent_id`, so clearing `parent_id`
     while keeping the other needs both cleared in the same update;
   - equal to `parent_id`, or equal to the character's own ID;
   - a target that does not resolve like `parent_id` (zero state, earlier chapters
     or earlier introductions in the same chapter);
   - a character that carries `replicant_of`: a copy has one source state, so a
     second parent is biological only.
3. **Not inherited.** The ADR-0035 inheritance rule stays keyed to `parent_id`, so
   `other_parent_id` never forces `replicant_of` on a child.
4. **Provenance.** `parent_source` keeps describing `parent_id`. `other_parent_id` is
   always chapter-sourced, because the genealogy supplement (ADR-0039) covers only
   Bob copy lines, which never take it. A record that carries both
   `other_parent_id` and `parent_source: "genealogy_supplement"` is rejected.
5. **Structural reference.** `other_parent_id` joins `collectReferences` and the
   list of structural references in `docs/chapter-extraction.md`, so a supplemental
   mention of that character in the same chapter becomes redundant, exactly as for
   `parent_id`.
6. **Ceilings.** Like `parent_id`, it is identity: not in `softCeilingProperties`, so
   the latest-read write wins and a write is visible from its chapter's Read through
   at every soft ceiling (rule (f) by analogy). Nothing from an unread chapter
   reaches the card: the link needs a target that exists in reading order by then.
   A parent known only later is set by an ordinary update, as `parent_id` is today.
   A parent that does not exist yet at the soft ceiling still opens, with "no known
   state" (rule (g)), unchanged.
7. **UI** (decision for design review, since it changes a visible card):
   - Lineage keeps the existing linear chain upward through `parent_id`.
   - The card also shows one row for the other parent, a link with the label
     "Other parent", and does not walk that parent's ancestors. The section appears
     when the chain is non-empty or an other parent exists. A helper such as
     `characterOtherParent(world, id)` supplies it; `characterAncestors` does not
     change.
   - Chronicle: the child gets a second "Child of X" entry and the other parent a
     "Child: Y" entry, through the existing lineage helper. The date is the child's
     `birth_date` or the writing chapter's date, as for `parent_id`.
   - The map, travel and search are untouched.
8. **Migration.** No existing record changes validity. One data edit: add
   `other_parent_id: "character:gina"` to Maleb's 4.20 introduction. Gina is already
   an update target in 4.20, so no mention is affected. The four Deltan children
   state no second parent in their records, and the Extractor adds nothing unless
   the sealed source names one. The data edit belongs to the Extractor, after
   acceptance.
9. **Extractor.** Add to `docs/chapter-extraction.md` §Lineage: when the source
   explicitly names two biological parents of a character, set `parent_id` to the
   one named first and `other_parent_id` to the other, each with sealed evidence.
   Never infer the second from a partnership, a shared surname or a household. Never
   use it on a replicant copy. A single stated parent stays as it is, and an unnamed other
   parent needs no record.

## Consequences

- Maleb's card and both parents' Chronicles become correct, with a small additive
  change to the schema, the semantic check, two helpers and one card row.
- The documented non-goal "no multiple-parent form" changes. If this ADR is accepted,
  `docs/data-model-definition.md` §Character lineage and `docs/technical-design.md`
  are amended to say that a second biological parent is allowed and anything beyond
  two is still not. These are text amendments to descriptive documents, not to an
  accepted ADR.
- The ancestor display is deliberately lopsided (a full chain on one side, one row on
  the other). A two-branch tree needs a separate design.
- Observation, not decided here: the ADR-0035 inheritance rule treats every
  `parent_id` as a copy source, so a biological child of a replicant would be forced
  to carry `replicant_of`. Maleb's parents are not replicants. The gap is
  pre-existing; this ADR leaves it alone.

## Alternatives considered

Options A and C, rejected as stated above, and the two shapes listed without a
number.

## Follow-up

- Open questions for Maciej:
  1. Name: `other_parent_id` as proposed, or `second_parent_id`? The first avoids
     implying rank.
  2. Is the one-row "Other parent" card design acceptable, or should it be a
     two-branch Lineage? That needs a UI Designer spec.
  3. Should a replicant ever carry a second parent (for example, a mind copied from
     two states)? Proposed: no, until the books show it.
  4. Should the ADR-0035 biological-child gap above be fixed in a separate ADR?
  5. Is it correct that Kal, not Gina, is `parent_id`? The ADR proposes only "first
     named in the source"; the Extractor confirms the order.
- If accepted: a task for schema, semantic check, schema diagnostics, helper, Lineage
  row, Chronicle entries, docs and tests; a data PR for Maleb.
