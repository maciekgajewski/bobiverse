import { describe, expect, it } from "vitest";
import {
  buildAnimationChain,
  type AnimationPoint,
  type PositionPc,
} from "../../src/narrative/animation-points";
import {
  compareNarrativeChapters,
  meaningfulNarrativeDateOptions,
  prepareNarrativeCorpus,
} from "../../src/narrative/model";
import { deriveDatePoints } from "../../src/narrative/date-points";
import { nearbySystems } from "../../src/domain/data";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  PlaybackEngine,
  inIndexForDatePoint,
  outIndexForDatePoint,
  preparePlaybackChain,
  resolvePlayFromHere,
  resolvePlayToHere,
  resolveTransportPlay,
  type DateRange,
} from "../../src/narrative/playback-engine";

function point(
  id: string,
  kind: AnimationPoint["kind"],
  datePoint: string,
  extra: Partial<AnimationPoint> = {},
): AnimationPoint {
  return {
    id,
    kind,
    date_point: datePoint,
    story_date: datePoint,
    timing: { precision: "month", source: "authored", chapter: "1.1" },
    entities: [],
    locations: [],
    known_from: "1.1",
    ...extra,
  };
}

// Date points: 2016, 2133, 2200, 2250-01, 2300, 2334-05.
// Animation points sit on 2133 (0), 2200 (1, 2), 2300 (3), 2334-05 (4, 5).
const datePoints = ["2016", "2133", "2200", "2250-01", "2300", "2334-05"];
const points: AnimationPoint[] = [
  point("departure:a", "departure", "2133", {
    journey: "a",
    pair: "arrival:a",
  }),
  point("lane_opening:x", "lane_opening", "2200"),
  point("arrival:a", "arrival", "2200", { journey: "a", pair: "departure:a" }),
  point("departure:b", "departure", "2300", {
    journey: "b",
    pair: "arrival:b",
  }),
  point("battle:e", "battle", "2334-05"),
  point("arrival:b", "arrival", "2334-05", {
    journey: "b",
    pair: "departure:b",
  }),
];
const chain = preparePlaybackChain(points, datePoints);
const noRange: DateRange = { inDatePoint: null, outDatePoint: null };

function context(
  asOfDatePoint: string,
  range: DateRange = noRange,
  readThroughDatePoint = "2334-05",
) {
  return { chain, asOfDatePoint, readThroughDatePoint, range };
}

describe("range mapping (§2b)", () => {
  it("maps IN to the first point at or after the date point", () => {
    expect(inIndexForDatePoint(chain, "2016")).toBe(0);
    expect(inIndexForDatePoint(chain, "2133")).toBe(0);
    expect(inIndexForDatePoint(chain, "2200")).toBe(1);
    expect(inIndexForDatePoint(chain, "2250-01")).toBe(3);
    expect(inIndexForDatePoint(chain, "2334-05")).toBe(4);
    expect(inIndexForDatePoint(chain, "2400")).toBeNull();
  });

  it("maps OUT to the last point at or before the date point", () => {
    expect(outIndexForDatePoint(chain, "2016")).toBeNull();
    expect(outIndexForDatePoint(chain, "2133")).toBe(0);
    expect(outIndexForDatePoint(chain, "2250-01")).toBe(2);
    expect(outIndexForDatePoint(chain, "2300")).toBe(3);
    expect(outIndexForDatePoint(chain, "2334-05")).toBe(5);
    expect(outIndexForDatePoint(chain, "2400")).toBe(5);
  });

  it("orders a year-only date point before the months of that year", () => {
    const c = preparePlaybackChain(
      [point("p0", "battle", "2200"), point("p1", "battle", "2200-03")],
      ["2200", "2200-03"],
    );
    expect(inIndexForDatePoint(c, "2200-01")).toBe(1);
    expect(outIndexForDatePoint(c, "2200-01")).toBe(0);
  });
});

