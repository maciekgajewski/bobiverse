# BOB-20261225-GEAB0E: playback animation-point generator (ADR-0045 task 2)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Build the ADR-0045 animation-point chain. It derives the ordered chain of
departures, arrivals, lane openings and tagged events at runtime from the
Read-through corpus, with no As of cut, memoized per Read through. No visible
change in the app.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. Work is on branch
`bob-20261225-playback-animation-points` from `origin/master` (`f49c277`).
No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 2 of the breakdown,
  "Animation points", "Journey timing" and "Where the chain is defined".
- `../technical-design.md`, elapsed-time playback.
- `BOB-20261225-6G0PMZ-playback-extraction-fields.md`, note for task 2.

## Scope

- Runtime chain builder that reuses the TypeScript world and travel-history
  derivation, scoped to Read through with soft ceiling 9999.
- Memoization per Read through, and idle or first-demand scheduling.
- No committed chain file, schema, generator scripts or stale-file check.
- Speed-constants table with the 0.75 c placeholder marked.
- Tests for determinism, ordering, timing methods, pairing, date points and
  ceiling fields.

## Out of scope

- Runtime Read-through filtering of the chain (task 3).
- Playback UI, landing and deploy.
- Authoring chapter JSON.

## Acceptance criteria

1. The runtime chain is deterministic and ordered as the ADR specifies.
2. Every departure is paired with its arrival and precedes it; fallback legs
   without a departure have an arrival only.
3. Every `date_point` is a derived date point.
4. Departure timing records explicit, derived-from-speed,
   derived-from-bracketing-dates or fallback.
5. Explicit `journey_timing` is used only when the leg's start at Read through
   is consistent with it; otherwise it is dropped and a warning is logged.
6. `npm run validate` runs the unit tests, including the sampled prefix-stability
   check, and then the full 281-chapter prefix-stability check.
7. `python3 scripts/tasks.py check` and `git diff --check` pass.

## Validation

- `npm run validate`
- `npm run test:animation-prefix-full`
- `python3 scripts/tasks.py check`
- `git diff --check`
- `git diff --check`

## Decisions

- Lanes are unordered endpoint pairs, which gives the ADR's 33 corridors.
  `travelLegCorridorKey` splits non-straight legs and gives 34.
- A departure's `known_from` is its arrival chapter, because the leg is keyed
  by that arrival. A previous sighting can be read after the arrival.
- Speed-derived and duration-derived departure dates use the start of the
  arrival date range and are stored at month precision.
- Dates taken from authored arrival, event or lane records use timing source
  `authored`. `explicit` is reserved for authored `journey_timing`.
- A derived departure earlier than every date point links to the first date
  point.
- The generator logic is TypeScript, so it calls the existing leg derivation
  directly. `scripts/generate_animation_points.py` is the documented Python
  entry point and runs that TypeScript through tsx.

## Log

- Started from `f49c277`.

## Corridor count

The ADR counts 33 travel corridors. `travelLegCorridorKey` gives 34 because a
non-direct leg is keyed as its own traversal, including its path. The two arc
legs between the same pair of systems, one bowing away and one bowing toward,
are two keys but one unordered endpoint pair. Counting unordered endpoint
pairs gives 33: 31 straight pairs, that one arc pair, and one course-change
pair. Lane openings therefore group by unordered endpoint pair. This is a
difference in grouping, not a data bug.

## Log

- The first `npm run validate` failed the stale-file check because Prettier
  collapses short arrays onto one line and the generator wrote them expanded.
  The generator now formats its output with the pinned Prettier JSON parser,
  the same approach as `format_json_bytes` in `scripts/common.py`.
- The 2 lint warnings are the pre-existing fast-refresh warnings in
  `AboutDialog.tsx` and `ChapterNumberingContext.tsx`.
- Added a test that a later chapter reclassifying a leg drops its explicit
  timing, falls back to derived timing and logs a warning.

## Rework: runtime chain (manager option 1)

The review of `3eb92dd` found that one chain generated from the full corpus is
not prefix-stable. The manager chose option 1.

- The chain is derived at runtime by `buildAnimationChain`. It drops chapters
  after Read through, then reuses the existing world and travel-history code
  with no As of cut (soft ceiling 9999). There is no second leg derivation.
- `AnimationChainStore` memoizes the chain on Read through only. Playback and
  As of changes never rebuild it.
- `scheduleAnimationChainBuild` starts the build in `requestIdleCallback`, with
  a timer fallback, after the first map paint. A first demand (Play or a date
  card) builds it synchronously instead. The store exposes `preparing` and
  `ready`. App is not wired yet, so there is no visible change.
