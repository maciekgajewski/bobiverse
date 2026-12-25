# ADR-0045: elapsed-time playback mode

Status: Proposed
Date: 2026-12-25

## Context

Maciej asked on 25 December 2026 (relayed by the Piotr Developer Manager at 09:08):
add an "elapsed time" playback mode. **Play** animates story events on the map in
chronological order, by date point. (The request also mentioned stepping by
chapter; Maciej later decided that playback runs only in chronological order,
never in chapter order.)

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

Second revision, 25 December 2026: Maciej asked for smooth animation with a
departure and arrival time for every journey as far as possible, for playback in
chronological order only, for the info card to follow the date being played, and
for a plain explanation of reduced motion. These are recorded below.

Third revision, 25 December 2026: the manager settled the remaining open items
(no-range Play, timing storage, bracketed departure, speeds per drive
generation). Each is marked "settled by the manager, Maciej may override".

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
| `01-desktop-idle-play-and-range-tool.png` | Desktop transport bar (Play, Range, a By date / By chapter switch that is no longer proposed, 1× 2× 4×), dashed bracket hints, playhead at As of, Read-through ceiling marker |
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
| Arrival dates | a leg is dated by its **arrival** stop (`effective_date`) | all 68 legs have an arrival date, all month precision | Arrival time of every journey |
| Departure timing | none stored: the previous stop at the origin is "the data dates the previous appearance, not the departure itself" (ADR-0038) | 67 of 68 legs have such a previous stop (66 month precision, 1 day); the other 1 has a launch origin (`origin_location_id`) but no earlier stop | Bracketing the departure; fallback start |
| Bracket length (arrival minus previous sighting) | derived | 6 legs 0 months (same month), 15 legs at most 12 months; median about 133 months; longest about 1179 months | How tight bracketing is |
| Inter-system distance | true-scale positions (`position_pc` in `src/data/nearby-systems.json`) | all 68 legs have mapped endpoints; 3.0–50.7 ly, median about 19.2 ly | Speed-based duration |
| Bracket against travel time | derived | for only 10 of 67 bracketed legs is the bracket at least as long as the straight-line travel time at 0.75 c (2 of 67 at 0.5 c); the median implied speed distance / bracket is about 1.06 c | Whether the previous sighting can be the departure |
| Travel corridors ("lanes") | distinct corridors of all derived legs, any character | 33 corridors | Lanes, and new lanes opening (decided: lanes are all 33 corridors) |
| Bob exploration corridors | `bobExplorationLegs`, `bobExplorationCorridors` | 20 legs (18 first arrivals, 2 notable), 19 corridors | The optional map layer only; not the playback lanes |
| Transit journeys | `transit` locations with `origin_location_id`, `destination_location_id`, `course_change` | 3 transit locations, 2 course changes | Course changes during a trip |
| Vessels | `vessel` entities | 31 vessels; vessels have no appearances, so no derived travel | Not animatable without new data |
| Date points | derived (ADR-0044) | 184 (1 year-only); 27 points carry events; 128 points have neither an event nor a leg arrival, in 40 runs, longest run 18. Counting intervals crossed by in-transit glides from the previous sighting as active, 27 points are quiet, in 6 runs, longest run 12 | Date-point anchors, quiet-stretch compression |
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
3. **No departure dates or trip durations.** Legs are dated by arrival, and no
   field stores a departure date or duration. Smooth playback (Maciej) needs
   both; see "Journey timing" below.
4. **One event has no location**, so it cannot be placed on the map. It would play
   as a date point without a map effect, or be left out.
5. **Vessels do not move in the data.** Only characters have appearances. Ship
   movements are therefore character movements (Bobs and others), drawn as ship
   glyphs.
6. **Lane opening is derivable.** Lanes are all 33 travel corridors (decided). A
   corridor opens at the arrival of the first known leg along it, by any
   character. No new data is needed.

### Journey timing (data plan)

Maciej asked for smooth animation, with a departure and an arrival time for every
journey as far as possible. The glide then runs continuously from departure to
arrival in story time.

**Extraction.** The Bobiverse Extractor reads each leg's source chapters: the
chapter of the arrival appearance, the chapter of the previous sighting at the
origin, and any chapter between them that describes the trip. It looks for an
explicit departure date, arrival date, trip duration or speed. It records only
structured values and, where useful, a short paraphrased note. It never copies
book text.

