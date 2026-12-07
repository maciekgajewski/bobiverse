# BOB-20261206-2YAHC9: orbiting locales and a second biological parent

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-06

## Objective and user-visible outcome

Implements the accepted ADR-0041 and ADR-0042.

- A `locale` may orbit a star system, star, planet, dwarf planet or moon
  (`parent_relation: "orbits"`), never a belt or Oort cloud, and carries no
  `orbital_order`. The validator now enforces the whole documented location
  parent table, which nothing enforced before.
- A character may carry an optional `other_parent_id`, the second direct
  biological parent. The Lineage card gets one "Other parent" row, and both
  parents get Chronicle entries.

Nothing changes on screen until the Extractor migrations land (below): no
existing record uses either shape yet.

## Authorization

Maciej accepted both ADRs at 12:32 on 6 December 2026, and decided the
Step 1 findings at 12:39 (widen the table, temporary two-row allowlist),
relayed by the Piotr Developer Manager. That counts as the Captain's
authorisation. The work is on review branch `bob-20261206-orbit-other-parent`
from origin/master `66c2832`, with origin/master `ba612f0` (the accepted ADRs
and their documentation) merged in. It goes to a one-off review first; it is not
authorized for landing or a deploy.

## Binding references

- `../adrs/0041-orbiting-locales.md`, `../adrs/0042-second-biological-parent.md`
- `../adrs/0035-replicant-of-field.md` (the inheritance rule that `other_parent_id`
  stays out of) and `../adrs/0039-parent-source-provenance.md` (`parent_source`)
- `../data-model-definition.md` (shared semantic parent table, orbital order,
  character lineage)
- `../design-principles.md` (Read-through and soft-ceiling rules)

## Decisions (from the ADRs and the Step 1 review)

1. **Parent table.** `src/narrative/location-parents.ts` holds the whole
   documented table. Added to it: `locale` under `star_system` or `star` with
   `orbits`; `locale` under `planet`, `dwarf_planet` or `moon` with `orbits`
   as well as `located_on`; and (Maciej, 6 Dec) `locale` under a
   `megastructure` with `located_on` as well as `contained_in`, for inner-surface
   locales. Belts and Oort clouds are never locale parents.
2. **Where it runs.** `assertProjectedLocationsAt` checks every effective
   `(parent kind, child kind, parent_relation)` at every Read through and soft
   ceiling, so an update that changes a kind or parent is checked too.
3. **No orbital order for locales.** An orbiting locale gets no
   `orbital_order`: none is allocated, none is retained, an authored value is
   rejected, and it does not count in the sibling sequence (planets and belts
   keep theirs). It still appears in its parent's `child_ids`.
4. **Temporary allowlist (removed).** Two existing rows broke the table and were
   listed in `PENDING_LOCATION_PARENT_MIGRATIONS`:
   `location:bill-skunkworks` (1.17, `located_on` star system
   `location:epsilon-eridani`) and `location:newholme` (4.41, `contained_in` star
   system `location:gamma-pavonis`). The Extractor re-parented both in BE-33
   (`7d69bb2`); a follow-up on `bob-20261207-drop-pending-parent-migrations`
   deleted the list and its tests.
5. **`other_parent_id`.** Optional on `character` and nullable on
   `character_update`. It requires `parent_id` (schema, and the effective value
   after each chapter), differs from it and from the character, resolves like
   `parent_id`, is never allowed on a replicant (`replicant_of`, however it
   arrives) and never beside `parent_source: "genealogy_supplement"`. `parent_id`
   is the parent the source names first. Not inherited under ADR-0035, and
   `parent_source` is unchanged. A replicant can never have a second parent.
6. **Identity, not condition.** Like `parent_id`, it follows Read through only
   (not in `softCeilingProperties`). The card shows it only when the target is in
   the projected world.
7. **UI.** One "Other parent" row in the Lineage card (a link, no arrow, its own
   ancestors not walked). The section also shows when only the other parent
   resolves. Chronicle: a second "Child of X" for the child and "Child: Y" for
   the other parent, dated like `parent_id`. Map, travel and search are
   untouched.
8. The ADR-0035 gap (a biological child of a replicant is forced to carry
   `replicant_of`) is out of scope: a separate small ADR.

## Scope

- `src/narrative/location-parents.ts` (table, `carriesOrbitalOrder`; the
  temporary allowlist has been removed).
- `src/narrative/model.ts`: parent-table check, orbital-order exemption,
  `other_parent_id` in the schema-checked flow (identity map, reference
  resolution on introductions and updates, structural reference), the
  `characterOtherParent` helper, entity typing.
- `data/schema/narrative-data-model.schema.json` and
  `src/narrative/schema-diagnostics.ts`.
- `src/narrative/chronicle.ts`, `src/components/ObjectInspector.tsx`,
  `src/styles.css`.
- Tests: `tests/unit/location-parent-table.test.ts`,
  `tests/unit/other-parent.test.ts`, `tests/component/OtherParent.test.tsx`.

## Out of scope

- Any chapter data (the Extractor owns it): 4.16 orbits, Maleb's
  `other_parent_id: character:gina` in 4.20, and the re-parent of the two
  allowlisted rows.
- ADR and documentation amendments (already on master as `ba612f0`, from
  `bob-20261206-schema-gap-adrs`) and the ADR-0035 follow-up ADR.
- A two-branch Lineage design, landing, and a deploy.

## Corpus check (Step 1)

