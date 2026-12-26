import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0038: hovering and clicking travel lines (the Bob travels layer and a
// journey's route), the Journey card, Back, and star-over-line priority.

async function seed(page: Page) {
  await page.addInitScript(
    ([seen, state]) => {
      if (window.sessionStorage.getItem("travel-lines-seeded")) return;
      window.sessionStorage.setItem("travel-lines-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", seen);
      window.localStorage.setItem("bobiverse.app-state.v2", state);
    },
    [
      NEWEST_RELEASE_NOTES_VERSION,
      JSON.stringify({
        furthestChapterRead: "1.27",
        viewChapter: "1.27",
        displayDate: "2165-04",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
        mapLayers: { bobTravels: true },
      }),
    ] as const,
  );
}

// Waits until the camera is at rest: no transition and unchanged for eight
// consecutive frames.
async function settleMapCamera(page: Page) {
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const bridge = window.__bob034MapPerformance!;
        const distance = (
          a: [number, number, number],
          b: [number, number, number],
        ) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        let previous = bridge.snapshot();
        let stable = 0;
        const started = performance.now();
        const sample = () => {
          const current = bridge.snapshot();
          stable =
            !current.restorePending &&
            distance(previous.camera, current.camera) < 1e-5 &&
            distance(previous.target, current.target) < 1e-5
              ? stable + 1
              : 0;
          previous = current;
          if (!current.cameraTransitionActive && stable >= 8) {
            resolve();
            return;
          }
          if (performance.now() - started > 8000) {
            reject(new Error("camera did not settle"));
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
  return page.evaluate(() => window.__bob034MapPerformance!.snapshot());
}

function expectSameView(
  before: { camera: number[]; target: number[]; framingRevision: number },
  after: { camera: number[]; target: number[]; framingRevision: number },
) {
  expect(after.framingRevision).toBe(before.framingRevision);
  after.camera.forEach((value, axis) =>
    expect(value).toBeCloseTo(before.camera[axis]!, 3),
  );
  after.target.forEach((value, axis) =>
    expect(value).toBeCloseTo(before.target[axis]!, 3),
  );
}

/**
 * A point on a drawn line of `layer`, inside the canvas, on no caption or
 * panel, and outside every star's pick radius, so only the line can win.
 */
async function linePoint(page: Page, layer: "route" | "exploration") {
  await page.waitForFunction(
    (wanted) =>
      (window.__bobTravelLines?.() ?? []).some((line) => line.layer === wanted),
    layer,
  );
  return page.evaluate((wanted) => {
    const bridge = window.__bob034MapPerformance!;
    const canvas = document.querySelector<HTMLElement>(
      '[data-testid="star-map-canvas"] canvas',
    )!;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const stars = bridge.fixture.componentIds.map((componentId) => {
      const radii = bridge.componentScreenRadii(componentId);
      return {
        x: radii.x,
        y: radii.y,
        radius: Math.max(coarse ? 22 : 10, radii.pickRadiusPx) + 4,
      };
    });
    const lines = window.__bobTravelLines!();
    for (const line of lines.filter(
      (candidate) => candidate.layer === wanted,
    )) {
      const points = line.points;
      for (let index = 1; index < points.length; index += 1) {
        const start = points[index - 1];
        const end = points[index];
        if (!start || !end) continue;
        for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]) {
          const x = start.x + (end.x - start.x) * t;
          const y = start.y + (end.y - start.y) * t;
          if (document.elementFromPoint(x, y) !== canvas) continue;
          if (
            stars.some(
              (star) => Math.hypot(star.x - x, star.y - y) <= star.radius,
            )
          )
            continue;
          return { id: line.id, x, y, start: points.find(Boolean)! };
        }
      }
    }
    return null;
  }, layer);
}

function inspector(page: Page) {
  return page.getByRole("complementary", { name: "Object inspector" });
}

async function openHome(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seed(page);
  await page.goto("/");
  await page.waitForFunction(
    () => (window.__bobExplorationLayerPresentation?.corridorCount ?? 0) > 0,
  );
  await settleMapCamera(page);
  // Closer than the opening fit, so the 1.27 corridors are long enough to
  // have stretches clear of stars and captions.
  await page.evaluate(() =>
    window.__bob034MapPerformance!.setCameraDistance(12),
  );
  return settleMapCamera(page);
}

test("hovering a Bob travels corridor shows its tooltip and a pointer cursor @smoke", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openHome(page);
  const point = await linePoint(page, "exploration");
  expect(point, "an exploration line should be clear of stars").not.toBeNull();
  await page.mouse.move(point!.x, point!.y);
  const tooltip = page.locator(".travel-tooltip");
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveAttribute("data-travel-id", point!.id);
  await expect(tooltip).toHaveAttribute("data-travel-layer", "exploration");
  await expect(tooltip).toContainText("→");
  await expect(tooltip).toContainText(/Chapter \d+\.\d+|In transit/);
  await expect(page.getByTestId("star-map-canvas")).toHaveCSS(
    "cursor",
    "pointer",
  );
  // Away from the line (top-left corner of the map), it goes.
  await page.mouse.move(point!.x + 400, 2);
  await expect(tooltip).toHaveCount(0);
});

