# ADR-0045: elapsed-time playback mode

Status: Proposed
Date: 2026-12-25

## Context

Maciej asked on 25 December 2026 (relayed by the Piotr Developer Manager at 09:08):
add an "elapsed time" playback mode. **Play** animates story events on the map in
chronological order, stepped by date point or by chapter:

- battles as explosions around a star;
- arrivals and movements as ships travelling along lanes, in the Stellaris style
  (mood and information density only; no third-party assets,
  `../technical-design.md:812`);
- new lanes opening;
- the finale: a star exploding at the end of Book 3.

Phones get play/pause replay. Desktop gets a video-editor-style range tool on the
bottom timeline. This is a design proposal for Maciej's review. No code is written
by this ADR.

Revision, 25 December 2026: Maciej answered two of the open questions, and the
manager settled four defaults unless Maciej objects. Both are recorded as decided
below. Maciej will read this ADR before approving the build.

What exists today (master `ea687d3`):

- **Date points** (ADR-0044, accepted): the Date-mode track and the phone As-of
  picker's **Timeline** tab list discrete date points in story order, evenly
  spaced. A point is a month (day dates join it) or a year for the one year-only
  date. Each point has a date card with previous/next, **Chapters at this date**,
  **Important events** and **Other events**. Date points are derived, never stored.
- **Chapter mode**: chapters in reading order on the desktop dock; the phone
  picker has one tab per book.
- **Travel legs** are derived from character appearances (ADR-0037, ADR-0038).
  The **Bob exploration** map layer draws the leg by which a Bob first reached
  each system, plus legs marked `notable_journey` (PDM-33). Legs are drawn as
  beams with sparse pulses; reduced motion replaces pulses with static chevrons
  (`../technical-design.md:1050`, `:1072`).
- **History**: inspector Back/Forward is projected onto browser history
  (ADR-0030). Date cards join it, and each entry records the view it was shown in
  (ADR-0044 review follow-up).

Constraints:

- **Hard ceiling:** nothing from a chapter after Read through is ever used, in any
  view or mode (`../design-principles.md:21-23`).
- **Soft ceiling:** the story-time point being viewed (`:24-26`). Story time and
  reading order stay separate.
- Rules (c), (d) and (e): undated facts take their revealing chapter's date; a
  chapter's soft ceiling is its latest date; calendar precision (`:94-99`).
- React Three Fiber is the only 3D integration. The public Content-Security-Policy
  allows `script-src 'self'` only, so no `eval`, no blob workers for scripts and
  no third-party fetches (`../technical-design.md:1123-1140`). Dependencies must be
  reviewed (`:1336`).
- Reduced-motion preferences must disable nonessential camera animation
  (`../technical-design.md:695`). The app has no reduced-motion setting of its
  own; it reads `prefers-reduced-motion` (`src/components/MapScene.tsx:673-676`).
- Keep the project simple: no speculative features
  (`../engineering-principles.md` §5, §7).

### Mock-ups

The UI Designer's mock-ups and design note are on the shared computer, outside the
repository, in `/workspace/elapsed-time-mode/`. The repository stores design
reference images and implementation artifacts under `docs/design/`, but the
date-point mock-ups reviewed for ADR-0044 were not committed, so these are
referenced by path and not copied.

