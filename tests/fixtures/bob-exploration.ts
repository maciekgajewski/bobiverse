import type { NarrativeCorpus } from "../../src/narrative/model";
import { createNarrativeFixtureCorpus } from "./narrative";

/*
 * PDM-33 "Bob travels" layer on a deliberately fictional corpus. Bob A and
 * Bob B (replicants of Robert Johansson) leave Sol together for Alpha; Bob A
 * explores Beta, returns to Alpha, reaches Gamma on an arc, then makes a
 * notable arced run to Beta; Bob B makes a notable straight run to Gamma.
 * Gus, who is not a Bob, reaches Gamma first.
 */
export type Record_ = Record<string, unknown>;
export const ORIGINAL = "character:robert-johansson";
export const BOB_A = "character:fixture-bob-a";
export const BOB_B = "character:fixture-bob-b";
export const GUS = "character:fixture-gus";

export const star = (id: string, name: string): Record_ => ({
  id: `location:${id}`,
  name,
  kind: "star_system",
  astronomy_object_id: id,
});

export const appearance = (
  character: string,
  extra: Record_ = {},
): Record_ => ({
  character_id: character,
  role: "lead",
  ...extra,
});

export function corpusWithBobs(): NarrativeCorpus {
  const corpus = createNarrativeFixtureCorpus();
  const first = corpus.chapters[0]!;
  (first.introducing as Record_[]).push(
    { id: ORIGINAL, name: "Fixture original" },
    { id: BOB_A, name: "Fixture Bob A", replicant_of: ORIGINAL },
    { id: BOB_B, name: "Fixture Bob B", replicant_of: ORIGINAL },
    { id: GUS, name: "Fixture Gus" },
    star("alpha", "Alpha"),
    star("beta", "Beta"),
    star("gamma", "Gamma"),
    star("delta", "Delta"),
  );
  first.appearances = [
    appearance(BOB_A),
    appearance(BOB_B, { role: "other" }),
    appearance(GUS, { role: "other" }),
  ];
  const chapter = (
    number: number,
    date: string,
    location: string,
    appearances: Record_[],
  ): Record_ => ({
    chapter: `1.${number}`,
    title: `Fixture exploration ${number}`,
    summary: "Fictional replicants move between invented fixture stars.",
    date,
    location_id: location,
    appearances,
  });
  corpus.chapters = [
    first,
    chapter(2, "2201", "location:alpha", [
      appearance(BOB_A),
      appearance(BOB_B, { role: "other" }),
    ]),
    chapter(3, "2202", "location:beta", [
      appearance(BOB_A),
      appearance(GUS, { role: "other", location_id: "location:gamma" }),
    ]),
    chapter(4, "2203", "location:alpha", [appearance(BOB_A)]),
    chapter(5, "2204", "location:gamma", [
      appearance(BOB_A, {
        route: {
          shape: "arc",
          bow: "slight",
          bow_away_from_location_id: "location:delta",
        },
      }),
    ]),
    chapter(6, "2205", "location:gamma", [
      appearance(BOB_B, { notable_journey: true }),
    ]),
    chapter(7, "2206", "location:beta", [
      appearance(BOB_A, {
        notable_journey: true,
        route: {
          shape: "arc",
          bow: "wide",
          bow_toward_location_id: "location:delta",
        },
      }),
    ]),
  ];
  corpus.knownAstronomyObjectIds = [
    ...corpus.knownAstronomyObjectIds,
    "alpha",
    "beta",
    "gamma",
    "delta",
  ];
  return corpus;
}
