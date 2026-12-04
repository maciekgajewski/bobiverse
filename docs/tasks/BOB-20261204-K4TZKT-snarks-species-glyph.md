# BOB-20261204-K4TZKT: Snarks species glyph and style assignment

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-04

## Objective and user-visible outcome

Replace the reserved Quinlan species style keys with Snarks, install the accepted
C4 “whisker pads” glyph, and assign `species:snarks` to that style so the inspector
and browser show the Snarks icon once the species is visible. Until chapter 4.8 is
inside the Read-through ceiling, the species is absent from the projected world and
the Snarks style and icon are not applied to any visible species.

## Authorization

- Maciej approved the C4 “whisker pads” glyph as it stands (relayed by the Piotr
  Developer Manager, 2026-12-04).
- The manager asked for review branch `bob-20261204-snarks-glyph`, with the
  `species:snarks → species-style:snarks` assignment on the same branch, no merge
  until independent review is approved, and no LAN deploy.
- Leave ADR-0024 and the BOB-20260803 species-icon task doc unchanged; they are
  historical completion records.

## Binding references

- `../design-principles.md` §1 (hard ceiling): an authored style or icon must not
  appear for a species that is not yet visible at Read through.
- `../data-model-definition.md` (Species presentation): runtime joins only visible
  species from the reader-safe `NarrativeWorld` to assignments or the default.
- `../technical-design.md` (species presentation registry).
- `../adrs/0024-species-presentation-registry.md` (historical; not rewritten).
- `../visual-testing.md` (living specimen checklist).

## In scope

1. Apply the designer’s rename patch against `9a43ade`: `asset:species-snarks`,
   `species-style:snarks`, label `"Snarks"`, `public/assets/species-icons/snarks.svg`
   (C4 glyph; `quinlan.svg` removed), and the matching unit, e2e specimen, and
   visual-testing updates.
2. Add `{ "species_id": "species:snarks", "style_id": "species-style:snarks" }` to
   `data/presentation/species.json`.
3. A unit test that `species:snarks` has no Snarks style or icon at Read through
   4.7 (the chapter before its introduction) and resolves to the Snarks style,
   icon, colour and display name at 4.8.
4. This task file.

## Out of scope

- Rewriting ADR-0024 or `docs/tasks/BOB-20260803-G3N1GQ-species-icon-assets-and-browser-bullets.md`.
- Editing any chapter JSON under `data/narrative/chapters`.
- Landing on master or a LAN deploy.
- Schema or runtime changes unless existing visibility gating is missing
  (it already joins only projected world species).

## Acceptance criteria

- The six-style palette pins the Snarks label and `#58E0C2` colour, and the
  assignments list includes `species:snarks → species-style:snarks`.
- At Read through 4.7, `resolveSpeciesPresentations` has no `species:snarks` entry
  and no visible species uses `species-style:snarks` or `snarks.svg`.
- At Read through 4.8, `species:snarks` resolves to `species-style:snarks`,
  `/assets/species-icons/snarks.svg`, `#58E0C2`, and display name `"Snarks"`.
- Historical Quinlan strings in ADR-0024 and the BOB-20260803 task doc remain.

## Validation

The fast checks (`python3 scripts/tasks.py check`, `format:check`, `lint`,
`npx tsc -b`, `npm test`, `data:validate`, `narrative:validate`, `data:test`,
`build`, `git diff --check`) and targeted Chromium e2e of the atlas icon-asset
specimen (`tests/e2e/atlas.spec.ts`, `--grep "icon asset specimen"`), on a
disposable Playwright config that does not use port 5173.

## Log

- 2026-12-04: implemented on `bob-20261204-snarks-glyph` from `origin/master`
  `9a43ade`. Gating already follows entity visibility in
  `resolveSpeciesPresentations`, so this branch adds the assignment and a
  canonical before/after test rather than new runtime gating.
- 2026-12-04: independent review approved `822f6cb` with one should-fix: regenerate
  `docs/design/artifacts/icon-asset-specimen-chromium.png`, which still showed the
  old glyph labelled Quinlan. The Chromium icon-asset-specimen e2e always writes
  that path (no update-mode flag). The new artifact is labelled Snarks and uses
  the C4 glyph. Status is Done; landing on master follows this fold-in.
