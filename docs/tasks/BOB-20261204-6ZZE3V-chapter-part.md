# BOB-20261204-6ZZE3V: optional book part labels

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-04

## Objective and user-visible outcome

Book 4 (Heaven's River) numbers its chapters continuously (`4.1`, `4.2`, …) but is
split into parts. `books.json` gains optional per-book `parts`. When a part is known,
the chapter card's eyebrow reads "Part N · Chapter [stepper]". Otherwise it is
unchanged. No current book records parts, so the live app does not change until
the Extractor adds them for Book 4.

## Authorization

Maciej asked for this (BE-25 follow-up 3c, relayed by the Piotr Developer Manager,
2026-12-04). The manager asked for review branch `bob-20261204-chapter-part` from
`c09ee66`, with no landing and no deploy. It follows the `chapter_count` precedent
(BOB-20261123-28975N): an additive `books.json` field, with no ADR.

## Binding references

- `../design-principles.md` §1 (hard ceiling): parts are labels of read chapters.
  The app never lists parts.
- `../data-model-definition.md` §books.json.

## In scope

1. Schema `books_source`: optional `parts`, a non-empty array of
   `{ number ≥ 1, first_chapter ≥ 1 }` with no other keys.
2. `src/narrative/model.ts`:
   - `chapterPartNumber(books, chapter)`;
   - `assertBookParts` in `narrative:validate` (strictly increasing numbers and
     first chapters; none past `chapter_count`);
   - an optional `partNumber` on `NarrativeChapterDetail`.
3. `ObjectInspector` chapter card: a `.chapter-part-label` "Part N ·" before
   "Chapter", and the illustration alt text "Book B, Part N, Chapter M".
4. Docs: the data model.

## Out of scope

- Read-through and As-of pickers, the timeline, breadcrumbs and other
  "Chapter X.Y" labels were out of scope here. They now use part-local numbers
  in BOB-20261206-C74S5X.
- `chapter_source` per-chapter parts.
- Book 4 data: the Extractor adds `parts` with the Book 4 entry.

## Acceptance criteria

- Existing data validates and renders unchanged.
- Unit tests cover the schema, the part lookup, the ordering checks and
  `partNumber` on chapter details. A component test covers the label with and
  without a part.
- Targeted Chromium e2e of the chapter card specs passes. One full three-browser
  e2e run plus CSP passes.

## Validation

The fast checks (`format:check`, `lint`, `typecheck`, `npm test`, `data:validate`,
`narrative:validate`, `data:test`, `build`, `git diff --check`,
`python3 scripts/tasks.py check`), `tests/e2e/chapter-links.spec.ts` on Chromium,
then the full e2e and CSP suites.

## Log

- 2026-12-04: implemented on `bob-20261204-chapter-part`. Independent review approved `c77b337` and asked for a chapter-card illustration alt-text test (Part in the alt) and an `assertBookParts` case where only `number` repeats. Those tests are added. Status is Done; landing on master follows this fold-in.
