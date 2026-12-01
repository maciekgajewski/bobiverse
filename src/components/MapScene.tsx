import { Billboard, Html, Line, OrbitControls, Text } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  memo,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  Vector4,
} from "three";
import type {
  Line2,
  LineSegments2,
  OrbitControls as OrbitControlsImpl,
} from "three-stdlib";
import { GalacticPlaneGrid } from "./GalacticPlaneGrid";
import { GalacticStarfield } from "./GalacticStarfield";
import type { StellarSystem } from "../domain/types";
import type { CharacterTravelLeg } from "../narrative/model";
import type { ExplorationCorridor } from "../narrative/map-layers";
import type { NarrativeSystemStatus } from "../narrative/map";
import type { ResolvedSpeciesPresentation } from "../narrative/species-presentation";
import {
  DISPLAY_DISTANCE_UNIT,
  calculateMapScale,
  formatDistance,
} from "../domain/units";
import {
  cameraPositionForFraming,
  easeInOutQuad,
  focusDurationMs,
  perspectiveWorldWidthAtTarget,
} from "../domain/camera-motion";
import { collectRenderMaterialStats } from "../domain/render-stats";
import {
  createCaptionClickDedupe,
  createPickGesture,
  nearestScreenPick,
  pointerMovedBeyondPickThreshold,
  pointerPickRadiusPx,
  type ScreenPickCandidate,
} from "../domain/star-picking";
import {
  advanceTravelPulseOffset,
  travelRouteOpacity,
} from "../domain/travel-route-visual";
import {
  polylineLength,
  polylinePointAt,
  travelRouteGeometry,
  type TravelRouteGeometry,
} from "../domain/travel-path";
import { resolveCaptionOpacities } from "../domain/caption-visibility";
import notoSansRegularUrl from "../assets/fonts/NotoSans-Regular.ttf?url";
import {
  NARRATIVE_MARKER_COLOR,
  ASTRONOMY_CONTEXT_EMPHASIS,
  NARRATIVE_CORE_HALO_SCALE,
  NARRATIVE_VISIBLE_FOOTPRINT_SCALE,
  STAR_SPRITE_FRAGMENT_SHADER,
  colorFamilyColor,
  componentOffset,
  componentPickRadius,
  componentVisibleRadius,
  narrativeMarkerGeometry,
  narrativeRingSegments,
  selectionFrameSegments,
  starOpticalVariation,
} from "../domain/star-visual";

interface MapSceneProps {
  systems: StellarSystem[];
  selectedId: string | null;
  knownSystemIds: ReadonlySet<string>;
  systemStatuses: ReadonlyMap<string, NarrativeSystemStatus>;
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>;
  activeSystemIds: ReadonlySet<string>;
  travelLegs?: readonly CharacterTravelLeg[];
  /** PDM-33 Bob exploration layer, drawn muted under `travelLegs`. */
  explorationCorridors?: readonly ExplorationCorridor[];
  travelSystems?: readonly StellarSystem[];
  resetToken: number;
  zoomedSystemId: string | null;
  onSelect: (id: string) => void;
  onComponentSelect: (id: string) => void;
  onDeselect: () => void;
  onReady: () => void;
  onScaleChange: (scale: MapScale) => void;
}

type SceneProps = MapSceneProps & {
  interactionsLocked: boolean;
  isInteractionLocked: () => boolean;
  onCameraRestoringChange: (restoring: boolean) => void;
};

export interface MapScale {
  label: string;
  pixelWidth: number;
}

const DEFAULT_CAMERA_DIRECTION: [number, number, number] = [10.5, 8, 12];
const MAP_CAMERA_FOV_DEGREES = 47;
export const MAP_CAMERA_DAMPING_FACTOR = 0.09;

const ignoreRaycast = () => undefined;

function isCoarsePointer(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

function isMapPointerTarget(
  target: EventTarget | null,
  canvas: HTMLElement,
): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(".narrative-map-label")) return true;
  return target === canvas || canvas.contains(target);
}

function captionSystemIdAt(clientX: number, clientY: number): string | null {
  const under = document.elementFromPoint(clientX, clientY);
  const direct =
    under instanceof Element
      ? under.closest<HTMLElement>(".narrative-map-label")
      : null;
  if (direct?.dataset.systemId) return direct.dataset.systemId;
  for (const candidate of document.querySelectorAll<HTMLElement>(
    ".narrative-map-label",
  )) {
    const rect = candidate.getBoundingClientRect();
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom &&
      candidate.dataset.systemId
    ) {
      return candidate.dataset.systemId;
    }
  }
  return null;
}

function mapPickCandidates(
  systems: readonly StellarSystem[],
  camera: PerspectiveCamera,
  bounds: DOMRect,
  options: { locked: boolean; zoomedSystemId: string | null },
): ScreenPickCandidate[] {
  if (options.locked) return [];
  const zoomed = options.zoomedSystemId !== null;
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const toScreen = (point: Vector3) => {
    const projected = point.clone().project(camera);
    return {
      x: bounds.left + (projected.x * 0.5 + 0.5) * bounds.width,
      y: bounds.top + (-projected.y * 0.5 + 0.5) * bounds.height,
    };
  };
  const candidates: ScreenPickCandidate[] = [];
  for (const system of systems) {
    if (zoomed && system.id !== options.zoomedSystemId) continue;
    system.components.forEach((component, index) => {
      const offset = componentOffset(
        component,
        index,
        system.components.length,
      );
      const centre = new Vector3(
        system.render_position.x + offset[0],
        system.render_position.y + offset[1],
        system.render_position.z + offset[2],
      );
      const screen = toScreen(centre);
      const edge = toScreen(
        centre.clone().addScaledVector(right, componentPickRadius(component)),
      );
      candidates.push({
        systemId: system.id,
        componentId: component.id,
        x: screen.x,
        y: screen.y,
        pickRadiusPx: Math.hypot(edge.x - screen.x, edge.y - screen.y),
        depth: camera.position.distanceTo(centre),
      });
    });
  }
  return candidates;
}

