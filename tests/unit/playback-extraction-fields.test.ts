import { describe, expect, it } from "vitest";
import {
  countPlaybackExtractionFields,
  playbackAnimationKinds,
  validateNarrativeCorpus,
  type NarrativeCorpus,
} from "../../src/narrative/model";
import {
  BOB_A,
  corpusWithBobs,
  type Record_,
} from "../fixtures/bob-exploration";

// ADR-0045 task 1: optional event `animation_kind` and optional
// `journey_timing` on the arrival appearance of a travel leg.

const arrival = (corpus: NarrativeCorpus): Record_ =>
  (corpus.chapters[2]!.appearances as Record_[]).find(
    (entry) => entry.character_id === BOB_A,
  )!;

function withTiming(timing: Record_): NarrativeCorpus {
  const corpus = corpusWithBobs();
  arrival(corpus).journey_timing = timing;
  return corpus;
}

const valid: Record_ = {
  departure_date: "2201-06",
  departure_precision: "month",
  duration: { value: 8, unit: "months" },
  duration_precision: "approximate",
  duration_frame: "calendar",
  source_chapter: "1.3",
  note: "Trip length stated approximately.",
  cruise_speed_c: 0.5,
  drive_generation: "fixture-generation",
  timing_method: "explicit",
};

function withEvent(kind: unknown, update?: unknown): NarrativeCorpus {
  const corpus = corpusWithBobs();
  const first = corpus.chapters[0]!;
  (first.introducing as Record_[]).push({
    id: "event:fixture-clash",
    name: "Fixture clash",
    location_id: "location:alpha",
    animation_kind: kind,
  });
  if (update !== undefined)
    ((corpus.chapters[3]!.updates as Record_[] | undefined) ??= []).push({
      entity_id: "event:fixture-clash",
      animation_kind: update,
    });
  return corpus;
}

describe("journey_timing validation", () => {
  it("accepts explicit timing on an arrival appearance", () => {
    expect(() => validateNarrativeCorpus(withTiming(valid))).not.toThrow();
  });

  it("accepts a speed-only record stated in an earlier chapter", () => {
    expect(() =>
      validateNarrativeCorpus(
        withTiming({
          cruise_speed_c: 0.75,
          source_chapter: "1.2",
          timing_method: "explicit",
        }),
      ),
    ).not.toThrow();
  });

  it.each([
    ["derived method", { ...valid, timing_method: "derived-from-speed" }],
    ["unknown field", { ...valid, extra: 1 }],
    ["missing source", { cruise_speed_c: 0.5, timing_method: "explicit" }],
    ["no timing fact", { source_chapter: "1.3", timing_method: "explicit" }],
    ["bad date", { ...valid, departure_date: "2201-13" }],
    ["speed at light speed", { ...valid, cruise_speed_c: 1 }],
    ["zero duration", { ...valid, duration: { value: 0, unit: "months" } }],
    ["bad unit", { ...valid, duration: { value: 2, unit: "weeks" } }],
    ["bad generation slug", { ...valid, drive_generation: "Gen One" }],
    ["long note", { ...valid, note: "x".repeat(201) }],
  ])("rejects schema violation: %s", (_name, timing) => {
    expect(() => validateNarrativeCorpus(withTiming(timing))).toThrow();
  });

  it.each([
    [
      "unknown source chapter",
      { ...valid, source_chapter: "1.99" },
      /source_chapter 1\.99 is not a chapter/,
    ],
    [
      "quoted note",
      { ...valid, note: "The note says \u201cfaster\u201d." },
      /paraphrase without quotation marks/,
    ],
    [
      "precision mismatch",
      { ...valid, departure_precision: "day" },
      /does not match departure_date/,
    ],
    [
      "missing precision",
      { ...valid, departure_precision: undefined },
      /departure_date needs departure_precision/,
    ],
    [
      "departure after arrival",
      { ...valid, departure_date: "2203", departure_precision: "year" },
      /is after the arrival/,
    ],
    [
      "departure after explicit arrival",
      {
        ...valid,
        departure_date: "2204",
        departure_precision: "year",
        arrival_date: "2203-02",
        arrival_precision: "month",
      },
      /is after the arrival 2203-02/,
    ],
    [
      "duration without frame",
      { ...valid, duration_frame: undefined },
      /duration needs duration_frame/,
    ],
    [
      "frame without duration",
      {
        cruise_speed_c: 0.5,
        duration_frame: "ship",
        source_chapter: "1.3",
        timing_method: "explicit",
      },
      /duration_frame needs duration/,
    ],
  ])("rejects semantic violation: %s", (_name, timing, message) => {
    const clean = Object.fromEntries(
      Object.entries(timing).filter(([, value]) => value !== undefined),
    );
    expect(() => validateNarrativeCorpus(withTiming(clean))).toThrow(message);
  });

  it("allows overlapping unequal-precision dates", () => {
    expect(() =>
      validateNarrativeCorpus(
        withTiming({
          ...valid,
          departure_date: "2202",
          departure_precision: "year",
        }),
      ),
    ).not.toThrow();
  });
});

