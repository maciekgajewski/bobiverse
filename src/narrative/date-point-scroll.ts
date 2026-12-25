/**
 * Nearest scroll position to FROM at which neither edge of the viewport
 * cuts through a label (Maciej, 24 December 2026: no label is clipped).
 * CSS start snapping aligns the left edge only, so the right edge can still
 * fall inside a label; this nudges the settled position to the closest safe
 * one. Returns FROM when it is already safe.
 */
export function nearestUnclippedScroll(
  from: number,
  maxScroll: number,
  viewportWidth: number,
  labels: readonly (readonly [number, number])[],
): number {
  // Browsers can lay out and scroll at fractional pixels (Firefox keeps
  // sub-pixel scroll offsets), so keep a 1 px margin around each label.
  const cuts = (edge: number) =>
    labels.some(([start, end]) => start < edge + 0.5 && end > edge - 0.5);
  const safe = (s: number) => !cuts(s) && !cuts(s + viewportWidth);
  const clamp = (s: number) => Math.max(0, Math.min(maxScroll, s));
  const start = clamp(from);
  if (safe(start)) return start;
  // Candidate positions: just outside each label edge, for either viewport edge.
  const candidates = new Set<number>();
  for (const [labelStart, labelEnd] of labels) {
    for (const edge of [labelStart, labelEnd]) {
      candidates.add(clamp(edge + 1.5));
      candidates.add(clamp(edge - 1.5));
      candidates.add(clamp(edge - viewportWidth + 1.5));
      candidates.add(clamp(edge - viewportWidth - 1.5));
    }
  }
  // Year markers sit in the narrow gap between neighbouring date labels, so
  // the safe position can be the middle of that gap rather than 1.5 px past
  // an edge.
  const edges = labels
    .flatMap(([start, end]) => [start, end])
    .sort((a, b) => a - b);
  for (let index = 0; index < edges.length - 1; index += 1) {
    const middle = (edges[index]! + edges[index + 1]!) / 2;
    candidates.add(clamp(middle));
    candidates.add(clamp(middle - viewportWidth));
  }
  let best = start;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - start);
    if (distance < bestDistance && safe(candidate)) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}
