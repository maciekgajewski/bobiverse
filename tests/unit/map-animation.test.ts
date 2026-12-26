import { describe, expect, it } from "vitest";
import type { AnimationPoint } from "../../src/narrative/animation-points";
import { preparePlaybackChain } from "../../src/narrative/playback-engine";
import { buildAnimationChain } from "../../src/narrative/animation-points";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { nearbySystems } from "../../src/domain/data";
import {
  buildMapAnimationModel,
  LANE_MIN_SEGMENTS,
  createMapAnimationFrame,
  laneDrawVertexCount,
  reachedProgress,
  sampleMapAnimation,
  type Point3,
} from "../../src/playback/map-animation";
import type { PlaybackTravelLeg } from "../../src/narrative/animation-points";
import type { CharacterTravelLeg } from "../../src/narrative/model";
import { polylineLength } from "../../src/domain/travel-path";

function point(
  id: string,
  kind: AnimationPoint["kind"],
  extra: Partial<AnimationPoint> = {},
): AnimationPoint {
  return {
    id,
    kind,
    date_point: "2200-01",
    story_date: "2200-01",
    timing: { precision: "month", source: "authored", chapter: "1.1" },
    entities: [],
    locations: [],
    known_from: "1.1",
    ...extra,
  };
}

const positions = new Map<string, Point3>([
  ["a", [0, 0, 0]],
  ["b", [10, 0, 0]],
  ["c", [10, 10, 0]],
]);
const positionOf = (id: string) => positions.get(id);

function leg(from: string, to: string): CharacterTravelLeg {
  return {
    from_astronomy_system_id: from,
    to_astronomy_system_id: to,
    arrival: {
      source_chapter: "1.1",
      appearance_index: 0,
    },
  } as unknown as CharacterTravelLeg;
}

