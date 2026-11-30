# BOB-20261130-PTEHZH: description before current state; chapter links join card history

Status: Ready
Phase: 5 (publication readiness)
Last updated: 2026-11-30

## Objective and user-visible outcome

Two fixes from Maciej's v0.9.1 bug batch (items 1 and 5):

1. **Card order.** On every info card the description comes before the
   current state: after the structural fields (species, gender, dates,
   parent, contains, …) and before Mapped astronomy and Map context. This
   covers locations, organizations and vessels, and the character Overview.
2. **Chapter links keep history.** A chapter link inside a card (recency
   "Active in Chapter X", "First mentioned in", lineage birth chapters,
   travel-history chapters) pushes exactly one inspector history step, like
   a relationship link. Back returns to the card it was followed from, and
   Forward returns to the chapter. Before this, such a link replaced the
   whole stack with the chapter card, so Back and Forward were disabled
   (Maciej: Jacques, then a linked card, then a travel-history chapter).

The chapter eyebrow stepper, the timeline, the chapter picker and the map
badge's chapter link are unchanged. Item 2 of the batch (travel history
rows) stays as it is.

## Spoiler gating

Following a chapter link still uses `selectKnowledgeChapter`: it moves the
view chapter within the spoiler ceiling and never changes Read through.
Entries that the new view makes ineligible are dropped from the stack under
the existing generation-guarded rewrite, so Back can never show a card the
current view does not allow.

## Authorization

The Captain (Maciej), relayed by the Piotr Developer Manager on
30 November 2026 (Europe/Warsaw), decided items 1 (all entity types,
characters included) and 5 (option a) and authorised them as one review
branch `bob-20261130-inspector-order-chapter-history` from origin/master.
Push the branch for review; do not land it. No LAN or production deploy.
No book text and no `data/` changes.

## Binding references

- `../../AGENTS.md`
- `../development-process.md`
- `../design-principles.md` §2.5
- `../design/phase-2-desktop-ui.md` §9
- `../technical-design.md` (inspector history)
- [ADR-0030](../adrs/0030-in-app-back-via-browser-history.md)
- `BOB-20261116-ZBZF9F-in-app-back-navigation.md`
- `BOB-20261115-446D62-chapter-links.md`

## Scope

- `src/components/ObjectInspector.tsx`: Description before Current state on
  every narrative card; a separate `onChapterStep` for the chapter stepper,
  so `onChapterSelect` means a chapter link inside a card.
- `src/App.tsx`: `selectCardChapter` and `pushInspectorHistory`;
  `updateProgress` can push the requested selection instead of starting a
  new stack. The stepper keeps `selectTimelineChapter`.
- `src/styles.css`: an empty details list takes no space.
- Docs: ADR-0030 (decision and amendment), `technical-design.md`,
  `phase-2-desktop-ui.md` §9, and the back-nav task doc.
- Tests: `tests/component/ObjectInspector.test.tsx` (order) and
  `tests/component/App.test.tsx` (history).

## Out of scope

- Travel-history rows (item 2), Bob labels (item 3), lineage data and the
  per-entity chronicle (item 4).
- `data/`, push to master, tags, deploys.

## Acceptance criteria

1. A character Overview shows its structural fields, then Description, then
   Current state.
2. A location, organization or vessel card shows its structural fields, then
   Description, then Current state, then Mapped astronomy (when joined) and
   Map context (locations).
3. Jacques → inline link to Mario → Mario's travel-history chapter link
   pushes one entry per step (three in total). Back is enabled and returns to
   Mario, Forward returns to the chapter, two Backs reach Jacques, and Read
   through is unchanged. When a card chapter link moves the view so that
   earlier entries become ineligible, they are pruned and the adjacent
   duplicates this leaves are collapsed, so no Back step stays on the same
   card.
4. The chapter stepper still pushes no entry, also after a card chapter link.
5. Existing back-nav and chapter-link tests pass unchanged or are updated
   only where they asserted the old behaviour.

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
# Affected e2e only, Chromium, --workers=2, temporary config on port >= 4300
# (back-nav, chapter-links, chapter-stepper and the inspector specs).
```

## Manual test checklist (Maciej)

On desktop and on a phone, with Read through at 2.68 or later:

1. Open Delta Pavonis: Description comes before Current state, and both come
   before Mapped astronomy and Map context.
2. Open Delta Pavonis 4 and an organization or vessel: same order.
3. Open Jacques: in Overview, Description comes before Current state.
4. From Jacques, tap the Mario link, open Travel history and tap a chapter.
   The chapter card opens and ← is enabled.
5. Tap ←: Mario's card returns. Tap →: the chapter returns. Tap ← twice:
   Jacques returns. Read through has not moved.
6. Repeat step 4 with a "First mentioned in" or "Active in Chapter" link.
7. On a chapter card, use the eyebrow ‹ › stepper: it changes the chapter in
   place and adds no Back step.
8. On a phone, device Back after step 4 returns to Mario, then Jacques, then
   closes the card.

## Log

### 2026-11-30 (Europe/Warsaw)

- Branch `bob-20261130-inspector-order-chapter-history` in
  `~/src/bobiverse-bugs1-5`, from origin/master `1615e26`.
- Unit and component tests fail without the fix: the four order tests and
  both new history tests fail on the base code and pass with it.
- Fast checks: `tasks.py check`, format:check, lint, typecheck, `npm test`
  (881 passed; `script-help` needed the usual `.venv` symlink and then passed
  8/8), data:test (223 OK), data:validate, narrative:validate, build and
  `git diff --check` all pass.
- Chromium-only e2e (port 4300, `--workers=2`, temporary untracked config,
  deleted afterwards): back-nav, chapter-links, chapter-stepper and the
  inspector, chapter and history tests in `atlas.spec.ts`, 38 tests: 32 passed
  and 6 timed out at the 30 s budget while piotr was loaded (load average
  about 17). Rerun alone with `--workers=1 --repeat-each=3`: the phone detail
  sheet, inspector header and stepper/back-nav tests passed 3/3 each. "picking
  a read-through chapter shows that chapter" (`atlas.spec.ts:3050`, a path
  this branch does not touch) runs at 28-32 s against its 30 s budget and
  failed 4 of 6 runs; on the base code it also failed 1 of 6 at 31.9 s. It is
  a time-budget issue, not a regression.
- Independent review of `19c0bf8`: approved, to land after the test-budget
  branch and a full 3-browser e2e. Fold-ins: `pushInspectorHistory` collapses
  adjacent duplicates left by pruning ineligible entries (Jacques, Mario,
  Chapter 2.59, Mario, then Chapter 2.57 gives Jacques, Mario, 2.57, not a
  doubled Mario), with a component test of that walk that fails when either
  the eligibility filter or the dedupe is removed; doc tidy-ups in
  `phase-2-desktop-ui.md` §9, ADR-0030's amendment and the `App.tsx` comment
  (the chapter picker goes through `selectKnowledge` and the read-through
  confirmation; pruning is a generation-guarded rewrite).
