import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard, Html } from "@react-three/drei";
import { AdditiveBlending, DoubleSide, type Group } from "three";
import type { PlaybackEngine } from "../narrative/playback-engine";
import type { StellarSystem } from "../domain/types";
import {
  eventLabelShownOutside,
  type EventLabel,
  type OutsidePlaybackContext,
} from "../playback/discovery";

/**
 * ADR-0045 amendment (26 December 2026), task B: outside playback, a major
 * event's settled effect and label show while its chapter or date is active.
 * Works without the playback chain, so chapter mode needs no chain build.
 * Visibility is set on the objects and DOM nodes directly, never through
 * React state.
 */

const ignoreRaycast = () => undefined;

export interface OutsideEventLayersProps {
  labels: readonly EventLabel[];
  outside: OutsidePlaybackContext;
  engineRef: { readonly current: PlaybackEngine | null };
  systems: readonly StellarSystem[];
}

export const OutsideEventLayers = memo(function OutsideEventLayers({
  labels,
  outside,
  engineRef,
  systems,
}: OutsideEventLayersProps) {
  const groups = useRef<(Group | null)[]>([]);
  const nodes = useRef<(HTMLDivElement | null)[]>([]);
  const positions = useMemo(() => {
    const byId = new Map(
      systems.map((system) => [system.id, system.render_position] as const),
    );
    return labels.map((label) => byId.get(label.astronomyId) ?? null);
  }, [labels, systems]);

  useFrame(() => {
    const status = engineRef.current?.currentStatus ?? "idle";
    const idle = status === "idle";
    labels.forEach((label, i) => {
      const shown = idle && eventLabelShownOutside(label, outside);
      const group = groups.current[i];
      if (group && group.visible !== shown) group.visible = shown;
      const node = nodes.current[i];
      if (!node) return;
      const visibility = shown ? "visible" : "hidden";
      if (node.style.visibility !== visibility) {
        node.style.visibility = visibility;
        node.style.opacity = shown ? "1" : "0";
      }
    });
  });

  return (
    <group raycast={ignoreRaycast}>
      {labels.map((label, i) => {
        const position = positions[i];
        if (!position) return null;
        const finale = label.kind === "star_destruction";
        return (
          <group
            key={label.eventId}
            position={[position.x, position.y, position.z]}
            visible={false}
            ref={(node) => {
              groups.current[i] = node;
            }}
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
                style={{ opacity: 0, visibility: "hidden" }}
                ref={(node) => {
                  nodes.current[i] = node;
                }}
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
