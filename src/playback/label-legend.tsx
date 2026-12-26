import type { CSSProperties } from "react";
import type { NarrativeSystemStatus } from "../narrative/map";
import type { ResolvedSpeciesPresentation } from "../narrative/species-presentation";

const markerPaths = {
  colony: "/assets/system-markers/colony.svg",
  inhabited_homeworld: "/assets/system-markers/homeworld.svg",
  abandoned_homeworld: "/assets/system-markers/abandoned.svg",
  prominent_installation: "/assets/system-markers/installation.svg",
  possible_target: "/assets/system-markers/colony-target.svg",
} as const;

const roleLabels: Record<
  NarrativeSystemStatus["pairs"][number]["role"],
  string
> = {
  inhabited_homeworld: "homeworld",
  prominent_installation: "prominent installation",
  colony: "colony",
  abandoned_homeworld: "abandoned homeworld",
};

const roleOrder = [
  "inhabited_homeworld",
  "prominent_installation",
  "colony",
  "abandoned_homeworld",
] as const;

export interface LegendKind {
  readonly key: string;
  readonly name: string;
  readonly speciesId?: string;
  readonly role?: NarrativeSystemStatus["pairs"][number]["role"];
  readonly standalone?: "installation" | "target";
}

function mask(path: string, colour?: string): CSSProperties {
  return {
    backgroundColor: colour,
    maskImage: `url("${path}")`,
    WebkitMaskImage: `url("${path}")`,
  };
}

/** Icon kinds present on the labels built for the current map state. */
export function legendKinds(
  statuses: ReadonlyMap<string, NarrativeSystemStatus>,
  knownSystemIds: ReadonlySet<string>,
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>,
): LegendKind[] {
  const pairs = new Map<string, LegendKind>();
  let installation = false;
  let target = false;
  for (const [id, status] of statuses) {
    if (!knownSystemIds.has(id)) continue;
    for (const pair of status.pairs) {
      const species = speciesPresentations.get(pair.speciesId);
      if (!species) continue;
      const key = pair.speciesId + ":" + pair.role;
      if (pairs.has(key)) continue;
      pairs.set(key, {
        key,
        name: species.displayName + " " + roleLabels[pair.role],
        speciesId: pair.speciesId,
        role: pair.role,
      });
    }
    if (status.neutralProminentInstallation) installation = true;
    if (status.possibleColonyTarget) target = true;
  }
  const ordered = [...pairs.values()].sort((left, right) => {
    const species = (left.speciesId ?? "").localeCompare(right.speciesId ?? "");
    if (species !== 0) return species;
    return (
      roleOrder.indexOf(left.role ?? "colony") -
      roleOrder.indexOf(right.role ?? "colony")
    );
  });
  if (installation)
    ordered.push({
      key: "installation",
      name: "Prominent installation",
      standalone: "installation",
    });
  if (target)
    ordered.push({
      key: "target",
      name: "Possible colony target",
      standalone: "target",
    });
  return ordered;
}

export function LegendIcon({
  kind,
  speciesPresentations,
}: {
  kind: LegendKind;
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>;
}) {
  if (kind.standalone) {
    return (
      <span className="label-legend-icon" aria-hidden="true">
        <span
          className={
            "system-status-glyph system-status-standalone " + kind.standalone
          }
          style={mask(
            kind.standalone === "target"
              ? markerPaths.possible_target
              : markerPaths.prominent_installation,
          )}
        />
      </span>
    );
  }
  const species = kind.speciesId
    ? speciesPresentations.get(kind.speciesId)
    : undefined;
  if (!species || !kind.role) return null;
  return (
    <span
      className={
        "label-legend-icon system-status-pair system-status-" + kind.role
      }
      aria-hidden="true"
    >
      <span
        className="system-status-glyph system-status-species-glyph"
        style={mask(species.iconPath, species.colour)}
      />
      <span
        className="system-status-glyph system-status-role-glyph"
        style={mask(markerPaths[kind.role])}
      />
    </span>
  );
}
