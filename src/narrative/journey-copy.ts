import {
  NO_PARTS,
  chapterLabel,
  type ChapterNumbering,
} from "./chapter-numbering";
import type { Journey } from "./journeys";
import { formatNarrativeDate, type NarrativeEntity } from "./model";
import { travelRouteNote } from "./travel-route-copy";

/** "Bob", "Bob, Bill" or "Bob, Bill +2" (ADR-0038 tooltip). */
export function journeyTravellerSummary(names: readonly string[]): string {
  const shown = names.slice(0, 2).join(", ");
  return names.length > 2 ? `${shown} +${names.length - 2}` : shown;
}

export interface JourneyTooltip {
  travellers: string;
  route: string;
  when: string;
  note: string | null;
  badge: string | null;
}

/**
 * The map tooltip for a hovered travel line. Names come from the projected
 * world at the soft ceiling; the exploration badges show only on corridors.
 */
export function journeyTooltip(
  journey: Journey,
  entities: ReadonlyMap<string, NarrativeEntity>,
  systemName: (astronomySystemId: string) => string,
  layer: "route" | "exploration",
  numbering: ChapterNumbering = NO_PARTS,
): JourneyTooltip {
  const names = journey.travellers.map((id) => {
    const name = entities.get(id)?.name;
    return typeof name === "string" ? name : id;
  });
  const { leg } = journey;
  return {
    travellers: journeyTravellerSummary(names),
    route: `${systemName(leg.from_astronomy_system_id)} → ${systemName(leg.to_astronomy_system_id)}`,
    when: leg.in_transit
      ? `In transit · since ${chapterLabel(numbering, leg.arrival.source_chapter)}`
      : `${chapterLabel(numbering, leg.arrival.source_chapter)} · ${formatNarrativeDate(leg.arrival.effective_date)}`,
    note: leg.in_transit ? null : travelRouteNote(leg.arrival, entities),
    badge:
      layer !== "exploration"
        ? null
        : journey.notable
          ? "Notable journey"
          : journey.firstBobArrival
            ? "First Bob arrival"
            : null,
  };
}