**Speeds** (settled by the manager, Maciej may override): the Extractor records
any cruise speed the text states, as a structured value with a paraphrased note
and the chapter. A stated speed may apply to one leg (`journey_timing`) or to a
drive generation. If no speed is stated for a generation, the derivation uses
the documented ADR constant for that generation (see "Speed constants" below).

**Proposed optional fields.** Legs are derived, not stored, and a leg is keyed by
its arrival appearance (ADR-0038). The timing therefore sits on that arrival
appearance as an optional `journey_timing` object:

| Field | Meaning |
|---|---|
| `departure_date` | Story date the journey left its origin, with the corpus `date` precision rules |
| `departure_precision` | `day`, `month` or `year` |
| `arrival_date` | Story date the journey arrived, when the text dates the arrival differently from the appearance |
| `arrival_precision` | `day`, `month` or `year` |
| `duration` | Trip duration, as a number plus unit (`days`, `months`, `years`) |
| `duration_precision` | `exact` or `approximate` |
| `source_chapter` | Chapter the timing comes from |
| `note` | Optional short paraphrased note; never a quote |
| `cruise_speed_c` | Optional cruise speed stated for this leg, as a fraction of light speed |
| `drive_generation` | Optional drive generation of the travelling ship, when the text identifies it |
| `timing_method` | `explicit`, `derived-from-speed`, `derived-from-bracketing-dates` or `fallback` |

Validation: dates must be valid corpus dates; departure must not be after
arrival; a duration must be positive; `source_chapter` must exist. Derived values
(`derived-from-speed`, `derived-from-bracketing-dates`, `fallback`) may instead be
computed at build time and not stored, so the authored data holds only what the
text supports. Settled by the manager, Maciej may override: store only
`explicit` timing, and derive the rest deterministically at build time. The
derived method is recorded in the plan output (each leg's cue carries its
`timing_method`), and tests check the method and the derived dates per leg.

**Derivation, in priority order.**

1. **`explicit`.** The text gives the departure date, the arrival date or the
   duration. Missing ends follow from the other: departure = arrival − duration,
   or arrival = departure + duration.
2. **`derived-from-speed`.** Where the text gives nothing, use a known cruise
   speed for the ship and its drive generation, and the true-scale straight-line
   distance between the endpoint systems:
   - Earth-time duration `T = d / v`, with `d` in light-years and `v` as a
     fraction of light speed, so `T` is in years. Example: 19 ly at 0.75 c takes
     about 25 years.
   - Departure = arrival − `T`, unless the departure is explicit; then arrival =
     departure + `T`.
   - Non-straight routes (ADR-0037, 3 legs) use the drawn path length as an
     approximation only if it is longer; otherwise the straight-line distance.
   - **Speed choice:** a speed stated for the leg wins; otherwise a speed stated
     for its drive generation; otherwise the ADR constant for that generation.
     If the generation is not identified, the default constant is used.
   - **Assumptions:** constant cruise speed, with acceleration and deceleration
     ignored; one speed per drive generation; the ship travels the straight line
     unless a route says otherwise.
   - **Ship time versus Earth time:** at relativistic speed, time on board is
     shorter than calendar time by the factor `sqrt(1 − v²/c²)` (about 0.66 at
     0.75 c). Story dates in the corpus are calendar dates, so `T` is calendar
     (Earth) time. A duration stated as experienced on board would need
     converting to calendar time before use. The corpus has a few structured
     mentions of cruise speeds as fractions of light speed and of relativistic
     effects, so the Extractor must record which frame a stated duration uses.
3. **`derived-from-bracketing-dates`.** If no speed can be assigned, the
   departure is placed inside the bracket between the previous sighting at the
   origin and the arrival. Settled by the manager, Maciej may override:
   departure = the previous sighting date, so the ship leaves when it was last
   seen at the origin. With per-generation constants, every generation has a
   speed, so this method applies only when the distance is unavailable. If the bracket is shorter
   than the speed-based duration, the speed-based departure falls before the
   previous sighting; the speed-based value is still used, because the previous
   sighting is not a departure and the character may have left unobserved.
4. **`fallback`.** No previous sighting, no launch origin, or an unmapped
   endpoint: no glide. The ship appears at its destination with the arrival pulse
   at the arrival time. The one leg with a launch origin and no earlier stop uses
   `derived-from-speed` with its generation's speed, otherwise it starts one
   date-point interval before arrival.

