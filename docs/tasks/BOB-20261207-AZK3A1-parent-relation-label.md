# BOB-20261207-AZK3A1: show parent_relation on the location inspector

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-07

## Objective and user-visible outcome

In the location inspector, the parent row currently uses a bare "Parent"
label (for example, Vulcan Post-Life Arcology → Parent: Omicron2 Eridani).
Show the location's `parent_relation` instead: "Orbits X", "Located on X",
or "Contained in X". The parent name stays a clickable link. The label is
spoiler-gated exactly like the parent itself.

This is a follow-up to the ADR-0041 smoke check on the 7 December 2026 LAN
deploy of `4900f32`, where the arcology's card only said "Parent".

## Authorization

Queued by the Piotr Developer Manager on 7 December 2026, after that smoke
check, as a normal review branch. It goes to a one-off review first; it is
not authorized for landing or a deploy.

## Binding references

- `../adrs/0041-orbiting-locales.md` (relation vocabulary; `parent_location_id`
  and `parent_relation` are structural and follow the hard ceiling only)
- `../data-model-definition.md` (shared semantic parent table: `orbits`,
  `located_on`, `contained_in`, and `member_of_system`)
- `../design-principles.md` (Read-through and soft-ceiling rules)
- `src/narrative/location-parents.ts` (`LocationParentRelation`)
- `src/components/ObjectInspector.tsx` (the location parent row)

## Decisions

1. **Vocabulary.** The four documented relations map to sentence-case labels
   (CSS already uppercases `dt`): `orbits` → "Orbits", `located_on` →
   "Located on", `contained_in` → "Contained in", `member_of_system` →
   "Member of system". ADR-0041 names the first three; the data model also
   uses `member_of_system` for a star under a star system (for example Sol
   under the Solar System), so that fourth value gets a label rather than
   remaining a bare "Parent".
2. **Fallback.** If a parent is shown but `parent_relation` is missing or not
   one of those four values, the label stays "Parent". Production non-root
   locations always carry both fields; this is for fixtures and defensive
   display, so the UI never invents a relation the projection did not supply.
3. **Spoiler gating.** The row renders only when the parent is in the same
   linkable set as today (`cardLinkEntities`: the soft-ceiling world plus
   entities read but not existing yet). The label is taken from the same
   projected entity as `parent_location_id` (hard ceiling / Read-through).
   If the parent is unread, neither the name nor the relation label appears.
4. **Accessibility.** The parent link's accessible name is
   `"<label>, location: <parent name>"`, matching the Lineage "Other parent"
   pattern (`Other parent, character: Gina`). The visible link text stays the
   parent name, as it is now.

## Scope

- `src/narrative/location-parents.ts`: `locationParentRelationLabel`.
- `src/components/ObjectInspector.tsx`: the location parent row label and
  the parent link's accessible name.
- Tests: `tests/unit/location-parent-label.test.ts`,
  `tests/component/LocationParentRelation.test.tsx`, and
  `tests/e2e/location-parent-relation.spec.ts`.

## Out of scope

- Chapter data, landing, and a deploy.
- Changing the breadcrumb, the parent's "Contains" list, the map, or
  Chronicle.
- A redesign of other inspector relationship labels (Origin, Destination,
  and so on).

## Acceptance criteria

1. At Read through ≥ 4.16, Vulcan Post-Life Arcology's card shows
   "Orbits Omicron2 Eridani", not "Parent".
2. A `located_on` locale (New Handeltown) and a `contained_in` locale
   (New Georgia) show "Located on" and "Contained in" respectively.
3. A parent with no relation still shows "Parent".
4. Before the parent's introduction is within Read through, the row and the
   relation label do not appear.
5. The parent name remains a clickable link, with the accessible name above.
6. Fast checks pass, and one full three-browser e2e plus CSP pass.

## Validation

Fast checks: `python3 scripts/tasks.py check`, `format:check`, `lint`,
`npm run typecheck`, `npm test`, `data:validate`, `narrative:validate`,
`data:test`, `build`, `git diff --check`, and targeted Chromium e2e for
`tests/e2e/location-parent-relation.spec.ts`. Then one full `npm run test:e2e`
and `npm run test:e2e:csp`.


## Validation results

Run on this branch at `3e5df5f`, Europe/Warsaw, 7 December 2026.