test("clicking a corridor and then a route line opens Journey cards without moving the camera; links and Back work", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const before = await openHome(page);
  const presentation = await page.evaluate(
    () => window.__bobExplorationLayerPresentation!,
  );
  expect(presentation.emphasis).toBe(1);
  expect(presentation.skippedCorridors).toBe(0);
  expect(presentation.pulseLayers).toBe(0);
  expect(presentation.chevrons).toBe(
    presentation.inTransitCorridors +
      (presentation.renderedCorridors - presentation.inTransitCorridors) * 2,
  );

  const corridor = await linePoint(page, "exploration");
  expect(corridor).not.toBeNull();
  await page.mouse.click(corridor!.x, corridor!.y);
  const card = inspector(page).locator(".journey-details");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-journey-id", corridor!.id);
  await expect(card.getByRole("heading", { level: 2 })).toContainText("→");
  expectSameView(before, await settleMapCamera(page));

  // The open journey draws its traveller's legs as the route: the corridor it
  // covers is skipped and the rest are muted.
  await page.waitForFunction(
    () => window.__bobExplorationLayerPresentation?.emphasis === 0.45,
  );
  expect(
    await page.evaluate(
      () => window.__bobExplorationLayerPresentation!.skippedCorridors,
    ),
  ).toBeGreaterThan(0);

  // A traveller link opens the character; Back returns to the journey.
  const traveller = card.locator(".journey-travellers button").first();
  const travellerName = (await traveller.textContent())!.trim();
  await traveller.click();
  await expect(inspector(page).locator(".journey-details")).toHaveCount(0);
  await expect(
    inspector(page).getByRole("heading", { level: 2 }),
  ).toContainText(travellerName.split(" (")[0]!);
  await inspector(page).getByRole("button", { name: "Back" }).click();
  await expect(inspector(page).locator(".journey-details")).toHaveAttribute(
    "data-journey-id",
    corridor!.id,
  );

  // A route line of the open journey opens that leg's card, still in place.
  const viewBeforeRoute = await settleMapCamera(page);
  const route = await linePoint(page, "route");
  expect(route, "a route line should be clear of stars").not.toBeNull();
  await page.mouse.click(route!.x, route!.y);
  await expect(inspector(page).locator(".journey-details")).toHaveAttribute(
    "data-journey-id",
    route!.id,
  );
  expectSameView(viewBeforeRoute, await settleMapCamera(page));
});

test("a story-known star at a line's end beats the line", async ({ page }) => {
  test.setTimeout(60_000);
  await openHome(page);
  const corridor = await linePoint(page, "exploration");
  expect(corridor).not.toBeNull();
  // The departure endpoint is a story-known system's centre.
  await page.mouse.click(corridor!.start.x, corridor!.start.y);
  await expect(
    inspector(page).getByRole("heading", { level: 2 }),
  ).toBeVisible();
  await expect(inspector(page).locator(".journey-details")).toHaveCount(0);
  await expect(
    inspector(page).getByRole("heading", { level: 2 }),
  ).not.toContainText("→");
});
