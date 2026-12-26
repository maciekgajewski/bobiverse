# BOB-20261226-B3H8EW: mobile playback bar and map layers

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-26

## Objective and user-visible outcome

On compact layouts in Date mode, a persistent bottom bar replaces the phone
Play pill: Play/Pause/Replay, previous and next date point, and a date
scrubber that ends at a Read-through lock, with a preview bubble while
scrubbing. The Layers popover gains Star names, Star labels, Label-icon
legend and Playback controls.

## Authorization

Maciej approved the mobile playback bar and layers spec, relayed by the
manager (ask-7z3uhk). Work is on branch
`bob-20261226-mobile-playback-layers`, from origin/master `8ebf8ac`.
No landing or deploy is authorized by this task.

## Binding references

- `../adrs/0045-elapsed-time-playback-mode.md`. Mobile playback access was
  deferred until the UI design; this task implements the approved follow-up.
- `../technical-design.md`, elapsed-time playback and map layers.
- Approved design note and layers spec supplied for this task (phone bottom
  bar and layers popover).
- `BOB-20261226-Y905E8-playback-discovery-labels.md`, deferred P3s folded in.

## Scope

- Phone bottom bar in portrait and landscape, hidden while the portrait
  date-card sheet is open, with the existing chip taking over. In landscape
  the bar stays beside the drawer.
- Layers: Star names (default on), Star labels (default on), Label-icon
  legend (default off), Playback controls (default on).
- Turning Playback controls off pauses playback and leaves As of. Date-card
  Play from here / Play to here turns the controls back on.
- Legend lists only icon kinds on labels for the current As of and Read
  through. Phone chip, desktop card. Hidden, and its switch disabled, while
  Star labels are off.
- Persistence stores an explicit false only for default-on layers, and true
  only for default-off layers.
- Folded P3s: discovery history hook, deferred reduced-motion for discovery,
  label opacity reset in the playback label ref.

## Out of scope

- Desktop transport redesign, IN/OUT range tool on phones.
- Landing and deploy.

## Acceptance criteria

1. The phone bar plays, pauses, replays, steps one date point, and scrubs
   date points up to Read through. The bubble shows the date and chapter.
2. The bar hides while the portrait date-card sheet is open; the chip can
   pause and resume. Landscape keeps the bar beside the drawer.
3. Layer switches behave as specified, persist as specified, and do not move
   the camera or ceilings.
4. The legend never lists a kind absent from the current labels.
5. The three folded P3s are fixed, or the discovery history hook is kept
   with the reason recorded.

## Validation

- `npm run typecheck`, `npm run lint`, `npm run format:check`
- `npm test`, `python3 scripts/tasks.py check`
- Chromium e2e for the new behaviour; @smoke on Firefox and WebKit

## Decisions

- The design note asks whether the As-of pill should preview the scrubbed
  date before release. The approved frames show that preview, so the pill
  previews the dragged date and As of changes on release.
- Scrubbing or stepping sets As of without opening the date card, so the bar
  stays visible.

- The discovery e2e keeps `window.__bobDiscoveryHistory`. `data-known-system-count` and visible star names are written only when React commits, and two discovery updates can commit together, so a visible assertion can skip a step. The history records each computed step.

## Log

- 2026-12-26: Branched from origin/master `8ebf8ac`.
- 2026-12-26: Recorded the scrub preview decision and kept the discovery history hook.
