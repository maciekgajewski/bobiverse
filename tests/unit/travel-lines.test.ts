import { describe, expect, it } from "vitest";
import {
  COARSE_POINTER_TRAVEL_PICK_RADIUS_PX,
  FINE_POINTER_TRAVEL_PICK_RADIUS_PX,
  distanceToPolylinePx,
  nearestTravelPick,
  tieredMapPick,
  travelLinePickRadiusPx,
  type ScreenPickCandidate,
  type ScreenTravelCandidate,
} from "../../src/domain/star-picking";
import {
  EXPLORATION_MUTED_EMPHASIS,
  createTravelPulseClock,
  explorationCorridorAge,
  travelBeamOpacity,
  travelRouteOpacity,
  TRAVEL_ROUTE_PULSE_SPEED,
} from "../../src/domain/travel-route-visual";
import {
  isAppHistoryState,
  projectAppHistory,
  stackFromState,
} from "../../src/app-history";
import { parseTravelLegId, travelLegId } from "../../src/narrative/journey-id";
import {
  journeyContextLegs,
  journeyIndex,
  travelHistoriesFor,
} from "../../src/narrative/journeys";
import {
  journeyTooltip,
  journeyTravellerSummary,
} from "../../src/narrative/journey-copy";
import {
  characterTravelLegs,
  generateNarrativeWorld,
  prepareNarrativeCorpus,
} from "../../src/narrative/model";
import { BOB_A, BOB_B, GUS, corpusWithBobs } from "../fixtures/bob-exploration";

const star = (
  systemId: string,
  x: number,
  y: number,
  pickRadiusPx = 0,
  depth = 1,
): ScreenPickCandidate => ({
  systemId,
  componentId: systemId,
  x,
  y,
  pickRadiusPx,
  depth,
});

const line = (
  id: string,
  points: ScreenTravelCandidate["points"],
  layer: ScreenTravelCandidate["layer"] = "route",
  order = 0,
): ScreenTravelCandidate => ({ id, layer, points, order });

const horizontal = line("route-a", [
  { x: 0, y: 100 },
  { x: 200, y: 100 },
]);

function pick(
  overrides: Partial<Parameters<typeof tieredMapPick>[0]> = {},
): ReturnType<typeof tieredMapPick> {
  return tieredMapPick({
    stars: [],
    narrativeSystemIds: new Set(["known"]),
    travel: [horizontal],
    point: { x: 100, y: 104 },
    starRadiusPx: 10,
    travelRadiusPx: FINE_POINTER_TRAVEL_PICK_RADIUS_PX,
    captionSystemId: null,
    ...overrides,
  });
}

describe("ADR-0038 journey IDs", () => {
  it("round-trips <character_id>@<source_chapter>#<appearance_index>", () => {
    const id = travelLegId("character:bob", {
      source_chapter: "2.4",
      appearance_index: 3,
    });
    expect(id).toBe("character:bob@2.4#3");
    expect(parseTravelLegId(id)).toEqual({
      characterId: "character:bob",
      sourceChapter: "2.4",
      appearanceIndex: 3,
    });
  });

  it("rejects malformed IDs", () => {
    for (const bad of [
      "",
      "character:bob",
      "@2.4#3",
      "character:bob@#3",
      "character:bob@2.4#",
      "character:bob@2.4#03",
      "character:bob@2.4#-1",
      "character:bob@2.4#x",
    ])
      expect(parseTravelLegId(bad)).toBeNull();
  });

  it("survives the history.state round trip as a card entry", () => {
    const journey = { kind: "travel", id: "character:bob@1.2#0" } as const;
    const states = projectAppHistory({ entries: [journey], index: 0 }, null, 1);
    expect(states.every((state) => isAppHistoryState(state))).toBe(true);
    expect(stackFromState(states[1]!)).toEqual({
      entries: [journey],
      index: 0,
    });
    expect(
      isAppHistoryState({ ...states[1]!, entries: [{ kind: "travel" }] }),
    ).toBe(false);
  });
});

