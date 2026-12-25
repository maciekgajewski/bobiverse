# BOB-20261225-GEAB0E: playback animation-point generator (ADR-0045 task 2)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Build the ADR-0045 animation-point generator. It derives the ordered chain of
departures, arrivals, lane openings and tagged events and writes the committed
`src/data/animation-points.json`. No visible change in the app.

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

- Generator that reuses the TypeScript leg derivation and writes
  `src/data/animation-points.json`.
- Schema `data/schema/animation-points.schema.json`.
- `npm run animation:generate` and a stale-file check in
  `scripts/validate_data.py`.
- Speed-constants table with the 0.75 c placeholder marked.
- Tests for determinism, ordering, timing methods, pairing, date points and
  ceiling fields.

## Out of scope

- Runtime Read-through filtering of the chain (task 3).
- Playback UI, landing and deploy.
- Authoring chapter JSON.

## Acceptance criteria

1. The committed file is deterministic and ordered as the ADR specifies.
2. Every departure is paired with its arrival and precedes it; fallback legs
   without a departure have an arrival only.
3. Every `date_point` is a derived date point.
4. Departure timing records explicit, derived-from-speed,
   derived-from-bracketing-dates or fallback.
5. Explicit `journey_timing` is used only when the leg is the same in the
   full corpus as at the arrival chapter; otherwise it is dropped and a warning
   is logged.
6. `npm run validate` fails when the committed file is stale.
7. `python3 scripts/tasks.py check` and `git diff --check` pass.

## Validation

- `npm run validate`
- `npm run animation:generate`
- `python3 scripts/tasks.py check`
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
- **Task 9.** If the phone-profile perf check shows jank from the idle build,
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
