# Visual and browser testing

Run the automated browser interaction suite on the headless development host:

```bash
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
```

Playwright writes reports to `playwright-report/` and retains screenshot, trace, and
video artifacts for failed tests under `test-results/`. Tests within each browser
project run serially to avoid exhausting headless software-WebGL resources; Chromium,
Firefox, and WebKit projects still run as separate required targets. All three
projects use headless mode except Firefox, which uses a real browser window on the
disposable Xvfb display provided by the npm wrapper (`xvfb-run -a`). Native headless
Firefox WebGL is not portable across Linux graphics environments (see
[Mozilla 1375585](https://bugzilla.mozilla.org/show_bug.cgi?id=1375585) and
[Playwright 21783](https://github.com/microsoft/playwright/issues/21783)); merely
setting DISPLAY while retaining `headless: true` does not select its display-backed
rendering path. Do not bypass the real canvas assertions when WebGL fails.
`npx playwright install --with-deps` supplies that system dependency on supported Linux runners.

Because the Firefox project is `headless: false`, a bare `npx playwright test` needs a
display. On a headless host, use `npm run test:e2e`, or run
`npm run narrative:manifest` and then `xvfb-run -a npx playwright test`.

## Landing split and the full three-browser run

`scripts/land_and_verify.py --e2e` runs Chromium through the whole e2e
suite. Firefox and WebKit run only the tests tagged `@smoke`. The smoke
subset covers each top-level view (map, object browser and search, inspector,
Read through, What's new, About and the phone menu), date points, playback, and
the browser-specific checks: scrollbar styling, touch and keyboard focus, back
navigation, phone scroll and top bar, canvas and screen-space picking, and
travel-line hover. The CSP suite is small and still runs in all three browsers.

Logic checks whose result does not depend on the browser engine run on Chromium
only, in every run (Maciej's rule): playback controls, date cards, chapter
numbering, location labels and part-local chapter numbers. Chromium-only skips
in the specs skip their Firefox and WebKit runs, in CI, in
`npm run test:e2e:all` and in the landing split alike.

To run the on-demand full run, including the CSP suite:

```bash
npm run test:e2e:all
```

CI and `npm run test:e2e:all` run the full suite in Chromium. In Firefox and
WebKit they run every spec except the Chromium-only logic checks: the
browser-specific checks, the `@smoke` tests and the other specs that are not
Chromium-only. The landing split runs the full suite in Chromium plus the
`@smoke` tests in Firefox and WebKit.

## GitHub Actions CI

The `CI` workflow in `.github/workflows/ci.yml` runs on pull requests, pushes to
`master`, and manual dispatch. All four jobs must be green on the reviewed head SHA
before merge ([`development-process.md`](development-process.md)): Repository
checks and one Playwright job each for Chromium, Firefox, and WebKit. Superseded
runs for the same pull request are cancelled. Standard `ubuntu-latest` runners are
free for this public repository; there are no deployment steps or secrets, only
read-only repository permissions and official version-pinned `actions/*` actions.

Each browser runs in its own fresh runner with `--workers=1 --retries=1` to limit
software-WebGL contention. The command is:

```bash
npm run test:e2e -- --project=chromium --workers=1 --retries=1
```

Substitute `firefox` or `webkit` for the other jobs. The npm script generates the
narrative manifest and uses `xvfb-run -a`; Playwright starts the strict-port Vite
server itself. Do not start a second development server on port 5173. The workflow
installs each browser with `--with-deps` and verifies `xvfb-run` and `xauth`.

The expressive-map interaction paths run as three independent viewport cases,
each with a fresh context and its own unchanged 45-second deadline. They must not
share a cumulative deadline across desktop, tablet, and phone software rendering.
The dolly interpolation test installs Playwright's clock at a fixed epoch before
navigation, lets loading complete naturally, then pauses at a fixed next-day
boundary (beyond the entire unchanged test deadline). Do not compute `pauseAt`
from a separately queried `Date.now() + 100`: protocol/scheduling latency can make
that target stale. It steps every animation frame in 16 ms increments during
entry/exit and subsequent reset/resize/orbit checks. Real WebGL,
clicks, resize, direction, exact pose restoration, and mid-exit picking guards
remain exercised; the step fraction stays below 0.45 and direction error below
1e-7 in every environment. It does not fast-forward/coalesce intermediate frames.
Reset/resize wait for framing revisions and orbit waits for the existing camera
movement condition, not a wall-clock sleep. `page.waitForTimeout` in Playwright
1.61.1 is a server-side wall-clock timer, not a page timer controlled by the clock;
it still spends the test's cumulative deadline and does not guarantee rendered
frames. Explicit `clock.runFor` steps drive page rAF callbacks. This separates
interpolation correctness from host rendering cadence, not a relaxation of the
production performance budgets in ADR-0019 or the separate performance commands.

One retry remains diagnostic, not a fix for recurrent failures; inspect any
flaky-test annotations before merge. For flake investigations use
`--workers=1 --retries=0 --repeat-each=20`; neither retries nor increased deadlines
are a repair. The phone case retains browser warnings/errors, request failures and
startup milestones in a `map-startup` attachment on failure, and requires the real
renderer bridge as well as nonzero canvas height. CI's one retry is a temporary
allowance: a separate, reviewed change drops it after three consecutive `master` runs
with all four jobs green on attempt 1, no flaky tests and no re-runs (see
[`development-process.md`](development-process.md)). CI does not run the separate
performance benchmarks or replace the Captain's real-browser smoothness/visual
acceptance.

For a failed job, open the workflow run from the pull request's **Checks** tab,
then download its `playwright-<browser>-<attempt>` artifact from the run summary's
**Artifacts** section. It contains `playwright-report/` and `test-results/`
(screenshots, retained traces, and videos), retained for three days. Successful
runs do not upload these artifacts. Public runner compute is free for this repo;
artifact storage is not unlimited, hence failure-only upload and short retention.

## Production chapter-transition performance

Run the isolated BOB-029 production authority with:

```bash
npm run performance
```

The command builds the current source, serves that exact production bundle at strict
`127.0.0.1:4173`, and runs only the pinned headless Chromium benchmark at 1440 by 1000
with reduced motion. It needs no external service or network access. Do not run a
concurrent repository build, test, benchmark, DevTools recording, or CPU throttling.

The benchmark measures two chapter pairs. The early pair seeds reading progress
through Chapter 1.11 with Chapter 1.10 selected and switches 1.10/1.11. The late pair
(BOB-20261114-JD5VFR) seeds reading progress through Chapter 1.61 with Chapter 1.50
selected and switches 1.50/1.61, where the projection carries the most activity. For
each pair the benchmark performs two excluded warm-up cycles, then measures ten
alternating transitions beginning with the later chapter through the actual chapter
buttons. Before every excluded warm-up and measured transition, the first scenario
clears inspection and the second selects **Solar System**; each subsequent chapter
click must replace that prepared source state with the matching chapter inspector.
Source-state preparation is outside the timing window. Each sample begins at the
capture-phase chapter-button click and ends after the target button, shared map
badge, and two animation frames have completed. Each early scenario must have a
median at or below 100 ms and no sample above 150 ms. Each late scenario must have a
median at or below 250 ms and no sample above 400 ms; the repeated-scan activity sort
that BOB-20261114-JD5VFR replaced took about 3.3 s per late switch.

BOB-036 deliberately supersedes BOB-029's selected-object retention assertion for
chapter-button clicks because those buttons now select the chapter for inspection.
Knowledge-only changes still preserve eligible narrative and astronomy selections,
and retain separate application regression coverage.

The gate prints all samples, median, maximum, bundle assets, browser, Node, host,
platform, and CPU identity. These production measurements are authoritative.
Development-server interaction timing is diagnostic only because React and Vite
development checks add work that is absent from the deployed bundle.

For manual acceptance, start `npm run dev` and open
`http://<development-host>:5173` from a trusted-LAN workstation. Test current Chrome,
Firefox, Safari, and Edge where available. Check rotate, zoom, pan, marker picking,
directory selection, reset, fixed light-year scale and detail formatting, command-bar
browser opening, selected-system inspector behavior, and the phone-sized layout.
Verify reduced-motion behavior with the operating-system setting.

The headless development environment cannot substitute for manual GPU/browser review.
Record each unavailable browser explicitly as an acceptance gap before publication.
iPhone Safari verified working by Maciej, 2026-11-15; desktop Safari still unverified.

## BOB-20260803-G3N1GQ species and system icon assets

Run `npm run test:e2e -- --grep "browser|species"` for the Species-only row-bullet
contract. The specimen renders all six species masks and all five system-marker masks
at 16, 20, and 24 CSS-pixel heights on the application's real dark surface. Each browser run
keeps a test-result screenshot; Chromium also refreshes the reviewed artifact at
`docs/design/artifacts/icon-asset-specimen-chromium.png`. The specimen is test-only,
not an application route.

Review the preserved Chromium specimen after the same asset test passes in Chromium,
Firefox, and WebKit. Confirm Human uses cyan, Deltans use violet after Chapter 1.27,
and the production specimen includes the gray Other / Unknown mask. Every non-Species
object row must retain the ring-and-dot bullet. Review every
specimen silhouette without relying on its colour, including the Pioneer-plaque-based
Human head, Deltan ears/snout, Pav eye mask, Others teeth, Snarks mouth, unknown
alien, twin-domes colony, globe-and-spark homeworld, barred decommissioned world,
crosshair colony target, and four-axis prominent installation. On 2026-08-04 the
Captain accepted this preserved cross-browser artifact as the task-specific visual
gate, superseding the former remote ordinary-scale and 200% matrix requirement. This
does not waive the general WebGL publication review above.

## BOB-20260731-MCVXSZ zoomed stellar-system mode

Select the canonical **Solar System**, enter the system, and verify that Sol retains
its ordinary glyph treatment while becoming larger. Other systems must remain
stationary, strongly dimmed, unlabeled, and non-pickable; the Galactic backdrop
remains aligned while the grid, captions, scale, and interstellar selection treatment
disappear.

Verify that the camera preserves its viewing angle during entry, then remains fixed:
drag, wheel, pinch, double-click, and map keyboard movement must have no effect while
browser zoom remains available. Select every component through both its independent
canvas target and the inspector's labelled **Component stars** controls. Each selected
component must identify its parent system and catalogue facts without suggesting a
narrative-star mapping or physical separation.

At desktop, compact, phone, short-height, and 200% browser zoom, verify the
**Star Map / Sol** breadcrumb, **Return to map**, visible focus, and
reachable inspector. Browser Back, the root **Star Map** breadcrumb, and **Return to
map** must each restore the exact pre-entry view once, retaining the entered system
as the ordinary selected system. Repeat with reduced motion enabled and with WebGL
unavailable; the DOM entry, component inspection, and exit controls must remain
reachable even when the visual transition cannot render.

## BOB-005 Galactic starfield backdrop

At desktop, compact, and phone widths, confirm that the permanent backdrop remains
subordinate to markers, labels, selected frames, the Galactic plane, orientation
aids, and the scale. The Galactic-plane grid should stay readable near the camera and
smoothly vanish in the distance rather than building visual density against the
backdrop. Orbit, pan, zoom, select, focus, and reset; confirm the scale, hover
separations, system distances, and displayed Galactic coordinates remain in
light-years. The background and grid must not pick, obscure, clip, show a seam, or
develop parallax. At the documented reset pose, verify manually that the bright
Galactic-centre feature is in the `+Xg` direction. Verify the visible text-only source
credit can receive keyboard focus and opens the NASA source page. The backdrop does
not animate, so reduced-motion behaviour is unchanged.

## BOB-005 manual acceptance

On 2026-07-23, the Captain accepted manual desktop and mobile browser verification of
the Galactic backdrop. The review covered the Galactic-centre direction, visual
hierarchy, distant-grid fade, selection and camera interactions, and the visible
source credit. The existing Safari real-browser pre-publication gap remains unchanged
because no Apple test workstation is available.

## Phase 1A manual acceptance

Manual and visual testing passed on 2026-07-22 in current Windows Chrome, Firefox,
and Edge. Mobile Chrome was also functional; its imperfect navigation is accepted for
the desktop-first Phase 1A scope and deferred for later responsive polish. Safari was
unavailable because no Apple test workstation was available, so Safari remains an
explicit required check before publication. The Captain accepted the Phase 1A visual
result and spatial legibility.

## BOB-003 manual acceptance

On 2026-07-23, the Captain accepted the visual-system and application-shell review.
The review covered the desktop framed shell, responsive map visibility, compact
browser and inspector panels, selected-system details, and the visible VizieR
attribution footer (since BOB-20261113-3VCGFP, the map credits chip). Chrome,
Firefox, and WebKit automated coverage also passed; the
existing Safari real-browser publication gap remains unchanged.

## BOB-011 reader progress and temporal navigation

At a desktop width of at least 1200 CSS pixels, begin with a cleared
`bobiverse.app-state.v2` localStorage record. Confirm that the map badge says
**Pre-book zero state** and no chapter title, story year, chronology indicator, or
other chapter metadata is visible. Choose **Read through**, verify that a confirmation
appears immediately when the selector changes, then confirm Chapter 1. Check that
Chapter mode selects the same chapter and that the status and badge show its
represented year. Advance the ceiling while viewing an earlier
chapter and verify that the view, date, and mode remain unchanged; lower it again and
verify that no later knowledge, date, or selection remains. Select **Pre-book zero
state** in the spoiler-limit selector and confirm that the confirmation hides every
chapter-derived fact. Return to zero through the chapter-dot timeline and verify that
it clears the chapter-derived facts immediately, without a confirmation, while the
**Read through** selector retains its confirmed chapter and **As of** shows
**Zero state**.

When confirmation is visible, verify that it is centered above a blurred, noninteractive
page backdrop: map labels and every other page surface remain behind it. The shield mark
appears beside both **Read through** and the confirmation heading.

In Chapter mode, use both the selector and chapter buttons with a keyboard. Confirm
that locked entries expose only book/chapter identity and cannot change knowledge.
Verify that the chapter timeline is one horizontal reading-order line of dots with
concise local-number/conditional-title labels and no story year or chronology note.
Confirm that the dots use dense, even spacing and that the central line terminates at
the center of the first and last dots. Inspect the timeline's horizontal scrollbar,
the side rails, compact panels, and any overflowing relationship list; every
application-owned scrollbar must use the same decorative treatment. In Date mode, use
the mouse wheel to zoom and drag to pan; confirm the focused axis also accepts `+`/`−`
and arrow keys. Verify that the plot line has regular labels below it, that label
detail progresses from centuries or decades through years, months, and ISO days as
available spacing grows, and that a 100-year interval is visibly ten times a 10-year
interval at one zoom. Confirm that wheel zoom keeps the calendar point below the
pointer fixed, including near the first and last dates where blank axis space appears.
Click event dots,
not labels, to select their states. Confirm that states at one coordinate stack as
separate dots, each with unique spoiler-safe source context, and that no canonical
internal ordering suffix is displayed. Returning to Chapter mode restores the selected
chapter's story year. At 200% browser zoom, verify the command bar exposes **Timeline and
progress** after the CSS viewport falls below the simultaneous-layout breakpoint.
Open it and confirm the same **Read through**, mode, chapter/date, and timeline values
appear in a non-animated modal panel. Tab and Shift+Tab must remain inside it; Escape
and the visible close control must return focus to the invoking command (the menu
button since BOB-20261113-3VCGFP). The page must not gain horizontal scrolling, and the
attribution must remain reachable after the panel closes (on compact layouts, in
the menu drawer).

The dock remains one compact desktop row in ordinary Chapter and Date views. Date mode
shows evenly spaced date points on one track, including across year boundaries, where a
gold year marker sits on the boundary without taking a slot of its own. The spoiler-limit card stays
narrow, the mode controls stack vertically, and the chapter rail uses one uninterrupted
central line with concise labels above.

## BOB-012 progressive object browser and inspectors

At a desktop width of at least 1200 CSS pixels, clear
`bobiverse.app-state.v2`. In the pre-book view, confirm that only nonempty groups are
shown in the fixed design order and that no legacy **Astronomy systems** catalogue
directory is present. Confirm each visible group heading has the distinct original
line icon for its type and every object row has the shared ring-and-dot SVG bullet;
neither should appear as a CSS-drawn proxy. Verify the icons remain crisp, aligned,
and subordinate to the semantic labels at normal and 200% zoom.

Confirm and view Chapter 1.2. Check that Characters, Events, Star Systems, Other
Locations, Species, Technologies, and Organizations appear, while the empty Vessels
group does not. Group headings must report visible counts and nonzero active
counts. In Chapter mode, selected-chapter objects precede older activity; in Date
mode, active-at-date objects precede the latest comparable activity at or before the
chosen year. Names break equal-recency ties consistently.

Collapse several groups with mouse and keyboard, reload, and confirm the arrangement
persists. Enter a query that matches an item in a collapsed group; the matching group
must expand without changing its saved state, and clearing the query must restore the
collapse. Check mixed case, a known alias, and a name with a diacritic. Confirm that
later aliases, descriptions, and ineligible objects never match, empty-search feedback
is explicit, result counts are announced without moving focus, and all collapse
buttons expose `aria-expanded` with visible focus.

Disable WebGL for the site and repeat narrative-object selection through the DOM
browser. Narrative details and relationship controls must remain usable.

Inspect at least one sparse record of every supported type. Verify absent fields do
not produce placeholders, eligible relationships act as selection controls, and a
mention alone does not become a relationship. New Handeltown must say
**Explicitly unmapped** and remain selectable. Character
details must label the eligible appearance as **Last seen**, with chapter and year,
and must never call activity or `current_state` a current location.

With a vessel fixture or reviewed chapter available, verify the browser group is
labelled **Vessels**, the inspector type is **Vessel**, and optional description and
current state render sparsely. Confirm a vessel may describe a named spacecraft,
design, or family without exposing a separate vessel-type object.

Inspect the descriptions visible through the latest canonical chapter. They must
state supported positive knowledge without reader-facing notices that a detail is
unrevealed, unknown, unexplained, unavailable, or unspecified.

With a Chapter 1.2-only narrative object selected, change **As of** to
Chapter 1.1. Its details must disappear in the same state transition, selection must
clear, and an accessible status message must announce why. Repeat selection from the
compact browser/inspector panels and confirm the same projection, relationship, and
DOM behavior is reused rather than recomputed in a separate mobile path.

## BOB-20260802-9DD2D7 character travel history

At desktop width and compact width, select a character with several explicit located
appearances. Confirm **Overview** is open while conditional **Lineage** and **Travel
history** start closed, and that each disclosure state survives reload and layout
switching. Open Travel history and verify newest-first separate rows, including
repeated locations; keyboard-activate a location and a chapter link, confirming the
latter enters Chapter mode without changing the read-through ceiling. In interstellar
mode, inspect a route containing old, recent, repeated, same-system, and unmapped
stops: only valid interstellar legs render, the newest is brightest, and the unmapped
stop makes a visible break. Confirm each beam has a restrained diffuse aura, glow,
sharp core, and sparse pulses traveling from departure to arrival. With reduced motion
enabled, confirm pulses stop and static chevrons preserve direction. Switch repeatedly
between Bob and characters with shorter histories while profiling: selection must not
show repeated `generateNarrativeWorld` calls or a long main-thread task proportional
to stop count. Run `npm run performance:travel`; its warmed production Chromium
selection samples must have a median at or below 100 ms and no sample above 150 ms.
Check 200% desktop zoom, dense-starfield contrast, and WebGL-unavailable DOM history
access.

## BOB-014 narrative-aware map integration

In the pre-book view, verify that the map contains only the configured-radius
neighbourhood around Sol, not the complete static catalogue. The historical BOB-014
single-ring treatment is superseded by BOB-034: ordinary narrative-known systems are
ringless and keep persistent overlap-aware captions, while active systems at the
selected chapter/date retain static nested ellipses and an outward tick. A selected
system keeps its outer corner frame and fully opaque caption below the marker. Rotate, pan,
and zoom while creating caption collisions: every in-frustum narrative-known caption
must remain mounted; the nearest caption remains fully opaque, deeper captions step
through `0.65` to no less than `0.3`, and no caption pops out. Selected and active
captions remain fully opaque regardless of depth. Hover a known and an astronomy-only
system: the tooltip must be the hovered system's only name surface, the duplicate map
caption must be absent, nearby captions must not jump underneath the tooltip, and the known caption must
return when hover ends. Astronomy-only context markers must have no persistent
caption or narrative ring. Confirm component colour families, decorative clusters,
scale, picking, measurements, Galactic backdrop, reset, and reduced-motion focus
behavior remain unchanged. Confirm ordinary-motion opacity changes are brief and
calm, then request reduced motion and confirm the same nonzero opacity states apply
effectively immediately. Known-system captions are plain labels centered below their
marker; only a hover tooltip receives a bordered surface.

Where reader-visible status exists, verify the caption keeps its icon rail on hover
while the tooltip remains the sole system-name surface. Confirm role shapes remain
distinguishable without colour, the abandoned species icon is smaller and gray, and a
three-pair rail uses exact `+N` overflow while target and neutral-installation icons
remain visible. Dense collisions must use the complete rail footprint.

Search a known nearby astronomy-only system by a preferred name and an alternate
designation. **Nearby astronomy** must appear only for a nonempty query, contain only
systems already rendered in the current context, and vanish when cleared without
clearing an eligible selected result. Select one from both search and map; its
inspector must show catalogue facts, provenance, and **Not story-known at this view**.
Repeat with WebGL unavailable to verify the same DOM path works without precise 3D
picking. Change chapter/date until an astronomy-only selection leaves the context and
confirm selection clears with the DOM status announcement.

Select a mapped system, descendant location, event at a mapped location, and a
character with one **Last seen** mapped location; each must focus the canonical system
without changing viewing angle. Select an unmapped event/location and a locationless
entity; their inspectors remain available but the camera must not move.

## BOB-034 expressive starfield hierarchy

At desktop, compact, and phone widths, compare bright, ordinary, multi-component,
neutral-fallback, and ultracool components. Confirm one coherent family of sharp
cores, compact colour-family halos, and deterministic restrained rays; repeat the
same view and verify component optics do not change. Faint ultracool components remain
smaller, dimmer, and rayless. No halo or ray extends outside the existing visible
footprint, and the independent pick target remains practical.

At the fixed Chapter 1.14-reproduced benchmark fixture, compare Sol and active Epsilon
Eridani with representative astronomy-only context. Astronomy-only systems remain
clearly visible at `0.25` post-clamp emphasis and preserve colour and relative
variation. Narrative-known glyphs must read at `2×` complete visible size, with
proportional `2×` ray reach and effective `2.5×` core/halo size. Confirm the larger
decorative footprint does not alter picking, coordinates, or measurements.
Ordinary narrative-known systems have no persistent ring, while the active double
ring/tick, selected corner frame, hover tooltip, and caption priorities remain
clear. Select from both canvas and DOM paths, deselect, focus, and reset.

Orbit above and below the Galactic plane and approach a grazing view. Ordinary
one-unit lines remain uniformly faint, axes stay subordinate, and the grid fades
smoothly with planar distance and absolute grazing angle without a hard boundary,
hemisphere asymmetry, or dense horizon. Confirm the unchanged Deep Star Maps backdrop
remains aligned, seam-free, local-only, camera-following, and non-pickable.

Run `npm run performance:map` with no concurrent build, test, browser benchmark, or
throttled workload. It must assert the immutable fixture and the stored three-run
baseline before enforcing the relative and long-frame budgets. Headless evidence does
not replace smooth orbit/pan/zoom review on the Captain's real supported browser.
Confirm the approved `0.09` damping still feels natural and repeated **Reset view**
actions return to the identical framing pose without residual drift.

For ADR-0018's Captain-authorized doubled known-star footprint, ADR-0019 sets the
software-renderer median ceiling to `33.4 ms` and the camera settlement deadline to
`4 s`. The baseline relative p95 ceiling, long-frame-count ceiling, and raw `100 ms`
maximum remain unchanged. Real supported-browser smoothness acceptance remains
mandatory.

## BOB-027 generalized narrative-moment ordering

Run the development server and connect from a remote workstation in a real supported
WebGL browser. Set **Read through** and **As of** to chapter 1.11, then
select Bob from **Characters**. Confirm Bob remains selected in the inspector and
shows **Last seen** at New Handeltown, Chapter 1.11, 2133. On the map, Sol must receive
the selected label and outer corner frame, and the camera must focus Sol without
changing canonical coordinates or the established viewing angle.

Switch between Chapter and Date modes and confirm overlapping calendar-precision
activity uses the later canonical chapter for recency. Confirm the Bob-to-Sol result is derived from the shared projection;
disabling WebGL must leave Bob and the New Handeltown relationship inspectable even
though precise camera focus and the WebGL frame are unavailable.

On 2026-07-28, the Captain accepted the real-browser BOB-027 review at chapter 1.11:
Bob retained the New Handeltown last-seen relationship, Sol displayed its selected
frame and label, and the camera focused Sol.

## BOB-015 Phase 2 desktop integration

At 1200-by-700 and 1440-by-1000 CSS pixels, confirm the object browser, true-scale
map, object inspector, timeline dock, and attribution notice chip are simultaneously
visible. The map must remain wider than either rail, no horizontal page scrollbar may
appear, and the context badge must remain wholly inside the map.

Run one complete shared-projection flow. Confirm progress through Chapter 1.2, select
it as **As of**, and verify the command status, map badge, browser active
counts, marker activity, and inspector context all represent Chapter 1.2 and 2133.
Enter Date mode, select 2016, and verify all surfaces change together; any now
ineligible selection must clear with an accessible announcement. Select an eligible
object, inspect it, and return to Chapter mode, confirming that 2133 is restored and
no later fact survives an earlier knowledge view.

### Date points and the date card (ADR-0044)

Switch to **Date mode**. Confirm the dock shows evenly spaced date points, each
labelled, with gold year markers and a diamond for the year-only point, and no
linear axis or locked future dates. Scroll the track and confirm no label is cut
off at an edge. Activate a point: the inspector shows the **date card** ("Date
point", previous/next, the chapters, events and changed entities at that date)
with Back/Forward controls, and Back returns to the previously selected object.
Follow a chapter link on the card, then go Back: the date card returns. Open a
date card and switch to **Chapter mode**: the card closes. Reload with a date
card open: like other cards, it is restored from this tab's browser history. At a
CSS viewport of **720 × 700**, open the **As of** pill, pick a **Timeline**
row (a date point), then tap **Inspect ›**: the compact sheet shows the date
card.

### BOB-015 manual acceptance

On 2026-07-27, the Captain accepted the required remote visual review in current
Chrome, Firefox, and Edge. The review covered the simultaneous desktop workspace,
short desktop viewport, 200% zoom compact reflow, shared chapter/date projection,
modal focus containment and return, reduced motion, and attribution reachability.
Real Safari remains the explicit pre-publication gap because no Apple test workstation
is available.

## BOB-036 chapter inspector and compact timeline

At a wide desktop viewport, unlock representative canonical chapters and select them
through the Chapter-mode rail. Confirm the rail uses the local number once: a
numeric-only title shows the number alone, an accepted number-prefixed descriptive
title remains unchanged, and story years or chronology notes are absent. Locked
entries must retain only spoiler-safe book/chapter identity.

The right inspector must show book and local chapter identity, title, **Synopsis**,
the linked default **Location**, and only the nonempty eligible Lead character(s),
Events, Vessels, Technologies, and condensed Characters sections. Follow several
relationships and confirm the knowledge chapter remains unchanged while ordinary
entity-to-map focus rules apply. Use the inspector's Back and Forward controls to
retrace that path, then follow a different relationship after going back and confirm
the discarded forward branch stays unavailable. A new map, browser, or timeline
selection must begin a new path. Selecting the chapter itself must not move the
camera. A chapter without an illustration must not render an image placeholder or
empty wrapper.

Enter Date mode while a chapter is inspected. The chapter detail must disappear, the
empty inspector must return, and the live status must say **Chapter inspection closed
in Date mode**. Repeat invalidation through zero state and by lowering **Read
through** past the inspected chapter. An eligible narrative or astronomy selection
must remain selected merely because Date mode was entered.

Below 1200 CSS pixels and at 200% desktop zoom, repeat chapter selection through the
timeline and open **Inspect selection**. Confirm the same detail hierarchy, usable
scrolling for long character lists, visible focus on every relationship, focus
containment, Escape and close dismissal, and focus return. Optional chapter
illustrations, multiple leads, no appearances, long lists, and future-dated introduced
events are synthetic component-test cases and do not require canonical data edits.

## BOB-026 ultracool-dwarf presentation

At the reset Sol 20-light-year view, search for `WISE 0855-0714`, `GJ 11286`, and
`WISEA J085510.74-071442.5`; all three must select the same system. Confirm its
catalogue inspector shows brown-dwarf classification, approximately `250 ± 50 K`,
the 20-pc census source, and full aliases without describing marker size as physical
radius or luminosity.

Compare all ten WISE/2MASS/UGPS ultracool systems with nearby ordinary stars. Their
purple/brown false-infrared glyphs must be visibly smaller and dimmer, must not read
as bright pale stars, and must not dominate map density. Rotate and zoom, then hover
and select the smallest glyphs directly; the independent normal-sized hit target must
keep selection practical, while the selected corner frame and below-star caption remain
clear.
Verify ordinary stellar markers retain their prior colors, apparent size,
brightness, component clusters, narrative marks, and measurement behavior.

Record the real Chrome, Firefox, and Edge result here. Real Safari remains an
explicit pre-publication gap when no Apple workstation is available.

On 2026-07-28, the Captain accepted the required real-browser BOB-026 visual and
interaction review at the reset Sol 20-light-year view. The accepted review covered
the three-name WISE 0855-0714 identity search, census classification and temperature
facts, the ten brown dwarfs' smaller and dimmer false-infrared hierarchy, direct
selection of the smallest glyphs, selected-state clarity, and preservation of
ordinary stellar-marker presentation. The existing real-Safari pre-publication gap
remains unchanged.

## BOB-025 fixed light-year presentation acceptance

On 2026-07-28, the Captain confirmed that the browser test passed and accepted the
fixed light-year presentation change. The unit selector is removed, and displayed
interstellar distances, Galactic coordinate components, hover separations, and map
scale remain in light-years. This does not alter the project-wide Safari
pre-publication gap.

## BOB-20261113-3VCGFP mobile map chrome (Variant A)

On a phone in portrait (about 390×844) and landscape (about 844×390), and on desktop
(about 1440×900):

- The top bar is one slim row: "Star Map", **Read through**, and on phones a menu
  button. The map fills everything below it, edge to edge on phones.
- **Read through** in the bar asks for confirmation before revealing a chapter, the
  same as the dock and the **As of** picker's **Change**.
- The menu opens a right-hand drawer with **Search**, **Inspect
  selection** (when something is selected), **Reset view**, **What's new**
  and **What is this?**. Opening it focuses the drawer itself, not the X, so a
  touch tap paints no focus ring on Close; Tab from the drawer reaches the X and
  paints the keyboard ring. Close, Escape and tapping outside close it and the
  panels it opens, and focus returns to the menu button, keeping the modality of
  the closing gesture (no ring after a tap, a ring after a key).
- The astronomy notice is a chip in the map's bottom-right corner, collapsed by
  default, that shows "NASA/GSFC SVS · ESA/Gaia/DPAC" in full. Tapping it shows the
  catalogue line, acknowledgements and the backdrop credit link; tapping again or
  Escape collapses it.
- **Reset view** is a round house icon in the map's top-right corner. It resets the
  camera, shows a "Reset view" tooltip on desktop hover or keyboard focus, and is
  dimmed and inactive in system view.
- On desktop, both rails and the timeline dock remain, and the map is larger than
  before.

## BOB-20261114-DA3Y3B mobile detail window

On a phone in portrait (about 390×844), with an object open in the detail window:

- The window has no text **Close** button. A 44px X icon named **Close** sits in its
  top-right corner. The sheet itself takes initial focus (no ring on the X after a
  touch open). It, Escape and tapping outside close the window, and focus returns
  to the menu button, with no ring after a tap and a ring after a key.
- The **Back** and **Forward** history arrows are 44px tap targets on the same header
  row as the X, to its left, with visibly distinct disabled states.
- There is no **Enter system** button on phones or desktop while `ENABLE_ENTER_SYSTEM`
  is off. The desktop inspector's history arrows keep their small framed size.

## BOB-20261114-H960PW mobile snap sheet

On a phone in portrait (about 390×844):

- Tap a star or caption on the map. The detail sheet opens at peek (about 150px) with
  the type and name visible, and the map above it stays visible, pannable and
  tappable. Tap another object above the sheet: the sheet's content changes and its
  height stays. Tap empty map space: the selection clears and the sheet closes.
- Open an object from **Search**: the sheet opens at half. Drag the grabber or
  the header row up and down; the sheet follows the finger and settles at peek, half
  or full. Tap the grabber to cycle peek, half and full; at full the sheet starts
  right under the top bar and its body scrolls. The sheet never slides or animates.
- The header shows 44px **Back** and **Forward**, the object trail (for example
  `Solar System › Sol › Earth`, current object in bold) and the 44px X. Following a
  relationship or a trail link updates the trail and history and keeps the height.
- The X and Escape close the sheet with focus on the menu button (no ring after a
  tap, a ring after a key). There is no backdrop; tapping the map no longer closes
  the sheet unless it clears the selection.

On a phone in landscape (about 844×390) the detail view is a right-hand drawer about
320px wide below the top bar, with no grabber, and the map to its left stays usable.
On desktop nothing changes.

## BOB-20261114-AYW3EN info panel header

On desktop (about 1280×800) and a phone in portrait (about 390×844), after reading
through Chapter 1.2 or later:

- Open **Earth** from **Search**. Under the name "Earth" a smaller grey line
  reads "planet". There is no **Location kind** row. Scroll to the bottom: the last
  section is **Map context** ("Mapped"), below **Mapped astronomy**.
- Open **Human**: a cyan Human species icon sits to the right of the type and name.
- Open **GUPPI interface**: the head of Admiral Ackbar sits to the right of the name.
  Its alternative text (hover or a screen reader) is the full Michael Sutfin credit.
- On a phone, tap a star on the map: at peek the sheet still shows the type and name.
- Read through Chapter 1.1 only: searching "GUPPI" finds nothing, and no Ackbar head
  appears anywhere.

## BOB-20261114-MXBDTM compact chapter selector

On a phone in portrait (about 390×844) and landscape (about 844×390), and on desktop
(about 1280×800):

- The top bar shows the gold shield and a cyan-outlined pill with a book icon, the
  compact value (`1 · Ch 43`, or `Pre-book` before any chapter) and a chevron. On
  desktop the gold **READ THROUGH** caption stays before it.
- Tapping the pill opens **Read through**: a bottom sheet on a portrait phone, a
  right-hand drawer on a landscape phone, and a popover under the pill on desktop. It
  has a **Pre-book zero state** row, a **Book 1 · 61 chapters** tab and a five-column
  grid of chapter numbers with the current one highlighted and scrolled into view.
- Close, Escape and tapping outside close it without changing anything. Choosing
  the current chapter just closes it.
- Choosing another chapter, or **Pre-book zero state**, asks **Confirm read
  progress** first; after Confirm the pill, the dock and the map badge all show the
  new chapter, and after Cancel nothing changes.
- With a keyboard, the arrow keys move around the grid and up to Pre-book, Home and
  End jump to the first and last chapter, and Enter or Space chooses.

## BOB-20261114-CTS3FN read-through drives the view

On a phone in portrait (about 390×844) and on desktop (about 1280×800):

- The phone menu has no **As of** select (see BOB-20261202-XXR0DP for the
  map's **As of** pill).
- Pick a later chapter in the **Read through** pill and confirm it: the pill, the map
  badge or phone pill (`As of Chapter N`), the map and the object
  browser all move to that chapter, in Chapter mode, even if you were looking at an
  earlier chapter, at a date, or at the zero state.
- Pick an earlier chapter and confirm it: the view moves back to that chapter and
  nothing from later chapters stays visible.
- Cancel leaves the pill and the view unchanged.
- On desktop **As of** and the chapter track, and on phones the **As of** pill,
  can still look back at an earlier chapter without
  changing the pill.

## BOB-20261115-7FQJCG Search rename and floating Search pill

On a phone in portrait (about 390×844):

- A glass **Search** pill (magnifying-glass icon and the word Search, 44px tall)
  sits at the top of the map, to the right of the chapter badge and left of
  **Reset view**, with a clear gap between the pill and Reset view. It is not
  attached to the detail sheet.
- Tapping the pill opens **Search** (the former Browse objects panel), focusing
  the panel itself rather than Close. Escape, Close and tapping the backdrop close
  it and return focus to the pill, with no ring after a tap and a ring after a key.
- The menu still has a **Search** row. That row opens the same panel; closing
  it returns focus to the Menu button.

On desktop (about 1280×800) there is no Search pill on the map. Search stays
in the left-hand **Object browser**.

## BOB-20261115-MKP51F same-named Contains children

On a phone in portrait (about 390×844) or desktop, after reading through Chapter 1.16
or later:

- Open the star system **Epsilon Eridani**. Under **Contains**, the children are
  uniquely named planets such as **Epsilon Eridani One** and **Bill's
  skunkworks**. There is no **Epsilon Eridani (star)** link. The heading is still
  **Epsilon Eridani** with kind **star system**. Same-name disambiguation of a
  primary star remains a presentation rule, covered by unit fixtures; no live
  system still shares a name with its star (Alpha Centauri A/B, Omicron Eridani
  A and Sol all differ from their systems).
- Open **Solar System**: **Contains** still lists **Sol** with no kind suffix.

## BOB-20261115-6C60VA same-named adjacent breadcrumbs

On a phone in portrait (about 390×844), after reading through Chapter 1.16 or later:

- Open the star system **Epsilon Eridani**. The object trail is a single current
  crumb, **Epsilon Eridani**, with no kind suffix.
- Open **Epsilon Eridani One** from **Contains**. The trail reads **Epsilon
  Eridani › Epsilon Eridani One**, with the planet current and in bold, and no
  kind suffixes because the names already differ. Adjacent same-named crumbs
  still take a kind suffix; that rule is covered by unit fixtures, because no
  live system still shares a name with its star.
- Open **Earth**. The trail is still **Solar System › Sol › Earth**, with no
  kind suffixes.

## BOB-20261115-BC2AEZ star-merge code follow-up

On a phone in portrait (about 390×844), after reading through Chapter 1.16 or later:

- Open the star system **Epsilon Eridani**. **Contains** lists **Epsilon Eridani
  One**, **EE-2**, **EE-3**, **EE-4** and **Bill's skunkworks**. There is no
  **Epsilon Eridani (star)** child. The object trail is a single **Epsilon
  Eridani** crumb.
- Open **Epsilon Eridani One**. The trail is **Epsilon Eridani › Epsilon Eridani
  One**, and the heading kind is **planet**.
- **Enter system** remains hidden while `ENABLE_ENTER_SYSTEM` is off. Sol is
  unchanged: **Solar System › Sol › Earth**.

## Default and reset camera

The repeatable default camera pose preserves the documented Three.js viewing
direction while calculating its distance from the current static system catalogue and
canvas aspect ratio:

- Viewing direction: from `(10.5, 8, 12)` toward the Sol-centred scene origin.
- Framing: all known system positions fit within a 10% margin at every screen edge.
- Controls target: `(0, 0, 0)`, the Sol-centered scene origin.
- Up direction: scene `+Y`, which is canonical Galactic `+Zg` (Galactic north).
- Perspective field of view: 47 degrees.

Reset cancels any in-progress automatic focus motion and restores both the fitted
camera position and controls target to this pose. It does not change the selected
system. During manual acceptance, move and rotate the camera, press the Reset view map control (the house icon in the map's top-right corner), and
confirm that Sol is targeted from this same repeatable orientation with every known
system visible.

## BOB-20261114-ANZFK6 GUPPI link in the About caption

On desktop (about 1280×800) and a phone in portrait (about 390×844):

- Before choosing any chapter (Pre-book), open **What is this?**. The caption under
  the picture reads "GUPPI, or Admiral Ackbar"; "GUPPI" is plain text and tapping it
  does nothing. "Admiral Ackbar" opens the source picture in a new tab.
- Read through Chapter 1.1 and repeat: "GUPPI" is still plain text.
- Read through Chapter 1.2 or later and repeat: "GUPPI" is underlined like a link.
  Tapping it closes About and opens GUPPI's card (the desktop inspector, or the
  detail sheet on a phone).

## BOB-20261115-3FQXTN About Credits and Privacy

On desktop (about 1440×900) and a phone in portrait (about 390×844):

- Open **What is this?**. Below Maciej's existing copy, a **Credits** section
  lists the NASA SVS 4851 Milky Way backdrop (with its source link), every
  distinct catalogue acknowledgement from the nearby-systems data, the bundled
  Noto Sans font's SIL Open Font License, and the Admiral Ackbar / GUPPI
  illustration already shown in the dialog.
- A **Privacy** section states that there are no cookies or tracking, and that
  reading progress and app preferences stay in this browser.
- **Forget my progress** asks for confirmation. Confirming returns the app to
  the pre-book zero state and removes every app-owned localStorage key
  (`bobiverse.` prefix); Cancel leaves stored state unchanged. The original
  About wording and the Ackbar caption are unchanged.

## BOB-20261202-XXR0DP mobile As-of selector

On a phone in portrait (about 390×844), landscape (about 844×390), a 320px-wide
screen, and on desktop (about 1440×900):

- Below 1200px an **As of** pill (caption "AS OF", value `Chapter N` or a short
  date, chevron) sits left of **Search**, 44px tall, with at least 18px between
  Search and **Reset view** at 320px. Before any Read through it is a static
  label without a chevron. It hides while its picker or the menu is open.
- Tapping it opens a bottom sheet (portrait) or right-hand drawer (landscape):
  header with the current chapter or date and **Inspect ›**, tabs per unlocked
  book and **Timeline**, **Latest read** and **Pre-book zero state** jumps,
  rows only up to Read through, and a footer "Read through · Book X · Ch Y" with
  **Change**. Nothing in it can raise Read through.
- Tapping a row applies it and closes the picker with no card; focus returns to
  the pill with no ring after a tap and a ring after a keyboard close. **Inspect ›**
  opens the card. **Change** opens the Read-through picker and its confirmation.
- At 320px nothing overflows, and **Latest read · Ch N** fits inside its button.
- The phone menu has no Chapter/Date toggle or Timeline and progress row.
- Desktop shows the badge, dock and Read-through control exactly as before.
