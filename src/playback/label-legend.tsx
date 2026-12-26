import type { CSSProperties } from "react";
import type { ResolvedSpeciesPresentation } from "../narrative/species-presentation";
import type { LegendKind } from "./label-legend-kinds";

const markerPaths = {
  colony: "/assets/system-markers/colony.svg",
  inhabited_homeworld: "/assets/system-markers/homeworld.svg",
  abandoned_homeworld: "/assets/system-markers/abandoned.svg",
  prominent_installation: "/assets/system-markers/installation.svg",
  possible_target: "/assets/system-markers/colony-target.svg",
} as const;

function mask(path: string, colour?: string): CSSProperties {
  return {
    backgroundColor: colour,
    maskImage: `url("${path}")`,
    WebkitMaskImage: `url("${path}")`,
  };
}

/** Icon kinds present on the labels built for the current map state. */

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