**Speed constants per drive generation** (settled by the manager, Maciej may
override). **All values below are assumptions to be confirmed**, not extracted
facts:

| Drive generation | Proposed cruise speed | Basis | Status |
|---|---|---|---|
| Default (generation not identified) | 0.75 c | Placeholder | Assumption to be confirmed |
| Earlier generation | 0.75 c | Placeholder | Assumption to be confirmed |
| Later generation | 0.75 c | Placeholder | Assumption to be confirmed |

The generation rows are placeholders too: the extraction task lists the drive
generations the text distinguishes and proposes a value for each, with the
chapter of any stated speed. A stated speed always overrides the constant. The
constants live in one documented table in the derivation code, so a confirmed
value changes in one place.

**Expected coverage (estimates).**

| Method | Evidence today | Estimate |
|---|---|---|
| Arrival time known | All 68 legs have a month-precision arrival date | 68 of 68 (100%) |
| `explicit` | No timing fields exist. A keyword scan of authored chapter summaries finds departure wording in 119 chapters, arrival wording in 75 and trip-duration wording in 5, but summaries are not the source text, so this only shows the topic appears | Unknown until extraction; plausibly a minority, perhaps 10–25 of 68 legs (about 15–35%) |
| `derived-from-speed` | All 68 legs have mapped endpoints and distances; with per-generation constants every leg can get a speed, stated or constant | Most remaining legs, perhaps 40–55 of 68 |
| `derived-from-bracketing-dates` | 67 of 68 legs have a previous sighting; but for 57 of those 67 the bracket is shorter than the travel time at 0.75 c, so the sighting is a weak bound | Only legs without a usable distance; perhaps 0–3 legs |
| `fallback` | 1 leg has a launch origin and no earlier stop; 0 legs lack both | 0–2 legs |

These are estimates, not measurements. The extraction task reports the real
counts per method.

### Proposed playback model (derived, not stored)

Like date points and journeys, the playback plan is derived. The only new stored
data is the optional explicit `journey_timing` from extraction. A pure function
builds a **playback plan** from the reader projection at the current Read through:

- **Timeline.** Playback runs only in chronological order (Maciej). The timeline
  is the sequence of date points up to Read through, in story order. There is no
  playback in chapter order.
- **Cues**, each with a kind, a story-time span, a map position or path, and the
  entity or event it opens:
  - `movement`: a leg, drawn as a ship gliding continuously along its ADR-0037
    path from departure to arrival in story time;
  - `arrival`: the end of a leg, or an event tagged `arrival`;
  - `lane_opening`: a travel corridor (any of the 33), opening over a short span
    ending at the arrival of its first known leg;
  - `battle`: an event tagged `battle`, at its star system;
  - `destruction`: any other event tagged as destructive, bursting at its star
    system (decided default: all destructive events burst);
  - `star_destruction`: the finale event, at its star system;
  - other events: no map effect; they appear only in the "Now" list of their
    date point.
- An event belongs to the story time of its effective date. Undated events use
  rule (c).
- The plan is rebuilt whenever Read through changes, and never contains anything
  past Read through.

## Decision (proposed)

### 1. Controls and layout

Follow the mock-ups `01`–`07b`:

- **Desktop** (wide layout): a transport bar above the dock with Play / Pause /
  Replay, step back / step forward (to the previous or next date point), a
  **Range** toggle, **1× 2× 4×**, a readout and a clear-range ✕. There is no By
  date / By chapter switch: playback is always chronological. The range tool sits
  on the bottom date track as a band with **IN** and **OUT** handles.
- **Phone and compact layout:** a Play/Pause pill with a status chip and a thin
  progress strip. No range tool on the track; ranges come from the date card
  (below). Decided defaults: phones play at **1×** speed and have no separate
  range clear; a new range set from a date card replaces the old one.

### 2. Range and playback rules

Decided by Maciej:

1. **Range handles snap to date points.**
2. **Quiet stretches are compressed.** A stretch with no cues takes less time
   than a stretch with cues; runs of quiet stretches are shortened further but
   never skipped. The mock-up proposes about 1.2 s per active date-point interval
   and about 0.4 s per quiet one at 1×, with 2× and 4× scaling both. With a
   continuous clock, this applies to the intervals between date points (see
   §2a).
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

9. **Trips animate in transit.** A ship glides while the journey is under way,
   not only at the arrival. In the second revision Maciej asked for smooth
   motion: the glide runs continuously from the journey's departure to its
   arrival (see "Journey timing").