- Dropped: `src/data/animation-points.json`, its freshness check in
  `validate_data.py`, `scripts/generate_animation_points.py`,
  `scripts/generate-animation-points.ts` and `npm run animation:generate`.

## Notes for later tasks

- **Task 3.** Two pre-story departures link to the 2016 date point, because the
  date points jump from 2016 to 2133. The info card shows the point's own
  `story_date` at its precision. The date-point link is used only for As of.
- **Task 4.** The transport's "preparing" state UI belongs to task 4. This task
  only exposes the `preparing` / `ready` state.
  Task 4 also wires the schedule: on coarse-pointer or phone devices the idle
  build is skipped, and Play or a date-card Play action calls `demand()`. The
  date card can show its Play buttons without the chain.
- **Task 9.** Phones no longer run the idle build (delta review of `66e9ea6`).
  If the phone-profile perf check shows jank from the build on first demand,
  the build moves to a Worker then, not now.

## Budget

No main-thread task over 50 ms during playback or As of changes, plus one idle
build per Read-through change. Playback and As of changes only read the
memoized chain, so they do no chain work.

Measured idle-build time on piotr (AMD Ryzen 5 5600, load average about 10),
minimum of 7 runs after one warm-up, real corpus:

- Read through 4.67 (full corpus, 281 chapters): 415 ms desktop. Phone estimate
  at 4-6x: about 1.7-2.5 s.
- Read through 2.20: 72 ms desktop. Phone estimate at 4-6x: about 0.3-0.4 s.
- A memoized read of an already built chain: under 0.01 ms, and the build count
  stays 1.

The build runs once per Read-through change, at idle or on first demand, never
during playback or an As of change.

## Delta review of `66e9ea6`

- **Idle build.** Desktop keeps the idle build. On coarse-pointer or phone
  devices, `scheduleAnimationChainBuild` skips it. The device check is
  `isCoarsePointerDevice`, which uses `(pointer: coarse)`, the same check as
  `isCoarsePointer` in `MapScene.tsx`, and can be injected in tests. On those
  devices the chain is built only on first demand (Play or a date-card Play
  action), behind the store's `preparing` state. No Worker and no chunking.
  The UI wiring stays in task 4.
- **Schema.** Deleted the unused `data/schema/animation-points.schema.json`.
  The historical "Proposed file" paragraph and task table in ADR-0045 still
  name it as the original proposal.
- **Prefix stability.** Fast `npm test` checks a fixed sample: the first and
  last chapter of each book, plus 1.19, 2.13, 2.16, 2.20, 2.30 and 2.31. The
  full 281-chapter check lives in `tests/prefix/`, outside the vitest include,
  and runs through `npm run test:animation-prefix-full`
  (`vitest.prefix.config.ts`), which `npm run validate` calls after
  `npm run test`. The full file also asserts that
  `validate` still calls it, so removing that step fails the gate. `scripts/land_and_verify.py` runs
  `npm run test:animation-prefix-full` after the unit tests and before e2e,
  logged to `animation-prefix-full.log`. CI stays on the sample.
- Master is not merged yet; BE-36 is still landing.

## Delta review follow-up

- **P2-1.** A reclassified leg kept its explicit timing, because the prefix
  comparison went away with the generated file. `explicitTimingConsistent` is a
  cheap check on the stops already derived for this Read through. The leg's
  origin must be where the character was last sighted before the departure. An
  authored departure must also not fall before the previous sighting at the
  origin. A speed-derived departure may fall before that sighting, as ADR-0045
  allows, so that part of the check applies only to authored departures.
  Otherwise the explicit timing is dropped, the arrival returns to its authored
  date, the departure is derived, and a warning is logged. No histories are
  re-derived. On the real corpus at Read through 4.67 the check drops nothing.
- **P2-2.** A day-precise departure plus a duration in calendar days now gives a
  day-precise arrival. The explicit departure day is kept, and the departure
  stays before its arrival.
- **P3.** Scope, acceptance criteria 1, 5 and 6, and the validation section now
  describe the runtime chain.
