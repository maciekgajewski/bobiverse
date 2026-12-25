export type SelectionIdentity =
  | { kind: "narrative"; id: string }
  | { kind: "astronomy"; id: string }
  | { kind: "component"; systemId: string; id: string }
  | { kind: "chapter"; id: string }
  /**
   * ADR-0038: a derived journey (one travel leg), keyed by its arrival stop:
   * `<character_id>@<source_chapter>#<appearance_index>` (`travelLegId`).
   * Not an entity: never searchable, never persisted, no map focus.
   */
  | { kind: "travel"; id: string }
  /**
   * ADR-0044: a date point, keyed by its point key ("YYYY-MM", or "YYYY" for
   * a year-only point). Derived, not an entity: never persisted.
   */
  | { kind: "date"; id: string };
