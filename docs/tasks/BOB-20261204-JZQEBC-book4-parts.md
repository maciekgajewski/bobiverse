# BOB-20261204-JZQEBC: record Book 4 part boundaries

Status: In progress
Phase: 2 (narrative foundation and chapter timeline; Book 4 extraction)
Last updated: 2026-12-04

## Objective and user-visible outcome

Book 4 (Heaven's River) numbers chapters continuously (`4.1`, `4.2`, …) and is
split into parts. After BOB-20261204-6ZZE3V the schema accepts optional
`parts` on a book, but Book 4 had none, so chapter cards still showed the
plain "Chapter" eyebrow.

This task records the two Book 4 parts in `data/narrative/books.json`:

- Part 1 starts at chapter 1
- Part 2 starts at chapter 35

Once landed, a Read-through at 4.1–4.34 shows "Part 1 · Chapter" on the
chapter card, and 4.35 onward shows "Part 2 · Chapter". Books 1–3 are
unchanged. No other data changes.

## Binding references

- `BOB-20261204-6ZZE3V-chapter-part.md` (schema, lookup, and chapter-card label)
- `../data-model-definition.md` (optional `parts`)

## In scope

1. Add the `parts` array to Book 4 in `data/narrative/books.json`.
2. This task file.

## Out of scope

- Schema or UI changes (already landed with 6ZZE3V).
- A Book 4 `chapter_count` (the book is not complete).
- LAN deploy.

## Acceptance criteria

1. Book 4 in `books.json` has exactly
   `"parts": [{"number":1,"first_chapter":1},{"number":2,"first_chapter":35}]`.
2. `narrative:validate` and `data:validate` pass.
3. No other narrative or astronomy data file changes.

## Validation

```bash
python3 scripts/tasks.py check
npm run format:check
npm run lint
npm run typecheck
npm run narrative:manifest
npm test
npm run data:validate
npm run narrative:validate
npm run data:test
npm run build
git diff --check
```

The landing script runs the full three-browser e2e plus CSP.

## Documentation and generated artifacts

This task file only. The data-model page already describes `parts`.

## Risks and unresolved decisions

None. The part boundaries were given by the manager for this follow-up
(BE-25 3c). Book 4 has no `chapter_count` yet, so starting part 2 at
chapter 35 does not trip the "past chapter_count" check.

## Log

- 2026-12-04: added Book 4 parts on `bob-20261204-book4-parts` from
  origin/master after 6ZZE3V landed.
