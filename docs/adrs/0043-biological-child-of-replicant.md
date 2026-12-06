# ADR-0043: a biological child of a replicant

Status: Proposed
Date: 2026-12-06

## Context

ADR-0035's inheritance rule requires that if a character's projected `parent_id`
carries `replicant_of: X`, the child must carry the same `replicant_of` by the end
of that chapter. The intent is "a copy of a Bob is a Bob".

`parent_id` is also the biological parent (ADR-0035, ADR-0042). The rule does not
tell those uses apart, so a biological child of a replicant would be forced to
carry `replicant_of` and would be labelled a replicant. Maciej accepted ADR-0042
on 2026-12-06 with the decision that this gap goes to a separate ADR.

`other_parent_id` is already excluded: ADR-0042 keeps inheritance keyed only to
`parent_id`. The gap is the `parent_id` rule itself.

Census of the 156 characters on master `ba612f0`, read-only: 50 have a parent who
carries `replicant_of` and already carry the same value (copy lines). None has a
replicant parent and no, or a different, `replicant_of`. Six biological children
(including Maleb) have a non-replicant parent. No existing row is a biological
child of a replicant, so nothing in the corpus is currently rejected; the bug is
that such a child cannot be authored correctly.

## Options

**A. Status quo.** Keep the rule. Trade-off: no code change, but a biological
child of a Bob or other replicant cannot be recorded without being labelled a
replicant.

**B. Inheritance only when the child is already a replicant (recommended).** Keep
the consistency check: if the child carries `replicant_of` and the parent does
too, the values must match, and the child must not name the parent as original
when the parent is itself a replicant. Drop the "must carry" direction: a child
whose `parent_id` is a replicant and who has no `replicant_of` is a valid
biological child. Trade-off: the smallest change, no data migration, and no new
field; a copy of a Bob that forgot `replicant_of` would no longer fail this check
and would rely on the Extractor rule that every source-established replicant is
authored with the field.

**C. An explicit role on `parent_id`, such as `parent_role: "copy" | "biological"`.**
Inheritance stays mandatory for `copy` and does not apply to `biological`.
Trade-off: the forgotten-copy net is kept, but it is a new field and a migration
of every existing `parent_id` (the 50 copy lines and the six biological children,
at least).

## Decision

Option B.

1. **Validator.** After the zero state and after each chapter, on the projected
   characters, keep the ADR-0035 checks that a character is not `replicant_of`
   itself and that the target is an original. Change only the inheritance clause:
   if the child has a projected `parent_id` whose projected `replicant_of` is `X`,
   and the child also carries `replicant_of`, that value must be `X`. A child with
   no `replicant_of` is valid even when the parent has one.
2. **No new field, and no change to `other_parent_id`.** The Extractor still
   authors `replicant_of` on every character the source establishes as a
   replicant (`docs/chapter-extraction.md` §Lineage).
3. **Ceilings, schema, and UI.** Unchanged. The inspector label still follows the
   projected `replicant_of` only.
4. **Migration.** None. Every current child of a replicant already carries the
   matching line; no row needs a rewrite, and no biological child of a replicant
   exists in the data to backfill.
5. **Extractor.** Add one sentence to §Lineage: a biological child of a replicant
   does not inherit `replicant_of`. Author that field only when the source
   establishes the child as a replicant.

## Consequences

- A biological child of a Bob can be authored without being labelled a Bob.
- Forgetting `replicant_of` on a copy of a replicant is no longer rejected by
  this check. The authoring rule remains; whether a weaker lint should exist is
  an open question.
- The 50 existing copy lines stay valid under the narrowed rule.

## Alternatives considered

Options A and C, rejected as stated above.

## Follow-up

- Open questions for Maciej:
  1. Is option B acceptable, given that a copy of a Bob that forgot
     `replicant_of` would no longer fail validation?
  2. Should the validator emit a non-fatal warning in that forgotten-copy case,
     or stay silent?
  3. If a later chapter shows a biological child of a named Bob, should anything
     else on the card (beyond not inheriting the label) change?
  4. Prefer option C instead, to keep a hard check on copies at the cost of a new
     field and a migration?
- If accepted: a small task to narrow `assertReplicantIdentity`, update the ADR-0035
  wording in `docs/data-model-definition.md` and `docs/technical-design.md`, amend
  §Lineage, and add tests. No data PR.
