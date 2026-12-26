import { describe, expect, it } from "vitest";
import { buildAnimationChain } from "../../src/narrative/animation-points";
import {
  generateNarrativeWorld,
  prepareNarrativeCorpus,
} from "../../src/narrative/model";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { nearbySystems } from "../../src/domain/data";

const positions = new Map(
  (nearbySystems?.systems ?? []).map((system) => [
    system.id,
    {
      x: system.position_pc.xg,
      y: system.position_pc.yg,
      z: system.position_pc.zg,
    },
  ]),
);

function knownEventIds(readThrough: string): Set<string> {
  const world = generateNarrativeWorld(
    prepareNarrativeCorpus(narrativeCorpus!, { skipSemantics: true }),
    { readThrough, softCeiling: "9999" },
  );
  return new Set(
    world.entities
      .filter((entity) => entity.entity_type === "event")
      .map((entity) => entity.id),
  );
}

describe("event labels", () => {
  it.each(["1.20", "2.30", "3.30", "4.67"])(
    "labels only events known at Read through %s",
    (readThrough) => {
      const built = buildAnimationChain(narrativeCorpus!, readThrough, {
        positions,
      });
      const known = knownEventIds(readThrough);
      for (const label of built.eventLabels) {
        expect(known.has(label.eventId)).toBe(true);
        expect(label.name.length).toBeGreaterThan(0);
      }
    },
  );

  it("adds labels only as Read through advances", () => {
    const early = buildAnimationChain(narrativeCorpus!, "1.20", { positions });
    const full = buildAnimationChain(narrativeCorpus!, "4.67", { positions });
    const earlyIds = new Set(early.eventLabels.map((label) => label.eventId));
    const fullIds = new Set(full.eventLabels.map((label) => label.eventId));
    for (const id of earlyIds) expect(fullIds.has(id)).toBe(true);
    expect(full.eventLabels.length).toBeGreaterThan(early.eventLabels.length);
  });
});