| File | Shows |
|---|---|
| `01-desktop-idle-play-and-range-tool.png` | Desktop transport bar (Play, Range, By date / By chapter, 1× 2× 4×), dashed bracket hints, playhead at As of, Read-through ceiling marker |
| `02-desktop-range-selected.png` | Range with IN/OUT handles, highlight, point count and estimated duration |
| `03-desktop-mid-playback.png` | Playing: battle burst, ship moving along a lane with a trail, new lane drawing in, "Now" list |
| `04-desktop-end-of-range-replay.png` | Paused at OUT, **Replay range**, settled state |
| `05-phone-idle-play-390x844.png`, `06-phone-mid-playback-390x844.png`, `05-06-phone-play-pause-side-by-side-390x844.png` | Phone Play/Pause pill, status chip, progress strip |
| `07a-phone-landscape-idle-844x390.png`, `07b-phone-landscape-mid-playback-844x390.png`, `07-phone-landscape-play-pause-844x390.png` | Optional phone landscape |
| `08-event-glyph-legend.png` | Glyph legend: battle, arrival, movement, lane opening, star explosion; start, peak and settled frames |
| `09-desktop-date-card-play-actions.png` | Date card with **Play from here** and **Play to here** |
| `10-desktop-in-set-from-card.png` | After **Play from here**: IN set, OUT at Read through |
| `11-phone-date-card-sheet-play-actions-390x844.png` | Phone date-card sheet with both actions |
| `12-phone-out-set-from-card-390x844.png` | Phone after **Play to here**: OUT tick on the progress strip |
| `13-phone-play-actions-side-by-side-390x844.png` | 11 and 12 side by side |
| `14-card-action-edge-states.png` | Swap when an end lands on the wrong side, the point at Read through, clearing an end |

The mock-ups were captured on `13c47ae`, before the date-card link changes, so
their date cards still show the old section titles "Events at this date" and
"Changed at this date". The current titles **Important events** and **Other
events** apply.

## Data model: what can be animated

All counts are from the authored corpus at master `ea687d3` (281 chapters: Book 1
61, Book 2 77, Book 3 76, Book 4 67), derived with the app's own projection code at
Read through 4.67 unless stated otherwise.

### Inventory

| Source | Schema | Count | Usable for |
|---|---|---|---|
| Events | `event` (`id`, `name`, `date`, `location_id`, `participant_ids`, `description`) | 30 events; 27 dated, 3 undated (dated by their chapter, rule (c)); 29 with `location_id`, 1 without; no `event_update` records | Battles, arrivals, the finale, as map moments |
| Event location | `location_id` resolved up the location tree to its star system | 29 of 30 resolve to a star system; 1 has no location | Where a burst or marker is drawn |
| Character appearances | `appearance` (`character_id`, `role`, `location_id`, optional `route`, `origin_location_id`, `notable_journey`) | 997 appearances, 860 with a location, 4 with `route`, 1 with `origin_location_id`, 2 `notable_journey` | Movements and arrivals |
| Derived travel legs | `projectCharacterTravelHistories`, `characterTravelLegCandidates` | 68 legs (51 by Bobs, 17 by other characters) for 35 characters; 55 drawn after corridor collapsing; 33 distinct corridors; 3 non-straight (ADR-0037); 0 in transit at the end | Ships travelling along lanes |
| Departure timing | none: a leg is dated by its **arrival** stop; the previous stop at the origin is "the data dates the previous appearance, not the departure itself" (ADR-0038) | 67 of 68 legs have such a previous stop; the other 1 has a launch origin (`origin_location_id`) but no earlier stop | Start of an in-transit glide (approximate) |
| Trip window in date points (arrival point minus previous-stop point) | derived | 6 legs within one point, 7 over 1 point, the rest spread up to 44 points | Whether a trip spans several steps |
| Travel corridors ("lanes") | distinct corridors of all derived legs, any character | 33 corridors | Lanes, and new lanes opening (decided: lanes are all 33 corridors) |
| Bob exploration corridors | `bobExplorationLegs`, `bobExplorationCorridors` | 20 legs (18 first arrivals, 2 notable), 19 corridors | The optional map layer only; not the playback lanes |
| Transit journeys | `transit` locations with `origin_location_id`, `destination_location_id`, `course_change` | 3 transit locations, 2 course changes | Course changes during a trip |
| Vessels | `vessel` entities | 31 vessels; vessels have no appearances, so no derived travel | Not animatable without new data |
| Date points | derived (ADR-0044) | 184 (1 year-only); 27 points carry events; 128 points have neither an event nor a leg arrival ("quiet"), in 40 runs, longest run 18. Counting steps crossed by in-transit glides as active, 27 points are quiet, in 6 runs, longest run 12 | Steps, quiet-stretch compression |
| Growth with Read through | derived | points / legs / exploration corridors: 1.61: 43 / 15 / 9; 2.77: 111 / 44 / 16; 3.76: 163 / 57 / 19; 4.67: 184 / 68 / 19 | Ceiling tests |

