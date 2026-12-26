import { memo, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard, Html } from "@react-three/drei";
import { AdditiveBlending, DoubleSide } from "three";
import type { PlaybackEngine } from "../narrative/playback-engine";
import type { StellarSystem } from "../domain/types";
import {
  mountedOutsideLabels,
  sameLabelList,
  type EventLabel,
  type OutsidePlaybackContext,
} from "../playback/discovery";

/**
 * ADR-0045 amendment (26 December 2026), task B: outside playback, a major
 * event's settled effect and label show while its chapter or date is active.
 * Works without the playback chain, so chapter mode needs no chain build.
 * Only the events shown at the current As of or chapter are mounted, so
 * hidden rings add no materials and hidden label text is not in the DOM.
 * React state changes only when the set of shown events changes.
 */

const ignoreRaycast = () => undefined;

export interface OutsideEventLayersProps {
  labels: readonly EventLabel[];
  outside: OutsidePlaybackContext;
  engineRef: { readonly current: PlaybackEngine | null };
  systems: readonly StellarSystem[];
  /** Stars known on the map now; a label at an unknown star is not mounted. */
  knownSystemIds: ReadonlySet<string>;
}

export const OutsideEventLayers = memo(function OutsideEventLayers({
  labels,
  outside,
  engineRef,
  systems,
  knownSystemIds,
}: OutsideEventLayersProps) {
  const positions = useMemo(() => {
    const byId = new Map(
      systems.map((system) => [system.id, system.render_position] as const),
    );
    return new Map(
      labels.map((label) => [label, byId.get(label.astronomyId) ?? null]),
    );
  }, [labels, systems]);
  const [mounted, setMounted] = useState<EventLabel[]>([]);

  useFrame(() => {
    const status = engineRef.current?.currentStatus ?? "idle";
    const next = mountedOutsideLabels(
      labels,
      outside,
      status !== "idle",
    ).filter((label) => knownSystemIds.has(label.astronomyId));
    setMounted((previous) => (sameLabelList(previous, next) ? previous : next));
  });

  return (
    <group raycast={ignoreRaycast}>
      {mounted.map((label) => {
        const position = positions.get(label);
        if (!position) return null;
        const finale = label.kind === "star_destruction";
        return (
          <group
            key={label.eventId}
            position={[position.x, position.y, position.z]}
          >
            <Billboard follow raycast={ignoreRaycast}>
              <mesh
                raycast={ignoreRaycast}
                renderOrder={4}
                scale={finale ? 1.68 : 0.78}
              >
                <ringGeometry args={[0.7, 1, 40]} />
                <meshBasicMaterial
                  color={finale ? "#c9b6ff" : "#ff7a3d"}
                  transparent
                  opacity={finale ? 0.55 : 0.25}
                  side={DoubleSide}
                  blending={AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
              {finale ? (
                <mesh raycast={ignoreRaycast} renderOrder={4} scale={0.55}>
                  <ringGeometry args={[0.45, 0.6, 40]} />
                  <meshBasicMaterial
                    color="#c9b6ff"
                    transparent
                    opacity={0.7}
                    side={DoubleSide}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
              ) : (
                <mesh raycast={ignoreRaycast} renderOrder={4} scale={0.06}>
                  <sphereGeometry args={[1, 16, 12]} />
                  <meshBasicMaterial
                    color="#fff4d6"
                    transparent
                    opacity={0.85}
                    blending={AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
              )}
            </Billboard>
            <Html
              center
              zIndexRange={[16_777_269, 0]}
              style={{ pointerEvents: "none" }}
            >
              <div
                className="playback-event-label"
                data-testid="playback-event-label"
                data-event-kind={label.kind}
                data-outside-playback="true"
                style={{ opacity: 1, visibility: "visible" }}
              >
                {label.name}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
});
