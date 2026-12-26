import {
  stepReducedMotion,
  type ReducedMotionState,
} from "../playback/reduced-motion";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard, Html } from "@react-three/drei";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Line,
  LineBasicMaterial,
  DoubleSide,
  type Group,
  type Mesh,
  Quaternion,
  Vector3,
} from "three";
import {
  buildMapAnimationModel,
  createMapAnimationFrame,
  laneDrawVertexCount,
  sampleMapAnimation,
  type MapAnimationModel,
  type Point3,
} from "../playback/map-animation";
import type { PlaybackTravelLeg } from "../narrative/animation-points";
import type { PlaybackEngine } from "../narrative/playback-engine";
import type { PreparedPlaybackChain } from "../narrative/playback-engine";
import type { StellarSystem } from "../domain/types";
import {
  eventLabelOpacity,
  mountedPlaybackLabels,
  sameLabelList,
  type EventLabel,
} from "../playback/discovery";

/**
 * ADR-0045 task 7: map animation layers. Lanes draw in at their opening,
 * ships of every character glide along their leg paths, arrivals pulse, and
 * battles, destructions and the star-destruction finale burst or explode.
 * Everything is driven from the engine in `useFrame`; no React state changes
 * per frame and no per-frame allocation.
 */

export interface PlaybackMapLayersProps {
  chain: PreparedPlaybackChain | null;
  engineRef: { readonly current: PlaybackEngine | null };
  legs: readonly PlaybackTravelLeg[];
  astronomyByLocation: ReadonlyMap<string, string>;
  systems: readonly StellarSystem[];
  /** Task B: event labels precomputed with the chain. */
  eventLabels?: readonly EventLabel[];
}

const ignoreRaycast = () => undefined;
const noEventLabels: readonly EventLabel[] = [];

const UP = new Vector3(0, 1, 0);

interface LaneLine {
  object: Line;
  geometry: BufferGeometry;
  vertices: number;
}

