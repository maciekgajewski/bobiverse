# BOB-20261224-TRWZ42: design ADR for date points as inspectable entities

Status: In progress
Phase: 2 (narrative foundation and chapter timeline)
Last updated: 2026-12-24

## Objective and user-visible outcome

Design only, no feature code. Write a Proposed ADR on making a "date point" an
entity the reader can inspect: the timeline view shows dates, and each date lists
the events at that date. The ADR goes to Maciej for design review through the
Piotr Developer Manager.

## Authorization

Maciej requested the feature on 24 December 2026, relayed by the Piotr Developer
Manager: design first, no code yet. Work is on review branch
`bob-20261224-adr-date-points` from `origin/master` (`1b04666`). No landing,
deploy or implementation is authorized by this task.

## Binding references

- `../design-principles.md` §1, §2.2, §2.3, §2.6, §3 rules (c)–(e), §3.1
- `../technical-design.md` §10 and §12 (Date mode, Date context, selection)
- `../design/phase-2-desktop-ui.md` §10
- `../data-model-definition.md` §`date`, Reader progress, `books.json` parts
- ADR-0026, ADR-0028, ADR-0030, ADR-0031

## Scope

1. Add `docs/adrs/0044-date-points-as-inspectable-entities.md`, status Proposed,
   covering the constitution fit, the date card, the timeline listing, the As-of
   selector, non-linear and synopsis-only chapters, Book 4 part.chapter labels,
   options with a recommendation, data-model impact, spoiler risks and open
   questions.
2. Add this task file.

## Out of scope

- Any code, data, schema or UI change.
- Accepting the ADR, landing, or deploying.

## Acceptance criteria

1. The ADR follows the template in `../adrs/README.md` and has status Proposed.
2. It cites the governing documents and surfaces conflicts between them.
3. It contains no book quotes or plot spoilers.
4. `python3 scripts/tasks.py check`, `npm run format:check` and
   `git diff --check` pass.

## Validation

- `python3 scripts/tasks.py check`
- `npm run format:check`
- `git diff --check`

## Documentation and generated artifacts

- This task file and the Proposed ADR.

## Risks and unresolved decisions

- The manager asked for a "T-NNN task directory". The repository convention is one
  file per task named `BOB-YYYYMMDD-XXXXXX-slug.md` (`README.md` §Task IDs), so
  this task is a file.
- The ADR numbered 0043 exists only on the parked branch `bob-20261206-adr-replicant-child`.
  This ADR uses 0044 to avoid reusing 0043, so `tasks.py check` reports the
  missing number 0043 until that ADR lands or the number is freed.