### What is missing

1. **No event kind.** Events carry no type field, so nothing says which events are
   battles, arrivals or the star-destruction finale. A keyword scan of event names
   and IDs finds about 7 battle or attack events, 3 arrival events and 3
   destruction events, but names are not a contract and the scan misses events
   whose names do not say so. **Needs extraction:** an optional event field, for
   example `animation_kind` with values such as `battle`, `arrival`,
   `departure` and `star_destruction`, authored by the Bobiverse Extractor and
   reviewed like other structured facts. Until then, only movements and lane
   openings can be derived.
2. **The finale has no structured marker.** The star-destruction finale event is
   located at a star system and dated, and the same chapter updates that system's
   `state` and `colony_of`, but destruction is only described in text. The
   `animation_kind` value `star_destruction` (or an equivalent location flag)
   would identify it and its star system.
3. **No departure dates or trip durations.** Legs are dated by arrival. Trips
   animate in transit (decided), so the glide needs a start; see "Glide start"
   below.
4. **One event has no location**, so it cannot be placed on the map. It would play
   as a step without a map effect, or be left out.
5. **Vessels do not move in the data.** Only characters have appearances. Ship
   movements are therefore character movements (Bobs and others), drawn as ship
   glyphs.
6. **Lane opening is derivable.** Lanes are all 33 travel corridors (decided). A
   corridor opens at the arrival step of the first known leg along it, by any
   character. No new data is needed.

### Glide start

Trips animate in transit (decided): a ship glides across the steps between the
previous sighting and the arrival. The data has no departure date, so the start is
derived:

1. **Previous sighting at the origin.** The character's latest earlier stop in the
   leg's origin system, which is also where the previous leg arrived. Its date
   point is the glide start. This covers 67 of 68 legs.
2. **Launch origin.** A first leg with `origin_location_id` and no earlier stop
   (1 leg) has a known origin place but no start date. Proposed: the glide starts
   at the step just before the arrival step, so the ship is seen leaving a known
   place without inventing a departure date.
3. **Unknown start.** If neither a previous sighting nor a launch origin gives a
   start, or the origin system is unmapped, there is no glide: the ship appears at
   its destination with the arrival pulse on the arrival step. No leg in the
   current corpus is in this case, but later chapters may add one.

The glide is linear in steps, not in story time: it advances by the same fraction
of the path at each step between start and arrival, whatever the calendar gap.

### Proposed playback model (derived, not stored)

Like date points and journeys, playback adds **no stored records**. A pure function
builds a **playback plan** from the reader projection at the current Read through:

- **Steps.** By date: the date points up to Read through, in story order. By
  chapter: the chapters up to Read through, in reading order, each placed at its
  latest date (rule (d)).
- **Cues** per step, each with a kind, a map position or path, and the entity or
  event it opens:
  - `movement`: a leg, drawn as a ship gliding along its ADR-0037 path from the
    origin to the destination across the steps from its glide start to its
    arrival step;
  - `arrival`: the end of a leg, or an event tagged `arrival`;
  - `lane_opening`: a travel corridor (any of the 33) at the arrival step of its
    first known leg;
  - `battle`: an event tagged `battle`, at its star system;
  - `destruction`: any other event tagged as destructive, bursting at its star
    system (decided default: all destructive events burst);
  - `star_destruction`: the finale event, at its star system;
  - other events: no map effect; they appear only in the step's "Now" list.
- An event or leg belongs to the step of its effective date (date points) or of
  its source chapter (chapters). Undated events use rule (c).
- The plan is rebuilt whenever Read through changes, and never contains anything
  past Read through.

## Decision (proposed)

### 1. Controls and layout

Follow the mock-ups `01`–`07b`:

- **Desktop** (wide layout): a transport bar above the dock with Play / Pause /
  Replay, step back / step forward, a **Range** toggle, **By date | By chapter**,
  **1× 2× 4×**, a readout and a clear-range ✕. The range tool sits on the bottom
  timeline track as a band with **IN** and **OUT** handles.