describe("transport Play and date-card rules", () => {
  it("rule 18: no range plays from As of to Read through", () => {
    const r = resolveTransportPlay(context("2200"));
    expect(r.range).toEqual({ inDatePoint: "2200", outDatePoint: "2334-05" });
    expect([r.startIndex, r.endIndex]).toEqual([1, 5]);
  });

  it("rule 18: no range with As of at Read through replays from the first date", () => {
    const r = resolveTransportPlay(context("2334-05"));
    expect(r.range).toEqual({ inDatePoint: "2016", outDatePoint: "2334-05" });
    expect([r.startIndex, r.endIndex]).toEqual([0, 5]);
  });

  it("with a range, transport Play plays the range", () => {
    const r = resolveTransportPlay(
      context("2016", { inDatePoint: "2200", outDatePoint: "2300" }),
    );
    expect([r.startIndex, r.endIndex]).toEqual([1, 3]);
  });

  it("rule 5: Play from here plays to OUT if set, else to Read through", () => {
    const toReadThrough = resolvePlayFromHere(context("2016"), "2200");
    expect(toReadThrough.range).toEqual({
      inDatePoint: "2200",
      outDatePoint: "2334-05",
    });
    const toOut = resolvePlayFromHere(
      context("2016", { inDatePoint: null, outDatePoint: "2300" }),
      "2200",
    );
    expect(toOut.range).toEqual({ inDatePoint: "2200", outDatePoint: "2300" });
    expect([toOut.startIndex, toOut.endIndex]).toEqual([1, 3]);
  });

  it("rule 5: Play from here is disabled at Read through", () => {
    const r = resolvePlayFromHere(context("2016"), "2334-05");
    expect(r.enabled).toBe(false);
    const engine = new PlaybackEngine(chain);
    engine.start(r);
    expect(engine.currentStatus).toBe("idle");
  });

  it("rule 6: Play to here plays from IN if set, else from As of", () => {
    const fromAsOf = resolvePlayToHere(context("2133"), "2300");
    expect(fromAsOf.range).toEqual({
      inDatePoint: "2133",
      outDatePoint: "2300",
    });
    const fromIn = resolvePlayToHere(
      context("2133", { inDatePoint: "2200", outDatePoint: null }),
      "2300",
    );
    expect(fromIn.range).toEqual({ inDatePoint: "2200", outDatePoint: "2300" });
  });

  it("rule 6: Play to here from an As of at or after the point starts at the first date", () => {
    const r = resolvePlayToHere(context("2300"), "2200");
    expect(r.range).toEqual({ inDatePoint: "2016", outDatePoint: "2200" });
    expect([r.startIndex, r.endIndex]).toEqual([0, 2]);
  });

  it("rule 8: ends on the wrong side swap", () => {
    const r = resolvePlayFromHere(
      context("2016", { inDatePoint: null, outDatePoint: "2133" }),
      "2300",
    );
    expect(r.swapped).toBe(true);
    expect(r.range).toEqual({ inDatePoint: "2133", outDatePoint: "2300" });
    const t = resolvePlayToHere(
      context("2016", { inDatePoint: "2300", outDatePoint: null }),
      "2200",
    );
    expect(t.swapped).toBe(true);
    expect(t.range).toEqual({ inDatePoint: "2200", outDatePoint: "2300" });
  });

  it("a range on one date point with points plays the points there", () => {
    const r = resolveTransportPlay(
      context("2016", { inDatePoint: "2200", outDatePoint: "2200" }),
    );
    expect([r.startIndex, r.endIndex, r.empty]).toEqual([1, 2, false]);
  });

  it("a range whose mapped IN lies after its mapped OUT is empty", () => {
    const r = resolveTransportPlay(
      context("2016", { inDatePoint: "2250-01", outDatePoint: "2250-01" }),
    );
    expect(r.empty).toBe(true);
    const engine = new PlaybackEngine(chain);
    engine.start(r);
    const view = engine.view();
    expect(view.status).toBe("ended");
    expect(view.asOfDatePoint).toBe("2250-01");
  });
});

