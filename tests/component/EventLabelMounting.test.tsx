import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { OutsideEventLayers } from "../../src/components/OutsideEventLayers";
import { PlaybackMapLayers } from "../../src/components/PlaybackMapLayers";
import {
  mountedOutsideLabels,
  mountedPlaybackLabels,
  type EventLabel,
} from "../../src/playback/discovery";
import { buildAnimationChain } from "../../src/narrative/animation-points";
import {
  preparePlaybackChain,
  type PlaybackEngine,
} from "../../src/narrative/playback-engine";
import { narrativeCorpus } from "../../src/narrative/runtime";
import { nearbySystems } from "../../src/domain/data";

// ADR-0045 amendment, task B: hidden or out-of-window events are not mounted,
// so hidden rings add no materials and hidden label text is not in the DOM.

const frames = vi.hoisted(() => [] as (() => void)[]);

vi.mock("@react-three/fiber", () => ({
  useFrame: (callback: () => void) => {
    frames.push(callback);
  },
}));

vi.mock("@react-three/drei", () => ({
  Html: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Billboard: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

const systems = nearbySystems?.systems ?? [];
const astronomyId = systems[0]!.id;

function label(
  n: number,
  index: number,
  extra: Partial<EventLabel> = {},
): EventLabel {
  return {
    index,
    kind: "battle",
    eventId: "event-" + n,
    name: "Label " + n,
    datePoint: "date-" + n,
    chapter: "chapter-" + n,
    astronomyId,
    ...extra,
  };
}

function runFrames() {
  act(() => {
    for (const frame of frames.slice()) frame();
  });
}

afterEach(() => {
  cleanup();
  frames.length = 0;
});

describe("mounted label sets", () => {
  const labels = [label(1, 2), label(2, 5), label(3, 8)];

  it("outside playback mounts only labels shown at the current As of or chapter", () => {
    expect(
      mountedOutsideLabels(
        labels,
        { mode: "date", asOfDatePoint: "date-2", viewChapter: null },
        false,
      ).map((l) => l.eventId),
    ).toEqual(["event-2"]);
    expect(
      mountedOutsideLabels(
        labels,
        { mode: "chapter", asOfDatePoint: null, viewChapter: "chapter-3" },
        false,
      ).map((l) => l.eventId),
    ).toEqual(["event-3"]);
    expect(
      mountedOutsideLabels(
        labels,
        { mode: "date", asOfDatePoint: "elsewhere", viewChapter: null },
        false,
      ),
    ).toEqual([]);
  });

  it("outside playback mounts nothing while playback is active", () => {
    expect(
      mountedOutsideLabels(
        labels,
        { mode: "date", asOfDatePoint: "date-2", viewChapter: null },
        true,
      ),
    ).toEqual([]);
  });

  it("during playback mounts only labels inside their show and fade window", () => {
    const ids = (k: number, reduced = false) =>
      mountedPlaybackLabels(labels, k, true, reduced).map((l) => l.eventId);
    expect(ids(0)).toEqual([]);
    expect(ids(1.5)).toEqual(["event-1"]);
    expect(ids(3)).toEqual(["event-1"]);
    expect(ids(4)).toEqual(["event-2"]);
    expect(ids(5, true)).toEqual(["event-2"]);
    expect(ids(6, true)).toEqual([]);
    expect(mountedPlaybackLabels(labels, 2, false, false)).toEqual([]);
  });
});

describe("OutsideEventLayers DOM", () => {
  const labels = [label(1, 2), label(2, 5)];
  const known = new Set(systems.map((system) => system.id));

  function show(
    outside: {
      mode: "chapter" | "date";
      asOfDatePoint: string | null;
      viewChapter: string | null;
    },
    status = "idle",
  ) {
    const engineRef = {
      current: { currentStatus: status } as unknown as PlaybackEngine,
    };
    const view = render(
      <OutsideEventLayers
        labels={labels}
        outside={outside}
        engineRef={engineRef}
        systems={systems}
        knownSystemIds={known}
      />,
    );
    runFrames();
    return view;
  }

  it("renders the shown event and leaves hidden label text out of the DOM", () => {
    const { container } = show({
      mode: "date",
      asOfDatePoint: "date-1",
      viewChapter: null,
    });
    expect(container.textContent).toContain("Label 1");
    expect(container.textContent).not.toContain("Label 2");
    expect(container.querySelectorAll("mesh")).toHaveLength(2);
  });

  it("renders nothing when no event is shown", () => {
    const { container } = show({
      mode: "chapter",
      asOfDatePoint: null,
      viewChapter: "chapter-none",
    });
    expect(
      container.querySelectorAll("[data-testid=playback-event-label]"),
    ).toHaveLength(0);
    expect(container.textContent).toBe("");
    expect(container.querySelectorAll("mesh")).toHaveLength(0);
  });

  it("does not render a shown event whose star is not known on the map", () => {
    const engineRef = {
      current: { currentStatus: "idle" } as unknown as PlaybackEngine,
    };
    const { container } = render(
      <OutsideEventLayers
        labels={labels}
        outside={{ mode: "date", asOfDatePoint: "date-1", viewChapter: null }}
        engineRef={engineRef}
        systems={systems}
        knownSystemIds={new Set(systems.slice(1).map((system) => system.id))}
      />,
    );
    runFrames();
    expect(container.textContent).not.toContain("Label 1");
    expect(
      container.querySelectorAll("[data-testid=playback-event-label]"),
    ).toHaveLength(0);
  });

  it("renders nothing while playback is active", () => {
    const { container } = show(
      { mode: "date", asOfDatePoint: "date-1", viewChapter: null },
      "playing",
    );
    expect(container.textContent).toBe("");
  });
});

describe("PlaybackMapLayers DOM", () => {
  const built = buildAnimationChain(narrativeCorpus!, "4.67", {
    positions: new Map(
      systems.map((system) => [
        system.id,
        {
          x: system.position_pc.xg,
          y: system.position_pc.yg,
          z: system.position_pc.zg,
        },
      ]),
    ),
  });
  const chain = preparePlaybackChain(built.document.points, []);
  const labels = [label(1, 2), label(2, 6)];

  function engine(status: string, position: number) {
    return {
      current: {
        currentStatus: status,
        view: () => ({ position }),
      } as unknown as PlaybackEngine,
    };
  }

  it("mounts a label only inside its window and removes it afterwards", () => {
    const engineRef = engine("playing", 0);
    const { container } = render(
      <PlaybackMapLayers
        chain={chain}
        engineRef={engineRef}
        legs={[]}
        astronomyByLocation={new Map()}
        systems={systems}
        eventLabels={labels}
      />,
    );
    runFrames();
    expect(container.textContent).not.toContain("Label 1");
    expect(container.textContent).not.toContain("Label 2");

    engineRef.current = engine("playing", 2).current;
    runFrames();
    expect(container.textContent).toContain("Label 1");
    expect(container.textContent).not.toContain("Label 2");

    engineRef.current = engine("playing", 3.5).current;
    runFrames();
    expect(container.textContent).toContain("Label 1");

    engineRef.current = engine("playing", 4).current;
    runFrames();
    expect(container.textContent).not.toContain("Label 1");

    engineRef.current = engine("idle", 6).current;
    runFrames();
    expect(
      container.querySelectorAll("[data-testid=playback-event-label]"),
    ).toHaveLength(0);
  });
});
