import {
  access,
  mkdir,
  readdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nearbySystems } from "../src/domain/data";
import {
  countPlaybackExtractionFields,
  generateNarrativeWorld,
  inlineLinkDisplayTextResolver,
  NarrativeStructureValidationError,
  prepareNarrativeCorpus,
  type FormatNarrativeStructureErrors,
  type NarrativeCorpus,
  type PreparedNarrativeCorpus,
  type NarrativeRecord,
} from "../src/narrative/model";
import Ajv2020 from "ajv/dist/2020.js";
import type { ErrorObject } from "ajv";
import unmappedStarAllowlistSchema from "../data/schema/unmapped-star-allowlist.schema.json";
import {
  JsonSourceParseError,
  locationForPointer,
  parseJsonDocument,
  type JsonSourceLocation,
} from "../src/narrative/json-source-map";
import { formatSchemaDiagnostics } from "../src/narrative/schema-diagnostics";
import { iconSvgViolation } from "../src/narrative/icon-svg";
import {
  applySentencePreservationExceptions,
  findSentencePreservationViolations,
  findUnusedSupersedesMarkers,
  formatSentencePreservationViolation,
  formatUnusedSupersedesMarker,
  parseSentencePreservationExceptions,
  sentencePreservationExceptionsPath,
  type SentencePreservationException,
} from "../src/narrative/sentence-preservation";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

interface LoadedJson {
  filePath: string;
  value: Record<string, unknown>;
  locations: ReadonlyMap<string, JsonSourceLocation>;
}

interface LoadedCorpus {
  corpus: NarrativeCorpus;
  sources: Array<LoadedJson & { definition: string }>;
}

const usageText =
  "Usage: narrative-cli.ts <validate|generate|manifest> [--root data/narrative] [--chapter 1.1] [--output /tmp/world.json]\n\nGenerate writes JSON to standard output by default. manifest writes generated/narrative/chapter-manifest.json unless --output is supplied.";

function usage(): never {
  throw new Error(usageText);
}

function printUsage(): void {
  console.log(usageText);
}

function option(argumentsList: string[], name: string): string | undefined {
  const index = argumentsList.indexOf(name);
  if (index === -1) return undefined;
  const value = argumentsList[index + 1];
  if (!value || value.startsWith("--"))
    throw new Error(`${name} requires a value.`);
  return value;
}

function displayPath(filePath: string): string {
  return path.relative(repositoryRoot, filePath) || filePath;
}

function errorAt(source: LoadedJson, pointer: string, message: string): Error {
  const location = locationForPointer(source.locations, pointer);
  return new Error(
    `${displayPath(source.filePath)}:${location.line}:${location.column}: error: ${message}`,
  );
}

