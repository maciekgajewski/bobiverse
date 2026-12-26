import { describe, expect, it } from "vitest";
import {
  buildAnimationChain,
  type AnimationPoint,
} from "../../src/narrative/animation-points";
import {
  generateNarrativeWorld,
  narrativeDateRange,
  prepareNarrativeCorpus,
} from "../../src/narrative/model";
import { entityEarliestDates } from "../../src/narrative/ceiling";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { nearbySystems } from "../../src/domain/data";
import {
  discoveredAt,
  eventLabelOpacity,
  eventLabelShownOutside,
  isDiscoveredAt,
  type StarDiscovery,
} from "../../src/playback/discovery";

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

const readThroughs = ["1.20", "2.30", "3.30", "4.67"];

function build(readThrough: string) {
  return buildAnimationChain(narrativeCorpus!, readThrough, { positions });
}

/** Story time reached at chain position k, linear between neighbouring points. */
function storyTimeAt(points: readonly AnimationPoint[], k: number): number {
  if (points.length === 0) return Number.NEGATIVE_INFINITY;
  const clamped = Math.max(0, Math.min(k, points.length - 1));
  const i = Math.floor(clamped);
  const here = narrativeDateRange(points[i]!.story_date);
  if (i >= points.length - 1 || clamped === i) return here.end;
  const next = narrativeDateRange(points[i + 1]!.story_date);
  const from = here.end;
  const to = Math.max(next.start, from);
  return from + (to - from) * (clamped - i);
}

describe("continuous discovery", () => {
  it("only moves forward as the playhead advances", () => {
    const built = build("4.67");
    const last = built.document.points.length - 1;
    let previous = new Set<string>();
    for (let k = 0; k <= last; k += 0.1) {
      const now = discoveredAt(built.discovery, k);
      for (const id of previous) expect(now.has(id)).toBe(true);
      previous = now;
    }
  });

  it.each(readThroughs)(
    "never reveals a star before its discovery date or the playhead at Read through %s",
    (readThrough) => {
      const built = build(readThrough);
      const points = built.document.points;
      const earliest = entityEarliestDates(
        narrativeCorpus!.chapters,
        readThrough,
      );
      const locationByAstronomy = new Map(
        [...built.geometry.astronomyByLocation].map(([location, astronomy]) => [
          astronomy,
          location,
        ]),
      );
      expect(built.discovery.length).toBeGreaterThan(0);
      for (const star of built.discovery) {
        const location = locationByAstronomy.get(star.astronomyId);
        const date = location ? earliest.get(location) : undefined;
        for (let k = 0; k <= points.length - 1; k += 0.05) {
          if (!isDiscoveredAt(k, star.revealIndex)) continue;
          // Not before the playhead reaches the discovery position.
          expect(k).toBeGreaterThanOrEqual(star.revealIndex);
          if (date === undefined) continue;
          // Not before the discovery date is reached.
          const reached = storyTimeAt(points, k);
          expect(reached).toBeGreaterThanOrEqual(
            narrativeDateRange(date).start - 1,
          );
        }
        if (Number.isFinite(star.revealIndex) && star.revealIndex > 0) {
          expect(
            isDiscoveredAt(star.revealIndex - 0.001, star.revealIndex),
          ).toBe(false);
          expect(isDiscoveredAt(star.revealIndex, star.revealIndex)).toBe(true);
        }
      }
    },
  );

  it.each(readThroughs)(
    "never reveals a star that is not known at Read through %s",
    (readThrough) => {
      const built = build(readThrough);
      const world = generateNarrativeWorld(
        prepareNarrativeCorpus(narrativeCorpus!, { skipSemantics: true }),
        { readThrough, softCeiling: "9999" },
      );
      const knownLocations = new Set(
        world.entities
          .filter(
            (entity) =>
              entity.entity_type === "location" &&
              entity.kind === "star_system",
          )
          .map((entity) => entity.id),
      );
      const knownAstronomy = new Set(
        [...built.geometry.astronomyByLocation]
          .filter(([location]) => knownLocations.has(location))
          .map(([, astronomy]) => astronomy),
      );
      const end = discoveredAt(built.discovery, built.document.points.length);
      for (const id of end) expect(knownAstronomy.has(id)).toBe(true);
    },
  );

  it("lowering Read through never adds a discovered star", () => {
    const counts = readThroughs.map((readThrough) => {
      const built = build(readThrough);
      return discoveredAt(built.discovery, built.document.points.length).size;
    });
    for (let i = 1; i < counts.length; i += 1)
      expect(counts[i]!).toBeGreaterThanOrEqual(counts[i - 1]!);
  });

  it("keeps stars that share a discovery position together", () => {
    const stars: StarDiscovery[] = [
      { astronomyId: "a", revealIndex: 3.5 },
      { astronomyId: "b", revealIndex: 3.5 },
    ];
    expect(discoveredAt(stars, 3.4).size).toBe(0);
    expect(discoveredAt(stars, 3.5).size).toBe(2);
  });
});

describe("event label window", () => {
  const index = 10;

  it("appears with the burst and is gone after its window", () => {
    expect(eventLabelOpacity(index - 1.5, index, false)).toBe(0);
    expect(eventLabelOpacity(index - 0.5, index, false)).toBeGreaterThan(0);
    expect(eventLabelOpacity(index, index, false)).toBeGreaterThan(0);
    expect(eventLabelOpacity(index + 1, index, false)).toBeGreaterThan(0);
    expect(eventLabelOpacity(index + 2, index, false)).toBe(0);
    expect(eventLabelOpacity(index + 3, index, false)).toBe(0);
    // Fades rather than jumping away.
    expect(eventLabelOpacity(index + 1.5, index, false)).toBeLessThan(
      eventLabelOpacity(index + 0.5, index, false),
    );
  });

  it("shows outside playback when As of is on the event date point", () => {
    const label = { datePoint: "d2", chapter: "c2" };
    expect(
      eventLabelShownOutside(label, {
        mode: "date",
        asOfDatePoint: "d2",
        viewChapter: null,
      }),
    ).toBe(true);
    expect(
      eventLabelShownOutside(label, {
        mode: "date",
        asOfDatePoint: "d1",
        viewChapter: "c2",
      }),
    ).toBe(false);
  });

  it("shows outside playback when the chapter dates the event", () => {
    const label = { datePoint: "d2", chapter: "c2" };
    expect(
      eventLabelShownOutside(label, {
        mode: "chapter",
        asOfDatePoint: null,
        viewChapter: "c2",
      }),
    ).toBe(true);
    expect(
      eventLabelShownOutside(label, {
        mode: "chapter",
        asOfDatePoint: "d2",
        viewChapter: "c1",
      }),
    ).toBe(false);
  });

  it("with reduced motion shows only on the event's own still frame", () => {
    expect(eventLabelOpacity(index, index, true)).toBe(1);
    expect(eventLabelOpacity(index + 0.5, index, true)).toBe(1);
    expect(eventLabelOpacity(index - 0.5, index, true)).toBe(0);
    expect(eventLabelOpacity(index + 1, index, true)).toBe(0);
  });
});