- `python3 scripts/tasks.py check`: 155 task files and 44 ADRs.
- `format:check`: pass.
- `lint`: 0 errors, 2 warnings (`react-refresh/only-export-components` in
  `src/components/AboutDialog.tsx:67` and
  `src/components/ChapterNumberingContext.tsx:27`). Both are pre-existing on
  `4900f32`; this branch does not touch those files.
- `npm run typecheck`: pass.
- `npm test`: 1210 passed, 93 files.
- `data:validate`: 502 reconciled systems and six pinned astronomy sources.
- `narrative:validate`: zero state and 268 chapter source files; 221
  candidates.
- `data:test`: 259 passed.
- `build`: pass.
- `git diff --check`: clean.
- Targeted Chromium e2e (`tests/e2e/location-parent-relation.spec.ts`):
  4 passed (24.3 s).
- Full 3-browser e2e (`npm run test:e2e`) on `3e5df5f`: 391 passed, 11
  skipped (19.8 min). No failures and no flake reruns. Per browser, of 134
  tests each: Chromium 130 passed, 4 skipped; Firefox 130 passed, 4 skipped;
  WebKit 131 passed, 3 skipped. The 11 skips are the three Enter-system tests
  (`ENABLE_ENTER_SYSTEM` is false) on all three browsers, plus the iPhone
  Search-focus test skipped on Chromium and Firefox.
- CSP (`npm run test:e2e:csp`): 3 passed (Chromium, Firefox, WebKit), 16.8 s.

## Documentation and generated artifacts

This task file. No ADR or data-model change: the vocabulary is already
documented. The label helper's comment records the fallback.

## Risks and unresolved decisions

None. `member_of_system` is included so a star card does not keep a bare
"Parent" while every other relation is spelled out.

## Manual test checklist (Maciej)

Use a build of this branch, or a later landing of it. No deploy is included.

1. Set **Read through** to Book 4, chapter 4.16 (or later). Open
   **Vulcan Post-Life Arcology**: the card shows **Orbits** and a link to
   **Omicron2 Eridani**, not a **Parent** label. Clicking the link opens
   Omicron2 Eridani.
2. Set **Read through** to Book 1, chapter 1.2 (or later). Open
   **New Handeltown**: the card shows **Located on** and a link to **Earth**.
3. Set **Read through** to Book 3, chapter 3.8 (or later). Open
   **New Georgia**: the card shows **Contained in** and a link to
   **West Mat Four**.
4. Optional: in the pre-book zero state, open **Sol**: the card shows
   **Member of system** and a link to **Solar System**. Open **Earth**: it
   shows **Orbits** and a link to **Sol**.
5. Set **Read through** to Book 4, chapter 4.15 (or any earlier chapter).
   **Vulcan Post-Life Arcology** does not appear, and nothing shows
   **Orbits Omicron2 Eridani**.
6. Phone width (about 390×844): the longer labels (**Located on**,
   **Contained in**, **Member of system**) fit and do not wrap badly.

## Should-fixes after review

The reviewer approved `0bb125f` with should-fixes, applied before landing.
`member_of_system` was accepted.

1. `locationParentRelationLabel` now reads a
   `satisfies Record<LocationParentRelation, string>` map, so a new documented
   relation fails typecheck instead of falling back to "Parent". Missing or
   unknown runtime values still fall back to "Parent".
2. A projection-backed component test introduces a locale that orbits Earth
   at 1.1 and becomes located on Venus at 1.2. At Read through 1.1 the card
   shows "Orbits Earth". At Read through 1.2, with either chapter 1.1 or
   chapter 1.2 selected, it shows "Located on Venus".
   `docs/design-principles.md` §5.3 (and ADR-0041) treat `parent_location_id`
   and `parent_relation` as structural fields: they take the latest write
   read, not the soft ceiling. Selecting chapter 1.1 after reading 1.2 only
   lowers the soft ceiling, so the label does not roll back to "Orbits Earth".

Re-run of the fast checks after those fixes, Europe/Warsaw, 7 December 2026:

- `python3 scripts/tasks.py check`: 155 task files and 44 ADRs.
- `format:check`: pass.
- `lint`: 0 errors, 2 pre-existing `react-refresh` warnings, unchanged.
- `npm run typecheck`: pass.
- `npm test`: 1213 passed, 93 files (three new projection-backed cases).
- `data:validate`, `narrative:validate`, `data:test` (259), `build`, and
  `git diff --check`: pass, same as at `3e5df5f`.