describe("ADR-0038 picking tiers", () => {
  it("uses 6 px for a mouse and 14 px for touch", () => {
    expect(FINE_POINTER_TRAVEL_PICK_RADIUS_PX).toBe(6);
    expect(COARSE_POINTER_TRAVEL_PICK_RADIUS_PX).toBe(14);
    expect(travelLinePickRadiusPx(false)).toBe(6);
    expect(travelLinePickRadiusPx(true)).toBe(14);
  });

  it("measures distance to the nearest segment and skips behind-camera gaps", () => {
    const path = [{ x: 0, y: 0 }, { x: 10, y: 0 }, null, { x: 10, y: 50 }];
    expect(distanceToPolylinePx({ x: 5, y: 3 }, path)).toBe(3);
    // The gap means no segment runs from (10,0) to (10,50).
    expect(distanceToPolylinePx({ x: 10, y: 25 }, path)).toBeCloseTo(25);
    expect(distanceToPolylinePx({ x: -4, y: 3 }, path)).toBe(5);
    expect(distanceToPolylinePx({ x: 0, y: 0 }, [null, null])).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("hits a line at exactly the radius and misses just beyond it", () => {
    expect(pick({ point: { x: 100, y: 106 } })).toEqual({
      kind: "travel",
      travel: horizontal,
    });
    expect(pick({ point: { x: 100, y: 106.01 } })).toEqual({ kind: "none" });
    expect(pick({ point: { x: 100, y: 113 }, travelRadiusPx: 14 }).kind).toBe(
      "travel",
    );
    expect(pick({ point: { x: 100, y: 115 }, travelRadiusPx: 14 }).kind).toBe(
      "none",
    );
  });

  it("story-known stars beat travel lines", () => {
    const known = star("known", 100, 112);
    expect(pick({ stars: [known] })).toEqual({ kind: "star", star: known });
  });

  it("travel lines beat background stars, which still beat captions", () => {
    const background = star("background", 100, 108);
    expect(pick({ stars: [background] })).toEqual({
      kind: "travel",
      travel: horizontal,
    });
    expect(pick({ stars: [background], travel: [] })).toEqual({
      kind: "star",
      star: background,
    });
    expect(pick({ travel: [], captionSystemId: "known" })).toEqual({
      kind: "caption",
      systemId: "known",
    });
  });

  it("never picks a line under a caption", () => {
    expect(pick({ captionSystemId: "known" })).toEqual({
      kind: "caption",
      systemId: "known",
    });
    const background = star("background", 100, 108);
    expect(pick({ captionSystemId: "known", stars: [background] })).toEqual({
      kind: "star",
      star: background,
    });
  });

  it("keeps today's nearest-centre result when a narrative star is in range (WISE 0855 vs Sol)", () => {
    // A nearer background star still beats a farther narrative star.
    const sol = star("known", 100, 112);
    const wise = star("background", 100, 105);
    expect(pick({ stars: [sol, wise] })).toEqual({ kind: "star", star: wise });
    expect(
      pick({ stars: [sol, wise], travel: [], point: { x: 100, y: 111 } }),
    ).toEqual({ kind: "star", star: sol });
  });

  it("breaks ties toward the selected route, then the newer arrival", () => {
    const point = { x: 50, y: 2 };
    const flat = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const oldExploration = line("old", flat, "exploration", 1);
    const newExploration = line("new", flat, "exploration", 5);
    const route = line("route", flat, "route", 0);
    expect(
      nearestTravelPick([oldExploration, newExploration], point, 6)?.id,
    ).toBe("new");
    expect(
      nearestTravelPick([newExploration, oldExploration], point, 6)?.id,
    ).toBe("new");
    expect(
      nearestTravelPick([newExploration, route, oldExploration], point, 6)?.id,
    ).toBe("route");
    const nearer = line(
      "nearer",
      [
        { x: 0, y: 1 },
        { x: 100, y: 1 },
      ],
      "exploration",
    );
    expect(nearestTravelPick([route, nearer], point, 6)?.id).toBe("nearer");
  });
});

describe("ADR-0038 shared beam", () => {
  it("fades corridors by first-arrival order like a route's legs", () => {
    expect(explorationCorridorAge(0, 1)).toBe(1);
    expect(explorationCorridorAge(0, 5)).toBe(0);
    expect(explorationCorridorAge(2, 5)).toBe(0.5);
    expect(explorationCorridorAge(4, 5)).toBe(1);
  });

  it("mutes under a visible route to 45% and highlights at full strength", () => {
    expect(EXPLORATION_MUTED_EMPHASIS).toBe(0.45);
    expect(travelBeamOpacity(1, 1, false)).toBeCloseTo(travelRouteOpacity(1));
    expect(travelBeamOpacity(0.5, 0.45, false)).toBeCloseTo(
      travelRouteOpacity(0.5) * 0.45,
    );
    expect(travelBeamOpacity(0, 0.45, true)).toBe(1);
  });

  it("drives every pulse from one clock, in phase, frozen under reduced motion", () => {
    const clock = createTravelPulseClock();
    const a = { dashOffset: 99 };
    const b = { dashOffset: -7 };
    const unregisterA = clock.register(a);
    clock.advance(1, false);
    const late = { dashOffset: 42 };
    clock.register(late);
    expect(late.dashOffset).toBeCloseTo(-TRAVEL_ROUTE_PULSE_SPEED);
    clock.register(b);
    expect(clock.size).toBe(3);
    clock.advance(0.5, false);
    expect(a.dashOffset).toBeCloseTo(-1.5 * TRAVEL_ROUTE_PULSE_SPEED);
    expect(b.dashOffset).toBe(a.dashOffset);
    expect(late.dashOffset).toBe(a.dashOffset);
    clock.advance(10, true);
    expect(a.dashOffset).toBeCloseTo(-1.5 * TRAVEL_ROUTE_PULSE_SPEED);
    unregisterA();
    expect(clock.size).toBe(2);
    clock.advance(1, false);
    expect(a.dashOffset).toBeCloseTo(-1.5 * TRAVEL_ROUTE_PULSE_SPEED);
    expect(b.dashOffset).toBeCloseTo(-2.5 * TRAVEL_ROUTE_PULSE_SPEED);
    expect(clock.offset).toBe(b.dashOffset);
  });
});

function journeysAt(readThrough: string, softCeiling?: string) {
  const prepared = prepareNarrativeCorpus(corpusWithBobs());
  const world = generateNarrativeWorld(prepared, readThrough, softCeiling);
  const histories = travelHistoriesFor(prepared, world);
  return { world, histories, prepared, index: journeyIndex(world, histories) };
}

describe("ADR-0038 journey resolution", () => {
  it("caches histories per world and the index per histories", () => {
    const { prepared, world, histories, index } = journeysAt("1.7");
    expect(travelHistoriesFor(prepared, world)).toBe(histories);
    expect(journeyIndex(world, histories)).toBe(index);
  });

  it("resolves co-travellers with the opened traveller first", () => {
    const { index } = journeysAt("1.7");
    const a = index.resolve(`${BOB_A}@1.2#0`)!;
    expect(a.characterId).toBe(BOB_A);
    expect(a.travellers).toEqual([BOB_A, BOB_B]);
    expect(a.leg.from_astronomy_system_id).toBe("sol");
    expect(a.leg.to_astronomy_system_id).toBe("alpha");
    expect(a.departure?.source_chapter).toBe("1.1");
    expect(a.firstBobArrival).toBe(true);
    expect(a.notable).toBe(false);
    expect(a.others).toEqual([]);
    expect(index.resolve(`${BOB_B}@1.2#1`)!.travellers).toEqual([BOB_B, BOB_A]);
  });

  it("lists other traversals of the same corridor, oldest first", () => {
    const { index } = journeysAt("1.7");
    const out = index.resolve(`${BOB_A}@1.3#0`)!;
    expect(out.firstBobArrival).toBe(true);
    expect(out.others.map((group) => group.id)).toEqual([`${BOB_A}@1.4#0`]);
    const back = index.resolve(`${BOB_A}@1.4#0`)!;
    expect(back.leg.from_astronomy_system_id).toBe("beta");
    expect(back.firstBobArrival).toBe(false);
    expect(back.departure?.source_chapter).toBe("1.3");
    expect(back.others).toEqual([
      expect.objectContaining({
        id: `${BOB_A}@1.3#0`,
        characterIds: [BOB_A],
      }),
    ]);
    // A curved run is its own corridor, distinct from the straight one.
    expect(index.resolve(`${BOB_B}@1.6#0`)!.others).toEqual([]);
  });

  it("flags notable journeys and never flags a non-Bob", () => {
    const { index } = journeysAt("1.7");
    expect(index.resolve(`${BOB_B}@1.6#0`)!.notable).toBe(true);
    expect(index.resolve(`${BOB_A}@1.7#0`)!.notable).toBe(true);
    const gus = index.resolve(`${GUS}@1.3#1`)!;
    expect(gus.leg.to_astronomy_system_id).toBe("gamma");
    expect(gus.firstBobArrival).toBe(false);
    expect(gus.notable).toBe(false);
  });

  it("hides journeys past Read through", () => {
    const { index } = journeysAt("1.2");
    expect(index.has(`${BOB_A}@1.2#0`)).toBe(true);
    expect(index.has(`${BOB_A}@1.3#0`)).toBe(false);
    expect(index.resolve(`${BOB_A}@1.3#0`)).toBeNull();
    expect(index.resolve("not a journey")).toBeNull();
  });

  it("hides journeys and other traversals past Viewed at", () => {
    const { index } = journeysAt("1.7", "2202");
    expect(index.has(`${BOB_A}@1.3#0`)).toBe(true);
    expect(index.has(`${BOB_A}@1.4#0`)).toBe(false);
    expect(index.resolve(`${BOB_A}@1.3#0`)!.others).toEqual([]);
  });

  it("draws an older traversal in place of the newer one it collapses to", () => {
    const { histories, index } = journeysAt("1.7");
    const stops = histories.get(BOB_A)!;
    const older = index.resolve(`${BOB_A}@1.3#0`)!;
    const collapsed = characterTravelLegs(stops);
    expect(collapsed.some((leg) => leg.arrival === older.leg.arrival)).toBe(
      false,
    );
    const context = journeyContextLegs(stops, older);
    expect(context).toHaveLength(collapsed.length);
    expect(context).toContain(older.leg);
    expect(context.some((leg) => leg.arrival.source_chapter === "1.4")).toBe(
      false,
    );
    const newer = index.resolve(`${BOB_A}@1.4#0`)!;
    expect(journeyContextLegs(stops, newer)).toEqual(collapsed);
  });
});

describe("ADR-0038 journey copy", () => {
  it("summarises travellers", () => {
    expect(journeyTravellerSummary(["Bob"])).toBe("Bob");
    expect(journeyTravellerSummary(["Bob", "Bill"])).toBe("Bob, Bill");
    expect(journeyTravellerSummary(["Bob", "Bill", "Riker", "Homer"])).toBe(
      "Bob, Bill +2",
    );
  });

  it("badges exploration lines only", () => {
    const { world, index } = journeysAt("1.7");
    const entities = new Map(
      world.entities.map((entity) => [entity.id, entity]),
    );
    const name = (id: string) => id.toUpperCase();
    const first = index.resolve(`${BOB_A}@1.2#0`)!;
    const onMap = journeyTooltip(first, entities, name, "exploration");
    expect(onMap).toEqual(
      expect.objectContaining({
        travellers: "Fixture Bob A, Fixture Bob B",
        route: "SOL → ALPHA",
        badge: "First Bob arrival",
      }),
    );
    expect(onMap.when).toMatch(/^Chapter 1\.2 · /);
    expect(journeyTooltip(first, entities, name, "route").badge).toBe(null);
    const notable = index.resolve(`${BOB_B}@1.6#0`)!;
    expect(journeyTooltip(notable, entities, name, "exploration").badge).toBe(
      "Notable journey",
    );
    const back = index.resolve(`${BOB_A}@1.4#0`)!;
    expect(journeyTooltip(back, entities, name, "exploration").badge).toBe(
      null,
    );
  });

  it("resolves an in-transit exploration departure and says In transit", () => {
    const corpus = corpusWithBobs();
    corpus.chapters.push({
      chapter: "1.8",
      title: "Fixture departure",
      summary: "A fictional replicant sets out for an invented star.",
      date: "2207",
      location_id: "location:fixture-journey",
      introducing: [
        {
          id: "location:fixture-journey",
          name: "Fixture journey",
          kind: "transit",
          map_status: "unmapped",
          origin_location_id: "location:gamma",
          destination_location_id: "location:delta",
        },
      ],
      appearances: [{ character_id: BOB_B, role: "lead" }],
    });
    const prepared = prepareNarrativeCorpus(corpus);
    const world = generateNarrativeWorld(prepared, "1.8");
    const index = journeyIndex(world, travelHistoriesFor(prepared, world));
    const journey = index.resolve(`${BOB_B}@1.8#0`)!;
    expect(journey.leg.in_transit).toBe(true);
    expect(journey.leg.to_astronomy_system_id).toBe("delta");
    expect(journey.firstBobArrival).toBe(false);
    const entities = new Map(
      world.entities.map((entity) => [entity.id, entity]),
    );
    const copy = journeyTooltip(journey, entities, (id) => id, "exploration");
    expect(copy.when).toBe("In transit · since Chapter 1.8");
    expect(copy.badge).toBeNull();
    expect(copy.route).toBe("gamma → delta");
  });
});