describe("map animation model (ADR-0045 task 7)", () => {
  const points = [
    point("departure:j1", "departure", { journey: "j1", pair: "arrival:j1" }),
    point("battle:e1", "battle", { locations: ["loc-c"] }),
    point("lane_opening:l", "lane_opening", { corridor: "l", journey: "j1" }),
    point("arrival:j1", "arrival", { journey: "j1", pair: "departure:j1" }),
    point("destruction:e2", "destruction", { locations: ["loc-a"] }),
    point("star_destruction:e3", "star_destruction", {
      locations: ["loc-b"],
    }),
    point("arrival:j2", "arrival", { journey: "j2" }),
  ];
  const chain = preparePlaybackChain(points, ["2200-01"]);
  const legs: PlaybackTravelLeg[] = [
    { journey: "j1", characterId: "c1", leg: leg("a", "b") },
    { journey: "j2", characterId: "c2", leg: leg("b", "c") },
  ];
  const locations = new Map([
    ["loc-a", "a"],
    ["loc-b", "b"],
    ["loc-c", "c"],
  ]);
  const model = buildMapAnimationModel(chain, legs, locations, positionOf);

  it("builds ships for every leg, lanes and effects", () => {
    expect(model.ships.map((ship) => ship.journey)).toEqual(["j1", "j2"]);
    expect(model.ships[0]!.departureIndex).toBe(0);
    expect(model.ships[1]!.departureIndex).toBeNull();
    expect(model.lanes).toHaveLength(1);
    expect(model.lanes[0]!.openingIndex).toBe(2);
    expect(model.effects.map((effect) => effect.kind)).toEqual([
      "battle",
      "arrival",
      "destruction",
      "star_destruction",
      "arrival",
    ]);
    expect(model.effects[0]!.position).toEqual([10, 10, 0]);
  });

  it("glides a ship along the chain across intermediate points", () => {
    const frame = createMapAnimationFrame(model);
    sampleMapAnimation(model, 0, frame);
    expect(frame.ships[0]!.visible).toBe(true);
    expect(frame.ships[0]!.progress).toBe(0);
    expect(frame.ships[0]!.x).toBeCloseTo(0);
    sampleMapAnimation(model, 1.5, frame);
    expect(frame.ships[0]!.progress).toBeCloseTo(0.5);
    expect(frame.ships[0]!.x).toBeCloseTo(5);
    expect(frame.ships[0]!.tx).toBeCloseTo(1);
    sampleMapAnimation(model, 3, frame);
    expect(frame.ships[0]!.progress).toBe(1);
    expect(frame.ships[0]!.x).toBeCloseTo(10);
    sampleMapAnimation(model, 6, frame);
    expect(frame.ships[0]!.visible).toBe(true);
    expect(frame.ships[0]!.x).toBeCloseTo(10);
  });

  it("hides a ship before its departure and shows a fallback arrival at its destination", () => {
    const frame = createMapAnimationFrame(model);
    sampleMapAnimation(model, -0.5, frame);
    // k is never negative in the engine; before departure is k < 0 here only
    // as a guard. Use the fallback ship instead.
    sampleMapAnimation(model, 5.5, frame);
    expect(frame.ships[1]!.visible).toBe(false);
    sampleMapAnimation(model, 6, frame);
    expect(frame.ships[1]!.visible).toBe(true);
    expect(frame.ships[1]!.x).toBeCloseTo(10);
    expect(frame.ships[1]!.y).toBeCloseTo(10);
  });

  it("draws a lane in during the transition that reaches its opening", () => {
    const frame = createMapAnimationFrame(model);
    sampleMapAnimation(model, 1, frame);
    expect(frame.lanes[0]!.drawn).toBe(0);
    sampleMapAnimation(model, 1.25, frame);
    expect(frame.lanes[0]!.drawn).toBeCloseTo(0.25);
    sampleMapAnimation(model, 2, frame);
    expect(frame.lanes[0]!.drawn).toBe(1);
    expect(reachedProgress(0, 0)).toBe(1);
  });

  it("subdivides straight lanes so drawn=0.5 shows about half the length", () => {
    const lane = model.lanes[0]!;
    expect(lane.points.length).toBeGreaterThanOrEqual(LANE_MIN_SEGMENTS + 1);
    const total = polylineLength(lane.points);
    const halfCount = laneDrawVertexCount(lane.points.length, 0.5);
    const drawnLength = polylineLength(lane.points.slice(0, halfCount));
    expect(drawnLength / total).toBeCloseTo(0.5, 2);
    expect(laneDrawVertexCount(lane.points.length, 0)).toBe(0);
    expect(laneDrawVertexCount(lane.points.length, 1)).toBe(lane.points.length);
  });

  it("plays bursts during the transition that reaches their point", () => {
    const frame = createMapAnimationFrame(model);
    sampleMapAnimation(model, 0.5, frame);
    const battle = frame.effects.find((effect) => effect.kind === "battle")!;
    expect(battle.visible).toBe(true);
    expect(battle.progress).toBeCloseTo(0.5);
    sampleMapAnimation(model, 5, frame);
    const finale = frame.effects.find(
      (effect) => effect.kind === "star_destruction",
    )!;
    expect(finale.progress).toBe(1);
    const destruction = frame.effects.find(
      (effect) => effect.kind === "destruction",
    )!;
    expect(destruction.progress).toBe(1);
  });

  it("reuses the frame arrays between samples", () => {
    const frame = createMapAnimationFrame(model);
    const ships = frame.ships;
    sampleMapAnimation(model, 1, frame);
    expect(sampleMapAnimation(model, 2, frame).ships).toBe(ships);
  });

  it("covers every character's legs and the tagged events at Read through 4.67", () => {
    const built = buildAnimationChain(narrativeCorpus!, "4.67", {
      positions: new Map(
        (nearbySystems?.systems ?? []).map((system) => [
          system.id,
          {
            x: system.position_pc.xg,
            y: system.position_pc.yg,
            z: system.position_pc.zg,
          },
        ]),
      ),
    });
    const sources = built.geometry;
    const render = new Map<string, Point3>(
      (nearbySystems?.systems ?? []).map((system) => [
        system.id,
        [
          system.render_position.x,
          system.render_position.y,
          system.render_position.z,
        ],
      ]),
    );
    const real = buildMapAnimationModel(
      preparePlaybackChain(built.document.points, []),
      sources.legs,
      sources.astronomyByLocation,
      (id) => render.get(id),
    );
    const arrivals = built.document.points.filter(
      (item) => item.kind === "arrival" && item.journey !== undefined,
    ).length;
    expect(real.ships.length).toBe(arrivals);
    expect(real.ships.length).toBe(sources.legs.length);
    const lanes = built.document.points.filter(
      (item) => item.kind === "lane_opening",
    ).length;
    expect(real.lanes.length).toBe(lanes);
    expect(lanes).toBe(33);
    const tagged = built.document.points.filter((item) =>
      ["battle", "destruction", "star_destruction"].includes(item.kind),
    ).length;
    expect(
      real.effects.filter((effect) => effect.kind !== "arrival").length,
    ).toBe(tagged);
    expect(
      real.effects.some((effect) => effect.kind === "star_destruction"),
    ).toBe(true);
  });
});