async function readJson(filePath: string): Promise<LoadedJson> {
  let source: string;
  try {
    source = await readFile(filePath, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown failure";
    throw new Error(
      `${displayPath(filePath)}:1:1: error: Could not read JSON: ${message}`,
      { cause: error },
    );
  }
  try {
    const parsed = parseJsonDocument(source);
    return { filePath, ...parsed };
  } catch (error) {
    if (error instanceof JsonSourceParseError) {
      throw new Error(
        `${displayPath(filePath)}:${error.location.line}:${error.location.column}: error: Invalid JSON: ${error.message}`,
        { cause: error },
      );
    }
    throw error;
  }
}

async function readChapters(root: string): Promise<LoadedJson[]> {
  const chaptersRoot = path.join(root, "chapters");
  try {
    await access(chaptersRoot);
  } catch {
    return [];
  }
  const chapters: LoadedJson[] = [];
  const bookEntries = await readdir(chaptersRoot, { withFileTypes: true });
  // Numeric name order keeps reading order: 1/9 < 1/10 and 1/61 < 2/1.
  for (const bookEntry of bookEntries.sort((left, right) =>
    left.name.localeCompare(right.name, "en", { numeric: true }),
  )) {
    if (!bookEntry.isDirectory()) continue;
    const bookPath = path.join(chaptersRoot, bookEntry.name);
    const chapterEntries = await readdir(bookPath, { withFileTypes: true });
    for (const chapterEntry of chapterEntries.sort((left, right) =>
      left.name.localeCompare(right.name, "en", { numeric: true }),
    )) {
      if (!chapterEntry.isFile() || !chapterEntry.name.endsWith(".json"))
        continue;
      const chapter = await readJson(path.join(bookPath, chapterEntry.name));
      const expectedChapter = `${bookEntry.name}.${chapterEntry.name.slice(0, -".json".length)}`;
      if (chapter.value.chapter !== expectedChapter) {
        throw errorAt(
          chapter,
          "/chapter",
          `Chapter path must contain chapter ${expectedChapter}.`,
        );
      }
      chapters.push(chapter);
    }
  }
  return chapters;
}

async function assertAssetFiles(assetsSource: LoadedJson): Promise<void> {
  const assets = assetsSource.value.assets;
  if (!Array.isArray(assets)) return;
  for (const [index, candidate] of assets.entries()) {
    if (!candidate || typeof candidate !== "object") continue;
    const asset = candidate as Record<string, unknown>;
    if (typeof asset.path !== "string") continue;
    const assetPath = path.join(repositoryRoot, "public", asset.path);
    const assetRoot = path.join(repositoryRoot, "public", "assets") + path.sep;
    if (!assetPath.startsWith(assetRoot)) {
      throw errorAt(
        assetsSource,
        `/assets/${index}/path`,
        `Asset path is outside public/assets: ${asset.path}.`,
      );
    }
    try {
      if (!(await stat(assetPath)).isFile())
        throw new Error("not a regular file");
    } catch {
      throw errorAt(
        assetsSource,
        `/assets/${index}/path`,
        `Registered asset does not exist as a regular file: ${asset.path}.`,
      );
    }
    if (
      (asset.role === "species_icon" || asset.role === "system_marker_icon") &&
      asset.path.endsWith(".svg")
    ) {
      const source = await readFile(assetPath, "utf8");
      const violation = iconSvgViolation(source);
      if (violation) {
        throw errorAt(
          assetsSource,
          `/assets/${index}/path`,
          `Icon SVG ${violation}.`,
        );
      }
    }
  }
}

function unmappedStarAllowlistPath(root: string): string {
  return path.basename(root) === "narrative"
    ? path.join(path.dirname(root), "config", "unmapped-star-allowlist.json")
    : path.join(root, "config", "unmapped-star-allowlist.json");
}

async function loadUnmappedStarAllowlist(root: string): Promise<{
  entries: Array<{ location_id: string; reason: string }>;
  requireTargets: boolean;
}> {
  const localPath = unmappedStarAllowlistPath(root);
  const canonicalPath = path.join(
    repositoryRoot,
    "data/config/unmapped-star-allowlist.json",
  );
  const ownsFile = await pathExists(localPath);
  const filePath = ownsFile ? localPath : canonicalPath;
  if (!ownsFile && !(await pathExists(canonicalPath))) {
    return { entries: [], requireTargets: false };
  }
  const source = await readJson(filePath);
  const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });
  const validate = ajv.compile(unmappedStarAllowlistSchema);
  if (!validate(source.value)) {
    const diagnostics = formatSchemaDiagnostics(
      (validate.errors ?? []) as ErrorObject[],
      source.value,
      source.locations,
    );
    throw new Error(
      diagnostics
        .map(
          (diagnostic) =>
            `${displayPath(source.filePath)}:${diagnostic.location.line}:${diagnostic.location.column}: error: ${diagnostic.message}`,
        )
        .join("\n"),
    );
  }
  const record = source.value as {
    entries?: Array<{ location_id: string; reason: string }>;
  };
  if (!Array.isArray(record.entries)) {
    throw new Error(
      `${displayPath(filePath)} is missing a valid unmapped-star allowlist entries array.`,
    );
  }
  return { entries: record.entries, requireTargets: ownsFile };
}

async function loadCorpus(rootArgument: string): Promise<LoadedCorpus> {
  const root = path.resolve(repositoryRoot, rootArgument);
  const presentationPath =
    path.basename(root) === "narrative"
      ? path.join(path.dirname(root), "presentation", "species.json")
      : path.join(root, "presentation", "species.json");
  if (!nearbySystems) throw new Error("Nearby astronomy data is invalid.");
  const [zeroState, assets, speciesPresentation, books, chapters, allowlist] =
    await Promise.all([
      readJson(path.join(root, "baseline", "zero-state.json")),
      readJson(path.join(root, "assets.json")),
      readJson(presentationPath),
      readJson(path.join(root, "books.json")),
      readChapters(root),
      loadUnmappedStarAllowlist(root),
    ]);
  await assertAssetFiles(assets);
  return {
    corpus: {
      zeroState: zeroState.value,
      assets: assets.value,
      speciesPresentation: speciesPresentation.value,
      books: books.value,
      chapters: chapters.map((chapter) => chapter.value),
      knownAstronomyObjectIds: nearbySystems.systems.map((system) => system.id),
      astronomyCatalogue: nearbySystems.systems,
      unmappedStarAllowlist: allowlist.entries,
      requireUnmappedStarAllowlistTargets: allowlist.requireTargets,
    },
    sources: [
      { ...zeroState, definition: "zero_state_source" },
      { ...assets, definition: "assets_source" },
      {
        ...speciesPresentation,
        definition: "species_presentation_source",
      },
      { ...books, definition: "books_source" },
      ...chapters.map((chapter) => ({
        ...chapter,
        definition: "chapter_source",
      })),
    ],
  };
}