10. **Lanes are all 33 travel corridors.** Every character's legs animate as
    ships, not only Bobs'.

Decided defaults, settled by the manager unless Maciej objects:

11. **Play when As of is at Read through** replays from the first known date to
    Read through.
12. **The camera stays fixed.** The reader frames the map before pressing Play.
13. **Phones:** 1× speed, no separate range clear; a new range set from a date
    card replaces the old one.
14. **Event animation kinds:** the Extractor may add an optional event animation
    kind. All destructive events burst.

Settled by the manager, Maciej may override:

18. **No range:** Play runs from the current As of to Read through. If As of is
    already at Read through, it replays from the first known date (default 11).
19. **Timing storage:** store only explicit journey timing; derive the rest
    deterministically at build time, with the method recorded in the plan output
    and covered by tests.
20. **Bracketed departure:** with no speed known, the departure is placed at the
    previous sighting.
21. **Speeds per drive generation:** the Extractor records any cruise speed the
    text states (paraphrased, with the chapter); otherwise the documented ADR
    constant for that generation applies (see "Speed constants").

Second revision, recorded as decided by Maciej:

15. **Smooth animation.** Every journey gets a departure and an arrival time as
    far as possible, and the glide is continuous.
16. **Chronological order only.** Playback never runs in chapter order.
17. **The info card follows playback.** During playback it shows the date
    currently being played and updates as playback advances (see §8).

Other proposed details, from the mock-ups, for review:

- A range whose IN and OUT are the same point plays that date point's span as a
  short segment.
- Playback includes the cues at the IN point.
- Changing Read through, As of by hand, or the timeline mode stops playback.
- Speed can change during playback (desktop).

### 2a. Playback clock

- **Continuous story time.** The clock holds a story time `t` that advances
  continuously while playing. Ships, lanes and effects are drawn from `t` every
  frame, so motion is smooth rather than stepped.
- **Mapping to the track.** Date points are evenly spaced on the track
  (ADR-0044), so the track is not linear in calendar time. Each interval between
  two neighbouring date points is mapped linearly from its calendar span to its
  track span. A story time inside an interval sits at the matching fraction of
  that interval. A story time before the first or after the last date in a point
  is clamped to that point.
- **Speed.** Each interval gets a playback duration: the active duration if any
  cue is active during it (an event, a departure, an arrival, a lane opening, or
  a ship in transit), otherwise the shorter quiet duration. Long quiet runs are
  shortened further but never skipped. Within an interval the clock moves at a
  constant rate, and the rate changes smoothly at interval boundaries so speed
  does not jump visibly. 1×, 2× and 4× scale all durations.
