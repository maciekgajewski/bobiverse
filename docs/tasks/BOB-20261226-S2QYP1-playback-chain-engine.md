# BOB-20261226-S2QYP1: chain playback engine (ADR-0045 task 3)

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

Build the ADR-0045 chain playback engine: a pure, UI-free model that plays the
task 2 animation-point chain. It maps ranges onto the chain, advances a
playhead through transitions between animation points, tracks playback state
and speed, and reports glide progress and the events reached at the playhead.
No visible change in the app; the transport bar, phone controls, date-card
actions and map layers belong to tasks 4 to 8.

## Authorization

Maciej approved the ADR-0045 build on 25 December 2026 at 15:22, relayed by the
Piotr Developer Manager. The manager allowed starting task 3 on a branch off
the task 2 head while task 2 waits to land. Work is on branch
`bob-20261226-playback-chain-engine` from
`bob-20261225-playback-animation-points` (`a9639ba`).
No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`, task 3 of the breakdown, §2
  rules 1-22, §2a, §2b, §5, §7 and §8.
- `../technical-design.md`, elapsed-time playback.
- `BOB-20261225-GEAB0E-playback-animation-points.md`, notes for task 3 and
  task 4.

## Scope (as the ADR task 3 row assigns it)

- Runtime ceiling filter of the chain.
- IN/OUT mapping from date points to chain positions (§2b).
- Transitions between animation points, with a fixed playback time per
  transition at 1×, scaled by 2× and 4× (§2a).
- Glide progress along the chain for each leg in transit (§2a).
- Playback state: idle, playing, paused, ended; play, pause, stop, replay,
  step back and step forward.
- Speed state (1×, 2×, 4×; phones stay at 1×).
- As of follows the playhead's linked date point and stays at OUT at the end
  (rule 3).
- Range resolution for no-range Play (rule 18) and the date-card action rules
  4-8, as pure functions, so task 6 can wire the buttons.

## Out of scope

- Transport bar, range tool and readouts (task 4), including the "preparing"
  UI.
- Phone Play/Pause replay and status chip (task 5).
- Date-card Play from here / Play to here buttons (task 6).
- Drawing ships, lanes, bursts and the finale (task 7).
- Reduced motion frames, info card, history and applying As of to the app
  state (task 8).
- Spoiler audit and performance measurement (task 9).
- Landing and deploy.

## Acceptance criteria (from the ADR task 3 row)

1. Unit tests for ceiling filtering, including departures whose arrival is
   past Read through and later timing.
2. Unit tests for range mapping (IN/OUT from date points, date points with no
   animation points, IN equal to OUT).
3. Unit tests for glide progress with intermediate points.
4. Unit tests for date-card action rules 4-8 and 18.
5. `python3 scripts/tasks.py check` and `git diff --check` pass.

## Validation

- `npm run typecheck`
- `npm run lint`
- `npx vitest run` on the engine tests and `tests/unit/animation-points.test.ts`
- `python3 scripts/tasks.py check`
- `git diff --check`

## Plan

Proposed module: `src/narrative/playback-engine.ts`, pure functions and a
small state object, no React, no timers of its own (the caller passes elapsed
milliseconds).

1. **Chain input.** Take the memoized chain from `AnimationChainStore.demand`
   for the current Read through, plus the date points at that Read through
   (`deriveDatePoints(meaningfulNarrativeDateOptions(...))`). See open
   question 1 about the ceiling filter.
2. **Range mapping (§2b).** `inIndex(datePoint)`: first animation point whose
   linked date point is that point or later. `outIndex(datePoint)`: last
   animation point whose linked date point is that point or earlier. Compare
   date points by story order (year-only keys sort as `YYYY-00`).
3. **Range resolution.** No-range Play: IN from the As-of date point, OUT at
   Read through; if As of is at Read through, IN at the first animation point
   (rule 18). Play from here and Play to here per rules 5-6, setting the
   matching end (rule 7) and swapping ends on the wrong side (rule 8).
4. **Clock and playhead.** Chain position `k` is an integer index plus a
   fraction of the transition to the next point. Each transition takes a fixed
   time at 1× (see open question 3). The playhead's date point is the linked
   date point of the current animation point; between two points linked to
   different date points it moves smoothly between them.
5. **State.** idle, playing, paused, ended. Pause keeps the position; resuming
   continues from it. Reaching OUT ends playback, and the resulting As of is
   the OUT date point. Pausing or stopping early leaves As of at the
   playhead's date point (rule 3). Changing Read through stops playback.
6. **Glides.** For each leg with a departure index `i` and arrival index
   `j`, progress at position `k` is `(k − i) / (j − i)`, clamped to 0-1.
   Legs without a departure (fallback) have no glide. See open question 2
   about positions.
7. **Events as of the playhead.** The points reached at or before the current
   position, so task 7 can show lanes opened, arrivals and bursts.
8. **Item-6 note.** Pre-story departures show their own `story_date` at its
   precision; the linked date point is used only for As of.
9. **Budget.** Playback and As of changes only read the memoized chain; the
   engine precomputes index maps once per chain so per-frame work is O(1) or
   a binary search, with no main-thread task over 50 ms.

## Decisions (manager answers, 2026-12-26; the manager can still override)

1. **Ceiling filter.** No second runtime ceiling filter. The store's chain is
   already cut at Read through. The ceiling acceptance is covered by tests on
   the built chain: nothing known after Read through, and every date point
   existing at that Read through.
2. **Ship positions.** Task 3 returns per-leg glide progress from 0 to 1 and
   the state as of the playhead, not 3D positions. Task 7 owns the paths.
3. **Transition time.** 1.2 s per transition at 1x, as the named constant
   TRANSITION_MS_AT_1X.

## Earlier open questions

1. **Ceiling filter.** The ADR task 3 row and §5 describe a runtime filter
   over one full generated chain, and task 2's out-of-scope list still says
   "Runtime Read-through filtering of the chain (task 3)". But the manager's
   runtime-derivation decision made `buildAnimationChain` drop chapters after
   Read through before building, so the chain the store returns is already
   scoped to Read through. Should task 3 add a defensive filter on
   `known_from`, `arrival_known_from` and date-point existence, or treat the
   store's chain as filtered and cover the ceiling acceptance with tests on
   that chain?
2. **Ship positions.** The ADR task 3 row assigns "glide progress along the
   chain", while task 7 owns the map animation layers and drawing ships along
   the ADR-0037 path. Should task 3 return only per-leg progress (0-1) and
   leave 3D interpolation to task 7, or also compute interpolated positions?
3. **Transition time.** §2a proposes "about 1.2 s" per transition at 1×. Is
   1.2 s the value to use?

## Documentation and generated artifacts

- No generated artifacts. Update this file's log as work proceeds.

## Risks

- Task 2 is not on master yet; this branch is stacked on it and must be
  updated by merging master after task 2 lands (no rebase).

## Log

- 2026-12-26: Created the branch from task 2 head `a9639ba`. Wrote the plan.
  Implementation is on hold until the open questions are answered, because
  the brief asks to stop at a written plan when the task 3 scope is unclear.

## Implementation decisions

- The engine in src/narrative/playback-engine.ts is pure and owns no timers;
  the caller passes elapsed milliseconds to advance.
- preparePlaybackChain builds the date-point order keys, the id index and the
  leg list once per chain. IN/OUT mapping is a binary search, O(log n). The
  current point is the floor of the chain position, O(1). The view refreshes
  leg progress in place, O(legs), and returns the same leg array. Playback
  never rebuilds the chain.
- Range ends stay date points, because handles snap to date points. The
  resolved range is returned so Replay and the date card can keep it (rule 7).
- If IN has no animation point at or after it, playback starts at the last
  point; if OUT has none at or before it, playback ends at the first point.
- If the mapped IN lies after the mapped OUT (a range on date points with no
  animation points between the neighbouring points), the range is empty:
  playback ends at once and As of is the OUT date point.
- A range whose start and end are the same chain position shows that point
  and ends.
- Pause keeps the position and Play resumes from it. Stop keeps the position
  and As of there, but the next Play resolves afresh. Reset returns to idle,
  for a Read-through or mode change.
- Step forward/back move to the next or previous animation point inside the
  played range and pause. Before playback, a step starts at the first point.
- As of while playing or paused is the linked date point of the animation
  point last reached. At the end it is the OUT date point. The view also
  exposes the current point's own story date and precision, for pre-story
  departures.
- The engine does not force 1x on phones; the phone controls (task 5) simply
  never change the speed.

## Log

- 2026-12-26: The manager answered the three open questions (see Decisions).
  Status set to In progress. Added src/narrative/playback-engine.ts and
  tests/unit/playback-engine.test.ts. Not wired into the app, so no visible
  change.

## Review notes (2026-12-26)

The review of `c76b404` approved task 3. Two notes:

- **Step forward from idle.** Step forward before playback starts pauses at
  the first animation point. This is intended and kept.
- **`view()` allocation.** `view()` allocates a new object on every call.
  This is deferred to the task 9 performance work, unless task 7 calls
  `view()` every frame; in that case task 7 makes it reuse one object.
