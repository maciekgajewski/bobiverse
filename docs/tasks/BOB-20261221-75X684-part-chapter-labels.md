# BOB-20261221-75X684: part.chapter notation for parted books

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-21

## Objective and user-visible outcome

In the chapter selector and every other reader-facing chapter label, books
that have parts (Book 4 now, and any future multi-part book) number each
chapter in `<part>.<part-local chapter>` notation (`1.1`, `1.2`, …, `1.34`,
`2.1`, `2.2`, …). The tiny `P1`/`P2` corner marker on part-start cells in the
Read-through selector is removed, since the numbering replaces it.
Single-part books (Books 1–3) stay unchanged. Internal chapter IDs (`4.35`,
etc.) and spoiler rules stay unchanged.

## Authorization

Maciej requested this on 21 December 2026 (21:43 CET), relayed by the Piotr
Developer Manager. Work is on review branch `bob-20261221-part-chapter-labels`
from `origin/master` (`96286ae`). Independent review before landing; no LAN or
production deploy is authorized.

## Binding references

- `../design-principles.md` §1 (hard ceiling: unread chapter titles stay hidden)
- `../data-model-definition.md` §books.json (`parts`)
- `BOB-20261206-C74S5X-part-local-chapters.md` (shared numbering helper and
  Read-through list reveal rule)

## Scope

1. Update `src/narrative/chapter-numbering.ts` and `src/narrative/progress.ts`
   so books with `parts` metadata in `books.json` render `<part>.<part-local chapter>`
   consistently across all reader-facing surfaces:
   - Read-through chapter selector cells: `1.1`, `1.2`, …, `2.1`, … (no `P1`/`P2`
     corner marker or `data-part-start` highlight).
   - Topbar Read-through chip & compact labels: `4 · Ch 2.1`.
   - Full Read-through & standalone labels (map badge, As-of pill/picker,
     chapter links, chronicle, breadcrumbs, journey tooltips, revealed-in,
     ObjectBrowser last-active, confirmation): `Book 4 · Chapter 2.1` (naming
     the book keeps Book 4 `1.1`–`2.33` distinct from Books 1–2 `Chapter 1.1`–`2.33`).
   - Chapter card eyebrow & stepper: `Chapter` + `2.1` under `Book 4 · Heaven’s River`
     (no separate `Part 2 ·` prefix); illustration alt text `Book 4, Chapter 2.1, …`.
   - Timeline track: `4 · Ch 2.1 — Escape` (read); locked entries stay `Chapter 4.37`.
2. Remove unused corner-tag and part-label CSS rules from `src/styles.css`.
3. Update unit, component, and Playwright e2e tests to cover part.chapter
   notation, corner-marker removal, future multi-part books derived from
   metadata, single-part books unchanged, and spoiler hiding.
4. Update `docs/data-model-definition.md` §books.json and add this task file.

## Out of scope

- Any change to `data/narrative/books.json` or chapter data JSON files.
- Any change to internal chapter IDs, URLs, or `localStorage` state keys/values.
- Deploying to LAN or production.

## Acceptance criteria

1. In the Read-through selector under Book 4, cells read `1.1`, `1.2`, …,
   `1.34`, `2.1`, `2.2`, …, `2.33`, with no `P1`/`P2` corner marker.
2. Unread selector cells still hide their titles; locked timeline entries and
   unread chapter links stay plain (`Chapter 4.37`).
3. All other reader-facing surfaces use the same `part.chapter` notation
   consistently (`4 · Ch 2.1`, `Book 4 · Chapter 2.1`, `4 · Ch 2.1 — Escape`,
   stepper `2.1`).
4. Numbering is derived from `books.json` `parts` metadata with no Book-4
   hard-coding; Books 1–3 are unchanged.
5. Fast checks, targeted Chromium e2e, and full three-browser e2e + CSP pass.

## Validation

- Fast checks: `python3 scripts/tasks.py check`, `npm run format:check`,
  `npm run lint`, `npm run typecheck`, `npm test`, `npm run data:validate`,
  `npm run narrative:validate`, `npm run data:test`, `npm run build`,
  `git diff --check`.
- Targeted Chromium e2e: `npm run test:e2e -- tests/e2e/part-local-chapters.spec.ts --project=chromium`.
- Full e2e + CSP: `npm run test:e2e` and `npm run test:e2e:csp`.

## Documentation and generated artifacts

- This task file.
- `docs/data-model-definition.md` (`parts` paragraph).

## Risks and unresolved decisions

None.

## Implementation notes

Independent review approved `92d1579` with no P1s and endorsed keeping the
book name in standalone labels (`Book 4 · Chapter 2.1`). Two P3 review
items were addressed before landing:

- `TimelineDock.tsx`: unlocked parted chapter buttons use accessible name
  `Book 4, Chapter 2.1 — Title` while keeping the compact visible label
  `4 · Ch 2.1 — Title`.
- `AsOfPicker.tsx`: visible row names inside the Book 4 tab use the short
  `Chapter 2.1` form while keeping the `Book 4, Chapter 2.1` accessible name.

The P2 note on showing `part.chapter` numbers on unread Read-through list
cells was left unchanged per Maciej's 6 December 2026 rule
(`REVEAL_PARTS_PAST_READ_THROUGH = true`, `docs/data-model-definition.md`).
