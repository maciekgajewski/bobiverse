# BOB-20261224-HFGMBN: move the mobile data-sources pill into the menu

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-24

## Objective and user-visible outcome

On compact layouts (at most 1199 px wide: phones, tablets and a desktop
window zoomed to 200%), the map-corner credits chip that shows the short
NASA/GSFC SVS · ESA/Gaia/DPAC backdrop credit and expands to the full
astronomy data credits is removed from the map, because it takes up too much
space. The same information (short credit, catalogue line, source
acknowledgements and the linked backdrop credit) appears at the bottom of the
hamburger menu, under **What is this?**. Desktop (1200 px and wider) is
unchanged.

## Authorization

Maciej requested this on 24 December 2026, relayed by the Piotr Developer
Manager. Work is on review branch `bob-20261224-mobile-sources-menu` from
`origin/master` (`1b04666`). Independent review before landing; no LAN or
production deploy is authorized.

## Binding references

- `../technical-design.md` §10 (compact phone composition and the map credits chip)
- `BOB-20261113-3VCGFP-mobile-map-chrome.md` (introduced the credits chip)

## Scope

1. `src/App.tsx`: render the map-corner credits notice only outside the
   compact layout; add an **Astronomy data credits** section to the compact
   menu. The full credit text is shared by both through one
   `AstronomyCreditDetails` component, so the wording cannot drift.
2. `src/App.tsx`: sort the compact panel's focusable elements in tree order
   before wrapping Tab/Shift+Tab, so the new link is treated as the last
   control (jsdom returns selector-list matches grouped by selector, which put
   the link first).
3. `src/styles.css`: style the menu credits section inside the compact media
   query.
4. Update `docs/technical-design.md` §10 and `docs/visual-testing.md` for
   the compact layout.
5. Unit/component and Playwright tests.

## Interpretation

"Mobile" means the compact layout (at most 1199 px), because that is where
the hamburger menu exists; tablets and a desktop window zoomed to 200% use
the same menu. Decided for the whole compact layout (relayed 24 December
2026).

## Out of scope

- Any change to the desktop credits chip or desktop layout.
- Any change to the credit wording or sources.
- Deploying to LAN or production.

## Acceptance criteria

1. At compact widths the map shows no credits chip.
2. The compact menu lists the short credit, the catalogue line, the source
   acknowledgements and the linked backdrop credit, reachable by keyboard
   (Tab reaches the link; the panel keeps focus contained; Escape returns
   focus to the Menu button).
3. At desktop widths the credits chip is unchanged, and there is no menu.
4. Fast checks, targeted Chromium e2e, and full three-browser e2e + CSP pass.

## Validation

- Fast checks: `python3 scripts/tasks.py check`, `npm run format:check`,
  `npm run lint`, `npm run typecheck`, `npm test`, `npm run data:validate`,
  `npm run narrative:validate`, `npm run data:test`, `npm run build`,
  `git diff --check`.
- Targeted Chromium e2e: `tests/e2e/mobile-sources-menu.spec.ts`,
  `tests/e2e/atlas.spec.ts`, `tests/e2e/touch-focus-visible.spec.ts`.
- Full e2e + CSP in Chromium, Firefox and WebKit.

## Manual test checklist (Maciej)

1. On your phone, open the map in portrait: the bottom-right corner of the map
   no longer shows the "NASA/GSFC SVS · ESA/Gaia/DPAC" pill.
2. Tap the hamburger menu (top right). Below **What is this?** there is an
   **Astronomy data credits** section with the short NASA/ESA credit, the
   catalogue line, the source acknowledgements and the linked NASA backdrop
   credit. The link opens the NASA page in a new tab.
3. Turn the phone to landscape and repeat steps 1–2.
4. On a tablet (or a narrow browser window between 768 and 1199 px wide):
   the map has no credits pill, and the menu shows the same credits section.
5. Close the menu: focus/highlight returns to the menu button, and the map
   still has no pill.
6. On desktop (window at least 1200 px wide): the credits pill is still in the
   map's bottom-right corner and expands to the full credits as before.

## Documentation and generated artifacts

- This task file.
- `docs/technical-design.md` §10, `docs/visual-testing.md`.

## Risks and unresolved decisions

None.

## Implementation notes

Independent review approved `819e527` with one must-fix (P2: long credit
tokens widened the compact menu grid and clipped the menu rows) and two
P3s (close the desktop credits card and move its focus to Menu when the
window enters the compact layout; reword the jsdom ordering comment). All
were fixed in `d0473a8`, and the re-review of `d0473a8` was clean. Marked
Done for landing. No deploy.

Known limitation (non-blocking re-review nit, not fixed): the focus
tracking in `src/App.tsx` listens only for `focusin`. If the desktop
credits chip has focus and the reader then clicks a non-focusable area,
the flag stays set, so a later resize into the compact layout still moves
focus to the Menu button. Follow-up only if it proves noticeable.
