import { describe, expect, it } from "vitest";
import {
  stepReducedMotion,
  type ReducedMotionState,
} from "../../src/playback/reduced-motion";

describe("reduced-motion still-frame sampling (ADR-0045 §6)", () => {
  it("snaps fractional positions to the reached animation point when reduced", () => {
    const initial: ReducedMotionState = {
      shownReduced: true,
      shownIndex: null,
    };
    const r1 = stepReducedMotion(initial, true, 2.0, true);
    expect(r1.sampledPosition).toBe(2);
    expect(r1.state).toEqual({ shownReduced: true, shownIndex: 2 });

    const r2 = stepReducedMotion(r1.state, true, 2.65, true);
    expect(r2.sampledPosition).toBe(2);
    expect(r2.state).toEqual({ shownReduced: true, shownIndex: 2 });

    const r3 = stepReducedMotion(r2.state, true, 3.01, true);
    expect(r3.sampledPosition).toBe(3);
    expect(r3.state).toEqual({ shownReduced: true, shownIndex: 3 });
  });

  it("passes fractional positions through when reduced motion is off", () => {
    const initial: ReducedMotionState = {
      shownReduced: false,
      shownIndex: null,
    };
    const r1 = stepReducedMotion(initial, true, 4.35, false);
    expect(r1.sampledPosition).toBe(4.35);
    expect(r1.state).toEqual({ shownReduced: false, shownIndex: 4 });
  });

  it("defers a mid-playback preference change until the next animation point", () => {
    let state: ReducedMotionState = { shownReduced: false, shownIndex: null };
    const r1 = stepReducedMotion(state, true, 1.2, false);
    state = r1.state;
    expect(r1.sampledPosition).toBe(1.2);

    // Preference flips to reduce while still on animation point 1.
    const r2 = stepReducedMotion(state, true, 1.75, true);
    state = r2.state;
    expect(r2.state.shownReduced).toBe(false);
    expect(r2.sampledPosition).toBe(1.75);

    // Reaching animation point 2 applies the new preference.
    const r3 = stepReducedMotion(state, true, 2.1, true);
    state = r3.state;
    expect(r3.state.shownReduced).toBe(true);
    expect(r3.sampledPosition).toBe(2);

    // Flipping back to full motion while on point 2 waits until point 3 (or step back to 1).
    const r4 = stepReducedMotion(state, true, 2.8, false);
    state = r4.state;
    expect(r4.state.shownReduced).toBe(true);
    expect(r4.sampledPosition).toBe(2);

    const r5 = stepReducedMotion(state, true, 1.0, false);
    expect(r5.state.shownReduced).toBe(false);
    expect(r5.sampledPosition).toBe(1.0);
  });

  it("resets and adopts the live preference when playback is idle", () => {
    const r = stepReducedMotion(
      { shownReduced: false, shownIndex: 3 },
      false,
      3.5,
      true,
    );
    expect(r.sampledPosition).toBeNull();
    expect(r.state).toEqual({ shownReduced: true, shownIndex: null });
  });
});
