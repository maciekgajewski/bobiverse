/**
 * Codemod: fill `journey_timing.origin_id` on existing chapter JSON.
 *
 * origin_id is the star-system location of the leg origin as known at the
 * arrival chapter (ADR-0045). The script reads the repository data directory
 * given by --root (default data/narrative) and inserts `origin_id` as the
 * first key of each `journey_timing` that lacks it, leaving every other byte
 * unchanged. An existing origin_id that disagrees is reported as a mismatch
 * and left alone. Run from the repository root:
 *
 *     npx tsx scripts/fill-journey-timing-origin-id.ts [--root data/narrative] [--dry-run]
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nearbySystems } from "../src/domain/data";
import {
  compareNarrativeChapters,
  travelLegOriginIds,
  type NarrativeCorpus,
  type NarrativeRecord,
} from "../src/narrative/model";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const usage = `Usage: fill-journey-timing-origin-id.ts [--root data/narrative] [--dry-run]

Fills journey_timing.origin_id with the leg origin known at the arrival chapter.`;

async function readJson(file: string): Promise<NarrativeRecord> {
  return JSON.parse(await readFile(file, "utf8")) as NarrativeRecord;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(usage);
    return;
  }
  const rootIndex = args.indexOf("--root");
  const rootArgument =
    rootIndex === -1 ? "data/narrative" : args[rootIndex + 1];
  if (!rootArgument) throw new Error(usage);
  const dryRun = args.includes("--dry-run");
  const root = path.resolve(repositoryRoot, rootArgument);
  if (!nearbySystems) throw new Error("Nearby astronomy data is invalid.");

  const chaptersDir = path.join(root, "chapters");
  const files: { file: string; chapter: NarrativeRecord }[] = [];
  for (const book of (await readdir(chaptersDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))) {
    const bookDir = path.join(chaptersDir, book.name);
    for (const entry of (await readdir(bookDir))
      .filter((name) => name.endsWith(".json"))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
      const file = path.join(bookDir, entry);
      files.push({ file, chapter: await readJson(file) });
    }
  }
  const presentation =
    path.basename(root) === "narrative"
      ? path.join(path.dirname(root), "presentation", "species.json")
      : path.join(root, "presentation", "species.json");
  const allowlist = await readJson(
    path.join(path.dirname(root), "config", "unmapped-star-allowlist.json"),
  );
  const corpus: NarrativeCorpus = {
    zeroState: await readJson(path.join(root, "baseline", "zero-state.json")),
    assets: await readJson(path.join(root, "assets.json")),
    speciesPresentation: await readJson(presentation),
    books: await readJson(path.join(root, "books.json")),
    chapters: files.map((entry) => entry.chapter),
    knownAstronomyObjectIds: nearbySystems.systems.map((system) => system.id),
    astronomyCatalogue: nearbySystems.systems,
    unmappedStarAllowlist: allowlist.entries as never,
    requireUnmappedStarAllowlistTargets: allowlist.requireTargets as never,
  } as NarrativeCorpus;

  const timed: { chapter: string; index: number; character: string }[] = [];
  for (const { chapter } of files) {
    const appearances = (chapter.appearances as NarrativeRecord[]) ?? [];
    appearances.forEach((appearance, index) => {
      if (appearance.journey_timing !== undefined)
        timed.push({
          chapter: String(chapter.chapter),
          index,
          character: String(appearance.character_id),
        });
    });
  }
  timed.sort((a, b) => compareNarrativeChapters(a.chapter, b.chapter));
  const origins = travelLegOriginIds(
    corpus,
    timed.map((entry) => entry.chapter),
  );

  let filled = 0;
  let already = 0;
  let mismatches = 0;
  for (const { file, chapter } of files) {
    const chapterKey = String(chapter.chapter);
    const entries = timed.filter((entry) => entry.chapter === chapterKey);
    if (entries.length === 0) continue;
    let text = await readFile(file, "utf8");
    const appearances = chapter.appearances as NarrativeRecord[];
    // Insert from the last occurrence backwards so earlier offsets stay valid.
    const insertions: { entry: (typeof entries)[number]; origin: string }[] =
      [];
    for (const entry of entries) {
      const timing = appearances[entry.index]!
        .journey_timing as NarrativeRecord;
      const origin = origins.get(
        `${chapterKey}\u0000${entry.index}\u0000${entry.character}`,
      );
      if (!origin) {
        mismatches += 1;
        console.log(
          `MISMATCH ${chapterKey}#${entry.index} ${entry.character}: no mapped leg origin at the arrival chapter`,
        );
        continue;
      }
      if (typeof timing.origin_id === "string") {
        if (timing.origin_id === origin) already += 1;
        else {
          mismatches += 1;
          console.log(
            `MISMATCH ${chapterKey}#${entry.index} ${entry.character}: origin_id ${timing.origin_id} but leg origin ${origin}`,
          );
        }
        continue;
      }
      insertions.push({ entry, origin });
      console.log(
        `FILL ${chapterKey}#${entry.index} ${entry.character}: ${origin}`,
      );
    }
    if (insertions.length === 0) continue;
    // Locate each journey_timing object by scanning appearances in order.
    const positions: number[] = [];
    let searchFrom = 0;
    for (const appearance of appearances) {
      if (appearance.journey_timing === undefined) continue;
      const at = text.indexOf(`"journey_timing": {`, searchFrom);
      if (at === -1) throw new Error(`${file}: journey_timing not found`);
      positions.push(at);
      searchFrom = at + 1;
    }
    const timedIndexes = appearances
      .map((appearance, index) =>
        appearance.journey_timing === undefined ? -1 : index,
      )
      .filter((index) => index !== -1);
    const edits = insertions
      .map(({ entry, origin }) => ({
        at: positions[timedIndexes.indexOf(entry.index)]!,
        origin,
      }))
      .sort((a, b) => b.at - a.at);
    for (const { at, origin } of edits) {
      const open = text.indexOf("{", at);
      const lineStart = text.lastIndexOf("\n", at) + 1;
      const indent = text.slice(lineStart, at).match(/^\s*/)![0];
      const rest = text.slice(open + 1);
      if (rest.startsWith("\n")) {
        text =
          text.slice(0, open + 1) +
          `\n${indent}  "origin_id": ${JSON.stringify(origin)},` +
          rest;
      } else {
        text =
          text.slice(0, open + 1) +
          ` "origin_id": ${JSON.stringify(origin)},` +
          rest;
      }
      filled += 1;
    }
    JSON.parse(text);
    if (!dryRun) await writeFile(file, text, "utf8");
  }
  console.log(
    `journey_timing entries: ${timed.length}; filled ${filled}; already correct ${already}; mismatches ${mismatches}${dryRun ? " (dry run)" : ""}`,
  );
  if (mismatches > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