function chapterManifest(loaded: LoadedCorpus): NarrativeRecord {
  const chapters = loaded.sources
    .filter((source) => source.definition === "chapter_source")
    .map((source) => {
      const chapter = source.value.chapter;
      if (typeof chapter !== "string")
        throw new Error(
          `Invalid chapter source: ${displayPath(source.filePath)}.`,
        );
      const [book, number] = chapter.split(".");
      return { chapter, path: `chapters/${book}/${number}.json` };
    })
    .sort((left, right) => {
      const [leftBook, leftChapter] = left.chapter.split(".").map(Number);
      const [rightBook, rightChapter] = right.chapter.split(".").map(Number);
      return leftBook! - rightBook! || leftChapter! - rightChapter!;
    });
  return { chapters };
}

async function assertCanonicalManifest(
  rootArgument: string,
  loaded: LoadedCorpus,
): Promise<void> {
  if (
    path.resolve(repositoryRoot, rootArgument) !==
    path.join(repositoryRoot, "data/narrative")
  )
    return;
  const manifestPath = path.join(
    repositoryRoot,
    "generated/narrative/chapter-manifest.json",
  );
  let candidate: unknown;
  try {
    candidate = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    throw new Error(
      "generated/narrative/chapter-manifest.json is missing or invalid. Run npm run narrative:manifest.",
    );
  }
  const expected = `${JSON.stringify(chapterManifest(loaded))}\n`;
  const actual = `${JSON.stringify(candidate)}\n`;
  if (actual !== expected) {
    throw new Error(
      "generated/narrative/chapter-manifest.json is stale, out of order, or path-inconsistent. Run npm run narrative:manifest.",
    );
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Merged-text sentence preservation (src/narrative/sentence-preservation.ts).
 * Exceptions come from the validated root's own exceptions file, or from the
 * canonical one when the root has none (a candidate root built by
 * prepare-corpus). An exception that excuses nothing fails only for the root
 * that owns the file, so the list cannot go stale.
 */
async function sentencePreservationErrors(
  rootArgument: string,
  loaded: LoadedCorpus,
): Promise<string[]> {
  const root = path.resolve(repositoryRoot, rootArgument);
  const ownPath = path.join(
    root,
    path.basename(sentencePreservationExceptionsPath),
  );
  const canonicalPath = path.join(
    repositoryRoot,
    sentencePreservationExceptionsPath,
  );
  const ownsFile = await pathExists(ownPath);
  const exceptionsPath = ownsFile ? ownPath : canonicalPath;
  let source: LoadedJson | undefined;
  let exceptions: SentencePreservationException[] = [];
  if (ownsFile || (await pathExists(canonicalPath))) {
    source = await readJson(exceptionsPath);
    try {
      exceptions = parseSentencePreservationExceptions(source.value);
    } catch (error) {
      return [
        `${displayPath(exceptionsPath)}:1:1: error: ${error instanceof Error ? error.message : String(error)}`,
      ];
    }
  }
  const options = {
    displayText: inlineLinkDisplayTextResolver(loaded.corpus),
  };
  const { unexcused, unused } = applySentencePreservationExceptions(
    findSentencePreservationViolations(loaded.corpus.chapters, options),
    exceptions,
  );
  const chapterSource = (reference: string) =>
    loaded.sources.find(
      (candidate) =>
        candidate.definition === "chapter_source" &&
        candidate.value.chapter === reference,
    )!;
  const errors = [
    ...unexcused.map(
      (violation) =>
        errorAt(
          chapterSource(violation.chapter),
          violation.pointer,
          formatSentencePreservationViolation(violation),
        ).message,
    ),
    ...findUnusedSupersedesMarkers(loaded.corpus.chapters, options).map(
      (marker) =>
        errorAt(
          chapterSource(marker.chapter),
          marker.pointer,
          formatUnusedSupersedesMarker(marker),
        ).message,
    ),
  ];
  if (ownsFile && source) {
    for (const entry of unused) {
      const index = exceptions.indexOf(entry);
      errors.push(
        errorAt(
          source,
          `/exceptions/${index}`,
          `Sentence-preservation exception for chapter ${entry.chapter} ${entry.entity_id}.${entry.field} excuses nothing; remove it.`,
        ).message,
      );
    }
  }
  return errors;
}

function sourceSchemaErrorFormatter(
  loaded: LoadedCorpus,
): FormatNarrativeStructureErrors {
  return (definition, candidate, errors, label) => {
    const source = loaded.sources.find(
      (entry) => entry.definition === definition && entry.value === candidate,
    );
    if (!source) return [`${label} fails JSON Schema validation.`];
    return formatSchemaDiagnostics(errors, source.value, source.locations).map(
      (diagnostic) =>
        `${displayPath(source.filePath)}:${diagnostic.location.line}:${diagnostic.location.column}: error: ${diagnostic.message}`,
    );
  };
}

function sourceForSemanticError(
  error: Error,
  loaded: LoadedCorpus,
): { source: LoadedJson; pointer: string } {
  const unmappedStar =
    /Unmapped star_system (location:[^ ]+) uniquely matches/.exec(
      error.message,
    )?.[1];
  if (unmappedStar) {
    for (const source of loaded.sources) {
      const introducing = source.value.introducing;
      if (!Array.isArray(introducing)) continue;
      const index = introducing.findIndex(
        (candidate) =>
          candidate &&
          typeof candidate === "object" &&
          (candidate as NarrativeRecord).id === unmappedStar,
      );
      if (index !== -1) return { source, pointer: `/introducing/${index}` };
    }
  }
  const chapter = /Chapter (\d+\.\d+)/.exec(error.message)?.[1];
  if (chapter) {
    const source = loaded.sources.find(
      (candidate) => candidate.value.chapter === chapter,
    );
    if (source) return { source, pointer: pointerForSemanticError(error) };
  }
  if (error.message.includes("Species presentation"))
    return {
      source: loaded.sources[2]!,
      pointer: pointerForSemanticError(error),
    };
  if (error.message.includes("Asset"))
    return {
      source: loaded.sources[1]!,
      pointer: pointerForSemanticError(error),
    };
  if (error.message.includes("Book"))
    return {
      source: loaded.sources[3]!,
      pointer: pointerForSemanticError(error),
    };
  return {
    source: loaded.sources[0]!,
    pointer: pointerForSemanticError(error),
  };
}

function pointerForSemanticError(error: Error): string {
  return (
    /(?:Chapter \d+\.\d+|Zero state) (\/[^:]+):/.exec(error.message)?.[1] ?? ""
  );
}

async function main(): Promise<void> {
  const [command, ...argumentsList] = process.argv.slice(2);
  if (command === "--help" || argumentsList.includes("--help")) {
    printUsage();
    return;
  }
  if (
    command !== "validate" &&
    command !== "generate" &&
    command !== "manifest"
  )
    usage();
  const root = option(argumentsList, "--root") ?? "data/narrative";
  const loaded = await loadCorpus(root);
  let prepared: PreparedNarrativeCorpus;
  try {
    prepared = prepareNarrativeCorpus(loaded.corpus, {
      formatStructureErrors: sourceSchemaErrorFormatter(loaded),
    });
  } catch (error) {
    if (error instanceof NarrativeStructureValidationError) {
      console.error(error.diagnostics.join("\n"));
      process.exitCode = 1;
      return;
    }
    const cause = error instanceof Error ? error : new Error("Unknown failure");
    const semanticSource = sourceForSemanticError(cause, loaded);
    throw errorAt(semanticSource.source, semanticSource.pointer, cause.message);
  }
  if (command === "manifest") {
    const outputPath = path.resolve(
      repositoryRoot,
      option(argumentsList, "--output") ??
        "generated/narrative/chapter-manifest.json",
    );
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(
      outputPath,
      `${JSON.stringify(chapterManifest(loaded), null, 2)}\n`,
    );
    console.log(`Generated chapter manifest at ${outputPath}.`);
    return;
  }
  await assertCanonicalManifest(root, loaded);
  if (command === "validate") {
    const preservationErrors = await sentencePreservationErrors(root, loaded);
    if (preservationErrors.length) {
      console.error(preservationErrors.join("\n"));
      process.exitCode = 1;
      return;
    }
    console.log(
      `Narrative corpus is valid: zero state and ${loaded.corpus.chapters.length} chapter source file(s).`,
    );
    const playback = countPlaybackExtractionFields(loaded.corpus);
    const tagged = Object.entries(playback.taggedEvents)
      .map(([kind, count]) => `${kind} ${count}`)
      .join(", ");
    console.log(
      `Playback extraction fields: tagged events ${tagged}; explicit journey timings ${playback.explicitTimings}; stated leg cruise speeds ${playback.statedSpeeds}.`,
    );
    return;
  }
  const output = option(argumentsList, "--output");
  const world = generateNarrativeWorld(
    prepared,
    option(argumentsList, "--chapter") ?? null,
  );
  const serializedWorld = `${JSON.stringify(world, null, 2)}\n`;
  if (!output) {
    process.stdout.write(serializedWorld);
    return;
  }
  const outputPath = path.resolve(repositoryRoot, output);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, serializedWorld);
  console.log(
    `Generated ${world.view.chapter ?? "pre-book"} world state at ${outputPath}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
