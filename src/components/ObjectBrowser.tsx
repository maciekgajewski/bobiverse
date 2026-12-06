import type { SelectionIdentity } from "../domain/selection";
import type { StellarSystem } from "../domain/types";
import type {
  BrowserGroupId,
  BrowserGroupState,
  BrowserMode,
  NarrativeBrowserGroup,
} from "../narrative/browser";
import {
  CollapseIcon,
  ObjectGroupIcon,
  ObjectItemBullet,
  SpeciesItemBullet,
} from "./ObjectBrowserIcons";
import { normalizeBrowserSearch } from "../narrative/browser";
import { astronomySearchValues } from "../narrative/map";
import { formatNarrativeDate } from "../narrative/model";
import {
  chapterLabel,
  type ChapterNumbering,
} from "../narrative/chapter-numbering";
import { useChapterNumbering } from "./ChapterNumberingContext";

function recencyLabel(
  group: NarrativeBrowserGroup,
  index: number,
  mode: BrowserMode,
  numbering: ChapterNumbering,
): string | null {
  const item = group.items[index]!;
  if (item.active) return "Active";
  if (!item.lastActivity) return null;
  return mode === "chapter"
    ? `Last active · ${chapterLabel(numbering, item.lastActivity.source_chapter)}`
    : item.lastActivity.effective_date
      ? `Last active · ${formatNarrativeDate(item.lastActivity.effective_date)}`
      : null;
}

export function ObjectBrowser({
  groups,
  mode,
  query,
  idPrefix,
  expanded,
  selection,
  astronomySystems = [],
  onQuery,
  onToggle,
  onSelect,
}: {
  groups: NarrativeBrowserGroup[];
  mode: BrowserMode;
  query: string;
  idPrefix: string;
  expanded: BrowserGroupState;
  selection: SelectionIdentity | null;
  astronomySystems?: readonly StellarSystem[];
  onQuery: (query: string) => void;
  onToggle: (group: BrowserGroupId) => void;
  onSelect: (selection: SelectionIdentity) => void;
}) {
  const numbering = useChapterNumbering();
  const resultCount = groups.reduce(
    (total, group) => total + group.items.length,
    0,
  );
  const searching = query.trim().length > 0;
  const normalizedQuery = normalizeBrowserSearch(query);
  const astronomyMatches = searching
    ? astronomySystems.filter((system) =>
        astronomySearchValues(system).some((value) =>
          normalizeBrowserSearch(value).includes(normalizedQuery),
        ),
      )
    : [];
  return (
    <div className="object-browser">
      <label className="browser-search">
        <span>Search visible objects</span>
        <input
          type="search"
          value={query}
          placeholder="Name or known alias"
          onChange={(event) => onQuery(event.currentTarget.value)}
        />
      </label>
      <p className="search-status" aria-live="polite">
        {searching
          ? `${resultCount} narrative ${resultCount === 1 ? "match" : "matches"}${
              astronomyMatches.length
                ? ` · ${astronomyMatches.length} nearby astronomy ${
                    astronomyMatches.length === 1 ? "match" : "matches"
                  }`
                : ""
            }`
          : "Showing reader-visible projected objects"}
      </p>
      {searching && groups.length === 0 && astronomyMatches.length === 0 && (
        <p className="empty-browser-result">
          No eligible narrative object matches this name.
        </p>
      )}
      <div className="browser-groups">
        {groups.map((group) => {
          const isExpanded = searching || expanded[group.id];
          const contentId = `${idPrefix}-browser-group-${group.id}`;
          return (
            <section className="browser-group" key={group.id}>
              <h3>
                <button
                  type="button"
                  aria-label={`${group.label}, ${group.eligibleCount} visible${
                    group.activeCount > 0 ? `, ${group.activeCount} active` : ""
                  }`}
                  aria-expanded={isExpanded}
                  aria-controls={contentId}
                  aria-disabled={searching}
                  onClick={() => {
                    if (!searching) onToggle(group.id);
                  }}
                >
                  <CollapseIcon expanded={isExpanded} />
                  <span className="group-label">
                    <ObjectGroupIcon type={group.id} />
                    <span>{group.label}</span>
                  </span>
                  <span className="group-count">
                    {group.eligibleCount} visible
                    {group.activeCount > 0
                      ? ` · ${group.activeCount} active`
                      : ""}
                  </span>
                </button>
              </h3>
              {isExpanded && (
                <ul id={contentId}>
                  {group.items.map((item, index) => {
                    const selected =
                      selection?.kind === "narrative" &&
                      selection.id === item.entity.id;
                    const recency = recencyLabel(group, index, mode, numbering);
                    return (
                      <li key={item.entity.id}>
                        <button
                          type="button"
                          className={selected ? "selected" : ""}
                          aria-pressed={selected}
                          onClick={() =>
                            onSelect({
                              kind: "narrative",
                              id: item.entity.id,
                            })
                          }
                        >
                          {group.id === "species" &&
                          item.speciesPresentation ? (
                            <SpeciesItemBullet {...item.speciesPresentation} />
                          ) : (
                            <ObjectItemBullet active={item.active} />
                          )}
                          <span className="object-item-copy">
                            <span>{item.name}</span>
                            {recency && (
                              <small className={item.active ? "active" : ""}>
                                {recency}
                              </small>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
        {searching && astronomyMatches.length > 0 && (
          <section className="browser-group nearby-astronomy-group">
            <h3>
              <span className="nearby-astronomy-heading">
                Nearby astronomy
                <span className="group-count">
                  {astronomyMatches.length} visible
                </span>
              </span>
            </h3>
            <ul>
              {astronomyMatches.map((system) => {
                const selected =
                  selection?.kind === "astronomy" && selection.id === system.id;
                return (
                  <li key={system.id}>
                    <button
                      type="button"
                      className={selected ? "selected" : ""}
                      aria-pressed={selected}
                      onClick={() =>
                        onSelect({ kind: "astronomy", id: system.id })
                      }
                    >
                      <ObjectItemBullet active={false} />
                      <span className="object-item-copy">
                        <span>{system.name}</span>
                        {system.alternates.length > 0 && (
                          <small>{system.alternates[0]}</small>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