- **Test timeouts.** `App.test.tsx` timeouts at 5000 ms are getting frequent
  under load (22, then 4 failures in the reviewer's loaded runs). This branch
  does not cause them. Task 9 will look at it if it keeps happening.

## Review rework after BE-36 (2026-12-26)

- Merged `origin/master` (`ad44428`, including the BE-36 journey_timing
  data) into the branch with a normal merge (`3b87637`), no conflicts.
- **P1.** Removed the unused assignments in the explicit-timing drop block of
  `src/narrative/animation-points.ts`. Lint now reports only the 2
  pre-existing fast-refresh warnings.
- **P2-a.** `journey_timing.origin_id` is the star-system location of the leg
  origin as known at the arrival chapter. The schema accepts it, and the
  validator checks it against that origin; the existing date checks stay.
  `scripts/fill-journey-timing-origin-id.ts` filled all 18 existing timings
  with no mismatches; the codemod and data are a separate commit
  (`5da6e7c`), after which the field became required. At runtime, timing
  with a departure date or a duration applies only while the leg origin at
  Read through equals `origin_id`; otherwise it is dropped and a warning is
  logged. This replaces the earlier previous-sighting origin heuristic.
  Timing with only an arrival date or only a speed or drive generation
  survives reclassification, as the contract now states. On the real corpus at
  Read through 4.67, Bob at 4.3 now keeps its explicit timing; Herschel and
  Neil at 3.58 are still dropped by the date check.
- **P2-b.** A ship-frame duration is metadata only and never produces a
  calendar date. The ordering repair never flattens an explicit day-precision
  departure; on conflict it drops the timing, derives the departure again and
  logs a warning.
- **P3.** The full prefix test asserts a non-empty corpus instead of 281.

## Review approval (2026-12-26)

- The review of `3e411bf` approved the rework. Its one P3 asked to delete the
  one-off codemod `scripts/fill-journey-timing-origin-id.ts`, because the
  backfill is done and `origin_id` is now required, so the codemod can no
  longer run on data without it. Deleted, and the mention in
  `docs/chapter-extraction.md` reworded to say the backfill happened once and
  the script was removed. The earlier log entry naming the codemod is kept as
  history. The codemod stays in git history at `5da6e7c`.

## Validation performance fix (2026-12-26)

- Landing the playback stack (tasks 2–7) failed `npm test` because
  `tests/unit/browser-startup-validation.test.ts` "does not increment the
  constraint-pass count when the runtime skip is set" timed out at 5000 ms.
  The `origin_id` check added in the review rework above made
  `assertJourneyTimingArrivals` call `travelLegOriginIds`, which prepared
  and generated the same chapter-prefix worlds that `travelLegArrivalKeys`
  already builds for the same chapters, so every full corpus preparation did
  that work twice.
- Fix on the stack tip branch `bob-20261226-playback-map-animation`: a new
  private `travelLegArrivals` builds each prefix world once and collects both
  the arrival keys and the origin ids from it. `assertJourneyTimingArrivals`
  uses it; `travelLegArrivalKeys` and `travelLegOriginIds` stay exported
  with the same signatures and results. The checks run in the same order, so
  errors and messages are unchanged. No other duplicate per-chapter prefix
  world build was added to the validation path by tasks 2–7.
- Test alone, 3 runs each: before 2319 / 2307 / 2370 ms; after 1232 / 1218 /
  1189 ms; master `bd60cd4` 1225 / 1245 / 1241 ms.
- Same test inside the full `npm test`: before 4640 / 4785 ms in diagnostic
  runs, and 6455–7156 ms (timed out) in the three landing attempts; after
  2765 ms; master 2795 ms.
- After the fix: typecheck, lint (only the 2 pre-existing fast-refresh
  warnings), Prettier, `python3 scripts/tasks.py check` and
  `git diff --check` pass; `npm test` passes 1372 of 1372 tests in 106
  files.

## Compact trail test timeout (2026-12-26)

- After the validation performance fix above, landing the playback stack
  failed `npm test` twice more on
  `tests/component/App.test.tsx` "walks the compact object trail from the
  merged Epsilon Eridani system to a child", at 5053 and 5042 ms against the
  default 5000 ms timeout. In the six `land-verify/20261226T*` full-suite
  runs it took 2108-5179 ms and timed out in four of them; alone it takes
  about 2 s on both master and the stack. It is a load-sensitive integration
  test with a timeout that is too tight, not a regression.
- Fix on the stack tip branch `bob-20261226-playback-map-animation`: the test
  gets an explicit 15 s timeout, the same per-test budget three other slow
  `App.test.tsx` tests already use. Assertions are unchanged, and the global
  vitest config is untouched. No other `App.test.tsx` test without its own
  timeout came near 5 s in those runs; the next slowest was "confirms a
  top-bar Read through choice before revealing and keeps the dock in step"
  at 4077 ms.