- **Phone and compact layout:** a Play/Pause pill with a status chip and a thin
  progress strip. No range tool on the track; ranges come from the date card
  (below). Decided defaults: phones step **By date** only, at **1×** speed, and
  have no separate range clear; a new range set from a date card replaces the old
  one.
- **By date** is the default in Date mode, **By chapter** in Chapter mode
  (desktop). In By chapter mode the range tool sits on the chapter track and
  snaps to chapters.

### 2. Range and playback rules

Decided by Maciej:

1. **Range handles snap to date points** (to chapters in By chapter mode).
2. **Quiet stretches are compressed.** A step with no cues takes less time than a
   step with cues; runs of quiet steps are shortened further but never skipped.
   The mock-up proposes about 1.2 s per active step and about 0.4 s per quiet step
   at 1×, with 2× and 4× scaling both.
3. **As of stays at OUT when playback ends.** If the reader pauses early, As of
   stays where the playhead stopped. Clearing the range does not move As of.
4. The date card gets **Play from here** and **Play to here**, on desktop and on
   the phone sheet, so phones get range playback through the date card. **Both
   start playback immediately.**
5. **Play from here** plays from this point to OUT if one is set, otherwise to
   Read through. It is disabled at Read through.
6. **Play to here** plays to this point from IN if one is set, otherwise from the
   current As of. If As of is at or after this point, it plays from the first
   known date.
7. Both also set the matching range end, so the range persists for **Replay**.
8. If an end lands on the wrong side of the other end, the two swap.

Answered by Maciej, recorded as decided:

