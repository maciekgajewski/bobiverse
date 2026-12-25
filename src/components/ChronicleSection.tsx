import type { ReactNode } from "react";
import type { SelectionIdentity } from "../domain/selection";
import type {
  ChronicleEntry,
  ChronicleSegment,
  ChronicleView,
} from "../narrative/chronicle";
import { disambiguatedEntityLabel } from "../narrative/entity-label";
import type { NarrativeChapterSummary } from "../narrative/progress";
import type { NarrativeEntity } from "../narrative/model";
import type { DatePoint } from "../narrative/date-points";
import { DateLink } from "./DateLink";
import { ChapterLink } from "./ObjectInspector";
import { chapterLabel } from "../narrative/chapter-numbering";
import { useChapterNumbering } from "./ChapterNumberingContext";

/**
 * The Chronicle disclosure (docs/design/chronicle.md): oldest first; entries
 * dated after the viewed chapter or date follow a divider, dimmed (D2);
 * collapsed by default (D5). Chapter links use the card's chapter-link
 * handler, so they behave like every other chapter link in a card.
 */
export function ChronicleSection({
  chronicle,
  currentName,
  entities,
  expanded,
  onToggle,
  onSelect,
  onChapterSelect,
  readThroughChapter,
  chapters,
  prose,
  isJourneyAvailable = () => false,
  datePoints,
  onDatePointSelect,
}: {
  chronicle: ChronicleView;
  currentName: string;
  entities: ReadonlyMap<string, NarrativeEntity>;
  expanded: boolean;
  onToggle: () => void;
  onSelect: (selection: SelectionIdentity) => void;
  onChapterSelect: (chapter: string) => void;
  readThroughChapter: string | null;
  chapters: readonly NarrativeChapterSummary[];
  prose: (value: string) => ReactNode;
  /** ADR-0038: arrival and departure entries link to a visible journey. */
  isJourneyAvailable?: (id: string) => boolean;
  datePoints?: readonly DatePoint[];
  onDatePointSelect?: (point: DatePoint) => void;
}) {
  const numbering = useChapterNumbering();
  if (chronicle.earlier.length === 0 && chronicle.later.length === 0)
    return null;
  const segment = (part: ChronicleSegment, index: number) => {
    if ("text" in part) return <span key={index}>{part.text}</span>;
    const target = entities.get(part.entityId);
    return target ? (
      <button
        key={index}
        type="button"
        className="link-button"
        onClick={() => onSelect({ kind: "narrative", id: part.entityId })}
      >
        {disambiguatedEntityLabel(target, currentName)}
      </button>
    ) : (
      <span key={index}>{part.name}</span>
    );
  };
  const entry = (item: ChronicleEntry, index: number) => (
    <li key={`${item.kind}-${item.sourceChapter ?? "zero"}-${index}`}>
      <span className="chronicle-text">
        {item.segments.map(segment)}
        {item.detail && (
          <span className="chronicle-detail">: {prose(item.detail)}</span>
        )}
        {item.journeyId && isJourneyAvailable(item.journeyId) && (
          <>
            {" · "}
            <button
              type="button"
              className="link-button journey-link"
              aria-label={`Journey ${item.kind === "arrival" ? "arriving" : "leaving"} in ${item.sourceChapter ? chapterLabel(numbering, item.sourceChapter) : "Chapter"}`}
              onClick={() => onSelect({ kind: "travel", id: item.journeyId! })}
            >
              Journey
            </button>
          </>
        )}
      </span>
      <span className="relationship-context">
        {item.sourceChapter ? (
          <>
            <ChapterLink
              chapter={item.sourceChapter}
              readThroughChapter={readThroughChapter}
              onChapterSelect={onChapterSelect}
              chapters={chapters}
            />
            {" · "}
            <DateLink
              date={item.date ?? ""}
              datePoints={datePoints}
              onDatePointSelect={onDatePointSelect}
            />
            {item.datedByChapter && " (chapter date)"}
          </>
        ) : (
          "Before the books"
        )}
      </span>
    </li>
  );
  const id = "character-section-chronicle";
  return (
    <section className="inspector-section character-section chronicle-section">
      <h3>
        <button
          type="button"
          className="inspector-section-toggle"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={onToggle}
        >
          Chronicle
        </button>
      </h3>
      {expanded && (
        <div id={id}>
          {chronicle.earlier.length > 0 && (
            <ol className="chronicle">{chronicle.earlier.map(entry)}</ol>
          )}
          {chronicle.later.length > 0 && (
            <>
              <p className="chronicle-divider" role="separator">
                Later, as of Read through
              </p>
              <ol className="chronicle chronicle-later">
                {chronicle.later.map(entry)}
              </ol>
            </>
          )}
        </div>
      )}
    </section>
  );
}
