import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// PDM-33 Map Layers control and the "Bob exploration" layer.

async function seed(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([seen, state]) => {
      if (window.sessionStorage.getItem("map-layers-seeded")) return;
      window.sessionStorage.setItem("map-layers-seeded", "1");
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
        ...extra,
      }),
    ] as const,
  );
}

// The opening camera fit animates; wait until the camera has come to rest
// (no transition, no pending restore, unchanged across two reads).
async function settledCamera(page: Page) {
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  const read = () =>
    page.evaluate(() => window.__bob034MapPerformance!.snapshot());
  let previous = await read();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.waitForTimeout(300);
    const current = await read();
    if (
      !current.cameraTransitionActive &&
      !current.restorePending &&
      JSON.stringify(current.camera) === JSON.stringify(previous.camera) &&
      JSON.stringify(current.target) === JSON.stringify(previous.target)
    )
      return current;
    previous = current;
  }
  throw new Error("The camera never came to rest.");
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

test("the Layers button sits under Reset view and Reset view's tooltip stays clear of it", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/");
  const reset = page.getByRole("button", { name: "Reset view" });
  const layers = page.getByRole("button", { name: "Map layers" });
  await expect(layers).toBeVisible();
  const resetBox = (await reset.boundingBox())!;
  const layersBox = (await layers.boundingBox())!;
  expect(layersBox.width).toBeCloseTo(44, 0);
  expect(layersBox.height).toBeCloseTo(44, 0);
  expect(Math.abs(layersBox.x - resetBox.x)).toBeLessThan(1);
  expect(layersBox.y - (resetBox.y + resetBox.height)).toBeCloseTo(6.4, 0);
  await reset.focus();
  await page.keyboard.press("Tab");
  await expect(layers).toBeFocused();
  await reset.focus();
  const tooltip = page.getByRole("tooltip", { name: "Reset view" });
  await expect(tooltip).toBeVisible();
  const tip = (await tooltip.boundingBox())!;
  expect(tip.x + tip.width).toBeLessThanOrEqual(resetBox.x);
  expect(tip.y + tip.height).toBeLessThanOrEqual(layersBox.y);
});

test("Bob exploration draws the exploration corridors, persists, and never moves the camera or ceilings", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/");
  const layers = page.getByRole("button", { name: "Map layers" });
  await expect(layers).toBeVisible();
  const viewBefore = await settledCamera(page);
  expect(
    await page.evaluate(() => window.__bobExplorationLayerPresentation),
  ).toBeUndefined();

  await page.keyboard.press("l");
  const toggle = page.getByRole("switch", { name: "Bob exploration" });
  await expect(toggle).toBeFocused();
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.waitForFunction(
    () => (window.__bobExplorationLayerPresentation?.corridorCount ?? 0) > 0,
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Map layers" })).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Map layers, Bob exploration on" }),
  ).toBeFocused();
  expectSameView(viewBefore, await settledCamera(page));

  const stored = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem("bobiverse.app-state.v2")!),
  );
  expect(stored).toMatchObject({
    furthestChapterRead: "1.27",
    viewChapter: "1.27",
    mapLayers: { bobTravels: true },
  });

  await page.reload();
  await page.waitForFunction(
    () => (window.__bobExplorationLayerPresentation?.corridorCount ?? 0) > 0,
  );
  // Read through 1.1: Bob has not left Sol, so there is nothing to draw.
  await page.evaluate(() => {
    const state = JSON.parse(
      window.localStorage.getItem("bobiverse.app-state.v2")!,
    );
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        ...state,
        furthestChapterRead: "1.1",
        viewChapter: "1.1",
        displayDate: null,
      }),
    );
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Map layers, Bob exploration on" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => window.__bobExplorationLayerPresentation),
  ).toBeUndefined();
});
