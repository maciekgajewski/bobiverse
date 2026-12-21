// What's new release notes, newest first. Maciej may edit this file directly:
// add a new entry at the top for each release (before tagging it), keep the
// text short and spoiler-free, and never mention a chapter's events.
// The newest entry's version decides when What's new opens by itself for
// returning readers (see src/whats-new.ts).

/**
 * One piece of a highlight: plain text, or a button that opens another dialog
 * (only About, "What is this?", for now).
 */
export type ReleaseHighlightPart = string | { opens: "about"; label: string };

/** A highlight: plain text, or text with in-app links. */
export type ReleaseHighlight = string | readonly ReleaseHighlightPart[];

export interface ReleaseNote {
  /** Semver without the tag's "v", e.g. "0.9.0". */
  version: string;
  /** One friendly sentence shown under the version heading. */
  summary: string;
  /** Short bullet points. */
  highlights: readonly ReleaseHighlight[];
}

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    version: "0.9.2",
    summary:
      "Books 3 and 4 are now in the companion, with new ways to follow the Bobs across the map.",
    highlights: [
      "All 76 chapters of Book 3, All These Worlds, and all 67 chapters of Book 4, Heaven’s River, are included, 281 chapters across the four books. Book 4 is numbered by part, as in the book: 1.1 to 1.34, then 2.1 to 2.33.",
      "The 3D map grows from 421 to 502 nearby systems.",
      "Info cards gain a Chronicle: the known history of a character, place, vessel or technology in story order, each entry linked to its chapter, never past your Read through.",
      "A new Map layers button can show how the Bobs spread out between the stars. Travel lines can be hovered and clicked to open a Journey card, and a journey still under way is drawn dashed.",
      "On phones and tablets, an As of pill lets you look back at any chapter or story date you have already read.",
      "Places show how they relate to their parent (Orbits, Located on, Contained in), renamed things stay searchable by their earlier names, and many smaller display improvements and fixes.",
    ],
  },
  {
    version: "0.9.1",
    summary:
      "Book 2 is now in the companion, and the map is substantially fuller.",
    highlights: [
      "All 77 chapters of Book 2, For We Are Many, are included alongside Book 1, 138 chapters in all.",
      "The 3D map grows from 277 to 421 nearby systems, after six story stars were placed (GJ 54, GJ 877, Gamma Pavonis, Delta Pavonis, HIP 14101 shown as GJ 3193, HIP 84051 shown as GJ 12454) and their 20-light-year neighbourhoods were added from the GCNS and CNS5 catalogues.",
      "General data display improvements and fixes.",
    ],
  },
  {
    version: "0.9.0",
    summary:
      "The first public release of this spoiler-free companion to the Bobiverse books.",
    highlights: [
      "A true-scale 3D map of the stars near Sol, built from real astronomy catalogues.",
      "Set the chapter you have read up to, and everything follows it: nothing from later chapters is shown. Switch between chapter and date views to follow the story in reading order or in story time.",
      "Search for stars, planets, characters, vessels and events, and open an info card for each one.",
      [
        { opens: "about", label: "What is this?" },
        " explains how to use the companion and credits the data and artwork behind it.",
      ],
    ],
  },
];

export const NEWEST_RELEASE_NOTES_VERSION = RELEASE_NOTES[0]!.version;

/** A highlight's text without its links, e.g. for keys and checks. */
export function releaseHighlightText(highlight: ReleaseHighlight): string {
  return typeof highlight === "string"
    ? highlight
    : highlight
        .map((part) => (typeof part === "string" ? part : part.label))
        .join("");
}
