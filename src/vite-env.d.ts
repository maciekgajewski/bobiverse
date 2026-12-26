/// <reference types="vite/client" />

interface Bob034MapPerformanceSnapshot {
  camera: [number, number, number];
  target: [number, number, number];
  controlsEnabled: boolean;
  cameraTransitionActive: boolean;
  restorePending: boolean;
  framingRevision: number;
  capturedCamera: [number, number, number] | null;
  capturedTarget: [number, number, number] | null;
}

interface Bob034MapPerformanceBridge {
  snapshot: () => Bob034MapPerformanceSnapshot;
  screenPoint: (systemId: string) => { x: number; y: number };
  fixture: {
    systemIds: string[];
    componentIds: string[];
    knownSystemIds: string[];
    activeSystemIds: string[];
  };
  /** Screen centre and radii (px) of one component's visible and click quads. */
  componentScreenRadii: (componentId: string) => {
    x: number;
    y: number;
    visibleRadiusPx: number;
    pickRadiusPx: number;
  };
  /** Place the camera at a distance along the current view direction. */
  setCameraDistance: (distance: number) => void;
  /** Renderer and scene-material counters for render-churn regression tests. */
  renderStats: () => {
    programs: number;
    drawCalls: number;
    materials: number;
    materialVersionSum: number;
    twoPassMaterials: number;
  };
  renderer: () => string;
}

interface Window {
  /** ADR-0045 task 7: playback map layers, for e2e. */
  __bobPlaybackMap?: {
    status: string;
    position: number | null;
    reducedMotion?: boolean;
    sampledPosition?: number | null;
    ships: { journey: string; progress: number; position: number[] }[];
    lanes: { corridor: string; drawn: number }[];
    effects: { kind: string; progress: number }[];
  };

  /** PDM-33 Bob exploration layer, for e2e. */
  __bobExplorationLayerPresentation?: {
    corridorCount: number;
    sharedCorridors: number;
    curvedCorridors: number;
    /** ADR-0038: corridors drawn (not covered by the visible route). */
    renderedCorridors: number;
    skippedCorridors: number;
    inTransitCorridors: number;
    /** 1, or 0.45 under a visible route. */
    emphasis: number;
    pulseLayers: number;
    chevrons: number;
  };
  /** ADR-0038: the pickable travel lines projected to CSS px, for e2e. */
  __bobTravelLines?: () => {
    id: string;
    layer: "route" | "exploration";
    points: ({ x: number; y: number } | null)[];
  }[];
  __bob034MapPerformance?: Bob034MapPerformanceBridge;
  __bobTravelRoutePresentation?: {
    legCount: number;
    pulseLayers: number;
    chevrons: number;
    /** ADR-0037 non-direct legs. */
    curvedLegs: number;
    courseChanges: number;
    inTransitLegs: number;
  };
}

declare module "troika-three-text" {
  export function configureTextBuilder(config: {
    defaultFontURL?: string | null;
    unicodeFontsURL?: string | null;
    sdfGlyphSize?: number;
    useWorker?: boolean;
  }): void;
}
