import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareNarrativeChapters } from "../../src/narrative/model";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  expectKnownSystemsDiscovered,
  expectPrefixStable,
} from "../unit/animation-points-prefix";

/**
 * Landing gate: the full prefix-stability check over every chapter.
 * `npm run validate` runs this file through `npm run test:animation-prefix-full`.
 * Fast `npm test` runs only the fixed sample in the unit test.
 */
describe("animation-point prefix stability, full corpus", () => {
  it("is wired into npm run validate", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(pkg.scripts.validate).toContain(
      "npm run test:animation-prefix-full",
    );
    expect(pkg.scripts["test:animation-prefix-full"]).toContain(
      "vitest.prefix.config.ts",
    );
  });

  it(
    "is prefix-stable for every chapter on the real corpus",
    { timeout: 600_000 },
    () => {
      const corpus = narrativeCorpus!;
      const chapters = corpus.chapters
        .map((chapter) => String(chapter.chapter))
        .sort(compareNarrativeChapters);
      expect(chapters.length).toBeGreaterThan(0);
      for (const chapter of chapters) expectPrefixStable(corpus, chapter);
    },
  );

  it(
    "lists every mapped star known at Read through in discovery, for every chapter",
    { timeout: 600_000 },
    () => {
      const corpus = narrativeCorpus!;
      const chapters = corpus.chapters
        .map((chapter) => String(chapter.chapter))
        .sort(compareNarrativeChapters);
      for (const chapter of chapters)
        expectKnownSystemsDiscovered(corpus, chapter);
    },
  );
});
