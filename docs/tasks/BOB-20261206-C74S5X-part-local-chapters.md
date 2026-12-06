# BOB-20261206-C74S5X: part-local chapter numbers

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-06

## Objective and user-visible outcome

In books that have parts, chapter numbers shown to the reader follow the
source: Book 4 chapter `4.35` reads "Part 2 · Chapter 1", with the heading
"Escape". Internal chapter IDs stay continuous and unchanged (`4.35`),
including URLs and stored ids. The change applies everywhere a chapter number
reaches a reader. Books without parts are unchanged.

## Authorization

Maciej requested this, relayed by the Piotr Developer Manager on 6 December
2026, which counts as the Captain's authorisation. The work is on review
branch `bob-20261206-part-local-chapters` from origin/master `04b9db8`. It
goes to a one-off review first; it is not authorized for landing or a deploy.

## Binding references

- `../design-principles.md` §1 (hard ceiling: unread chapter titles stay
  hidden)
- `../data-model-definition.md` §books.json (`parts`; the Read-through list
  may show part-local numbers, but unread titles stay hidden)
- `BOB-20261204-6ZZE3V-chapter-part.md` (schema, `chapterPartNumber`, and the
  original chapter-card "Part N ·" label)
- `BOB-20261204-JZQEBC-book4-parts.md` (Book 4 part boundaries in
  `books.json`: part 1 at chapter 1, part 2 at chapter 35)

## Scope

1. One shared formatting helper, `src/narrative/chapter-numbering.ts`, that
   derives the part and part-local number from the book's `parts` in
   `books.json`. Stored chapter titles and IDs are not edited.
2. Reader-facing labels use that helper: the chapter card (eyebrow, stepper,
   heading, illustration alt text), chapter links, Read-through chip, picker
   and confirmation, As-of pill, picker and selects, the timeline, breadcrumbs,
   journey tooltips, "as of" / "revealed in" / "last active" copy, and
   matching aria labels.
3. For a titled chapter the stored continuous-number prefix ("35 - Escape")
   is still stripped, so the heading is the bare title. An untitled chapter
   in a part uses its part-local number as the heading, not the continuous
   one.
4. Unit tests for part boundaries, unparted books, titles, and spoiler /
   ceiling interactions; component tests for the card, picker, stepper, As-of
   and timeline; targeted Chromium e2e.
5. This task file, the data-model part-label paragraph, and a pointer from
   the 6ZZE3V out-of-scope note.

## Out of scope

- Any change to chapter JSON, `books.json`, or the Extractor's title
  convention. Display derives the number; data is untouched.
- Landing or a deploy.

## Data decision

Display derives the part-local number from `parts` in `books.json`, with one
shared helper. That avoids duplicating a part number in every chapter record.
The stored titles already carry a continuous-number prefix that the display
strips, so "35 - Escape" still yields the heading "Escape". The Extractor
does not need a new convention.

## Decision: unread chapters in the Read-through controls

Maciej chose this on 6 December 2026, relayed by the Piotr Developer Manager.

The Read-through picker and the native Read-through select show part-local
numbers and part markers for every chapter, read or unread. As Maciej put it,
"the list of chapters is barely a spoiler." Unread chapter titles stay
hidden, as they do today. Locked timeline entries and unread chapter links
keep the plain chapter ID.

## Acceptance criteria

1. Book 4 chapter `4.35`, once read, is shown as "Part 2 · Chapter 1" with
   the heading "Escape". `4.34` is "Part 1 · Chapter 34". `4.1` is
   "Part 1 · Chapter 1". The card's `data-chapter`, URLs and ids stay `4.35`.
2. Books 1–3 are unchanged: "Chapter 1.12" stays "Chapter 1.12".
3. Every reader-facing chapter number uses the shared helper, including aria
   labels, tooltips and badges such as "As of …".
4. The Read-through picker and native select show part-local numbers and
   part markers for every chapter, but never the title of an unread chapter.
   Locked timeline entries and unread chapter links keep the plain chapter
   ID.
5. No narrative data file changes.
6. Fast checks pass, targeted Chromium e2e of the part-local specs passes, and
   one full three-browser e2e plus CSP pass.

## Validation

Fast checks: `python3 scripts/tasks.py check`, `format:check`, `lint`,
`npm run typecheck`, `npm test`, `data:validate`, `narrative:validate`,
`data:test`, `build`, `git diff --check`.

Targeted Chromium: `npm run test:e2e -- tests/e2e/part-local-chapters.spec.ts --project=chromium`.

Then one full `npm run test:e2e` and `npm run test:e2e:csp`.

## Documentation and generated artifacts

- This task file.
- `docs/data-model-definition.md`: the `parts` paragraph describes part-local
  reader-facing numbers, records that the Read-through list may show parts
  (Maciej: "the list of chapters is barely a spoiler"), and keeps unread
  titles, locked timeline entries and unread links spoiler-gated.
- `docs/tasks/BOB-20261204-6ZZE3V-chapter-part.md`: the out-of-scope note now
  points here.

## Risks and unresolved decisions

None.

## Manual test checklist (Maciej)

Use a build of this branch. Set **Read through** to Book 4, chapter 4.36
(the second chapter of Part 2).

1. Desktop (about 1440×900): the map badge reads **As of Part 2 · Chapter 2**
   when you are viewing 4.36, and **As of Part 2 · Chapter 1** when you step
   back to 4.35. The Read through chip reads **4 · P2 · Ch 2**.
2. Open the chapter card for 4.35: the eyebrow is **Part 2 · Chapter**, the
   stepper shows **1**, and the heading is **Escape**. The previous chapter is
   the last chapter of Part 1 (4.34), shown as **Part 1 · Chapter 34**. The
   address and the card's identity stay `4.35`.
3. Open the **Read through** picker and choose the Book 4 tab. Every cell
   uses part-local numbers, and the first cell of Part 2 carries a small
   **P2** tag. A later cell such as 4.37 shows **3** (Part 2 · Chapter 3) but
   has no title.
4. On the chapter timeline, 4.35 reads **Part 2 · Ch 1 — Escape**. A chapter
   past your Read through stays **Chapter 4.37** (or similar) and shows no
   part and no title.
5. A chapter link on a card (for example "Last active" or a chronicle entry)
   for a read Book 4 chapter names it by part. An unread chapter, if one is
   visible as plain text, stays "Chapter 4.37".
6. Set Read through back to a Book 1 chapter, for example 1.12. Everything
   looks as it did before: the badge is **As of Chapter 1.12**, the chip is
   **1 · Ch 12**, and the card stepper shows **1.12**.
7. Phone-width (about 390×844): the As of pill and its picker use the same
   part-local wording for a read Book 4 chapter, and still never list a
   chapter past Read through.

## Implementation notes

The reviewer approved `09d5f53` with should-fixes to comments; this task is
marked Done for landing.

The app provides `narrativeChapterNumbering` (from `books.json`) through
`ChapterNumberingProvider`. Isolated tests that do not wrap the provider keep
the old book-wide labels. `NarrativeChapterDetail.partNumber` remains on the
model; the card now derives the part from the shared helper instead.
