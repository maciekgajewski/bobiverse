import { expect } from "vitest";
import {
  buildAnimationChain,
  type PositionPc,
} from "../../src/narrative/animation-points";
import {
  compareNarrativeChapters,
  generateNarrativeWorld,
  type NarrativeCorpus,
  type PreparedNarrativeCorpus,
} from "../../src/narrative/model";
import { projectNarrativeMap } from "../../src/narrative/map";
import { mapDisplayConfig } from "../../src/domain/config";
import { nearbySystems } from "../../src/domain/data";

const realPositions = new Map<string, PositionPc>(
  (nearbySystems?.systems ?? []).map((system) => [
    system.id,
    {
      x: system.position_pc.xg,
      y: system.position_pc.yg,
      z: system.position_pc.zg,
    },
  ]),
);

/** The chain at Read through `chapter` over the full corpus equals the chain
 * built from the prefix corpus ending at `chapter`. */
export function expectPrefixStable(
  corpus: NarrativeCorpus,
  chapter: string,
): void {
  const prefix: NarrativeCorpus = {
    ...corpus,
    chapters: corpus.chapters.filter(
      (item) => compareNarrativeChapters(String(item.chapter), chapter) <= 0,
    ),
  };
  const fromFull = buildAnimationChain(corpus, chapter, {
    positions: realPositions,
  });
  const fromPrefix = buildAnimationChain(prefix, chapter, {
    positions: realPositions,
  });
  expect(fromFull.document, chapter).toEqual(fromPrefix.document);
  // Task B builds discovery positions and event labels with the chain; later
  // chapters must not change them either.
  expect(fromFull.discovery, chapter).toEqual(fromPrefix.discovery);
  expect(fromFull.eventLabels, chapter).toEqual(fromPrefix.eventLabels);
}

/**
 * Backs the playback discovery fallback in App.tsx: every mapped star system
 * known at Read through is listed in the chain's discovery, so during playback
 * a star missing from the list is not taken from the As-of set.
 */
export function expectKnownSystemsDiscovered(
  corpus: PreparedNarrativeCorpus,
  chapter: string,
): void {
  const world = generateNarrativeWorld(corpus, {
    readThrough: chapter,
    softCeiling: "9999",
  });
  const known = projectNarrativeMap(
    world,
    nearbySystems?.systems ?? [],
    mapDisplayConfig.context_radius_ly,
    "date",
  ).knownSystemIds;
  const built = buildAnimationChain(corpus, chapter, {
    positions: realPositions,
  });
  const discovered = new Set(built.discovery.map((star) => star.astronomyId));
  const missing = [...known].filter((id) => !discovered.has(id));
  expect(known.size, chapter).toBeGreaterThanOrEqual(0);
  expect(missing, chapter).toEqual([]);
}
