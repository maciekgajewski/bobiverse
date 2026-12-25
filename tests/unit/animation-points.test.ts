import { describe, expect, it } from "vitest";
import {
  DRIVE_SPEED_CONSTANTS_C,
  PLACEHOLDER_CRUISE_SPEED_C,
  formatAnimationPointCoverage,
  generateAnimationPoints,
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

const positions = new Map<string, PositionPc>([
  ["sol", { x: 0, y: 0, z: 0 }],
  ["alpha", { x: 3, y: 0, z: 0 }],
  ["beta", { x: 6, y: 1, z: 0 }],
  ["gamma", { x: 2, y: 4, z: 0 }],
  ["delta", { x: 4, y: 3, z: 1 }],
]);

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

  it("drops explicit timing and warns when later chapters reclassify the leg", () => {
    const corpus = corpusWithBobs();
    arrivalOf(corpus, "1.3", BOB_A).journey_timing = {
      departure_date: "2201-06",
      departure_precision: "month",
      source_chapter: "1.3",
      timing_method: "explicit",
    };
    const before = generateAnimationPoints(corpus, { positions });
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
    const after = generateAnimationPoints(corpus, { positions });
    const dropped = after.document.points.find(
      (point) => point.id === "departure:character:fixture-bob-a@1.3#0",
    );
    expect(dropped?.timing.source).toBe("derived-from-speed");
    expect(dropped?.story_date).not.toBe("2201-06");
    expect(after.coverage.departures.explicit).toBe(0);
    expect(
      after.warnings.some(
        (warning) =>
          warning.includes("character:fixture-bob-a@1.3#0") &&
          warning.includes("reclassify"),
      ),
    ).toBe(true);
  });
});