function TravelRoutes({
  systems,
  legs,
}: {
  systems: readonly StellarSystem[];
  legs: readonly CharacterTravelLeg[];
}) {
  const reducedMotion = useReducedMotion();
  const byId = new Map(systems.map((system) => [system.id, system]));
  const newestIndex = legs.length - 1;
  const travelled = legs.filter((leg) => !leg.in_transit).length;
  const curvedLegs = legs.filter(
    (leg) => leg.path?.kind === "arc" || leg.path?.kind === "via",
  ).length;
  const courseChanges = legs.filter(
    (leg) => leg.path?.kind === "course_change",
  ).length;
  const inTransitLegs = legs.length - travelled;
  useEffect(() => {
    const presentation = {
      legCount: legs.length,
      pulseLayers: reducedMotion ? 0 : travelled,
      chevrons: reducedMotion ? travelled * 2 : 0,
      curvedLegs,
      courseChanges,
      inTransitLegs,
    };
    window.__bobTravelRoutePresentation = presentation;
    return () => {
      if (window.__bobTravelRoutePresentation === presentation) {
        delete window.__bobTravelRoutePresentation;
      }
    };
  }, [
    legs.length,
    reducedMotion,
    travelled,
    curvedLegs,
    courseChanges,
    inTransitLegs,
  ]);
  const position = (id: string) => byId.get(id)?.render_position;
  return (
    <group raycast={ignoreRaycast} renderOrder={-2}>
      {legs.map((leg, index) => {
        const from = byId.get(leg.from_astronomy_system_id);
        const to = byId.get(leg.to_astronomy_system_id);
        if (!from || !to) return null;
        const age = newestIndex <= 0 ? 1 : index / newestIndex;
        const key = `${leg.from_astronomy_system_id}-${leg.to_astronomy_system_id}-${leg.arrival.source_chapter}-${leg.arrival.appearance_index}${leg.in_transit ? "-transit" : ""}`;
        return (
          <TravelRouteSegment
            key={key}
            geometry={travelRouteGeometry(
              from.render_position,
              to.render_position,
              leg.path,
              position,
            )}
            inTransit={leg.in_transit === true}
            age={age}
            reducedMotion={reducedMotion}
          />
        );
      })}
    </group>
  );
}

/**
 * PDM-33 "Bob travels" layer: muted slate-cyan corridors with no pulse and no
 * chevrons, equal weight (no age fade), drawn under any selected character's
 * bright route. They share ADR-0037's geometry (`travelRouteGeometry`), so a
 * selected beam sits exactly on its corridor. Never raycast, never framed.
 */
