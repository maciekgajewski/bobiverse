/**
 * Reduced-motion still-frame state machine for playback map layers
 * (ADR-0045 §6).
 *
 * When `prefers-reduced-motion: reduce` is active, playback samples one
 * settled still frame per animation point (`Math.floor(position + 1e-9)`)
 * instead of gliding between points. A live preference change mid-playback
 * takes effect when the next animation point is reached.
 */
export interface ReducedMotionState {
  shownReduced: boolean;
  shownIndex: number | null;
}

export function stepReducedMotion(
  state: ReducedMotionState,
  active: boolean,
  position: number,
  prefersReduced: boolean,
): { state: ReducedMotionState; sampledPosition: number | null } {
  if (!active) {
    return {
      state: { shownReduced: prefersReduced, shownIndex: null },
      sampledPosition: null,
    };
  }
  const index = Math.floor(position + 1e-9);
  let shownReduced = state.shownReduced;
  if (shownReduced !== prefersReduced) {
    const nextPoint = state.shownIndex === null || index !== state.shownIndex;
    if (nextPoint) shownReduced = prefersReduced;
  }
  return {
    state: { shownReduced, shownIndex: index },
    sampledPosition: shownReduced ? index : position,
  };
}
