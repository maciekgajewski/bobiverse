import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nearbySystems } from "../src/domain/data";
import {
  formatAnimationPointCoverage,
  generateAnimationPoints,
  serializeAnimationPoints,
  type PositionPc,
} from "../src/narrative/animation-points";
import type { NarrativeCorpus } from "../src/narrative/model";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const usage = `Usage: generate-animation-points.ts [--check] [--root data/narrative] [--output src/data/animation-points.json]

Derives the ADR-0045 animation-point chain and writes src/data/animation-points.json.
--check writes nothing and fails if the committed file differs from a fresh derivation.`;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--"))
    throw new Error(`${name} requires a value.`);
  return value;
}

async function readJson(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
}

async function loadCorpus(rootArgument: string): Promise<NarrativeCorpus> {
  const root = path.resolve(repositoryRoot, rootArgument);
  const chaptersRoot = path.join(root, "chapters");
  const chapters: Record<string, unknown>[] = [];
  const books = (await readdir(chaptersRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .sort((left, right) =>
      left.name.localeCompare(right.name, "en", { numeric: true }),
    );
  for (const book of books) {
    const files = (await readdir(path.join(chaptersRoot, book.name)))
      .filter((name) => name.endsWith(".json"))
      .sort((left, right) =>
        left.localeCompare(right, "en", { numeric: true }),
      );
    for (const file of files)
      chapters.push(await readJson(path.join(chaptersRoot, book.name, file)));
  }
  const allowlist = await readJson(
    path.join(repositoryRoot, "data/config/unmapped-star-allowlist.json"),
  );
  if (!nearbySystems) throw new Error("Nearby astronomy data is invalid.");
  return {
    zeroState: await readJson(path.join(root, "baseline", "zero-state.json")),
    assets: await readJson(path.join(root, "assets.json")),
    speciesPresentation: await readJson(
      path.join(path.dirname(root), "presentation", "species.json"),
    ),
    books: await readJson(path.join(root, "books.json")),
    chapters,
    knownAstronomyObjectIds: nearbySystems.systems.map((system) => system.id),
    astronomyCatalogue: nearbySystems.systems,
    unmappedStarAllowlist: (allowlist.entries ??
      []) as NarrativeCorpus["unmappedStarAllowlist"],
  };
}

function positions(): Map<string, PositionPc> {
  const map = new Map<string, PositionPc>();
  for (const system of nearbySystems?.systems ?? [])
    map.set(system.id, {
      x: system.position_pc.xg,
      y: system.position_pc.yg,
      z: system.position_pc.zg,
    });
  return map;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(usage);
    return;
  }
  const check = args.includes("--check");
  const corpus = await loadCorpus(option(args, "--root") ?? "data/narrative");
  const result = generateAnimationPoints(corpus, { positions: positions() });
  for (const warning of result.warnings) console.error(`warning: ${warning}`);
  // Match the repository formatter, as the Python generators do through
  // scripts/common.py format_json_bytes: Prettier collapses short arrays.
  const raw = serializeAnimationPoints(result.document);
  const formatted = spawnSync(
    path.join(repositoryRoot, "node_modules", ".bin", "prettier"),
    ["--parser", "json"],
    { input: raw, encoding: "utf8", cwd: repositoryRoot },
  );
  if (formatted.status !== 0)
    throw new Error(`Prettier failed: ${formatted.stderr.trim()}`);
  const serialized = formatted.stdout;
  const output = path.resolve(
    repositoryRoot,
    option(args, "--output") ?? "src/data/animation-points.json",
  );
  console.log(formatAnimationPointCoverage(result.coverage));
  if (check) {
    let committed: string | null;
    try {
      committed = await readFile(output, "utf8");
    } catch {
      committed = null;
    }
    if (committed !== serialized) {
      console.error(
        `${path.relative(repositoryRoot, output)} is stale or missing; run npm run animation:generate.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log("Animation points are fresh.");
    return;
  }
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, serialized);
  console.log(`Wrote ${path.relative(repositoryRoot, output)}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
