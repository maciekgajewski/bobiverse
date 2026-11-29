# BOB-20261129-Z5RVRX: Prettier-compatible pipeline JSON writer

Status: In progress
Phase: 2 (narrative and astronomy integration)
Last updated: 2026-11-29

## Objective and user-visible outcome

Make the astronomy data pipeline write tracked JSON in the same layout
Prettier 3.9.5 uses for this repository, so `npm run data:generate` and a
source refresh pass `npm run format:check` with no separate Prettier step.
No reader-visible change is expected. Value checksums and data contents stay
unchanged; only the writer and the generate script change.

## Authorization

The Captain (Maciej) authorised this work on 29 November 2026, relayed by
the Piotr Developer Manager: make the data pipeline emit Prettier-compatible
JSON layout, so refreshes pass `format:check` without a separate prettier
step. Implementation on review branch `bob-20261129-prettier-json` is
authorised. Landing waits on independent review. No LAN deploy.

## Binding references

- `../../AGENTS.md`
- `../technical-design.md`, astronomy sources and runtime catalogue
- `../data/astronomy-pipeline.md`
- `scripts/common.py` (`write_json`, `canonical_json_bytes`, `value_sha256`)
- `scripts/astronomy_pipeline.py`, `scripts/generate_nearby_systems.py`
- `package.json` (`format`, `format:check`, `data:generate`)

## Scope

1. Replace Python JSON writers in `scripts/` that write tracked pipeline JSON
   (the shared `write_json` helper used by `astronomy_pipeline.py` and
   `generate_nearby_systems.py`, plus any other writer of `data/source/*.json`
   or `src/data/nearby-systems.json`) with one shared serializer whose output
   is byte-identical to the repo's pinned Prettier (`node_modules/.bin/prettier`
   3.9.5, no `.prettierrc`; default `printWidth` 80, trailing newline, `json`
   parser). Short arrays and objects collapse onto one line when they fit,
   after the `json` parser's object line-break rule: objects keep original
   line breaks only when the first key is already on its own line. The writer
   must therefore give Prettier indented input (`indent=2`), not a compact
   one-line dump.
2. Preferred implementation: pipe through the pinned Prettier binary and fail
   hard if it is missing or exits non-zero. A pure-Python emulation would need
   exhaustive byte-equality tests; prefer the binary for correctness and
   simplicity.
3. Leave `canonical_json_bytes` and `value_sha256` unchanged. They are the
   checksum canonical form, not the on-disk layout.
4. Keep stable key order for pipeline files (`sort_keys=True`), as today.
5. Tests: load every committed `data/source/*.json` and
   `src/data/nearby-systems.json` (plus any other pipeline output the writer
   emits), re-serialize with the new writer, and assert byte-equality with the
   committed file. A companion assertion must prove the same check fails
   against the old `json.dumps(..., indent=2, sort_keys=True)` writer.
6. Remove the extra `prettier --write src/data/nearby-systems.json` step from
   the `data:generate` npm script, because the Python writer now emits the
   final layout.
7. Prove on current master data, without a network refresh: `npm run
   data:generate` and any other offline generate step that writes tracked JSON
   leave a zero `git diff`; `npm run data:validate` still reports
   system-candidates value checksum
   `14692b9f0c0122ca0165b83afd26aeca61859c0b5ca3dad3edb32035854dbe40`.
8. Short documentation in `docs/data/astronomy-pipeline.md`. This task file.

## Out of scope

- Network catalogue refresh (`data:refresh` or `astronomy_pipeline` fetch).
- Changing pin values, manifests, or checksum algorithms.
- Hand-editing data files or inventing coordinates or catalogue rows.
- Chapter JSON writers (`chapter_promotion.py` already runs Prettier;
   `migrate_death_date_to_status_events.py` is a one-off migration).
- LAN deploy, production tagging, or e2e / CSP (pipeline-only change;
   the reviewer decides whether those are needed before landing).
- Later automation scripts (land-and-verify, cron stall check).

## Acceptance criteria

1. Re-serializing each committed pipeline JSON file with the new writer yields
   bytes identical to the committed file.
2. The same byte-equality check fails against the old indent-2 writer, so the
   test would have caught the previous layout drift.
3. `npm run data:generate` (with no trailing Prettier step) produces zero
   `git diff`, and `format:check` passes.
4. `data:validate` reports the accepted system-candidates value checksum
   `14692b9f0c0122ca0165b83afd26aeca61859c0b5ca3dad3edb32035854dbe40`.
5. If the pinned Prettier binary is missing or fails, the writer raises
   instead of writing a non-Prettier file.
6. Fast checks pass: `tasks.py check`, `format:check`, lint, typecheck,
   `narrative:manifest`, `npm test`, `data:test`, `data:validate`,
   `narrative:validate`, build, and `git diff --check`.

## Validation

From the worktree, with Node 22.23.1 and `node_modules` / `.venv` available:

- `python3 scripts/tasks.py check`
- `npm run format:check`
- `npm run lint`
- `npm run typecheck`
- `npm run narrative:manifest`
- `npm test`
- `npm run data:test`
- `npm run data:validate`
- `npm run narrative:validate`
- `npm run build`
- `git diff --check`
- `npm run data:generate` followed by `git diff --stat` (must be empty)
- Do not run a network refresh or e2e in this task.

## Documentation and generated artifacts

- Update `docs/data/astronomy-pipeline.md` to state that pipeline JSON is
  written through the repo's pinned Prettier `json` parser, and that
  checksums continue to use the existing canonical JSON helper.
- No new generated data files. `src/data/nearby-systems.json` may be
  rewritten by `data:generate` but must remain byte-identical.
- This task file is the tracking record.

## Risks and unresolved decisions

- The Prettier `json` parser's object line-break rule is input-sensitive:
  compact input collapses short objects that indented input leaves
  multi-line. The writer must feed indented JSON. This is fixed in scope,
  not an open decision.
- Relying on the pinned `node_modules` binary means `write_json` fails
  without an install. That is intended; astronomy worktrees already symlink
  `node_modules`.
- No remaining product decision. Landing waits on independent review.

## Implementation notes

The shared writer pipes indented JSON (`indent=2`, `sort_keys=True`) through
`node_modules/.bin/prettier --parser json` and fails if that binary is missing.
`canonical_json_bytes` / `value_sha256` are unchanged.

`system-review.json` and `major-local-systems.json` were left untouched:
they have intentional unsorted field order, and the landmarks file also has
some compact short objects that the Prettier `json` parser preserves. A
load-and-reserialize through the default writer cannot be byte-identical to
those two files without rewriting them. Generate and offline reconcile do
not rewrite them. Every other committed pipeline JSON file, including
`src/data/nearby-systems.json`, round-trips byte-for-byte through the default
writer.
