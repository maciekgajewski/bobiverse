import { useEffect, useState } from "react";
import { LegendIcon } from "../playback/label-legend";
import { legendKinds, type LegendKind } from "../playback/label-legend-kinds";
import type { NarrativeSystemStatus } from "../narrative/map";
import type { ResolvedSpeciesPresentation } from "../narrative/species-presentation";

export function LabelIconLegend({
  enabled,
  starLabels,
  compact,
  statuses,
  knownSystemIds,
  speciesPresentations,
}: {
  enabled: boolean;
  starLabels: boolean;
  compact: boolean;
  statuses: ReadonlyMap<string, NarrativeSystemStatus>;
  knownSystemIds: ReadonlySet<string>;
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>;
}) {
  const [open, setOpen] = useState(false);
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled);
    if (!enabled) setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".label-legend")) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  if (!enabled || !starLabels) return null;
  const kinds = legendKinds(statuses, knownSystemIds, speciesPresentations);
  if (kinds.length === 0) return null;

  const card = (
    <div
      className="label-legend-card"
      role="region"
      aria-label="Label-icon legend"
    >
      <div className="label-legend-header">
        <p className="eyebrow">Label icons</p>
        {compact && (
          <button
            type="button"
            className="label-legend-close"
            aria-label="Close legend"
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        )}
      </div>
      <ul className="label-legend-list">
        {kinds.map((kind: LegendKind) => (
          <li key={kind.key}>
            <LegendIcon
              kind={kind}
              speciesPresentations={speciesPresentations}
            />
            <span>{kind.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  if (!compact) return <div className="label-legend is-desktop">{card}</div>;
  if (!open) {
    return (
      <div className="label-legend">
        <button
          type="button"
          className="label-legend-chip"
          aria-expanded={false}
          aria-label="Label-icon legend"
          onClick={() => setOpen(true)}
        >
          <span aria-hidden="true">☰</span> Legend
        </button>
      </div>
    );
  }
  return <div className="label-legend is-open">{card}</div>;
}
