/**
 * ADR-0038 journey identity: a travel leg is keyed by its arrival stop, so a
 * journey's ID is `<character_id>@<source_chapter>#<appearance_index>`. A
 * stop at an unmapped transit location can only end an in-transit leg, so the
 * ID is unique for those too. Kept dependency-free so the Chronicle and the
 * inspector can build IDs without importing the journey index.
 */
export interface TravelLegIdParts {
  characterId: string;
  sourceChapter: string;
  appearanceIndex: number;
}

export function travelLegId(
  characterId: string,
  stop: { source_chapter: string; appearance_index: number },
): string {
  return `${characterId}@${stop.source_chapter}#${stop.appearance_index}`;
}

export function parseTravelLegId(id: string): TravelLegIdParts | null {
  const hash = id.lastIndexOf("#");
  const at = id.lastIndexOf("@", hash);
  if (at <= 0 || hash <= at + 1) return null;
  const index = id.slice(hash + 1);
  if (!/^(0|[1-9]\d*)$/.test(index)) return null;
  return {
    characterId: id.slice(0, at),
    sourceChapter: id.slice(at + 1, hash),
    appearanceIndex: Number(index),
  };
}
