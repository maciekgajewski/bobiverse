import { describe, expect, it } from "vitest";
import {
  DRIVE_SPEED_CONSTANTS_C,
  PLACEHOLDER_CRUISE_SPEED_C,
  formatAnimationPointCoverage,
  AnimationChainStore,
  buildAnimationChain,
  isCoarsePointerDevice,
  IDLE_BUILD_TIMEOUT_MS,
  scheduleAnimationChainBuild,
  serializeAnimationPoints,
  type PositionPc,
} from "../../src/narrative/animation-points";
import {
  compareNarrativeChapters,
  prepareNarrativeCorpus,
  meaningfulNarrativeDateOptions,
} from "../../src/narrative/model";
import { deriveDatePoints } from "../../src/narrative/date-points";
import {
  BOB_A,
  corpusWithBobs,
  type Record_,
} from "../fixtures/bob-exploration";
import { narrativeCorpus } from "../../src/narrative/runtime";

const positions = new Map<string, PositionPc>([
  ["sol", { x: 0, y: 0, z: 0 }],
  ["alpha", { x: 3, y: 0, z: 0 }],
  ["beta", { x: 6, y: 1, z: 0 }],
  ["gamma", { x: 2, y: 4, z: 0 }],
  ["delta", { x: 4, y: 3, z: 1 }],
]);

function lastChapter(corpus: { chapters: { chapter?: unknown }[] }): string {
  return corpus.chapters
    .map((chapter) => String(chapter.chapter))
    .sort(compareNarrativeChapters)
    .at(-1)!;
}

function generateAnimationPoints(
  corpus: ReturnType<typeof corpusWithBobs>,
  options: { positions: ReadonlyMap<string, PositionPc> },
) {
  return buildAnimationChain(corpus, lastChapter(corpus), options);
}

const arrivalOf = (
  corpus: ReturnType<typeof corpusWithBobs>,
  chapter: string,
  character: string,
): Record_ => {
  const source = corpus.chapters.find((item) => item.chapter === chapter)!;
  return (source.appearances as Record_[]).find(
    (entry) => entry.character_id === character,
  )!;
};

import { expectPrefixStable } from "./animation-points-prefix";