describe("clock, state and speed", () => {
  it("uses 1.2 s per transition at 1x", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.advance(600);
    expect(engine.view().position).toBeCloseTo(0.5);
    engine.advance(600);
    const view = engine.view();
    expect(view.position).toBeCloseTo(1);
    expect(view.index).toBe(1);
  });

  it("scales transitions by 2x and 4x, also when changed mid-play", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.setSpeed(2);
    engine.advance(600);
    expect(engine.view().position).toBeCloseTo(1);
    engine.setSpeed(4);
    engine.advance(300);
    expect(engine.view().position).toBeCloseTo(2);
  });

  it("pauses, resumes from the same position, and ends at OUT", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2200")));
    expect(engine.view().position).toBe(1);
    engine.advance(1800);
    engine.pause();
    expect(engine.currentStatus).toBe("paused");
    engine.advance(5000);
    expect(engine.view().position).toBeCloseTo(2.5);
    engine.play(resolveTransportPlay(context("2200")));
    expect(engine.currentStatus).toBe("playing");
    engine.advance(100_000);
    const view = engine.view();
    expect(view.status).toBe("ended");
    expect(view.position).toBe(5);
    expect(view.asOfDatePoint).toBe("2334-05");
  });

  it("stop leaves As of where the playhead stopped", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.advance(1200 * 3 + 300);
    engine.stop();
    const view = engine.view();
    expect(view.status).toBe("paused");
    expect(view.index).toBe(3);
    expect(view.asOfDatePoint).toBe("2300");
  });

  it("ends with As of at OUT even when OUT's date point has no points", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(
      resolveTransportPlay(
        context("2016", { inDatePoint: "2133", outDatePoint: "2250-01" }),
      ),
    );
    engine.advance(100_000);
    const view = engine.view();
    expect(view.status).toBe("ended");
    expect(view.position).toBe(2);
    expect(view.asOfDatePoint).toBe("2250-01");
  });

  it("a range with IN equal to OUT on a point ends at once", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(
      resolveTransportPlay(
        context("2016", { inDatePoint: "2300", outDatePoint: "2300" }),
      ),
    );
    expect(engine.currentStatus).toBe("ended");
    expect(engine.view().index).toBe(3);
  });

  it("replay after the end starts again from the range start", () => {
    const engine = new PlaybackEngine(chain);
    const r = resolveTransportPlay(context("2334-05"));
    engine.start(r);
    engine.advance(100_000);
    engine.play(r);
    expect(engine.currentStatus).toBe("playing");
    expect(engine.view().position).toBe(0);
  });

  it("steps to the previous or next animation point and pauses", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.advance(1500);
    engine.stepForward();
    let view = engine.view();
    expect(view.status).toBe("paused");
    expect(view.position).toBe(2);
    engine.stepBack();
    view = engine.view();
    expect(view.position).toBe(1);
    engine.stepBack();
    engine.stepBack();
    expect(engine.view().position).toBe(0);
  });

  it("after stop, Play resolves afresh instead of resuming", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.advance(1200 * 3);
    engine.stop();
    engine.play(resolveTransportPlay(context("2300")));
    expect(engine.currentStatus).toBe("playing");
    expect(engine.view().position).toBe(3);
    engine.advance(1200);
    engine.pause();
    engine.play(resolveTransportPlay(context("2016")));
    expect(engine.view().position).toBeCloseTo(4);
  });

  it("exposes the current point's own story date beside the linked date point", () => {
    const c = preparePlaybackChain(
      [
        point("departure:p", "departure", "2016", {
          story_date: "2004-06",
          timing: {
            precision: "month",
            source: "derived-from-speed",
            chapter: "1.1",
          },
        }),
      ],
      ["2016"],
    );
    const view = new PlaybackEngine(c).view();
    expect(view.storyDate).toBe("2004-06");
    expect(view.storyDatePrecision).toBe("month");
    expect(view.datePoint).toBe("2016");
  });

  it("reset returns to idle", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.reset();
    expect(engine.currentStatus).toBe("idle");
  });
});

describe("playhead, glides and reached points", () => {
  it("moves the playhead between date points only across a transition", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    engine.advance(1200 * 2 + 600);
    let view = engine.view();
    expect(view.datePoint).toBe("2200");
    expect(view.nextDatePoint).toBe("2300");
    expect(view.transitionFraction).toBeCloseTo(0.5);
    engine.advance(300);
    view = engine.view();
    expect(view.datePoint).toBe("2200");
  });

  it("computes glide progress along the chain across intermediate points", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    const legA = () => engine.view().legs.find((leg) => leg.journey === "a")!;
    expect(legA().progress).toBe(0);
    engine.advance(1200); // k = 1, between departure 0 and arrival 2
    expect(legA().progress).toBeCloseTo(0.5);
    expect(legA().phase).toBe("in-transit");
    engine.advance(1200 * 1.5); // k = 2.5
    expect(legA().progress).toBe(1);
    expect(legA().phase).toBe("arrived");
    const legB = engine.view().legs.find((leg) => leg.journey === "b")!;
    expect(legB.departureIndex).toBe(3);
    expect(legB.arrivalIndex).toBe(5);
    expect(legB.progress).toBe(0);
  });

  it("reports the points reached at or before the playhead", () => {
    const engine = new PlaybackEngine(chain);
    engine.start(resolveTransportPlay(context("2334-05")));
    expect(engine.view().reachedCount).toBe(1);
    engine.advance(1200 * 4 + 100);
    expect(engine.view().reachedCount).toBe(5);
    engine.advance(100_000);
    expect(engine.view().reachedCount).toBe(6);
  });

  it("pairs only legs that have a departure before their arrival", () => {
    const c = preparePlaybackChain(
      [point("arrival:f", "arrival", "2200", { journey: "f" })],
      ["2200"],
    );
    expect(c.legs).toHaveLength(0);
  });

  it("handles an empty chain", () => {
    const engine = new PlaybackEngine(preparePlaybackChain([], []));
    engine.start(
      resolveTransportPlay({ ...context("2016"), chain: engine.chain }),
    );
    expect(engine.view().reachedCount).toBe(0);
  });
});