describe("animation_kind validation", () => {
  it("lists the ADR-0045 kinds", () => {
    expect([...playbackAnimationKinds]).toEqual([
      "battle",
      "destruction",
      "arrival",
      "star_destruction",
    ]);
  });

  it.each([...playbackAnimationKinds])("accepts %s", (kind) => {
    expect(() => validateNarrativeCorpus(withEvent(kind))).not.toThrow();
  });

  it("accepts a later update and clearing with null", () => {
    expect(() =>
      validateNarrativeCorpus(withEvent("battle", "destruction")),
    ).not.toThrow();
    expect(() =>
      validateNarrativeCorpus(withEvent("battle", null)),
    ).not.toThrow();
  });

  it("rejects departure, which is derived and never tagged", () => {
    expect(() => validateNarrativeCorpus(withEvent("departure"))).toThrow();
    expect(() =>
      validateNarrativeCorpus(withEvent("battle", "departure")),
    ).toThrow();
  });

  it("rejects an unknown kind", () => {
    expect(() => validateNarrativeCorpus(withEvent("conversation"))).toThrow();
    expect(() =>
      validateNarrativeCorpus(withEvent("battle", "lane_opening")),
    ).toThrow();
  });
});

describe("review fixes for playback extraction fields", () => {
  it("rejects timing whose source chapter is after the arrival chapter", () => {
    expect(() =>
      validateNarrativeCorpus(withTiming({ ...valid, source_chapter: "1.5" })),
    ).toThrow(/source_chapter 1\.5 is after the arrival chapter 1\.3/);
  });

  it("rejects journey_timing on an appearance that is not a leg arrival", () => {
    const corpus = corpusWithBobs();
    const first = (corpus.chapters[0]!.appearances as Record_[]).find(
      (entry) => entry.character_id === BOB_A,
    )!;
    first.journey_timing = {
      cruise_speed_c: 0.5,
      source_chapter: "1.1",
      timing_method: "explicit",
    };
    expect(() => validateNarrativeCorpus(corpus)).toThrow(
      /only allowed on the arrival appearance of a travel leg/,
    );
  });

  it("compares ordering suffixes when departure and arrival share a day", () => {
    expect(() =>
      validateNarrativeCorpus(
        withTiming({
          departure_date: "2202-04-03.2",
          departure_precision: "day",
          arrival_date: "2202-04-03.1",
          arrival_precision: "day",
          source_chapter: "1.3",
          timing_method: "explicit",
        }),
      ),
    ).toThrow(/is after the arrival 2202-04-03\.1/);
    expect(() =>
      validateNarrativeCorpus(
        withTiming({
          departure_date: "2202-04-03.1",
          departure_precision: "day",
          arrival_date: "2202-04-03.2",
          arrival_precision: "day",
          source_chapter: "1.3",
          timing_method: "explicit",
        }),
      ),
    ).not.toThrow();
  });

  it("checks a calendar duration against the stated dates", () => {
    const dates = {
      departure_date: "2201-01",
      departure_precision: "month",
      arrival_date: "2201-02",
      arrival_precision: "month",
      duration_precision: "exact",
      duration_frame: "calendar",
      source_chapter: "1.3",
      timing_method: "explicit",
    };
    expect(() =>
      validateNarrativeCorpus(
        withTiming({ ...dates, duration: { value: 30, unit: "years" } }),
      ),
    ).toThrow(/does not match the time from 2201-01 to 2201-02/);
    expect(() =>
      validateNarrativeCorpus(
        withTiming({ ...dates, duration: { value: 1, unit: "months" } }),
      ),
    ).not.toThrow();
    expect(() =>
      validateNarrativeCorpus(
        withTiming({
          ...dates,
          duration: { value: 30, unit: "years" },
          duration_frame: "ship",
        }),
      ),
    ).not.toThrow();
  });

  it("accepts apostrophes but rejects single-quote quotation in notes", () => {
    expect(() =>
      validateNarrativeCorpus(
        withTiming({ ...valid, note: "The ship's trip, stated roughly." }),
      ),
    ).not.toThrow();
    expect(() =>
      validateNarrativeCorpus(
        withTiming({ ...valid, note: "Called 'fast' in the source." }),
      ),
    ).toThrow(/paraphrase without quotation marks/);
  });

  it("counts tagged events, explicit timings and stated speeds", () => {
    const corpus = withTiming(valid);
    const first = corpus.chapters[0]!;
    (first.introducing as Record_[]).push(
      {
        id: "event:fixture-clash",
        name: "Fixture clash",
        location_id: "location:alpha",
        animation_kind: "battle",
      },
      {
        id: "event:fixture-loss",
        name: "Fixture loss",
        location_id: "location:beta",
        animation_kind: "destruction",
      },
    );
    ((corpus.chapters[3]!.updates as Record_[] | undefined) ??= []).push({
      entity_id: "event:fixture-loss",
      animation_kind: "star_destruction",
    });
    expect(countPlaybackExtractionFields(corpus)).toEqual({
      taggedEvents: {
        battle: 1,
        destruction: 0,
        arrival: 0,
        star_destruction: 1,
      },
      explicitTimings: 1,
      statedSpeeds: 1,
    });
    const zero = countPlaybackExtractionFields(corpusWithBobs());
    expect(zero.explicitTimings).toBe(0);
  });
});