9. **Trips animate in transit.** A ship glides across the steps between the
   previous sighting and the arrival, not only on the arrival step (see "Glide
   start").
10. **Lanes are all 33 travel corridors.** Every character's legs animate as
    ships, not only Bobs'.

Decided defaults, settled by the manager unless Maciej objects:

11. **Play when As of is at Read through** replays from the first known date to
    Read through.
12. **The camera stays fixed.** The reader frames the map before pressing Play.
13. **Phones:** By date stepping only, 1× speed, no separate range clear; a new
    range set from a date card replaces the old one.
14. **Event animation kinds:** the Extractor may add an optional event animation
    kind. All destructive events burst.

Proposed, still open (see open questions): **with no range, Play runs from the
current As of to Read through**, except when As of is at Read through, which
replays from the first known date (default 11).

Other proposed details, from the mock-ups, for review:

- A range whose IN and OUT are the same point plays that point as one step.
- Playback includes the cues of the IN step.
- Changing Read through, As of by hand, or the timeline mode stops playback.
- Speed can change during playback (desktop).

### 3. Date-card actions

The actions sit under the date title and previous/next links, as in `09` and
`11`: **Play from here** first, **Play to here** second, 44 px tall on the phone
sheet. Because both start playback immediately, the mock-up's checked "set" state
and its "does not start playback" tooltip do not apply as drawn: after the action,
the card shows the resulting range (IN/OUT chips and the status line), and the
tooltip says what will play. On phones, starting playback closes the sheet so the
map is visible.

### 4. Renderer approach

**Recommended: no new dependency.** Draw playback effects inside the existing R3F
scene with Three.js primitives already in use:

- lanes and trips reuse the travel-route beam and ADR-0037 path geometry
  (`src/domain/travel-path.ts`, `src/domain/travel-route-visual.ts`); a lane
  "draws in" by animating the line's draw range, and a ship is a small
  camera-facing sprite or mesh moved along the path by arc length;
- bursts, rings and the finale are camera-facing planes with a small custom
  shader (expanding ring, flash, shockwave), driven by one playback clock in
  `useFrame`;
- labels and chips ("Now" list, event chips) are DOM overlays, like the existing
  map captions.

This keeps the CSP unchanged (no `eval`, no workers, no external fetches), adds
no bundle weight, and reuses the reduced-motion handling of the travel pulses.

Options compared:

| Option | Fit | Cost / risk |
|---|---|---|
| **A. Three.js / R3F primitives already present (recommended)** | Uses the existing scene, beams and paths | A few small shaders and a clock to write and test; full control over spoiler-safe lifetimes |
| B. `@react-three/drei` helpers (`Line`, `Trail`, `Sparkles`, `shaderMaterial`) | drei 10.7.7 is already a dependency, so no new package | Convenient trails and lines; still needs custom timing; check each helper for CSP-sensitive code before use |
| C. A particle library (for example `three.quarks`) | Rich explosions | New dependency to review; larger bundle; more than the few short effects need |
| D. An animation timeline library (for example GSAP) or a DOM/canvas overlay | Easy easing and sequencing | New dependency; a DOM overlay cannot follow the 3D camera without projecting every frame; the step clock is simple enough without it |

### 5. Read-through spoiler ceiling

- The playback plan is built only from the projection at the current Read
  through. Nothing past Read through is animated, drawn, preloaded into the plan,
  or hinted at.
- The OUT handle and the playhead cannot pass the last known date point (or
  chapter). The ceiling marker sits just after it (`01`), and nothing is drawn
  beyond it: no greyed future points, no "more to come", no count of remaining
  events.
- Range readouts (point counts, estimated duration) count only steps inside the
  range, which is inside Read through.
- During playback the soft ceiling follows the playhead, so the map shows the
  world as of the playhead with knowledge up to Read through, exactly as moving
  As of by hand does. A lane appears only when the playhead reaches the step where
  it becomes known.
- **In-transit glides.** A glide draws a path toward its destination over several
  steps, so it could reveal where a ship is heading. Rules:
  - A leg is eligible for playback only if its **arrival is known at Read
    through**, that is, the arrival comes from a chapter at or before Read
    through and is part of the reader projection. Eligibility is decided once,
    when the plan is built for the current Read through.
  - An ineligible leg does not render at all, at any playhead position: no
    partial glide toward a hidden destination, no ship leaving its origin, no
    lane highlight or lane opening, no trail, no chip in the "Now" list. A
    departure still in transit at Read through (drawn today as a dashed leg
    toward a destination known at the soft ceiling) is not animated by playback.
  - An eligible leg's destination is already known at Read through, so drawing
    its path reveals nothing past the hard ceiling. It is still drawn only from
    its glide start, as the story reaches it.
  - **Timing cannot reveal it.** Step durations depend only on whether a step has
    visible cues from eligible legs and known events. An ineligible leg never
    makes a step active, so quiet-stretch compression is the same as if that leg
    did not exist.
  - **The range tool cannot reveal it.** Point counts and estimated durations
    count only steps up to Read through and cues from eligible legs. Handles stop
    at the last known point, and no marker shows a trip continuing past it.
  - Lowering Read through stops playback and rebuilds the plan; legs whose
    arrival is no longer known disappear completely.
- Event chips and the "Now" list name only events visible at the playhead.
- Date-card actions appear only on date points up to Read through, since later
  points do not exist (ADR-0044).
- The finale animates only when its event is known at Read through.
- Tests: for several Read through values, the plan, the DOM and the accessible
  names contain no step, label or count past Read through; lowering Read through
  during playback stops it and rebuilds the plan. For legs whose arrival is past
  Read through, no glide, lane or chip is rendered at any step, and step
  durations and range readouts equal those computed without those legs.

### 6. Reduced motion

- With `prefers-reduced-motion: reduce`, playback becomes stepping: no travel,
  trails, expanding rings, lane drawing or camera motion. Each step shows its
  settled frame (a steady ring at a battle star, an opened lane solid, the finale
  as a static remnant), as the legend `08` describes. For an in-transit glide, the
  ship is drawn at its position for that step along the path, and at its
  destination on the arrival step. Quiet runs jump at once.
- Play, Pause, step back / forward and Replay work the same.
- The preference is read live, as the map already does, so a change mid-playback
  takes effect at the next step.
- There is no in-app motion setting today; if one is added later, playback follows
  it as well.

### 7. Performance budgets

- Playback adds at most a small fixed number of draw calls: one instanced or
  merged layer for ships, one for bursts and rings, and the existing beam layers.
  No per-frame allocation in `useFrame`, and no React state update per frame; the
  playhead updates the DOM readout at most once per step.
- Proposed budget: playback keeps the existing map frame budgets (ADR-0019 for
  the software renderer: median frame interval at most 33.4 ms, no raw interval
  above 100 ms) on desktop and on a phone-sized viewport, measured with the
  existing performance configs plus a playback scenario.
- Building the plan is done once per Read through and cached, not per frame.

### 8. History, As of and the inspector

- Playback adds **no** browser-history entries. The playhead moving As of is not a
  navigation step.
- **Back during playback** stops playback, leaves As of where the playhead
  stopped, and then performs the normal Back action.
- Starting playback from a date card leaves that card's history entry as it is, so
  Back afterwards returns to the card as before.
- **As of** follows the playhead while playing (badge and pill outlined cyan,
  `03`, `06`). At the end it stays at OUT (decided).
- **Inspector:** frozen during playback, keeping what it showed, dimmed. When
  playback stops it updates to the new As of. A map click mid-play pauses
  playback and opens that marker as usual.
- Range and playback state live in memory only, like the recorded history views;
  a reload starts idle.

## Conflicts between the mock-ups and Maciej's decisions

Maciej's decisions win.

1. **Card actions start playback.** The design note recommends that **Play from
   here** / **Play to here** only set an end and do not start playback, and `09`
   shows the tooltip "does not start playback". Maciej decided both start playback
   immediately.
2. **"Play to here" default start.** The design note and `12` default IN to the
   first known date. Maciej decided: from IN if set, otherwise from the current As
   of; only if As of is at or after this point, from the first known date.
3. **Phone replay start.** The phone mock-ups (`05`, `07a`) label the idle chip
   "Replay from the start to Read through". Under the proposed no-range default,
   phone Play starts from the current As of, and replays from the first known
   date only when As of is at Read through (default 11). With a range set from the
   date card, it plays that range. The chip text follows whichever start applies.
4. **Clearing an end** by pressing a checked card button again (`14` C) assumes
   the set-only behaviour. With immediate start, clearing stays with the transport
   ✕ on desktop. On phones there is no separate clear (default 13): a new range
   set from a date card replaces the old one.
5. **Section titles** in `09`–`12` are the old ones (see Mock-ups).

The later answers add two differences from the mock-ups: ships glide across
several steps rather than within one step (`08` describes movement as spanning
"about one step"), and lanes include every character's corridors, not only Bob
exploration corridors.

## Consequences

- Readers can watch the known story unfold on the map, within Read through.
- Date mode gains transport and range controls; the date card gains two actions.
- Battles, destructive events, arrivals as events and the finale need new
  extraction (an optional event animation kind) before they can animate; movements and lane
  openings can be built from existing derived data.
- No schema change is required for the first tasks; the extraction task adds an
  optional field through the normal schema and contract process.
- New unit, component and e2e tests for the plan, the ceiling, reduced motion and
  history.

## Alternatives considered

1. **Continuous time axis playback** (linear elapsed time). Rejected: ADR-0044
   replaced the linear Date-mode plot with evenly spaced date points, and Maciej
   decided handles snap to date points.
2. **Store playback cues in chapter JSON.** Rejected for movements and lanes,
   which are already derived; only the missing event kind needs new data.
3. **Precompute one plan for the whole corpus** and filter at runtime. Rejected:
   it would put data past Read through in memory reachable by the UI; building per
   Read through from the projection is safer and cheap.
4. **Add a particle or timeline library.** Rejected for now (see §4).

## Answered questions

- Trips animate in transit (Maciej; rule 9).
- Lanes are all 33 travel corridors, and every character's legs animate as ships
  (Maciej; rule 10).
- Play when As of is at Read through replays from the first known date (default
  11).
- The camera stays fixed (default 12).
- Phones: By date only, 1×, no separate range clear (default 13).
- The Extractor may add an optional event animation kind; all destructive events
  burst (default 14).

## Open questions for Maciej

1. **OPEN — proposed default:** with no range, Play runs from the current As of to
   Read through (unless As of is at Read through, which replays from the first
   known date).
2. **Glide start without a date:** for the one leg with a launch origin and no
   earlier stop, start the glide at the step before arrival (proposed)?
3. Maciej will read this ADR before approving the build; the decided defaults
   11–14 stand unless he objects.

## Follow-up

If accepted: the ordered tasks below, each one branch with tests; updates to
`../technical-design.md` and `../design-principles.md` §2.6; extraction contract
changes in `../chapter-extraction.md` if an event kind is approved.

## Task breakdown (ordered)

Each task is one branch with tests, independently reviewable. Sizes: S (under a
day), M (one to two days), L (several days).

| # | Task | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|
| 1 | **Playback plan model**: pure function deriving steps (by date, by chapter), glide starts, and `movement`, `arrival` and `lane_opening` cues for all 33 corridors and every character's legs, from the reader projection | ADR accepted, build approved by Maciej | M | Unit tests on the corpus counts above and fixtures, including glide starts (67 previous sightings, 1 launch origin); a leg is eligible only if its arrival is known at Read through; plan never includes steps or cues past Read through for several Read through values; undated events follow rule (c) |
| 2 | **Event animation kinds (extraction)**: optional event field for battle, destruction, arrival, departure, star destruction; schema, validation, extraction contract; Extractor authors and Maciej reviews the data | Build approved by Maciej | M | Schema accepts only known values; validation rejects unknown; counts of tagged events reported; no prose copied |
| 3 | **Playback clock and state machine**: idle, playing, paused, ended; speed; quiet-step compression; range IN/OUT with snapping and swapping; As of follows playhead and stays at OUT | 1 | M | Unit tests for timing with fake timers, compression, swap rule, date-card action rules 4–8, no-range default |
| 4 | **Desktop transport bar and range tool** on the date and chapter tracks | 3 | L | Handles snap and cannot pass Read through; keyboard operable; readouts count only in-range steps; component tests and desktop e2e |
| 5 | **Phone Play/Pause replay** with status chip and progress strip; By date only, 1×, no range clear | 3 | M | Play/pause/replay on 390x844 and 844x390; ends at Read through; no By chapter or speed controls on phones; phone e2e |
| 6 | **Date-card Play from here / Play to here** on desktop and the phone sheet | 3, 4, 5 | M | Rules 4–8 tested, including swap, Read through disabled state, phone range persistence for Replay, and a new phone range replacing the old one |
| 7 | **Movement and arrival animation layer**: in-transit glides for every character's legs | 1, 3 | M | Ships glide along ADR-0037 paths across the steps from glide start to arrival and arrive at the arrival step; unknown starts show only the arrival; legs whose arrival is past Read through never render, and timing does not reveal them |
| 8 | **Lane-opening animation layer** for all 33 travel corridors | 1, 3 | S | Each corridor draws in at the arrival step of its first known leg, by any character, and stays drawn afterwards; corridors whose first arrival is past Read through never appear |
| 9 | **Battle and destruction animation layer** | 2, 3 | S | Tagged battle and destructive events burst at their star system at their step |
| 10 | **Finale star-explosion animation** | 2, 3 | S | The finale animates only when known at Read through; settled remnant afterwards |
| 11 | **Reduced motion** stepping and settled frames | 4, 5, 7–10 | S | With `prefers-reduced-motion`, no travel, rings or drawing; stepping works; live change handled |
| 12 | **History, As of and inspector behaviour** during and after playback | 4, 5, 6 | M | No history entries from playback; Back stops playback then goes back; inspector frozen then updated; e2e for Back/Forward |
| 13 | **Spoiler audit, performance and full e2e** | all | M | Corpus-wide ceiling audit across Read through values, including in-transit glides, lanes, step timing and range readouts; playback frame budget on desktop and phone viewports; full 3-browser e2e and CSP pass |

Tasks 7–10 can be reviewed in parallel once 3 lands. Task 2 can run in parallel
with 1 and 3.