function ExplorationCorridors({
  systems,
  corridors,
}: {
  systems: readonly StellarSystem[];
  corridors: readonly ExplorationCorridor[];
}) {
  const byId = new Map(systems.map((system) => [system.id, system]));
  const position = (id: string) => byId.get(id)?.render_position;
  const drawn = corridors.filter(
    (corridor) =>
      byId.has(corridor.leg.from_astronomy_system_id) &&
      byId.has(corridor.leg.to_astronomy_system_id),
  );
  const shared = drawn.filter(
    (corridor) => corridor.character_ids.length > 1,
  ).length;
  const curved = drawn.filter((corridor) => corridor.leg.path).length;
  useEffect(() => {
    const presentation = {
      corridorCount: drawn.length,
      sharedCorridors: shared,
      curvedCorridors: curved,
    };
    window.__bobExplorationLayerPresentation = presentation;
    return () => {
      if (window.__bobExplorationLayerPresentation === presentation)
        delete window.__bobExplorationLayerPresentation;
    };
  }, [drawn.length, shared, curved]);
  return (
    <group raycast={ignoreRaycast} renderOrder={-3}>
      {drawn.map((corridor) => {
        const { leg } = corridor;
        const geometry = travelRouteGeometry(
          byId.get(leg.from_astronomy_system_id)!.render_position,
          byId.get(leg.to_astronomy_system_id)!.render_position,
          leg.path,
          position,
        );
        const key = `${leg.from_astronomy_system_id}-${leg.to_astronomy_system_id}-${leg.arrival.source_chapter}-${leg.arrival.appearance_index}-${leg.path?.kind ?? "straight"}`;
        return (
          <group key={key} raycast={ignoreRaycast} renderOrder={-3}>
            <Line
              points={geometry.points}
              color="#1a3a4d"
              transparent
              opacity={0.42}
              lineWidth={9.5}
              depthWrite={false}
              raycast={ignoreRaycast}
            />
            <Line
              points={geometry.points}
              color="#5aa3b8"
              transparent
              opacity={0.72}
              lineWidth={corridor.character_ids.length > 1 ? 2.6 : 2}
              depthWrite={false}
              raycast={ignoreRaycast}
            />
            <Line
              points={geometry.points}
              color="#b7e4ee"
              transparent
              opacity={0.48}
              lineWidth={0.8}
              depthWrite={false}
              raycast={ignoreRaycast}
            />
            {geometry.abandoned && (
              <Line
                points={geometry.abandoned}
                color="#5aa3b8"
                transparent
                opacity={0.3}
                lineWidth={0.8}
                dashed
                dashSize={0.05}
                gapSize={0.08}
                depthWrite={false}
                raycast={ignoreRaycast}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}

function TravelRouteSegment({
  geometry,
  inTransit,
  age,
  reducedMotion,
}: {
  geometry: TravelRouteGeometry;
  inTransit: boolean;
  age: number;
  reducedMotion: boolean;
}) {
  const pulse = useRef<Line2 | LineSegments2>(null);
  const points = geometry.points;
  const length = polylineLength(points);
  const opacity = travelRouteOpacity(age);
  const dashSize = Math.max(0.045, Math.min(0.18, length * 0.025));
  const arrowLength = Math.max(0.045, Math.min(0.12, length * 0.018));
  useFrame((_, delta) => {
    if (!reducedMotion && !inTransit && pulse.current) {
      pulse.current.material.dashOffset = advanceTravelPulseOffset(
        pulse.current.material.dashOffset,
        delta,
        false,
      );
    }
  });
  const chevron = (fraction: number, scale = 1) => {
    const { position, tangent } = polylinePointAt(points, fraction);
    const orientation = new Quaternion().setFromUnitVectors(
      new Vector3(0, 1, 0),
      tangent,
    );
    const size = arrowLength * scale;
    return (
      <mesh
        key={fraction}
        position={position}
        quaternion={orientation}
        raycast={ignoreRaycast}
        renderOrder={-1}
      >
        <coneGeometry args={[size * 0.42, size, 5, 1, false]} />
        <meshBasicMaterial
          color="#b7f8ff"
          transparent
          opacity={opacity * 0.9}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    );
  };
  return (
    <group raycast={ignoreRaycast} renderOrder={-2}>
      {/* ADR-0037: an in-transit leg is dashed with an arrowhead and no
          pulse; a travelled leg keeps the layered beam. */}
      {inTransit ? (
        <Line
          points={points}
          color="#22c9ed"
          transparent
          opacity={opacity * 0.7}
          lineWidth={1.6}
          dashed
          dashSize={dashSize}
          gapSize={dashSize * 1.4}
          depthWrite={false}
          raycast={ignoreRaycast}
        />
      ) : (
        <>
          <Line
            points={points}
            color="#148db6"
            transparent
            opacity={opacity * 0.12}
            lineWidth={8}
            depthWrite={false}
            raycast={ignoreRaycast}
          />
          <Line
            points={points}
            color="#22c9ed"
            transparent
            opacity={opacity * 0.42}
            lineWidth={3.4}
            depthWrite={false}
            raycast={ignoreRaycast}
          />
          <Line
            points={points}
            color="#a5f5ff"
            transparent
            opacity={opacity}
            lineWidth={0.9}
            depthWrite={false}
            raycast={ignoreRaycast}
          />
        </>
      )}
      {!reducedMotion && !inTransit && (
        <Line
          ref={pulse}
          points={points}
          color="#e5fdff"
          transparent
          opacity={Math.min(1, opacity + 0.12)}
          lineWidth={2.1}
          dashed
          dashSize={dashSize}
          gapSize={dashSize * 6.5}
          depthWrite={false}
          raycast={ignoreRaycast}
        />
      )}
      {geometry.abandoned && (
        <Line
          points={geometry.abandoned}
          color="#a5f5ff"
          transparent
          opacity={0.35}
          lineWidth={0.8}
          dashed
          dashSize={dashSize * 0.6}
          gapSize={dashSize * 0.9}
          depthWrite={false}
          raycast={ignoreRaycast}
        />
      )}
      {geometry.turnPoint && (
        <mesh
          position={geometry.turnPoint}
          raycast={ignoreRaycast}
          renderOrder={-1}
        >
          <torusGeometry
            args={[arrowLength * 0.45, arrowLength * 0.08, 6, 20]}
          />
          <meshBasicMaterial
            color="#e5fdff"
            transparent
            opacity={0.8}
            side={DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}
      {inTransit && chevron(1, 1.4)}
      {reducedMotion && !inTransit && [0.38, 0.68].map((f) => chevron(f))}
    </group>
  );
}

interface CameraMotion {
  startedAt: number;
  durationMs: number;
  fromCamera: Vector3;
  fromTarget: Vector3;
  toCamera: Vector3;
  toTarget: Vector3;
  onComplete?: () => void;
}

function useReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reducedMotion;
}

function CameraController({
  resetToken,
  selected,
  systems,
  knownSystemIds,
  activeSystemIds,
  zoomedSystemId,
  restoring,
  onRestoringChange,
}: {
  resetToken: number;
  selected: StellarSystem | undefined;
  systems: StellarSystem[];
  knownSystemIds: ReadonlySet<string>;
  activeSystemIds: ReadonlySet<string>;
  zoomedSystemId: string | null;
  restoring: boolean;
  onRestoringChange: (restoring: boolean) => void;
}) {
  const { camera, gl, scene, size } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const motion = useRef<CameraMotion | null>(null);
  const reducedMotion = useReducedMotion();
  const restorePose = useRef<{ camera: Vector3; target: Vector3 } | null>(null);
  const restoredWindow = useRef({ width: 0, height: 0, at: 0 });
  const pendingDeferredFraming = useRef(false);
  const previousFramingInputs = useRef({
    resetToken,
    systems,
    width: size.width,
    height: size.height,
  });
  const framingRevision = useRef(0);
  const zoomedSystemIdRef = useRef(zoomedSystemId);
  const cancelMotion = () => {
    motion.current = null;
  };
  const focus = useCallback(
    (target: Vector3, destination: Vector3) => {
      const control = controls.current;
      if (!control) return;
      if (reducedMotion) {
        camera.position.copy(destination);
        control.target.copy(target);
        control.update();
        return;
      }
      const travelDistance = Math.max(
        camera.position.distanceTo(destination),
        control.target.distanceTo(target),
      );
      motion.current = {
        startedAt: performance.now(),
        durationMs: focusDurationMs(travelDistance),
        fromCamera: camera.position.clone(),
        fromTarget: control.target.clone(),
        toCamera: destination,
        toTarget: target,
      };
    },
    [camera, reducedMotion],
  );
  useEffect(() => {
    zoomedSystemIdRef.current = zoomedSystemId;
  }, [zoomedSystemId]);
  useEffect(() => {
    const restored = restoredWindow.current;
    const previous = previousFramingInputs.current;
    const resetRequested = previous.resetToken !== resetToken;
    const systemsChanged = previous.systems !== systems;
    const sizeChanged =
      previous.width !== size.width || previous.height !== size.height;
    previousFramingInputs.current = {
      resetToken,
      systems,
      width: size.width,
      height: size.height,
    };
    if (
      pendingDeferredFraming.current &&
      sizeChanged &&
      !resetRequested &&
      !systemsChanged &&
      window.innerWidth === restored.width &&
      window.innerHeight === restored.height
    ) {
      pendingDeferredFraming.current = false;
      return;
    }
    pendingDeferredFraming.current = false;
    restoredWindow.current.at = 0;
    if (zoomedSystemIdRef.current || restorePose.current) return;
    framingRevision.current += 1;
    motion.current = null;
    const control = controls.current;
    if (control) {
      const damping = control.enableDamping;
      control.enableDamping = false;
      control.update();
      control.enableDamping = damping;
    }
    const position = cameraPositionForFraming(
      systems.map((system) => system.render_position),
      {
        x: DEFAULT_CAMERA_DIRECTION[0],
        y: DEFAULT_CAMERA_DIRECTION[1],
        z: DEFAULT_CAMERA_DIRECTION[2],
      },
      MAP_CAMERA_FOV_DEGREES,
      size.width / size.height,
    );
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(0, 0, 0);
    control?.target.set(0, 0, 0);
    control?.update();
  }, [camera, resetToken, size.height, size.width, systems]);
  useEffect(() => {
    const bridge: Bob034MapPerformanceBridge = {
      snapshot: () => {
        const target = controls.current?.target;
        if (!target) {
          throw new Error("Map controls are not ready.");
        }
        return {
          camera: camera.position.toArray(),
          target: target.toArray(),
          controlsEnabled: controls.current?.enabled ?? false,
          cameraTransitionActive: motion.current !== null,
          restorePending: restorePose.current !== null,
          framingRevision: framingRevision.current,
          capturedCamera: restorePose.current?.camera.toArray() ?? null,
          capturedTarget: restorePose.current?.target.toArray() ?? null,
        };
      },
      screenPoint: (systemId) => {
        const system = systems.find((candidate) => candidate.id === systemId);
        if (!system) throw new Error(`Unknown rendered system ${systemId}.`);
        const projected = new Vector3(
          system.render_position.x,
          system.render_position.y,
          system.render_position.z,
        ).project(camera);
        const bounds = gl.domElement.getBoundingClientRect();
        return {
          x: bounds.left + (projected.x * 0.5 + 0.5) * bounds.width,
          y: bounds.top + (-projected.y * 0.5 + 0.5) * bounds.height,
        };
      },
      fixture: {
        systemIds: systems.map((system) => system.id),
        componentIds: systems.flatMap((system) =>
          system.components.map((component) => component.id),
        ),
        knownSystemIds: [...knownSystemIds],
        activeSystemIds: [...activeSystemIds],
      },
      componentScreenRadii: (componentId) => {
        const system = systems.find((candidate) =>
          candidate.components.some(
            (component) => component.id === componentId,
          ),
        );
        if (!system)
          throw new Error(`Unknown rendered component ${componentId}.`);
        const index = system.components.findIndex(
          (component) => component.id === componentId,
        );
        const component = system.components[index]!;
        const offset = componentOffset(
          component,
          index,
          system.components.length,
        );
        const centre = new Vector3(
          system.render_position.x + offset[0],
          system.render_position.y + offset[1],
          system.render_position.z + offset[2],
        );
        // Billboarded quads face the camera, so measure along camera right.
        const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
        const bounds = gl.domElement.getBoundingClientRect();
        const toScreen = (point: Vector3) => {
          const projected = point.clone().project(camera);
          return {
            x: bounds.left + (projected.x * 0.5 + 0.5) * bounds.width,
            y: bounds.top + (-projected.y * 0.5 + 0.5) * bounds.height,
          };
        };
        const screenCentre = toScreen(centre);
        const radiusPx = (radius: number) => {
          const edge = toScreen(centre.clone().addScaledVector(right, radius));
          return Math.hypot(edge.x - screenCentre.x, edge.y - screenCentre.y);
        };
        return {
          ...screenCentre,
          visibleRadiusPx: radiusPx(
            componentVisibleRadius(component, knownSystemIds.has(system.id)),
          ),
          pickRadiusPx: radiusPx(componentPickRadius(component)),
        };
      },
      setCameraDistance: (distance) => {
        const control = controls.current;
        if (!control) throw new Error("Map controls are not ready.");
        const direction = camera.position.clone().sub(control.target);
        if (direction.lengthSq() === 0) direction.set(0, 0, 1);
        direction.normalize();
        camera.position
          .copy(control.target)
          .addScaledVector(direction, distance);
        control.update();
      },
      renderStats: () => ({
        programs: gl.info.programs?.length ?? 0,
        drawCalls: gl.info.render.calls,
        ...collectRenderMaterialStats(scene),
      }),
      renderer: () => {
        const context = gl.getContext();
        const extension = context.getExtension("WEBGL_debug_renderer_info");
        return extension
          ? String(
              context.getParameter(extension.UNMASKED_RENDERER_WEBGL) ??
                context.getParameter(context.RENDERER),
            )
          : String(context.getParameter(context.RENDERER));
      },
    };
    window.__bob034MapPerformance = bridge;
    return () => {
      if (window.__bob034MapPerformance === bridge) {
        delete window.__bob034MapPerformance;
      }
    };
  }, [activeSystemIds, camera, gl, knownSystemIds, scene, systems]);
  useEffect(() => {
    if (zoomedSystemId || restorePose.current) return;
    if (!selected) return;
    const { x, y, z } = selected.render_position;
    const target = new Vector3(x, y, z);
    const currentTarget = controls.current?.target ?? new Vector3();
    focus(
      target,
      camera.position.clone().add(target.clone().sub(currentTarget)),
    );
  }, [camera, focus, selected, zoomedSystemId]);
  useEffect(() => {
    const control = controls.current;
    if (!control) return;
    if (zoomedSystemId) {
      const system = systems.find(
        (candidate) => candidate.id === zoomedSystemId,
      );
      if (!system) return;
      const target = new Vector3(
        system.render_position.x,
        system.render_position.y,
        system.render_position.z,
      );
      // Finish any ordinary system focus before capturing the pre-entry pose.
      // The system-mode transition must start from that completed focus even
      // when Enter system is pressed immediately after selecting the system.
      const ordinaryFocus = motion.current;
      if (ordinaryFocus) {
        camera.position.copy(ordinaryFocus.toCamera);
        control.target.copy(ordinaryFocus.toTarget);
        motion.current = null;
      }
      const damping = control.enableDamping;
      control.enableDamping = false;
      control.update();
      control.enableDamping = damping;
      if (!restorePose.current) {
        restorePose.current = {
          camera: camera.position.clone(),
          target: control.target.clone(),
        };
      }
      camera.position.add(target.clone().sub(control.target));
      control.target.copy(target);
      control.update();
      const destination = target
        .clone()
        .add(camera.position.clone().sub(target).multiplyScalar(0.08));
      control.enabled = false;
      focus(target, destination);
      return;
    }
    const saved = restorePose.current;
    if (!saved) return;
    control.enabled = false;
    onRestoringChange(true);
    const restore = () => {
      camera.position.copy(saved.camera);
      control.target.copy(saved.target);
      control.enabled = true;
      control.update();
      restorePose.current = null;
      // Exiting changes the surrounding topbar/inspector layout. Ignore the
      // resulting delayed ResizeObserver framing pass so it cannot overwrite
      // the exact pose that was just restored; later ordinary resizes reframe.
      restoredWindow.current = {
        width: window.innerWidth,
        height: window.innerHeight,
        at: performance.now(),
      };
      pendingDeferredFraming.current = true;
      onRestoringChange(false);
    };
    if (reducedMotion) {
      restore();
      return;
    }
    motion.current = {
      startedAt: performance.now(),
      durationMs: focusDurationMs(camera.position.distanceTo(saved.camera)),
      fromCamera: camera.position.clone(),
      fromTarget: control.target.clone(),
      toCamera: saved.camera,
      toTarget: saved.target,
      onComplete: restore,
    };
  }, [
    camera,
    focus,
    onRestoringChange,
    reducedMotion,
    systems,
    zoomedSystemId,
  ]);
  useFrame(() => {
    const current = motion.current;
    const control = controls.current;
    if (!current || !control) return;
    const progress = Math.min(
      (performance.now() - current.startedAt) / current.durationMs,
      1,
    );
    const eased = easeInOutQuad(progress);
    camera.position.lerpVectors(current.fromCamera, current.toCamera, eased);
    control.target.lerpVectors(current.fromTarget, current.toTarget, eased);
    control.update();
    if (progress === 1) {
      motion.current = null;
      current.onComplete?.();
    }
  });
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={MAP_CAMERA_DAMPING_FACTOR}
      minDistance={2}
      maxDistance={45}
      enabled={!zoomedSystemId && !restoring}
      onStart={cancelMotion}
    />
  );
}

const StarMarker = memo(function StarMarker({
  system,
  selected,
  selectedSystem,
  known,
  status,
  speciesPresentations,
  active,
  hovered,
  captionOpacity,
  zoomed,
  entered,
  onCaptionActivate,
}: {
  system: StellarSystem;
  selected: boolean;
  selectedSystem: StellarSystem | undefined;
  known: boolean;
  status: NarrativeSystemStatus | undefined;
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>;
  active: boolean;
  hovered: boolean;
  captionOpacity: number | undefined;
  zoomed: boolean;
  entered: boolean;
  onCaptionActivate: (event: { clientX: number; clientY: number }) => void;
}) {
  const position = system.render_position;
  const selectedDistance = selectedSystem
    ? Math.hypot(
        system.position_pc.xg - selectedSystem.position_pc.xg,
        system.position_pc.yg - selectedSystem.position_pc.yg,
        system.position_pc.zg - selectedSystem.position_pc.zg,
      )
    : null;
  return (
    <group position={[position.x, position.y, position.z]}>
      {system.components.map((component, index) => {
        const radius = componentVisibleRadius(component, known);
        const optics = starOpticalVariation(
          component.id,
          component.visual.intensity,
        );
        const offset = componentOffset(
          component,
          index,
          system.components.length,
        );
        return (
          <Billboard key={component.id} position={offset} follow>
            {/* Picking is screen-space against the component centre, so this
                visible glyph does not participate in mesh raycasts. */}
            <mesh
              userData={{ systemId: system.id, componentId: component.id }}
              raycast={ignoreRaycast}
            >
              <planeGeometry args={[radius * 2, radius * 2]} />
              <shaderMaterial
                transparent
                depthWrite={false}
                side={DoubleSide}
                blending={AdditiveBlending}
                uniforms={{
                  uColor: {
                    value: new Color(
                      colorFamilyColor(component.visual.color_family),
                    ),
                  },
                  uIntensity: { value: component.visual.intensity },
                  uEmphasis: {
                    value:
                      zoomed && !entered
                        ? 0.08
                        : known
                          ? 1
                          : ASTRONOMY_CONTEXT_EMPHASIS,
                  },
                  uCoreHaloScale: {
                    value: known ? NARRATIVE_CORE_HALO_SCALE : 1,
                  },
                  uCoreHalo: {
                    value: new Vector4(
                      optics.coreRadius,
                      optics.haloRadius,
                      optics.haloFalloff,
                      optics.rayTipSoftness,
                    ),
                  },
                  uRays: {
                    value: new Vector4(
                      optics.primaryRayLength,
                      optics.primaryRayStrength,
                      optics.secondaryRayLength,
                      optics.secondaryRayStrength,
                    ),
                  },
                }}
                vertexShader="varying vec2 vUv; varying float vCameraDistance; void main() { vUv = uv; vCameraDistance = length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
                fragmentShader={STAR_SPRITE_FRAGMENT_SHADER}
              />
            </mesh>
          </Billboard>
        );
      })}
      {!zoomed && active && <NarrativeRing />}
      {!zoomed && selected && <SelectionFrame />}
      {!zoomed &&
        (hovered || selected || (captionOpacity !== undefined && known)) && (
          <Billboard position={[0, -0.5, 0]} follow raycast={ignoreRaycast}>
            <Html
              style={{ pointerEvents: "auto" }}
              zIndexRange={hovered ? [16_777_271, 16_777_271] : [16_777_270, 0]}
            >
              <div
                className={`narrative-map-label ${hovered ? "hovered" : ""}`}
                data-system-id={system.id}
                data-caption-opacity={captionOpacity ?? 1}
                style={{ opacity: captionOpacity ?? 1 }}
                onClick={(event) => {
                  // Synthetic clicks (tests) may not emit pointerup.
                  // Real taps also arrive here after pointerup; skip
                  // when that pointerup already handled this tap so
                  // onSelect fires once.
                  event.stopPropagation();
                  onCaptionActivate({
                    clientX: event.clientX,
                    clientY: event.clientY,
                  });
                }}
              >
                <span
                  className="narrative-map-label-name"
                  aria-hidden={hovered}
                >
                  {system.name}
                </span>
                <StatusRail
                  status={status}
                  speciesPresentations={speciesPresentations}
                  expanded={hovered}
                  expandedContent={
                    <div className="map-tooltip">
                      <div className="map-tooltip-header">
                        {system.name}
                        {selectedDistance !== null && (
                          <small>
                            {formatDistance(selectedDistance)} from{" "}
                            {selectedSystem?.name}
                          </small>
                        )}
                      </div>
                      <SystemStatusTooltip
                        status={status}
                        speciesPresentations={speciesPresentations}
                      />
                    </div>
                  }
                />
              </div>
            </Html>
          </Billboard>
        )}
    </group>
  );
});

const markerPaths = {
  colony: "/assets/system-markers/colony.svg",
  inhabited_homeworld: "/assets/system-markers/homeworld.svg",
  abandoned_homeworld: "/assets/system-markers/abandoned.svg",
  prominent_installation: "/assets/system-markers/installation.svg",
  possible_target: "/assets/system-markers/colony-target.svg",
} as const;

const statusRoleLabels: Record<
  NarrativeSystemStatus["pairs"][number]["role"],
  string
> = {
  inhabited_homeworld: "homeworld",
  prominent_installation: "prominent installation",
  colony: "colony",
  abandoned_homeworld: "abandoned homeworld",
};

function statusMaskStyle(path: string, colour?: string): CSSProperties {
  return {
    backgroundColor: colour,
    maskImage: `url("${path}")`,
    WebkitMaskImage: `url("${path}")`,
  };
}

function StatusPairGlyphs({
  pair,
  species,
}: {
  pair: NarrativeSystemStatus["pairs"][number];
  species: ResolvedSpeciesPresentation;
}) {
  return (
    <>
      <span
        className="system-status-glyph system-status-species-glyph"
        aria-hidden="true"
        style={statusMaskStyle(species.iconPath, species.colour)}
      />
      <span
        className="system-status-glyph system-status-role-glyph"
        aria-hidden="true"
        style={statusMaskStyle(markerPaths[pair.role])}
      />
    </>
  );
}

export function SystemStatusTooltip({
  status,
  speciesPresentations,
}: {
  status: NarrativeSystemStatus | undefined;
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>;
}) {
  if (!status) return null;
  return (
    <div className="map-tooltip-statuses" aria-label="System statuses">
      {status.pairs.map((pair) => {
        const species = speciesPresentations.get(pair.speciesId);
        if (!species) return null;
        const description = `${species.displayName} ${statusRoleLabels[pair.role]}`;
        return (
          <div
            className={`map-tooltip-status system-status-${pair.role}`}
            key={`${pair.speciesId}-${pair.role}`}
            role="img"
            aria-label={description}
          >
            <span className="map-tooltip-status-icons">
              <StatusPairGlyphs pair={pair} species={species} />
            </span>
            <span>{description}</span>
          </div>
        );
      })}
      {status.possibleColonyTarget && (
        <div
          className="map-tooltip-status"
          role="img"
          aria-label="Possible colony target"
        >
          <span
            className="system-status-glyph system-status-standalone target"
            aria-hidden="true"
            style={statusMaskStyle(markerPaths.possible_target)}
          />
          <span>Possible colony target</span>
        </div>
      )}
      {status.neutralProminentInstallation && (
        <div
          className="map-tooltip-status"
          role="img"
          aria-label="Prominent installation"
        >
          <span
            className="system-status-glyph system-status-standalone installation"
            aria-hidden="true"
            style={statusMaskStyle(markerPaths.prominent_installation)}
          />
          <span>Prominent installation</span>
        </div>
      )}
    </div>
  );
}

export function StatusRail({
  status,
  speciesPresentations,
  expanded = false,
  expandedContent,
}: {
  status: NarrativeSystemStatus | undefined;
  speciesPresentations: ReadonlyMap<string, ResolvedSpeciesPresentation>;
  expanded?: boolean;
  expandedContent?: ReactNode;
}) {
  if (!status && !expanded) return null;
  const label = (role: string) => role.replaceAll("_", " ");
  return (
    <div
      className={`system-status-rail ${expanded ? "expanded" : ""}`}
      role="group"
      aria-label="System status"
    >
      {expanded
        ? expandedContent
        : status?.pairs.map((pair) => {
            const species = speciesPresentations.get(pair.speciesId);
            if (!species) return null;
            return (
              <span
                className={`system-status-pair system-status-${pair.role}`}
                key={`${pair.speciesId}-${pair.role}`}
                role="img"
                aria-label={`${pair.speciesId}: ${label(pair.role)}`}
              >
                <StatusPairGlyphs pair={pair} species={species} />
              </span>
            );
          })}
      {!expanded && status && status.overflowCount > 0 && (
        <span
          className="system-status-overflow"
          role="img"
          aria-label={`${status.overflowCount} additional species statuses`}
        >
          +{status.overflowCount}
        </span>
      )}
      {!expanded && status?.possibleColonyTarget && (
        <span role="img" aria-label="Possible colony target">
          <span
            className="system-status-glyph system-status-standalone target"
            aria-hidden="true"
            style={statusMaskStyle(markerPaths.possible_target)}
          />
        </span>
      )}
      {!expanded && status?.neutralProminentInstallation && (
        <span role="img" aria-label="Prominent installation">
          <span
            className="system-status-glyph system-status-standalone installation"
            aria-hidden="true"
            style={statusMaskStyle(markerPaths.prominent_installation)}
          />
        </span>
      )}
    </div>
  );
}

function SegmentedRing({
  radius,
  color,
}: {
  radius: [number, number];
  color: string;
}) {
  return (
    <Billboard follow raycast={ignoreRaycast}>
      {narrativeRingSegments(radius[0], radius[1]).map((points, index) => {
        return (
          <Line
            key={index}
            points={points}
            color={color}
            lineWidth={1}
            transparent
            opacity={0.9}
            raycast={ignoreRaycast}
          />
        );
      })}
    </Billboard>
  );
}

function NarrativeRing() {
  const geometry = narrativeMarkerGeometry(true);
  return (
    <>
      <SegmentedRing
        radius={geometry.ringRadii[0]!}
        color={NARRATIVE_MARKER_COLOR}
      />
      <Billboard follow raycast={ignoreRaycast}>
        <SegmentedRing
          radius={geometry.ringRadii[1]!}
          color={NARRATIVE_MARKER_COLOR}
        />
        <Line
          points={[
            [0, geometry.tick![0], 0],
            [0, geometry.tick![1], 0],
          ]}
          color={NARRATIVE_MARKER_COLOR}
          lineWidth={1}
          raycast={ignoreRaycast}
        />
      </Billboard>
    </>
  );
}

function SelectionFrame() {
  const half = 0.34;
  const corner = 0.07;
  const segments = selectionFrameSegments(half, corner);
  return (
    <Billboard follow>
      {segments.map((segment, index) => (
        <Line
          key={index}
          points={[
            [segment[0]!, segment[1]!, segment[2]!],
            [segment[3]!, segment[4]!, segment[5]!],
            [segment[6]!, segment[7]!, segment[8]!],
          ]}
          color={NARRATIVE_MARKER_COLOR}
          transparent
          opacity={0.92}
          raycast={ignoreRaycast}
        />
      ))}
    </Billboard>
  );
}

function CameraScaleReporter({
  onScaleChange,
}: {
  onScaleChange: (scale: MapScale) => void;
}) {
  const { camera, size } = useThree();
  const controls = useThree(
    (state) => state.controls as OrbitControlsImpl | null,
  );
  const lastScale = useRef("");
  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const focus = controls?.target ?? { x: 0, y: 0, z: 0 };
    const worldWidthPc = perspectiveWorldWidthAtTarget(
      camera.position,
      focus,
      camera.getEffectiveFOV(),
      size.width / size.height,
    );
    const { displayDistance, pixelWidth } = calculateMapScale(
      worldWidthPc,
      size.width,
    );
    const label = `${displayDistance.toLocaleString(undefined, {
      maximumFractionDigits: 4,
    })} ${DISPLAY_DISTANCE_UNIT}`;
    const next = `${label}:${pixelWidth}`;
    if (next !== lastScale.current) {
      lastScale.current = next;
      onScaleChange({ label, pixelWidth });
    }
  });
  return null;
}

function CaptionController({
  systems,
  knownSystemIds,
  systemStatuses,
  activeSystemIds,
  selectedId,
  hoveredId,
  onChange,
}: {
  systems: readonly StellarSystem[];
  knownSystemIds: ReadonlySet<string>;
  systemStatuses: ReadonlyMap<string, NarrativeSystemStatus>;
  activeSystemIds: ReadonlySet<string>;
  selectedId: string | null;
  hoveredId: string | null;
  onChange: (opacities: ReadonlyMap<string, number>) => void;
}) {
  const { camera, size } = useThree();
  const last = useRef(0);
  const previous = useRef("");
  useFrame(() => {
    if (performance.now() - last.current < 120) return;
    last.current = performance.now();
    const candidates = systems
      .filter(
        (system) =>
          knownSystemIds.has(system.id) ||
          system.id === selectedId ||
          system.id === hoveredId,
      )
      .map((system) => {
        const point = new Vector3(
          system.render_position.x,
          system.render_position.y,
          system.render_position.z,
        ).project(camera);
        const priority =
          system.id === selectedId
            ? 3
            : system.id === hoveredId
              ? 2
              : activeSystemIds.has(system.id)
                ? 1
                : 0;
        return {
          id: system.id,
          priority,
          x: (point.x * 0.5 + 0.5) * size.width,
          y: (-point.y * 0.5 + 0.5) * size.height,
          depth: point.z,
          width: (() => {
            const status = systemStatuses.get(system.id);
            if (!status) return 144;
            return (
              144 +
              status.pairs.length * 38 +
              (status.overflowCount ? 20 : 0) +
              (status.possibleColonyTarget ? 18 : 0) +
              (status.neutralProminentInstallation ? 18 : 0)
            );
          })(),
          height: systemStatuses.has(system.id) ? 56 : 26,
          visible:
            point.x >= -1 &&
            point.x <= 1 &&
            point.y >= -1 &&
            point.y <= 1 &&
            point.z >= -1 &&
            point.z <= 1,
        };
      });
    const opacities = resolveCaptionOpacities(candidates);
    const key = [...opacities]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([id, opacity]) => `${id}:${opacity}`)
      .join("\u0000");
    if (key !== previous.current) {
      previous.current = key;
      onChange(opacities);
    }
  });
  return null;
}

function Scene({
  systems,
  selectedId,
  knownSystemIds,
  systemStatuses,
  speciesPresentations,
  activeSystemIds,
  travelLegs = [],
  explorationCorridors = [],
  travelSystems = systems,
  resetToken,
  zoomedSystemId,
  onSelect,
  onComponentSelect,
  onDeselect,
  onReady,
  onScaleChange,
  interactionsLocked,
  isInteractionLocked,
  onCameraRestoringChange,
}: SceneProps) {
  useEffect(onReady, [onReady]);
  const { camera, gl } = useThree();
  const selected = systems.find((system) => system.id === selectedId);
  const zoomed = zoomedSystemId !== null;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const pickGesture = useRef(createPickGesture());
  const captionClickDedupe = useRef(createCaptionClickDedupe());
  useEffect(() => {
    const canvas = gl.domElement;
    const pickOptions = () => ({
      locked: interactionsLocked,
      zoomedSystemId,
    });
    const candidatesAt = () =>
      mapPickCandidates(
        systems,
        camera as PerspectiveCamera,
        canvas.getBoundingClientRect(),
        pickOptions(),
      );
    const updateHover = (event: PointerEvent) => {
      if (zoomed || interactionsLocked) {
        setHoveredId(null);
        return;
      }
      const bounds = canvas.getBoundingClientRect();
      const insideCanvas =
        event.clientX >= bounds.left &&
        event.clientX <= bounds.right &&
        event.clientY >= bounds.top &&
        event.clientY <= bounds.bottom;
      const captionId = captionSystemIdAt(event.clientX, event.clientY);
      const expandedId = [
        ...document.querySelectorAll<HTMLElement>(
          ".narrative-map-label.hovered",
        ),
      ].find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return (
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        );
      })?.dataset.systemId;
      // Keep an open tooltip under the pointer so it stays usable, even if
      // another star's centre is within pick range. Picks still prefer the
      // nearest centre (see pointerup / caption click).
      if (expandedId) {
        setHoveredId(expandedId);
        return;
      }
      const star = nearestScreenPick(
        candidatesAt(),
        { x: event.clientX, y: event.clientY },
        pointerPickRadiusPx(isCoarsePointer()),
      );
      if (star) {
        setHoveredId(star.systemId);
        return;
      }
      if (captionId) {
        setHoveredId(captionId);
        return;
      }
      if (!insideCanvas) {
        setHoveredId(null);
        return;
      }
      setHoveredId(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      pickGesture.current.pointerDown(
        { id: event.pointerId, x: event.clientX, y: event.clientY },
        isMapPointerTarget(event.target, canvas),
      );
    };
    const onPointerUp = (event: PointerEvent) => {
      const { mayPickFrom, tracked } = pickGesture.current.pointerUp(
        event.pointerId,
      );
      if (tracked) {
        captionClickDedupe.current.rememberPointerUp(performance.now());
      }
      if (!mayPickFrom) return;
      if (isInteractionLocked()) return;
      if (
        pointerMovedBeyondPickThreshold(
          { x: mayPickFrom.x, y: mayPickFrom.y },
          { x: event.clientX, y: event.clientY },
        )
      ) {
        return;
      }
      const star = nearestScreenPick(
        candidatesAt(),
        { x: event.clientX, y: event.clientY },
        pointerPickRadiusPx(isCoarsePointer()),
      );
      if (zoomed) {
        if (star) onComponentSelect(star.componentId);
        return;
      }
      if (star) {
        onSelect(star.systemId);
        return;
      }
      const captionId = captionSystemIdAt(event.clientX, event.clientY);
      if (captionId) {
        onSelect(captionId);
        return;
      }
      const bounds = canvas.getBoundingClientRect();
      const insideCanvas =
        event.clientX >= bounds.left &&
        event.clientX <= bounds.right &&
        event.clientY >= bounds.top &&
        event.clientY <= bounds.bottom;
      if (insideCanvas) onDeselect();
    };
    const onPointerCancel = (event: PointerEvent) => {
      pickGesture.current.pointerCancel(event.pointerId);
    };
    const clearHover = () => setHoveredId(null);
    const clearHoverOnWindowExit = (event: PointerEvent) => {
      if (event.relatedTarget === null) clearHover();
    };
    window.addEventListener("pointermove", updateHover, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerCancel, true);
    window.addEventListener("pointerout", clearHoverOnWindowExit, true);
    window.addEventListener("blur", clearHover);
    return () => {
      window.removeEventListener("pointermove", updateHover, { capture: true });
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerCancel, true);
      window.removeEventListener("pointerout", clearHoverOnWindowExit, true);
      window.removeEventListener("blur", clearHover);
    };
  }, [
    camera,
    gl,
    interactionsLocked,
    isInteractionLocked,
    onComponentSelect,
    onDeselect,
    onSelect,
    systems,
    zoomed,
    zoomedSystemId,
  ]);
  const [captionOpacities, setCaptionOpacities] = useState<
    ReadonlyMap<string, number>
  >(new Map());
  return (
    <>
      <color attach="background" args={["#050812"]} />
      {/* Scene assets load inside their own boundaries, so a pending texture
          or font never reaches <Canvas>, which would rethrow it to the app
          root and hold up every app update until it arrives
          (BOB-20261120-Y9W13K). Each part simply appears once loaded. */}
      <Suspense fallback={null}>
        <GalacticStarfield />
      </Suspense>
      <ambientLight intensity={0.7} />
      {!zoomed && <GalacticPlaneGrid />}
      {!zoomed && explorationCorridors.length > 0 && (
        <ExplorationCorridors
          systems={travelSystems}
          corridors={explorationCorridors}
        />
      )}
      {!zoomed && travelLegs.length > 0 && (
        <TravelRoutes systems={travelSystems} legs={travelLegs} />
      )}
      {!zoomed && (
        <Suspense fallback={null}>
          <Text
            position={[16, 0.04, 0]}
            font={notoSansRegularUrl}
            fontSize={0.13}
            color="#536986"
            anchorX="center"
          >
            Galactic center · +Xg
          </Text>
          <Text
            position={[0, 8, 0]}
            font={notoSansRegularUrl}
            fontSize={0.13}
            color="#536986"
            anchorX="center"
          >
            Galactic north · +Zg
          </Text>
        </Suspense>
      )}
      <group>
        {systems.map((system) => (
          <StarMarker
            key={system.id}
            system={system}
            selected={selectedId === system.id}
            selectedSystem={selected}
            known={knownSystemIds.has(system.id)}
            status={systemStatuses.get(system.id)}
            speciesPresentations={speciesPresentations}
            active={activeSystemIds.has(system.id)}
            hovered={hoveredId === system.id}
            captionOpacity={captionOpacities.get(system.id)}
            zoomed={zoomed}
            entered={system.id === zoomedSystemId}
            onCaptionActivate={({ clientX, clientY }) => {
              if (isInteractionLocked()) return;
              if (captionClickDedupe.current.shouldSkip(performance.now())) {
                return;
              }
              const star = nearestScreenPick(
                mapPickCandidates(
                  systems,
                  camera as PerspectiveCamera,
                  gl.domElement.getBoundingClientRect(),
                  { locked: false, zoomedSystemId },
                ),
                { x: clientX, y: clientY },
                pointerPickRadiusPx(isCoarsePointer()),
              );
              if (star) onSelect(star.systemId);
              else onSelect(system.id);
            }}
          />
        ))}
      </group>
      <CameraController
        resetToken={resetToken}
        selected={selected}
        systems={systems}
        knownSystemIds={knownSystemIds}
        activeSystemIds={activeSystemIds}
        zoomedSystemId={zoomedSystemId}
        restoring={interactionsLocked}
        onRestoringChange={onCameraRestoringChange}
      />
      {!zoomed && <CameraScaleReporter onScaleChange={onScaleChange} />}
      {!zoomed && (
        <CaptionController
          systems={systems}
          knownSystemIds={knownSystemIds}
          systemStatuses={systemStatuses}
          activeSystemIds={activeSystemIds}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onChange={setCaptionOpacities}
        />
      )}
    </>
  );
}

export function StarMap({ onDeselect, ...props }: MapSceneProps) {
  const [cameraRestoring, setCameraRestoring] = useState(false);
  const cameraRestoringRef = useRef(false);
  const onCameraRestoringChange = useCallback((restoring: boolean) => {
    cameraRestoringRef.current = restoring;
    setCameraRestoring(restoring);
  }, []);
  const isInteractionLocked = useCallback(() => cameraRestoringRef.current, []);
  return (
    <Canvas
      camera={{
        position: DEFAULT_CAMERA_DIRECTION,
        fov: MAP_CAMERA_FOV_DEGREES,
      }}
      dpr={[1, 1.8]}
      data-testid="star-map-canvas"
      data-galactic-starfield="permanent"
      data-star-sprite="expressive-hybrid"
      data-component-render-calls="1"
      data-context-emphasis={ASTRONOMY_CONTEXT_EMPHASIS}
      data-known-core-halo-scale={NARRATIVE_CORE_HALO_SCALE}
      data-known-visible-footprint-scale={NARRATIVE_VISIBLE_FOOTPRINT_SCALE}
      data-known-marker="caption-only"
      data-active-marker="double-segmented-ring-and-tick"
      data-hover-marker="tooltip"
      data-grid="whisper"
    >
      <Scene
        {...props}
        onDeselect={onDeselect}
        interactionsLocked={cameraRestoring}
        isInteractionLocked={isInteractionLocked}
        onCameraRestoringChange={onCameraRestoringChange}
      />
    </Canvas>
  );
}
