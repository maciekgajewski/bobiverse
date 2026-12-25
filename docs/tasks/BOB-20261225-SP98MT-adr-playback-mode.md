# BOB-20261225-SP98MT: design ADR for an elapsed-time playback mode

Status: Done
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-25

## Objective and user-visible outcome

Design only, no feature code. Write a Proposed ADR for an "elapsed time" playback
mode: Play animates story events on the map in chronological order, stepped by
date point or by chapter, with play/pause replay on phones and a range tool on
the desktop timeline. The ADR and an ordered task breakdown go to Maciej for
design review through the Piotr Developer Manager.

## Authorization

Maciej requested the design on 25 December 2026 (relayed by the Piotr Developer
Manager at 09:08): design first, no code. Work is on review branch
`bob-20261225-adr-playback` from `origin/master` (`ea687d3`). No landing,
deploy or implementation is authorized by this task.

## Binding references

- `../design-principles.md` §1, §2.2, §2.3, §2.6, §3 rules (c)–(e)
- `../technical-design.md` §10, §12, travel routes and the Bob exploration layer,
  CSP (§12), §14
- `../engineering-principles.md` §5, §7
- ADR-0019, ADR-0030, ADR-0037, ADR-0038, ADR-0044
- UI Designer mock-ups and design note (shared computer,
  `/workspace/elapsed-time-mode/`), referenced by filename in the ADR

## Scope

1. Add `docs/adrs/0045-elapsed-time-playback-mode.md`, status Proposed, covering
   the data model with corpus counts and extraction gaps, the renderer approach,
   the Read-through ceiling, reduced motion, performance, history, As of and the
   inspector, Maciej's decisions, mock-up conflicts, open questions and the
   ordered task breakdown.
2. Add this task file.

## Out of scope

- Any code, data, schema or UI change.
- Creating the future implementation task files.
- Accepting the ADR, landing, or deploying.

## Acceptance criteria

1. The ADR follows the template in `../adrs/README.md`, is numbered 0045 and has
   status Proposed.
2. It records Maciej's decisions as decided and marks the no-range Play default as
   an open question with the proposal.
3. It contains no book quotes or plot spoilers.
4. `python3 scripts/tasks.py check`, `npm run format:check` and
   `git diff --check` pass.

## Validation

- `python3 scripts/tasks.py check`
- `npm run format:check`
- `git diff --check`

## Documentation and generated artifacts

- This task file and the Proposed ADR.

## Known risks or unresolved decisions

- No design question was open after the fifth revision. Maciej approved the ADR
  on 2026-12-25 (see Completion).

## Completion

Maciej Gajewski approved ADR-0045 on 2026-12-25 at 15:22 (Europe/Warsaw).
The ADR status is Accepted. The sixth revision adds the phone status chip as a
Pause/Play toggle above the date-card sheet. Marked Done for landing; not landed
yet.
