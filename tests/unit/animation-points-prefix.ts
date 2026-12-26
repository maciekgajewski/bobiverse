import { expect } from "vitest";
import {
  buildAnimationChain,
  type PositionPc,
} from "../../src/narrative/animation-points";
import {
  compareNarrativeChapters,
  type NarrativeCorpus,
} from "../../src/narrative/model";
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