The whole table, run against the whole corpus, flagged 10 locale introductions:
eight `located_on` the 4.6 topopolis (fixed by widening the table), plus
`location:bill-skunkworks` and `location:newholme` (allowlisted). Nothing else
breaks. A scratch copy outside the repo, with 4.16 orbiting
`location:omicron2-eridani` (its mention removed), Maleb carrying
`other_parent_id: character:gina`, both allowlisted rows made `unmapped`, and the
allowlist deleted, validated the corpus (zero state and 258 chapter files). It
was discarded.

## Acceptance criteria

1. The validator enforces every row of the parent table, with the ADR-0041 and
   topopolis additions and nothing else allowed; each rule has a positive and a
   negative test.
2. The allowlist hides exactly its two rows and nothing else.
3. An orbiting locale has no `orbital_order` and does not disturb its siblings.
4. `other_parent_id` obeys every rule in decision 5, with schema and semantic
   tests for each, and projects and clears at Read through.
5. Lineage shows one "Other parent" row and Chronicle shows both parents'
   entries, with no unread leak.
6. `narrative:validate` passes on the current corpus, with no data change.
7. Fast checks pass, and one full three-browser e2e plus CSP pass.

## Validation

Fast checks: `python3 scripts/tasks.py check`, `format:check`, `lint`,
`npm run typecheck`, `npm test`, `data:validate`, `narrative:validate`,
`data:test`, `build`, `git diff --check`. Then one full `npm run test:e2e` and
`npm run test:e2e:csp`.

No Chromium spec covers the new row: the current data has no character with
`other_parent_id`, and the Extractor's migration is what adds one. The component
tests render the real card for the row, the label, the click and the no-leak
cases.

## Validation results

Run on this branch at `18454a2` (post-merge of origin/master `ba612f0`, including
the typecheck fix), Europe/Warsaw, 6 December 2026.

- `python3 scripts/tasks.py check`: 153 task files and 44 ADRs.
- `format:check`: pass.
- `lint`: 0 errors, 2 warnings (`react-refresh/only-export-components` in
  `src/components/AboutDialog.tsx:67` and
  `src/components/ChapterNumberingContext.tsx:27`). Both are pre-existing on
  `ba612f0`; this branch does not touch those files.
- `npm run typecheck`: pass.
- `npm test`: 1201 passed, 91 files.
- `data:validate`: 502 reconciled systems and six pinned astronomy sources.
- `narrative:validate`: zero state and 258 chapter source files; 186
  candidates.
- `data:test`: 259 passed.
- `build`: pass.
- `git diff --check`: clean.
- Full 3-browser e2e (`npm run test:e2e`): 378 passed, 11 skipped, 1 failed
  (19.3 min). The failure is the known Firefox flake
  `tests/e2e/travel-lines.spec.ts:155` (hovering a Bob travels corridor). A
  rerun of that spec alone on Firefox passed (9.6 s). Per browser, of 130
  tests each: Chromium 126 passed, 4 skipped; Firefox 125 passed, 4 skipped, 1
  failed then passed on rerun; WebKit 127 passed, 3 skipped. The 11 skips are
  the three Enter-system tests (`ENABLE_ENTER_SYSTEM` is false) on all three
  browsers, plus the iPhone Search-focus test skipped on Chromium and Firefox.
- CSP (`npm run test:e2e:csp`): 3 passed (Chromium, Firefox, WebKit), 16.6 s.

## Risks and unresolved decisions

None remaining. BE-33 (`7d69bb2`) migrated the two allowlisted rows, 4.16, and
Maleb. The follow-up on `bob-20261207-drop-pending-parent-migrations` deleted
`PENDING_LOCATION_PARENT_MIGRATIONS` and its tests.

## Manual test checklist (Maciej)

Use a build of this branch. The BE-33 data migration is already in the
corpus.

1. Set **Read through** to Book 4, chapter 4.44 (or later). Open Garfield:
   **Lineage** has no **Other parent** row (only Maleb has a second parent).
2. Open Maleb: the Lineage card lists Kal and his ancestors, then one
   **Other parent** row for Gina, with no arrow and none of her ancestors.
   Clicking it opens Gina. This is visible from Read through 4.20.
3. Gina's Chronicle has "Child: Maleb" and Maleb's has both "Child of Kal"
   and "Child of Gina". With Read through before 4.20, neither shows.
4. With Read through before 4.16 the Vulcan Post-Life Arcology does not
   exist. From 4.16 it is a locale that orbits Omicron² Eridani (no
   `orbital_order`), it is listed under that system, its breadcrumb shows
   the system, and Steven Gilligan's last known system resolves to it. It
   draws nothing on the map.
5. From 1.17, Bill's skunkworks is a locale that orbits Epsilon Eridani.
   From 4.41, Newholme is unmapped (no parent). Neither is allowlisted.
6. The guided system view still draws nothing for a locale among orbital
   siblings.
7. Phone width (about 390×844): the Lineage card with an Other parent row
   fits and the label does not wrap badly.

## Should-fixes after review

The reviewer approved `af8a83d` with should-fixes, applied before landing:

1. The allowlist stale-entry test now projects the real corpus at the latest
   chapter and checks that each entry still matches the entity's effective
   parent and relation and still violates the table. An update that re-parents
   a row would fail it.
2. Chronicle lineage dedupes an update that restates an unchanged `parent_id`
   or `other_parent_id`. A change, a first write, or a write after a clear
   still adds an entry.
3. The exhaustive parent-table unit test covers 11 location kinds × 11 kinds ×
   4 relations = 484 combinations (not 4,356). The expected triples are a flat
   list of documented rows, not a mirror of the code's grouping. A parent-kind
   change that leaves existing children illegal is also tested.
