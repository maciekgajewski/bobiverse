import type { CharacterTravelStop, NarrativeEntity } from "./model";

/**
 * ADR-0037 Travel history copy for a non-direct arrival or a stop in transit,
 * so the map's schematic path is also described without WebGL. Everything it
 * names was resolved under both ceilings.
 */
export function travelRouteNote(
  stop: CharacterTravelStop,
  entities: ReadonlyMap<string, NarrativeEntity>,
): string | null {
  const name = (id: string | null) => {
    const entity = id ? entities.get(id) : undefined;
    return typeof entity?.name === "string" ? entity.name : null;
  };
  if (stop.transit) {
    const destination = name(stop.transit.destination_location_id);
    const heading = destination ? `In transit to ${destination}` : "In transit";
    if (!stop.transit.course_change) return heading;
    const abandoned = name(stop.transit.course_change.abandoned_location_id);
    return abandoned
      ? `${heading}; changed course from ${abandoned}`
      : `${heading}; changed course`;
  }
  const route = stop.route;
  if (!route) return null;
  if (route.kind === "arc") return "Approximate curved path";
  if (route.kind === "via") {
    const names = route.via_location_ids.map(name);
    return names.every((value) => value)
      ? `Approximate path via ${names.join(", ")}`
      : "Approximate path";
  }
  const abandoned = name(route.abandoned_location_id);
  return abandoned
    ? `Changed course mid-flight; first headed for ${abandoned}`
    : "Changed course mid-flight";
}