describe("ceiling on the built chain (real corpus sample)", () => {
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

  it(
    "holds nothing known after Read through, and every date point exists there",
    { timeout: 120_000 },
    () => {
      const corpus = narrativeCorpus!;
      const chapters = corpus.chapters
        .map((chapter) => String(chapter.chapter))
        .sort(compareNarrativeChapters);
      const books = new Map<string, string[]>();
      for (const chapter of chapters) {
        const book = chapter.split(".")[0]!;
        books.set(book, [...(books.get(book) ?? []), chapter]);
      }
      const sample = new Set<string>();
      for (const list of books.values()) {
        sample.add(list[0]!);
        sample.add(list.at(-1)!);
      }
      for (const chapter of ["1.19", "2.13", "2.16", "2.20", "2.30", "2.31"])
        sample.add(chapter);
      expect(sample.size).toBeGreaterThanOrEqual(8);
      const prepared = prepareNarrativeCorpus(corpus, { skipSemantics: true });
      let total = 0;
      for (const readThrough of [...sample].sort(compareNarrativeChapters)) {
        const built = buildAnimationChain(corpus, readThrough, {
          positions: realPositions,
        }).document.points;
        const keys = deriveDatePoints(
          meaningfulNarrativeDateOptions(prepared, readThrough),
        ).map((item) => item.key);
        const keySet = new Set(keys);
        const ids = new Set(built.map((item) => item.id));
        for (const item of built) {
          expect(
            compareNarrativeChapters(item.known_from, readThrough),
            `${readThrough} ${item.id}`,
          ).toBeLessThanOrEqual(0);
          if (item.arrival_known_from !== undefined)
            expect(
              compareNarrativeChapters(item.arrival_known_from, readThrough),
              `${readThrough} ${item.id}`,
            ).toBeLessThanOrEqual(0);
          expect(
            compareNarrativeChapters(item.timing.chapter, readThrough),
            `${readThrough} ${item.id}`,
          ).toBeLessThanOrEqual(0);
          expect(keySet.has(item.date_point), `${readThrough} ${item.id}`).toBe(
            true,
          );
          if (item.kind === "departure") {
            expect(item.pair !== undefined && ids.has(item.pair)).toBe(true);
          }
        }
        const engine = preparePlaybackChain(built, keys);
        // Every leg in the engine has its arrival in the chain.
        for (const leg of engine.legs)
          expect(leg.arrivalIndex).toBeLessThan(built.length);
        if (built.length > 0 && keys.length > 0) {
          const play = resolveTransportPlay({
            chain: engine,
            asOfDatePoint: keys.at(-1)!,
            readThroughDatePoint: keys.at(-1)!,
            range: noRange,
          });
          expect(play.endIndex).toBe(built.length - 1);
        }
        total += built.length;
      }
      expect(total).toBeGreaterThan(0);
    },
  );

  it("clamps jumpToDatePoint to the Read-through playback range end", () => {
    const corpus = narrativeCorpus!;
    const readThrough = "2.20";
    const built = buildAnimationChain(corpus, readThrough, {
      positions: realPositions,
    });
    const keys = deriveDatePoints(
      meaningfulNarrativeDateOptions(corpus, readThrough),
    ).map((point) => point.key);
    const chain = preparePlaybackChain(built.document.points, keys);
    const resolved = resolveTransportPlay({
      chain,
      asOfDatePoint: keys[0]!,
      readThroughDatePoint: keys.at(-1)!,
      range: noRange,
    });
    const engine = new PlaybackEngine(chain);
    engine.start(resolved, keys[0]!);
    // Attempting to seek past Read through clamps to the last known point.
    engine.jumpToDatePoint("2999-12");
    expect(engine.view().index).toBe(resolved.endIndex);
    expect(engine.currentStatus).toBe("ended");
    // Seeking before the start clamps to the first point in range.
    engine.jumpToDatePoint("1900-01");
    expect(engine.view().index).toBe(resolved.startIndex);
    expect(engine.currentStatus).toBe("paused");
  });
});