- **Glides.** A ship's position along its path is `(t − departure) / (arrival −
  departure)`, clamped to 0–1. Month-precision dates use the middle of the month
  unless a day is known; year-precision dates use the middle of the year.
- **Range handles** still snap to date points. IN starts at the IN point's story
  time and OUT ends at the OUT point's story time.
- **Date points as anchors.** Date points remain the anchors for handles, the
  playhead label, the date card and step back / forward, which move to the
  previous or next date point.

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
| D. An animation timeline library (for example GSAP) or a DOM/canvas overlay | Easy easing and sequencing | New dependency; a DOM overlay cannot follow the 3D camera without projecting every frame; the playback clock is simple enough without it |

### 5. Read-through spoiler ceiling

- The playback plan is built only from the projection at the current Read
  through. Nothing past Read through is animated, drawn, preloaded into the plan,
  or hinted at.
- The OUT handle and the playhead cannot pass the last known date point. The ceiling marker sits just after it (`01`), and nothing is drawn
  beyond it: no greyed future points, no "more to come", no count of remaining
  events.
- Range readouts (point counts, estimated duration) count only date points inside the
  range, which is inside Read through.
- During playback the soft ceiling follows the playhead, so the map shows the
  world as of the playhead with knowledge up to Read through, exactly as moving
  As of by hand does. A lane appears only when the playhead reaches the time when
  it becomes known.
- **In-transit glides.** A glide draws a path toward its destination over several
  date points, so it could reveal where a ship is heading. Rules:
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
    its departure, as the story reaches it.
  - **Timing fields cannot leak.** `journey_timing` is read only from chapters at
    or before Read through, like every other fact. A timing recorded in a later
    chapter is ignored, and the leg falls back to derivation from facts known at
    Read through. Derived timing uses only speeds, distances and dates known at
    Read through. A departure or arrival time is never later than the leg's known
    arrival, and timing never creates a date point or extends the track past
    Read through.
  - **Timing cannot reveal it.** Interval durations depend only on whether a cue
    from eligible legs and known events is active in that interval. An ineligible
    leg never makes an interval active, so quiet-stretch compression is the same
    as if that leg did not exist.
  - **The range tool cannot reveal it.** Point counts and estimated durations
    count only date points up to Read through and cues from eligible legs. Handles stop
    at the last known point, and no marker shows a trip continuing past it.
  - Lowering Read through stops playback and rebuilds the plan; legs whose
    arrival is no longer known disappear completely.
- Event chips and the "Now" list name only events visible at the playhead.
- Date-card actions appear only on date points up to Read through, since later
  points do not exist (ADR-0044).
- The finale animates only when its event is known at Read through.
- Tests: for several Read through values, the plan, the DOM and the accessible
  names contain no date point, label or count past Read through; lowering Read through
  during playback stops it and rebuilds the plan. For legs whose arrival is past
  Read through, no glide, lane or chip is rendered at any time, and interval
  durations and range readouts equal those computed without those legs, even
  when a later chapter records their timing.

### 6. Reduced motion

**What it is.** Reduced motion is an accessibility setting in the operating
system or browser ("reduce motion" on macOS, iOS, Android and Windows, exposed to
web pages as `prefers-reduced-motion`). People turn it on because moving,
zooming or flashing content can cause dizziness, nausea or migraines, or make it
hard to concentrate, for example with vestibular disorders. When it is on, apps
are expected to drop nonessential animation.

**What changes in playback.**

- With `prefers-reduced-motion: reduce`, playback becomes a sequence of still
  frames, one per date point: no gliding ships, trails, expanding rings, lane
  drawing or camera motion. Each frame shows the settled state at that date
  point (a steady ring at a battle star, each ship where it is at that story
  time, at its destination once arrived, an opened lane solid, the finale as a
  static remnant), as the legend `08` describes. Quiet runs jump at once.
- Play, Pause, step back / forward and Replay work the same.
- The preference is read live, as the map already does, so a change mid-playback
  takes effect at the next date point.
- There is no in-app motion setting today; if one is added later, playback follows
  it as well.

### 7. Performance budgets

- Playback adds at most a small fixed number of draw calls: one instanced or
  merged layer for ships, one for bursts and rings, and the existing beam layers.
  No per-frame allocation in `useFrame`, and no React state update per frame; the
  the playhead label and info card update only when the played date point
  changes.
- Proposed budget: playback keeps the existing map frame budgets (ADR-0019 for
  the software renderer: median frame interval at most 33.4 ms, no raw interval
  above 100 ms) on desktop and on a phone-sized viewport, measured with the
  existing performance configs plus a playback scenario.
- Building the plan is done once per Read through and cached, not per frame.

### 8. History, As of and the info card

- Playback adds **no** browser-history entries. The playhead moving As of is not a
  navigation step, and the info card changing with the playhead adds none.
- **Back during playback** stops playback, leaves As of where the playhead
  stopped, and then performs the normal Back action.
- Starting playback from a date card leaves that card's history entry as it is, so
  Back afterwards returns to the card as before.
- **As of** follows the playhead while playing (badge and pill outlined cyan,
  `03`, `06`). At the end it stays at OUT (decided).
- **Info card during playback (Maciej, second revision).** The card shows the
  date point currently being played and updates as playback advances.
  - **Desktop (inspector):** when playback starts, the inspector shows the date
    card of the starting date point. Each time the playhead enters a new date
    point, the inspector switches to that point's date card. The card is marked
    as following playback (cyan outline, like the As-of badge).
  - **Phone (sheet):** the date-card sheet opens at its peek snap, so the map
    stays visible, and shows the played date point's card, updating the same
    way. If the reader closes the sheet, it stays closed and the status chip
    shows the played date.
  - **Paused:** the card stays on the date card of the date point where the
    playhead stopped.
  - **Stopped or ended:** the card stays on the date card at the playhead. After
    a normal end that is OUT, consistent with "As of stays at OUT". The
    following-playback marking is removed, and the card behaves as a normal date
    card.
  - **Update rate:** the card changes only when the played date point changes,
    never per frame. Changes are throttled to at most one per 250 ms; if the
    playhead crosses several points faster (4× or compressed stretches), only the
    latest is shown.
  - **Interaction:** the card's links work while paused or stopped. A click on
    the card mid-play pauses playback first. A map click mid-play pauses playback
    and opens that marker as usual.
  - **History:** switching date cards during playback replaces the inspector
    content in place. When playback stops, one history entry is added only if the
    shown date card differs from the card open before playback, so Back returns
    to that earlier card.
  - **Spoiler ceiling:** the date card shows only facts from chapters up to Read
    through, as always (ADR-0044), and only date points up to Read through exist.
  - **Reduced motion:** the card still follows the played date point, changing
    with each still frame.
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
   "Replay from the start to Read through". Under the settled no-range rule (18),
   phone Play starts from the current As of, and replays from the first known
   date only when As of is at Read through (default 11). With a range set from the
   date card, it plays that range. The chip text follows whichever start applies.
4. **Clearing an end** by pressing a checked card button again (`14` C) assumes
   the set-only behaviour. With immediate start, clearing stays with the transport
   ✕ on desktop. On phones there is no separate clear (default 13): a new range
   set from a date card replaces the old one.
5. **Section titles** in `09`–`12` are the old ones (see Mock-ups).

The later answers add two differences from the mock-ups: ships glide across
several date points rather than within one (`08` describes movement as spanning
"about one step"), and lanes include every character's corridors, not only Bob
exploration corridors.

The second revision adds two more:

6. **By chapter switch.** The desktop transport bar in `01`–`04` has a **By date |
   By chapter** switch. Maciej decided playback runs only in chronological order,
   so the switch is dropped.
7. **Frozen inspector.** The design note says the inspector is frozen and dimmed
   during playback. Maciej decided the info card shows the date being played and
   updates as playback advances.

## Consequences

- Readers can watch the known story unfold on the map, within Read through.
- Date mode gains transport and range controls; the date card gains two actions.
- Battles, destructive events, arrivals as events and the finale need new
  extraction (an optional event animation kind) before they can animate; movements and lane
  openings can be built from existing derived data.
- The extraction tasks add optional fields (event animation kind, journey
  timing) through the normal schema and contract process.
- New unit, component and e2e tests for the plan, the ceiling, reduced motion and
  history.

## Alternatives considered

1. **Continuous time axis playback** (linear elapsed time). Rejected: ADR-0044
   replaced the linear Date-mode plot with evenly spaced date points, and Maciej
   decided handles snap to date points.
2. **Store playback cues in chapter JSON.** Rejected for movements and lanes,
   which are already derived; only the missing event kind and explicit journey
   timing need new data.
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
- Phones: 1×, no separate range clear (default 13).
- Smooth animation with departure and arrival times (Maciej; rule 15).
- Chronological order only, never chapter order (Maciej; rule 16).
- The info card follows the date being played (Maciej; rule 17).
- The Extractor may add an optional event animation kind; all destructive events
  burst (default 14).

## Settled by the manager (third revision)

Each is settled by the manager, Maciej may override:

- (a) With no range, Play runs from the current As of to Read through; if As of
  is already at Read through, it replays from the first known date (rule 18).
- (b) Store only explicit journey timing; derive the rest deterministically at
  build time, with the method recorded in the plan output and covered by tests
  (rule 19).
- (c) With no speed known, the departure is placed at the previous sighting
  (rule 20).
- (d) Speeds per drive generation: the Extractor records any stated cruise speed
  (paraphrased, with the chapter); otherwise a documented ADR constant per
  generation applies. The constant values are assumptions to be confirmed
  (rule 21).

## Open questions for Maciej

No design question is open. Maciej will read this ADR before approving the
build, and may override the defaults settled by the manager (11–14 and 18–21).
The per-generation speed constants are assumptions to be confirmed.

## Follow-up

If accepted: the ordered tasks below, each one branch with tests; updates to
`../technical-design.md` and `../design-principles.md` §2.6; extraction contract
changes in `../chapter-extraction.md` if an event kind is approved.

## Task breakdown (ordered)

Each task is one branch with tests, independently reviewable. Sizes: S (under a
day), M (one to two days), L (several days).

| # | Task | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|
| 1 | **Journey timing and speed fields (extraction)**: optional `journey_timing` on arrival appearances (departure and arrival dates, precisions, duration, source chapter, paraphrased note, stated cruise speed, drive generation, `timing_method`), storing explicit timing only; any stated cruise speed per drive generation, paraphrased with its chapter; the list of drive generations and a proposed constant per generation; schema, validation, extraction contract; the Extractor reads each leg's source chapters and Maciej reviews the data | Build approved by Maciej | M | Schema accepts only valid values; departure not after arrival; counts of explicit timings and stated speeds reported; generation list and proposed constants delivered for confirmation; no prose copied |
| 2 | **Event animation kinds (extraction)**: optional event field for battle, destruction, arrival, departure, star destruction; schema, validation, extraction contract; Extractor authors and Maciej reviews the data | Build approved by Maciej | M | Schema accepts only known values; validation rejects unknown; counts of tagged events reported; no prose copied |
| 3 | **Journey timing derivation**: compute departure and arrival for legs without explicit timing deterministically at build time, from stated speeds or the per-generation ADR constants (one documented table), true-scale distances, the previous sighting when no speed applies, and the fallback; record each leg's `timing_method` in the output; report coverage per method | 1 | M | Unit tests for each method, speed choice order, the constants table, the calendar-time caveat and the fallback; the recorded method and derived dates checked per leg; coverage counts per method on the corpus; uses only facts up to Read through |
| 4 | **Playback plan model**: pure function deriving the chronological date-point timeline and `movement`, `arrival` and `lane_opening` cues with story-time spans for all 33 corridors and every character's legs, from the reader projection and journey timing | 3, build approved by Maciej | M | Unit tests on the corpus counts above and fixtures; a leg is eligible only if its arrival is known at Read through; plan never includes date points or cues past Read through for several Read through values; undated events follow rule (c) |
| 5 | **Playback clock and state machine**: continuous story time, mapping to the evenly spaced track, idle, playing, paused, ended; speed; continuous quiet-stretch compression; range IN/OUT with snapping and swapping; As of follows playhead and stays at OUT | 4 | M | Unit tests with fake timers for continuous advance, interval mapping, compression, swap rule, date-card action rules 4–8, no-range default |
| 6 | **Desktop transport bar and range tool** on the date track | 5 | L | No chapter-order switch; handles snap to date points and cannot pass Read through; keyboard operable; readouts count only in-range date points; component tests and desktop e2e |
| 7 | **Phone Play/Pause replay** with status chip and progress strip; 1×, no range clear | 5 | M | Play/pause/replay on 390x844 and 844x390; ends at Read through; no speed control on phones; phone e2e |
| 8 | **Date-card Play from here / Play to here** on desktop and the phone sheet | 5, 6, 7 | M | Rules 4–8 tested, including swap, Read through disabled state, phone range persistence for Replay, and a new phone range replacing the old one |
| 9 | **Movement and arrival animation layer**: continuous glides for every character's legs | 4, 5 | M | Ships glide smoothly along ADR-0037 paths from departure to arrival in story time; fallback legs show only the arrival; legs whose arrival is past Read through never render, and timing does not reveal them |
| 10 | **Lane-opening animation layer** for all 33 travel corridors | 4, 5 | S | Each corridor draws in around the arrival of its first known leg, by any character, and stays drawn afterwards; corridors whose first arrival is past Read through never appear |
| 11 | **Battle and destruction animation layer** | 2, 5 | S | Tagged battle and destructive events burst at their star system at their story time |
| 12 | **Finale star-explosion animation** | 2, 5 | S | The finale animates only when known at Read through; settled remnant afterwards |
| 13 | **Reduced motion** still frames per date point | 6, 7, 9–12 | S | With `prefers-reduced-motion`, no travel, rings or drawing; still frames and controls work; live change handled |
| 14 | **Info card, history and As of during and after playback** | 6, 7, 8 | M | Card follows the played date point on desktop and phone peek sheet; stays on the playhead's date card when paused or stopped, OUT at the end; throttled updates; no history entry per change; Back stops playback then goes back; e2e for Back/Forward |
| 15 | **Spoiler audit, performance and full e2e** | all | M | Corpus-wide ceiling audit across Read through values, including glides, timing fields, lanes, interval timing, range readouts and the following info card; playback frame budget on desktop and phone viewports; full 3-browser e2e and CSP pass |

Tasks 9–12 can be reviewed in parallel once 5 lands. Tasks 1 and 2 can run in
parallel.
