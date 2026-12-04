# BOB-20261204-J3F776: treat a missing books.json chapter_count as no upper bound

Status: Done
Phase: 2 (narrative foundation and chapter timeline; Book 4 extraction)
Last updated: 2026-12-04

## Objective and user-visible outcome

`scripts/candidate_entities.py` `catalogued()` treated a missing
`chapter_count` in `data/narrative/books.json` as zero chapters, so every
candidate mention in a catalogued but still-incomplete book (Book 4) failed
`narrative:validate`.

After this task, a missing `chapter_count` means no upper bound: any
positive chapter number in that book is accepted. An explicit
`chapter_count: None` is treated the same as a missing count. A present
count (including `0`) still rejects chapters past it, and an unknown
book is still rejected. There is
no user-visible app change.

## Binding references

- `../data-model-definition.md` (`chapter_count` is optional; when present,
  no chapter of that book may have a higher number)
- `BOB-20261116-6D7ER3-book-2-extraction-preflight.md` (optional
  `chapter_count`; a book may be catalogued before its chapters land)
- `BOB-20261122-TC01E3-candidate-entity-dataset.md` (validator accepts any
  chapter inside the book catalogue)
- `BOB-20261123-28975N-book-2-chapter-count.md` (checker already reads the
  count from `books.json`)

## In scope

1. Change `catalogued()` so a missing `chapter_count` is not an upper bound.
2. Keep present-count bounding and unknown-book rejection unchanged.
3. Add or adjust Python tests for those three cases.
4. This task file.

## Out of scope

- Landing Book 4 chapters, setting a Book 4 `chapter_count`, LAN deploy, or
  e2e (no UI change).
- Changing the optional nature of `chapter_count`.
- Documentation beyond this task file, unless a doc described the old
  missing-count-as-zero behaviour (none did).

## Acceptance criteria

1. `catalogued()` accepts any positive chapter number in a book whose
   `books.json` entry exists but omits `chapter_count`.
2. A present `chapter_count` still accepts the last chapter and rejects the
   next number.
3. A chapter in an unknown book is still rejected.
4. Fast checks pass: `tasks.py check`, format, lint, typecheck, test,
   data:test, data:validate, narrative:validate, build, and
   `git diff --check`.

## Validation

```bash
python3 scripts/tasks.py check
npm run format:check
npm run lint
npm run typecheck
npm test
npm run data:test
npm run data:validate
npm run narrative:validate
npm run build
git diff --check
```

e2e and CSP are not required for review (no UI change).

## Documentation and generated artifacts

This task file only. `docs/data-model-definition.md` already states that
`chapter_count` is optional and bounds a book only when present.

## Risks and unresolved decisions

None. Book 4 remains without a `chapter_count` until the book is complete;
this change unblocks validating its candidates against the catalogue entry
alone.

## Log

- 2026-12-04: implemented on `bob-20261204-candidate-chapter-bound` from
  master `c09ee6617d9f38f4c1268b55c7df3a821336771d`. Not landed; awaits
  independent Codex review.
- 2026-12-04: independent Codex review approved `2a93218` with no blockers
  and asked for coverage of explicit `chapter_count: None` (same as a
  missing count) and `chapter_count: 0` (rejects every positive chapter).
  Those tests are added. Status is Done; landing on master follows this
  fold-in.