describe("animation-point generator", () => {
  it("is deterministic and byte-identical across runs", () => {
    const first = serializeAnimationPoints(
      generateAnimationPoints(corpusWithBobs(), { positions }).document,
    );
    const second = serializeAnimationPoints(
      generateAnimationPoints(corpusWithBobs(), { positions }).document,
    );
    expect(second).toBe(first);
    expect(first.endsWith("\n")).toBe(true);
    expect(first).not.toMatch(/generated_at|timestamp/);
  });

  it("orders the chain and keeps every departure before its own arrival", () => {
    const { document } = generateAnimationPoints(corpusWithBobs(), {
      positions,
    });
    const index = new Map(document.points.map((point, at) => [point.id, at]));
    for (const point of document.points) {
      if (point.kind !== "departure") continue;
      expect(index.get(point.pair!)!).toBeGreaterThan(index.get(point.id)!);
      const arrival = document.points[index.get(point.pair!)!]!;
      expect(arrival.pair).toBe(point.id);
      expect(arrival.journey).toBe(point.journey);
    }
    const departures = document.points.filter(
      (point) => point.kind === "departure",
    );
    const arrivals = document.points.filter(
      (point) => point.kind === "arrival",
    );
    expect(departures).toHaveLength(arrivals.length);
  });

  it("uses the placeholder speed table", () => {
    expect(PLACEHOLDER_CRUISE_SPEED_C).toBe(0.75);
    expect(DRIVE_SPEED_CONSTANTS_C.default).toBe(0.75);
  });

  it("records derived-from-speed when positions are known", () => {
    const result = generateAnimationPoints(corpusWithBobs(), { positions });
    expect(result.coverage.departures["derived-from-speed"]).toBe(
      result.coverage.legs,
    );
    expect(result.coverage.departures.explicit).toBe(0);
    const departure = result.document.points.find(
      (point) => point.kind === "departure",
    )!;
    expect(departure.timing.source).toBe("derived-from-speed");
    expect(departure.timing.precision).toBe("month");
  });

  it("uses an explicit departure date", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06",
      departure_precision: "month",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const result = generateAnimationPoints(corpus, { positions });
    const departure = result.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    )!;
    expect(departure.timing.source).toBe("explicit");
    expect(departure.story_date).toBe("2201-06");
    expect(result.coverage.departures.explicit).toBe(1);
  });

  it("derives an explicit departure from a stated duration", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      duration: { value: 6, unit: "months" },
      duration_precision: "exact",
      duration_frame: "calendar",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const result = generateAnimationPoints(corpus, { positions });
    const departure = result.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    )!;
    expect(departure.timing.source).toBe("explicit");
    expect(departure.story_date).toBe("2201-07");
  });

  it("uses the previous sighting when no distance is available", () => {
    const result = generateAnimationPoints(corpusWithBobs(), {
      positions: new Map(),
    });
    expect(
      result.coverage.departures["derived-from-bracketing-dates"],
    ).toBeGreaterThan(0);
    const departure = result.document.points.find(
      (point) => point.timing.source === "derived-from-bracketing-dates",
    )!;
    expect(departure.kind).toBe("departure");
  });

  it("places a launch-origin departure directly before its arrival when no speed distance exists", () => {
    const corpus = corpusWithBobs();
    const third = corpus.chapters[2]!;
    (third.introducing as Record_[] | undefined) ??= [];
    (third.introducing as Record_[]).push({
      id: "character:fixture-bob-c",
      name: "Fixture Bob C",
      replicant_of: "character:robert-johansson",
    });
    (third.appearances as Record_[]).push({
      character_id: "character:fixture-bob-c",
      role: "other",
      location_id: "location:beta",
      origin_location_id: "location:alpha",
    });
    const index = (third.appearances as Record_[]).findIndex(
      (appearance) => appearance.character_id === "character:fixture-bob-c",
    );
    const result = generateAnimationPoints(corpus, { positions: new Map() });
    const id = "character:fixture-bob-c@1.3#" + String(index);
    const departure = result.document.points.find(
      (point) => point.id === "departure:" + id,
    );
    const arrival = result.document.points.find(
      (point) => point.id === "arrival:" + id,
    );
    expect(departure?.timing.source).toBe("fallback");
    expect(arrival?.pair).toBe(departure?.id);
    const at = result.document.points.indexOf(departure!);
    expect(result.document.points[at + 1]?.id).toBe(arrival?.id);
  });

  it("links every point to an existing date point", () => {
    const corpus = corpusWithBobs();
    const prepared = prepareNarrativeCorpus(corpus, { skipSemantics: true });
    const last = corpus.chapters
      .map((chapter) => String(chapter.chapter))
      .sort(compareNarrativeChapters)
      .at(-1)!;
    const keys = new Set(
      deriveDatePoints(meaningfulNarrativeDateOptions(prepared, last)).map(
        (point) => point.key,
      ),
    );
    const { document } = generateAnimationPoints(corpus, { positions });
    for (const point of document.points)
      expect(keys.has(point.date_point)).toBe(true);
  });

  it("records ceiling fields for departures and lane openings", () => {
    const { document } = generateAnimationPoints(corpusWithBobs(), {
      positions,
    });
    for (const point of document.points) {
      expect(point.known_from).toMatch(/^\d+\.\d+$/);
      if (point.kind === "departure" || point.kind === "lane_opening") {
        expect(point.arrival_known_from).toMatch(/^\d+\.\d+$/);
        expect(
          compareNarrativeChapters(point.known_from, point.arrival_known_from!),
        ).toBeLessThanOrEqual(0);
      }
    }
  });

  it("turns tagged events with a star system into points and skips untagged events", () => {
    const corpus = corpusWithBobs();
    (corpus.chapters[0]!.introducing as Record_[]).push(
      {
        id: "event:fixture-clash",
        name: "Fixture clash",
        date: "2202",
        location_id: "location:alpha",
        participant_ids: [BOB_A],
        animation_kind: "battle",
      },
      {
        id: "event:fixture-quiet",
        name: "Fixture quiet beat",
        date: "2202",
        location_id: "location:alpha",
      },
    );
    const { document, coverage } = generateAnimationPoints(corpus, {
      positions,
    });
    const battle = document.points.find(
      (point) => point.id === "battle:event:fixture-clash",
    );
    expect(battle?.kind).toBe("battle");
    expect(battle?.locations).toEqual(["location:alpha"]);
    expect(battle?.entities).toEqual(["event:fixture-clash", BOB_A]);
    expect(
      document.points.some((point) => point.id.includes("fixture-quiet")),
    ).toBe(false);
    expect(coverage.events.battle).toBe(1);
  });

  it("prints coverage counts", () => {
    const { coverage } = generateAnimationPoints(corpusWithBobs(), {
      positions,
    });
    const text = formatAnimationPointCoverage(coverage);
    expect(text).toContain("explicit 0");
    expect(text).toContain("derived-from-speed");
    expect(text).toContain("lane openings");
  });

  it("keeps the chain at an earlier Read through when a later chapter reclassifies the leg", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06",
      departure_precision: "month",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const before = buildAnimationChain(corpus, "1.3", { positions });
    const kept = before.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    );
    expect(kept?.timing.source).toBe("explicit");

    // A later chapter reveals an earlier-dated stop at delta, so the leg
    // arriving at beta in 1.3 now starts at delta instead of alpha.
    corpus.chapters.push({
      chapter: "1.8",
      title: "Fixture later reveal",
      summary: "A fictional later chapter reveals an earlier stop.",
      date: "2201-06",
      location_id: "location:delta",
      appearances: [{ character_id: BOB_A, role: "lead" }],
    });
    const earlier = buildAnimationChain(corpus, "1.3", { positions });
    const keptEarlier = earlier.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    );
    expect(keptEarlier?.timing.source).toBe("explicit");
    expect(keptEarlier?.story_date).toBe("2201-06");
    expect(earlier.document).toEqual(before.document);
  });

  it("orders the fixture chain exactly, including the tie-break", () => {
    const { document } = buildAnimationChain(corpusWithBobs(), "1.7", {
      positions,
    });
    expect(document.points.map((point) => point.id)).toEqual([
      "departure:character:fixture-gus@1.3#1",
      "departure:character:fixture-bob-a@1.7#0",
      "departure:character:fixture-bob-a@1.5#0",
      "departure:character:fixture-bob-b@1.6#0",
      "departure:character:fixture-bob-a@1.2#0",
      "departure:character:fixture-bob-b@1.2#1",
      "departure:character:fixture-bob-a@1.3#0",
      "departure:character:fixture-bob-a@1.4#0",
      "lane_opening:location:alpha--location:solar-system",
      "arrival:character:fixture-bob-a@1.2#0",
      "arrival:character:fixture-bob-b@1.2#1",
      "lane_opening:location:alpha--location:beta",
      "lane_opening:location:gamma--location:solar-system",
      "arrival:character:fixture-bob-a@1.3#0",
      "arrival:character:fixture-gus@1.3#1",
      "arrival:character:fixture-bob-a@1.4#0",
      "lane_opening:location:alpha--location:gamma",
      "arrival:character:fixture-bob-a@1.5#0",
      "arrival:character:fixture-bob-b@1.6#0",
      "lane_opening:location:beta--location:gamma",
      "arrival:character:fixture-bob-a@1.7#0",
    ]);
    const tied = document.points.filter(
      (point) => point.story_date === "2187-12" && point.kind === "departure",
    );
    expect(tied.map((point) => point.id)).toEqual([
      "departure:character:fixture-bob-a@1.2#0",
      "departure:character:fixture-bob-b@1.2#1",
    ]);
  });

  it(
    "is prefix-stable on a fixed sample of real chapters",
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
      for (const chapter of sample) expect(chapters).toContain(chapter);
      expect(sample.size).toBeGreaterThanOrEqual(8);
      for (const chapter of [...sample].sort(compareNarrativeChapters))
        expectPrefixStable(corpus, chapter);
    },
  );

  it("uses an explicit arrival date for the arrival and its lane opening", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      arrival_date: "2201-11",
      arrival_precision: "month",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const { document } = buildAnimationChain(corpus, "1.7", { positions });
    const arrival = document.points.find(
      (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
    )!;
    expect(arrival.story_date).toBe("2201-11");
    expect(arrival.timing.source).toBe("explicit");
    const lane = document.points.find(
      (point) =>
        point.kind === "lane_opening" &&
        point.journey === "character:fixture-bob-a@1.3#0",
    );
    expect(lane).toBeDefined();
    expect(lane!.story_date).toBe("2201-11");
    expect(lane!.date_point).toBe(arrival.date_point);
    expect(lane!.timing.source).toBe("explicit");
  });

  it("sets arrival to departure plus duration when only those are given", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06",
      departure_precision: "month",
      duration: { value: 2, unit: "months" },
      duration_precision: "exact",
      duration_frame: "calendar",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const { document } = buildAnimationChain(corpus, "1.7", { positions });
    const arrival = document.points.find(
      (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
    )!;
    const departure = document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    )!;
    expect(departure.story_date).toBe("2201-06");
    expect(arrival.story_date).toBe("2201-08");
    expect(arrival.timing.source).toBe("explicit");
  });

  it("links a date with no containing date point instead of throwing", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      arrival_date: "2190-01",
      arrival_precision: "month",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    expect(() =>
      buildAnimationChain(corpus, "1.7", { positions }),
    ).not.toThrow();
    const { document } = buildAnimationChain(corpus, "1.7", { positions });
    const arrival = document.points.find(
      (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
    )!;
    expect(arrival.story_date).toBe("2190-01");
    expect(arrival.date_point).toBeTruthy();
  });

  it("memoizes on Read through and stays lazy until demanded", () => {
    const store = new AnimationChainStore(corpusWithBobs(), { positions });
    expect(store.status("1.7")).toBe("preparing");
    expect(store.buildCount).toBe(0);
    const first = store.demand("1.7");
    expect(store.status("1.7")).toBe("ready");
    expect(store.buildCount).toBe(1);
    const again = store.demand("1.7");
    expect(again).toBe(first);
    expect(store.buildCount).toBe(1);
    store.demand("1.3");
    expect(store.buildCount).toBe(2);
    store.demand("1.7");
    expect(store.buildCount).toBe(2);
  });

  it("schedules the build on idle and falls back to a timer", () => {
    const calls: string[] = [];
    let idle: (() => void) | undefined;
    let idleOptions: { timeout?: number } | undefined;
    const cancel = scheduleAnimationChainBuild(
      () => calls.push("idle"),
      {
        requestIdleCallback: (callback, options) => {
          idle = callback;
          idleOptions = options;
          return 1;
        },
        cancelIdleCallback: () => undefined,
      },
      { coarsePointer: false },
    );
    expect(idleOptions).toEqual({ timeout: IDLE_BUILD_TIMEOUT_MS });
    expect(calls).toEqual([]);
    idle?.();
    expect(calls).toEqual(["idle"]);
    cancel();

    let timer: (() => void) | undefined;
    scheduleAnimationChainBuild(
      () => calls.push("timer"),
      {
        setTimeout: (callback) => {
          timer = callback;
          return 2;
        },
        clearTimeout: () => undefined,
      },
      { coarsePointer: false },
    );
    expect(calls).toEqual(["idle"]);
    timer?.();
    expect(calls).toEqual(["idle", "timer"]);
  });

  it("keeps the idle build on fine-pointer desktop devices", () => {
    const fine = isCoarsePointerDevice({
      matchMedia: (query) => ({ matches: query !== "(pointer: coarse)" }),
    });
    expect(fine).toBe(false);
    const calls: string[] = [];
    let idle: (() => void) | undefined;
    scheduleAnimationChainBuild(
      () => calls.push("built"),
      {
        requestIdleCallback: (callback) => {
          idle = callback;
          return 1;
        },
      },
      { coarsePointer: fine },
    );
    idle?.();
    expect(calls).toEqual(["built"]);
  });

  it("skips the idle build on coarse-pointer or phone devices until first demand", () => {
    const coarse = isCoarsePointerDevice({
      matchMedia: (query) => ({ matches: query === "(pointer: coarse)" }),
    });
    expect(coarse).toBe(true);
    let scheduled = 0;
    const calls: string[] = [];
    const cancel = scheduleAnimationChainBuild(
      () => calls.push("built"),
      {
        requestIdleCallback: (callback) => {
          scheduled += 1;
          callback();
          return 1;
        },
        setTimeout: (callback) => {
          scheduled += 1;
          callback();
          return 2;
        },
      },
      { coarsePointer: coarse },
    );
    cancel();
    expect(scheduled).toBe(0);
    expect(calls).toEqual([]);

    const store = new AnimationChainStore(corpusWithBobs(), { positions });
    expect(store.status("1.7")).toBe("preparing");
    store.demand("1.7");
    expect(store.status("1.7")).toBe("ready");
    expect(store.buildCount).toBe(1);
  });

  it("drops explicit timing at a later Read through that re-originates the leg", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06",
      departure_precision: "month",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    corpus.chapters.push({
      chapter: "1.8",
      title: "Fixture later reveal",
      summary: "A fictional later chapter reveals an earlier stop.",
      date: "2201-06",
      location_id: "location:delta",
      appearances: [{ character_id: BOB_A, role: "lead" }],
    });
    const before = buildAnimationChain(corpus, "1.7", { positions });
    const kept = before.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    );
    expect(kept?.timing.source).toBe("explicit");
    expect(kept?.story_date).toBe("2201-06");

    const after = buildAnimationChain(corpus, "1.8", { positions });
    const dropped = after.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    );
    expect(dropped?.timing.source).toBe("derived-from-speed");
    expect(dropped?.story_date).not.toBe("2201-06");
    expect(dropped?.locations[0]).toBe("location:delta");
    expect(
      after.warnings.some(
        (warning) =>
          warning.includes("character:fixture-bob-a@1.3#0") &&
          warning.includes("inconsistent"),
      ),
    ).toBe(true);
  });

  const reclassify = (corpus: ReturnType<typeof corpusWithBobs>) => {
    corpus.chapters.push({
      chapter: "1.8",
      title: "Fixture later reveal",
      summary: "A fictional later chapter reveals an earlier stop.",
      date: "2201-06",
      location_id: "location:delta",
      appearances: [{ character_id: BOB_A, role: "lead" }],
    });
  };
  const departureOf = (
    result: ReturnType<typeof buildAnimationChain>,
  ): AnimationPointLike =>
    result.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    )!;
  type AnimationPointLike = ReturnType<
    typeof buildAnimationChain
  >["document"]["points"][number];

  it("drops duration-only explicit timing at Read through 1.8 that re-originates the leg", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      duration: { value: 6, unit: "months" },
      duration_precision: "exact",
      duration_frame: "calendar",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    reclassify(corpus);
    const before = buildAnimationChain(corpus, "1.7", { positions });
    expect(departureOf(before).timing.source).toBe("explicit");
    expect(departureOf(before).story_date).toBe("2201-07");

    const after = buildAnimationChain(corpus, "1.8", { positions });
    expect(departureOf(after).timing.source).not.toBe("explicit");
    expect(departureOf(after).locations[0]).toBe("location:delta");
    expect(
      after.warnings.some(
        (warning) =>
          warning.includes("character:fixture-bob-a@1.3#0") &&
          warning.includes("inconsistent"),
      ),
    ).toBe(true);
  });

  it.each([
    [
      "arrival date",
      {
        arrival_date: "2201-11",
        arrival_precision: "month",
      },
    ],
    ["speed", { cruise_speed_c: 0.5 }],
  ])(
    "keeps %s-only explicit timing at Read through 1.8 that re-originates the leg",
    (_name, fields) => {
      const corpus = corpusWithBobs();
      arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
        ...fields,
        source_chapter: "1.3",
        timing_method: "explicit",
        origin_id: "location:alpha",
      };
      reclassify(corpus);
      const plain = corpusWithBobs();
      reclassify(plain);
      const after = buildAnimationChain(corpus, "1.8", { positions });
      const derived = buildAnimationChain(plain, "1.8", { positions });
      expect(
        after.warnings.some((warning) => warning.includes("inconsistent")),
      ).toBe(false);
      if ("arrival_date" in fields) {
        const arrival = after.document.points.find(
          (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
        )!;
        expect(arrival.story_date).toBe("2201-11");
        expect(arrival.timing.source).toBe("explicit");
      } else {
        // A stated leg speed still sets the derived departure.
        expect(departureOf(after).story_date).not.toBe(
          departureOf(derived).story_date,
        );
      }
    },
  );

  it("treats a ship-frame duration as metadata and never flattens an explicit day departure", () => {
    const corpus = corpusWithBobs();
    // The fixture arrival in 1.3 is dated 2202, so a day departure inside
    // 2202 sorts after the year-precision arrival.
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2202-06-10",
      departure_precision: "day",
      duration: { value: 2, unit: "days" },
      duration_precision: "exact",
      duration_frame: "ship",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const result = buildAnimationChain(corpus, "1.7", { positions });
    const arrival = result.document.points.find(
      (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
    )!;
    const departure = departureOf(result);
    expect(arrival.story_date).toBe("2202");
    expect(arrival.timing.source).toBe("authored");
    expect(departure.story_date).not.toBe("2202-06-10");
    expect(departure.timing.source).not.toBe("explicit");
    expect(
      result.warnings.some(
        (warning) =>
          warning.includes("character:fixture-bob-a@1.3#0") &&
          warning.includes("explicit day departure"),
      ),
    ).toBe(true);
    expect(result.document.points.indexOf(departure)).toBeLessThan(
      result.document.points.indexOf(arrival),
    );
  });

  it("keeps an explicit day departure with a ship-frame duration when it precedes the arrival", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06-10",
      departure_precision: "day",
      duration: { value: 2, unit: "days" },
      duration_precision: "exact",
      duration_frame: "ship",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const result = buildAnimationChain(corpus, "1.7", { positions });
    const arrival = result.document.points.find(
      (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
    )!;
    expect(departureOf(result).story_date).toBe("2201-06-10");
    expect(departureOf(result).timing.source).toBe("explicit");
    expect(arrival.story_date).toBe("2202");
    expect(arrival.timing.source).toBe("authored");
  });

  it("keeps day precision for a day departure plus a duration in days", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06-10",
      departure_precision: "day",
      duration: { value: 5, unit: "days" },
      duration_precision: "exact",
      duration_frame: "calendar",
      source_chapter: "1.3",
      timing_method: "explicit",
      origin_id: "location:alpha",
    };
    const { document } = buildAnimationChain(corpus, "1.7", { positions });
    const departure = document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    )!;
    const arrival = document.points.find(
      (point) => point.id === "arrival:character:fixture-bob-a@1.3#0",
    )!;
    expect(departure.story_date).toBe("2201-06-10");
    expect(departure.timing.precision).toBe("day");
    expect(arrival.story_date).toBe("2201-06-15");
    expect(arrival.timing.precision).toBe("day");
    expect(document.points.indexOf(departure)).toBeLessThan(
      document.points.indexOf(arrival),
    );
  });
});