function laneGeometry(points: readonly Point3[]): LaneLine {
  const geometry = new BufferGeometry();
  const array = new Float32Array(points.length * 3);
  points.forEach((point, i) => array.set(point, i * 3));
  geometry.setAttribute("position", new BufferAttribute(array, 3));
  geometry.setDrawRange(0, 0);
  const material = new LineBasicMaterial({
    color: "#5fe3c0",
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const object = new Line(geometry, material);
  object.raycast = ignoreRaycast;
  object.renderOrder = -3;
  return { object, geometry, vertices: points.length };
}

export const PlaybackMapLayers = memo(function PlaybackMapLayers({
  chain,
  engineRef,
  legs,
  astronomyByLocation,
  systems,
  eventLabels = noEventLabels,
}: PlaybackMapLayersProps) {
  const model = useMemo<MapAnimationModel | null>(() => {
    if (!chain) return null;
    const byId = new Map(
      systems.map((system) => [
        system.id,
        [
          system.render_position.x,
          system.render_position.y,
          system.render_position.z,
        ] as Point3,
      ]),
    );
    return buildMapAnimationModel(chain, legs, astronomyByLocation, (id) =>
      byId.get(id),
    );
  }, [chain, legs, astronomyByLocation, systems]);
  const frame = useMemo(
    () => (model ? createMapAnimationFrame(model) : null),
    [model],
  );
  const laneLines = useMemo(
    () => model?.lanes.map((lane) => laneGeometry(lane.points)) ?? [],
    [model],
  );
  useEffect(
    () => () => {
      for (const lane of laneLines) {
        lane.geometry.dispose();
        (lane.object.material as LineBasicMaterial).dispose();
      }
    },
    [laneLines],
  );

  const ships = useRef<(Group | null)[]>([]);
  const effects = useRef<(Group | null)[]>([]);
  const scratch = useMemo(
    () => ({ tangent: new Vector3(), quaternion: new Quaternion() }),
    [],
  );
  const published = useRef<string>("");
  const labelNodes = useRef(new Map<EventLabel, HTMLDivElement>());
  const [mountedLabels, setMountedLabels] = useState<EventLabel[]>([]);
  const labelOpacity = useRef<number[]>([]);
  const labelPositions = useMemo(() => {
    const byId = new Map(
      systems.map((system) => [system.id, system.render_position] as const),
    );
    return eventLabels.map((label) => byId.get(label.astronomyId) ?? null);
  }, [eventLabels, systems]);
  // Reduced motion (ADR-0045 §6): read live into a ref; a change mid-playback
  // takes effect when the next animation point is reached.
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const reducedState = useRef<ReducedMotionState>({
    shownReduced: reducedMotion.current,
    shownIndex: null,
  });
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reducedMotion.current = query.matches;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useFrame(() => {
    if (!model || !frame) return;
    const engine = engineRef.current;
    const status = engine?.currentStatus ?? "idle";
    const active = engine !== null && status !== "idle";
    const stepped = stepReducedMotion(
      reducedState.current,
      active && engine !== null,
      engine ? engine.view().position : 0,
      reducedMotion.current,
    );
    reducedState.current = stepped.state;
    if (stepped.sampledPosition !== null) {
      sampleMapAnimation(model, stepped.sampledPosition, frame);
    }
    frame.ships.forEach((ship, i) => {
      const group = ships.current[i];
      if (!group) return;
      group.visible = active && ship.visible;
      if (!group.visible) return;
      group.position.set(ship.x, ship.y, ship.z);
      scratch.tangent.set(ship.tx, ship.ty, ship.tz);
      scratch.quaternion.setFromUnitVectors(UP, scratch.tangent);
      group.quaternion.copy(scratch.quaternion);
    });
    frame.lanes.forEach((lane, i) => {
      const line = laneLines[i];
      if (!line) return;
      const drawn = active ? lane.drawn : 0;
      line.geometry.setDrawRange(0, laneDrawVertexCount(line.vertices, drawn));
    });
    // Reduced motion shows the still frame of the current animation point.
    const labelsReduced = reducedState.current.shownReduced;
    const k =
      labelsReduced && stepped.sampledPosition !== null
        ? stepped.sampledPosition
        : engine
          ? engine.view().position
          : 0;
    frame.effects.forEach((effect, i) => {
      const group = effects.current[i];
      if (!group) return;
      group.visible = active && effect.visible;
      if (!group.visible) return;
      const p = effect.progress;
      const finale = effect.kind === "star_destruction";
      // The effect meshes sit inside a camera-facing Billboard (outer group,
      // then its rotated inner group).
      const parts = group.children[0]?.children[0]?.children ?? [];
      const ring = parts[0] as Mesh | undefined;
      const core = parts[1] as Mesh | undefined;
      if (ring) {
        const size = 0.08 + p * (finale ? 1.6 : 0.7);
        ring.scale.setScalar(size);
        const material = ring.material as { opacity: number };
        material.opacity =
          p >= 1 ? (finale ? 0.55 : 0.25) : 0.9 * (1 - p * 0.6);
      }
      if (core) {
        const swell = finale
          ? 0.12 + Math.sin(Math.min(1, p) * Math.PI) * 0.35
          : 0.06;
        core.scale.setScalar(p >= 1 && finale ? 0.1 : swell);
        core.visible = !(p >= 1 && finale);
      }
      const remnant = parts[2] as Mesh | undefined;
      if (remnant) remnant.visible = finale && p >= 1;
    });

    const labelState: { index: number; opacity: number }[] = [];
    eventLabels.forEach((label, i) => {
      const node = labelNodes.current.get(label);
      // Outside playback, OutsideEventLayers shows the labels instead.
      const opacity = active
        ? eventLabelOpacity(k, label.index, labelsReduced)
        : 0;
      if (opacity > 0)
        labelState.push({
          index: label.index,
          opacity: Math.round(opacity * 100) / 100,
        });
      if (labelOpacity.current[i] === opacity) return;
      labelOpacity.current[i] = opacity;
      if (!node) return;
      node.style.opacity = String(opacity);
      node.style.visibility = opacity > 0 ? "visible" : "hidden";
    });

    // Mount a label only inside its show and fade window, so hidden label
    // text is not in the DOM. State changes only when that set changes.
    const nextMounted = mountedPlaybackLabels(
      eventLabels,
      k,
      active,
      labelsReduced,
    );
    setMountedLabels((previous) =>
      sameLabelList(previous, nextMounted) ? previous : nextMounted,
    );

    if (import.meta.env.DEV || import.meta.env.MODE === "test") {
      const summary = {
        status,
        reducedMotion: reducedState.current.shownReduced,
        sampledPosition: stepped.sampledPosition,
        position: engine ? engine.view().position : null,
        ships: frame.ships
          .filter((ship) => active && ship.visible)
          .map((ship) => ({
            journey: ship.journey,
            progress: ship.progress,
            position: [ship.x, ship.y, ship.z],
          })),
        lanes: frame.lanes.map((lane) => ({
          corridor: lane.corridor,
          drawn: active ? lane.drawn : 0,
        })),
        effects: frame.effects
          .filter((effect) => active && effect.visible)
          .map((effect) => ({ kind: effect.kind, progress: effect.progress })),
        labels: labelState,
      };
      window.__bobPlaybackMap = summary;
      published.current = status;
    }
  });

  useEffect(
    () => () => {
      delete window.__bobPlaybackMap;
    },
    [],
  );

  if (!model) return null;
  return (
    <group raycast={ignoreRaycast}>
      <group renderOrder={-3}>
        {laneLines.map((lane, i) => (
          <primitive key={model.lanes[i]!.corridor} object={lane.object} />
        ))}
      </group>
      {model.ships.map((ship, i) => (
        <group
          key={ship.journey}
          visible={false}
          ref={(node) => {
            ships.current[i] = node;
          }}
        >
          <mesh raycast={ignoreRaycast} renderOrder={2}>
            <coneGeometry args={[0.07, 0.22, 6]} />
            <meshBasicMaterial color="#eafcff" toneMapped={false} />
          </mesh>
        </group>
      ))}
      {model.effects.map((effect, i) => (
        <group
          key={`${effect.kind}-${effect.index}`}
          position={[
            effect.position[0],
            effect.position[1],
            effect.position[2],
          ]}
          visible={false}
          ref={(node) => {
            effects.current[i] = node;
          }}
        >
          {/* ADR-0045 amendment (26 Dec 2026): effects face the camera, so a
              burst or arrival pulse stays visible from every camera angle. */}
          <Billboard follow raycast={ignoreRaycast}>
            <mesh raycast={ignoreRaycast} renderOrder={4}>
              <ringGeometry args={[0.7, 1, 40]} />
              <meshBasicMaterial
                color={
                  effect.kind === "star_destruction"
                    ? "#c9b6ff"
                    : effect.kind === "arrival"
                      ? "#7de9ff"
                      : "#ff7a3d"
                }
                transparent
                opacity={0.8}
                side={DoubleSide}
                blending={AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <mesh raycast={ignoreRaycast} renderOrder={4}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshBasicMaterial
                color={
                  effect.kind === "star_destruction" ? "#ffffff" : "#fff4d6"
                }
                transparent
                opacity={0.85}
                blending={AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <mesh raycast={ignoreRaycast} renderOrder={4} visible={false}>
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
          </Billboard>
        </group>
      ))}
      {mountedLabels.map((label) => {
        const position = labelPositions[eventLabels.indexOf(label)];
        if (!position) return null;
        return (
          <group
            key={label.eventId + ":" + label.index}
            position={[position.x, position.y, position.z]}
          >
            <Html
              center
              zIndexRange={[16_777_269, 0]}
              style={{ pointerEvents: "none" }}
            >
              <div
                className="playback-event-label"
                data-testid="playback-event-label"
                data-event-kind={label.kind}
                data-chain-index={label.index}
                style={{
                  opacity:
                    labelOpacity.current[eventLabels.indexOf(label)] ?? 0,
                  visibility:
                    (labelOpacity.current[eventLabels.indexOf(label)] ?? 0) > 0
                      ? "visible"
                      : "hidden",
                }}
                ref={(node) => {
                  if (node) labelNodes.current.set(label, node);
                  else labelNodes.current.delete(label);
                  labelOpacity.current[eventLabels.indexOf(label)] = -1;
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
