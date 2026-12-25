import type { ReactNode } from "react";
import type { SelectionIdentity } from "../domain/selection";
import type { StellarSystem } from "../domain/types";
import { measurementDistancePc } from "../domain/measurement";
import { formatDistance } from "../domain/units";
import type { Journey } from "../narrative/journeys";
import { disambiguatedEntityLabel } from "../narrative/entity-label";
import {
  type CharacterTravelStop,
  type NarrativeEntity,
} from "../narrative/model";
import type { DatePoint } from "../narrative/date-points";
import { DateLink } from "./DateLink";
import type { NarrativeChapterSummary } from "../narrative/progress";
import { travelRouteNote } from "../narrative/travel-route-copy";
import { ChapterLink } from "./ObjectInspector";

/**
 * ADR-0038 Journey card: one derived travel leg. Every value comes from the
 * reader projection (both ceilings); names are those known at the soft
 * ceiling and a name the card cannot open stays plain text. There is no
 * description, and nothing here moves the camera.
 */
export function JourneyCard({
  journey,
  entities,
  systems,
  contextSystemIds,
  narrativeSystemIdsByAstronomyId,
  headingId,
  onSelect,
  onChapterSelect,
  readThroughChapter,
  chapters,
  datePoints,
  onDatePointSelect,
}: {
  journey: Journey;
  entities: ReadonlyMap<string, NarrativeEntity>;
  /** Every catalogue system, for names and the canonical distance. */
  systems: readonly StellarSystem[];
  /** Systems an astronomy card can open for. */
  contextSystemIds: ReadonlySet<string>;
  narrativeSystemIdsByAstronomyId: ReadonlyMap<string, string>;
  headingId: string;
  onSelect: (selection: SelectionIdentity) => void;
  onChapterSelect: (chapter: string) => void;
  readThroughChapter: string | null;
  chapters: readonly NarrativeChapterSummary[];
  datePoints?: readonly DatePoint[];
  onDatePointSelect?: (point: DatePoint) => void;
}) {
  const { leg } = journey;
  const systemById = new Map(systems.map((system) => [system.id, system]));
  const systemLabel = (astronomyId: string): string => {
    const narrativeId = narrativeSystemIdsByAstronomyId.get(astronomyId);
    const name = narrativeId ? entities.get(narrativeId)?.name : undefined;
    return typeof name === "string"
      ? name
      : (systemById.get(astronomyId)?.name ?? astronomyId);
  };
  const systemLink = (astronomyId: string): ReactNode => {
    const label = systemLabel(astronomyId);
    const narrativeId = narrativeSystemIdsByAstronomyId.get(astronomyId);
    const target: SelectionIdentity | null =
      narrativeId && entities.has(narrativeId)
        ? { kind: "narrative", id: narrativeId }
        : contextSystemIds.has(astronomyId)
          ? { kind: "astronomy", id: astronomyId }
          : null;
    return target ? (
      <button
        type="button"
        className="link-button"
        onClick={() => onSelect(target)}
      >
        {label}
      </button>
    ) : (
      <span>{label}</span>
    );
  };
  const entityLink = (id: string): ReactNode => {
    const target = entities.get(id);
    if (!target) return <span>{id}</span>;
    return (
      <button
        type="button"
        className="link-button"
        onClick={() => onSelect({ kind: "narrative", id })}
      >
        {disambiguatedEntityLabel(target, "")}
      </button>
    );
  };
  const chapterLink = (chapter: string) => (
    <ChapterLink
      chapter={chapter}
      readThroughChapter={readThroughChapter}
      onChapterSelect={onChapterSelect}
      chapters={chapters}
    />
  );
  const at = (stop: CharacterTravelStop) =>
    entities.has(stop.location_id) ? (
      <> at {entityLink(stop.location_id)}</>
    ) : null;
  const distance = measurementDistancePc(
    systemById.get(leg.from_astronomy_system_id),
    systemById.get(leg.to_astronomy_system_id),
  );
  const routeNote = travelRouteNote(leg.arrival, entities);
  const route = `${systemLabel(leg.from_astronomy_system_id)} → ${systemLabel(leg.to_astronomy_system_id)}`;
  const names = (ids: readonly string[]) =>
    ids.map((id, index) => (
      <span key={id}>
        {index > 0 && ", "}
        {entityLink(id)}
      </span>
    ));
  return (
    <section
      className="details journey-details"
      aria-live="polite"
      aria-labelledby={headingId}
      data-journey-id={journey.id}
    >
      <header className="inspector-header">
        <div className="inspector-header-text">
          <p className="eyebrow">Journey</p>
          <h2 id={headingId}>{route}</h2>
        </div>
      </header>
      {(journey.firstBobArrival || journey.notable) && (
        <p className="journey-badges">
          {journey.firstBobArrival && (
            <span className="journey-badge">
              First Bob arrival in {systemLabel(leg.to_astronomy_system_id)}
            </span>
          )}
          {journey.notable && (
            <span className="journey-badge">Notable journey</span>
          )}
        </p>
      )}
      <dl className="journey-facts">
        <dt>{journey.travellers.length > 1 ? "Travellers" : "Traveller"}</dt>
        <dd className="journey-travellers">{names(journey.travellers)}</dd>
        <dt>Route</dt>
        <dd>
          {systemLink(leg.from_astronomy_system_id)}
          {" → "}
          {systemLink(leg.to_astronomy_system_id)}
          {distance !== null && (
            <span className="relationship-context">
              {`Straight-line distance ${formatDistance(distance)}`}
            </span>
          )}
          {routeNote && <span className="travel-route-note">{routeNote}</span>}
        </dd>
        <dt>When</dt>
        <dd className="journey-when">
          {!journey.departure && leg.arrival.origin_location_id && (
            // A launch origin: no earlier stop, so no chapter or date.
            <span className="journey-stop journey-origin">
              Set out from{" "}
              {entities.has(leg.arrival.origin_location_id) ? (
                entityLink(leg.arrival.origin_location_id)
              ) : (
                <span>{systemLabel(leg.from_astronomy_system_id)}</span>
              )}
            </span>
          )}
          {journey.departure && (
            <span className="journey-stop">
              Last seen{at(journey.departure)} ·{" "}
              {chapterLink(journey.departure.source_chapter)} ·{" "}
              <DateLink
                date={journey.departure.effective_date}
                datePoints={datePoints}
                onDatePointSelect={onDatePointSelect}
              />
            </span>
          )}
          <span className="journey-stop">
            {leg.in_transit ? (
              <>
                In transit since {chapterLink(leg.arrival.source_chapter)} ·{" "}
                <DateLink
                  date={leg.arrival.effective_date}
                  datePoints={datePoints}
                  onDatePointSelect={onDatePointSelect}
                />
              </>
            ) : (
              <>
                Arrived{at(leg.arrival)} ·{" "}
                {chapterLink(leg.arrival.source_chapter)} ·{" "}
                <DateLink
                  date={leg.arrival.effective_date}
                  datePoints={datePoints}
                  onDatePointSelect={onDatePointSelect}
                />
              </>
            )}
          </span>
        </dd>
      </dl>
      {journey.others.length > 0 && (
        <section className="inspector-section journey-others">
          <h3>Other journeys on this route</h3>
          <ul className="travel-history">
            {journey.others.map((group) => (
              <li key={group.id}>
                <span>
                  {names(group.characterIds)}
                  {group.leg.from_astronomy_system_id !==
                    leg.from_astronomy_system_id && (
                    <span className="travel-route-note">
                      {`${systemLabel(group.leg.from_astronomy_system_id)} → ${systemLabel(group.leg.to_astronomy_system_id)}`}
                    </span>
                  )}
                </span>
                <span className="relationship-context">
                  {chapterLink(group.leg.arrival.source_chapter)}
                  {" · "}
                  <DateLink
                    date={group.leg.arrival.effective_date}
                    datePoints={datePoints}
                    onDatePointSelect={onDatePointSelect}
                  />
                  {" · "}
                  <button
                    type="button"
                    className="link-button journey-link"
                    onClick={() => onSelect({ kind: "travel", id: group.id })}
                  >
                    Journey
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
