# ADR-0036: technology milestone field and Chronicle gating

Status: Accepted
Date: 2026-11-30

## Context

Maciej asked for a per-entity **Chronicle**: an entity's known history ordered by
in-story date, on every card, with technology showing only its inception and major
updates (`../design/chronicle.md` §1). The design was approved on 2026-11-30, relayed
by the Piotr Developer Manager, with decisions D1–D7 (design §11).

Two parts of it need an ADR (design §12):

- **Major technology updates cannot be expressed.** On master `1615e26` all 92
  `technology_update` records are full `description` rewrites, and nothing marks
  which ones matter (`technology:guppi-interface` has 12). D1 chose an authored label
  over a boolean or treating every rewrite as major.
- **Chronicle gating is spoiler semantics.** The Chronicle gates differently from
  travel history at the soft ceiling (D2), so the rule is recorded here.

## Decision

1. **Field.** Add optional `milestone` to `technology_update` only: a short,
   original, plain-text label (1–80 characters, no `[[` inline links or square
   brackets), for example "Version 2 rolled out". It is not a field of the
   `technology` introduction (an introduction is the inception entry).
2. **Meaning.** Present means "this update is a major update". The Chronicle shows
   it as a "Major update" entry with the label, at the update's story date
   (`effective_date`, otherwise the chapter date). Absent means a routine rewrite,
   which produces no Chronicle entry.
3. **Update metadata, not state.** Like `entity_id`, `effective_date` and
   `supersedes`, `milestone` is never projected onto the entity
   (`updateMetadataKeys` in `src/narrative/model.ts`). It does not change the
   technology's name or description, and the schema still requires each
   `technology_update` to write `name` or `description`, so a milestone always comes
   with the change it labels.
4. **Authoring.** The Extractor sets it, in a separate data-only change, when the
   chapter marks a major change (`../chapter-extraction.md`). Labels are original
   summaries, never book text (AGENTS.md). This change edits no chapter data.
5. **Chronicle gating** (`src/narrative/chronicle.ts`):
   - **Hard ceiling.** Only facts from chapters at or before Read through exist, so
     a back-dated fact appears only once its chapter is read. Names in entries
     resolve as of Read through; targets the current view does not project are
     plain text, not links.
   - **Soft ceiling (D2).** Entries dated after the soft ceiling stay visible below
     a dimmed divider "Later, as of Read through", using `isKnownAtCeiling` at
     calendar precision. Travel history keeps its soft-ceiling cut; the two
     sections deliberately differ.
   - **Undated facts** take their revealing chapter's date (rule (c)) and say
     "(chapter date)". Zero-state entities start with "Before the books".

## Consequences

- No chapter shows a milestone until the Extractor adds them; until then every
  technology Chronicle is its inception alone.
- Validation is the JSON Schema; no semantic check is needed because the label is
  standalone text.
- The constitution (`../design-principles.md` §2.6 and §6 step 6) still lists the
  chronicle as future work; that wording should be updated with Maciej.

## Alternatives considered

- A boolean `major: true`: rejected by Maciej (D1); the entry would have no text.
- Every description rewrite as a major update: rejected (D1); 12 near-identical
  entries for one technology tell the reader nothing.

## Follow-up

- `../tasks/BOB-20261130-KE9QPJ-chronicle.md` (this change).
- Extractor: add `milestone` labels to technology updates in a data-only change.
