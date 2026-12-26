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

## Manual test checklist

Use Date mode with some chapters marked read. Reload once first if an older saved state is in the browser.

### Phone portrait (about 390x844)

1. The bottom bar shows Play, previous and next date, a date slider ending in a lock at Read through, and a label such as "<date> · Play from here to Read through". The old Play pill is gone.
2. Tap Play. Playback starts and the date-card sheet opens at peek, which hides the bar. The status chip pauses and resumes playback. Close the sheet: the bar comes back at the current date, showing Pause while playing or Play while paused.
3. With the bar visible, tap next and previous. As of moves by one date point, the date card does not open, and the steps stop at the first date and at Read through.
4. Drag the slider. A bubble above the thumb shows the date and chapter, the label says "release to set", and the As-of pill previews the dragged date. On release, As of moves to that date and the date card stays closed. Nothing past the lock can be selected.
5. Let playback reach Read through. The bar shows "Finished · <date>" and a replay icon. Replay starts again.
6. Open Layers. Under Map labels there are Star names and Star labels, both on. Under Overlays there are Label-icon legend (off) and Playback controls (on). Bob exploration is still there.
7. Turn Star names off: star names disappear and the icon badges stay. Turn Star labels off: the icon badges disappear, and the Label-icon legend switch is off and cannot be turned on.
8. Turn Star labels back on, then turn Label-icon legend on. A Legend chip appears. Tap it: the card lists only icon kinds that are on the current labels. Change As of or Read through and check that the list follows the labels.
9. While playing, turn Playback controls off. Playback pauses, As of stays where it was, and the bar disappears. Open a date card and tap Play from here or Play to here: the controls come back and playback starts.
10. Change some layer switches, then reload. The choices are kept.
11. Open a date card so its sheet covers the bottom of the map. The bar is hidden while the sheet is open and returns when the sheet closes.

### Phone landscape (about 844x390)

1. The bar sits along the bottom. Play, pause, the steps and the slider work as in portrait.
2. Open a date card. It shows as a right-hand drawer, and the bar sits beside the drawer, not under it.
3. Open Layers and turn Label-icon legend on. The legend fits the landscape layout and lists only the kinds present.

### Desktop

1. There is no bottom bar. The desktop playback transport is unchanged.
2. Open Layers (button or L). The same rows appear with the same defaults.
3. Turn Star names and Star labels off and on, and check the names and icon badges hide and return.
4. Turn Label-icon legend on. A legend card appears on the map and lists only the kinds on the current labels. Turn Star labels off: the legend disappears and its switch is disabled.
5. While playing, turn Playback controls off. Playback pauses, As of stays, and the transport disappears. Use Play from here or Play to here on a date card: the transport comes back.
6. Reload. The layer choices are kept.

## Log

- 2026-12-26: Branched from origin/master `8ebf8ac`.
- 2026-12-26: Recorded the scrub preview decision and kept the discovery history hook.
- 2026-12-26: Updated the older phone playback specs for the bar and the touch focus-ring spec for the new layer switches. Added the manual checklist.
