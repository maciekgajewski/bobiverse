import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { COARSE_POINTER_PICK_RADIUS_PX } from "../../src/domain/star-picking";
import { ENABLE_ENTER_SYSTEM } from "../../src/features";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

const WHATS_NEW_KEY = "bobiverse.whats-new.last-seen";

// Every test is a reader who has already seen the newest What's new notes, so
// the dialog does not open by itself. A test's own init scripts run after this
// one, so the What's new tests can still set an older version.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ([key, version]) => {
      if (window.localStorage.getItem(key) === null)
        window.localStorage.setItem(key, version);
    },
    [WHATS_NEW_KEY, NEWEST_RELEASE_NOTES_VERSION] as const,
  );
});

// Enter system is disabled behind ENABLE_ENTER_SYSTEM (src/features.ts) at the
// Captain's request of 2026-11-14. Its e2e coverage is kept and runs again as
// soon as the flag is turned back on.
const ENTER_SYSTEM_DISABLED =
  "Enter system is disabled by ENABLE_ENTER_SYSTEM in src/features.ts";

// Variant A puts compact commands in a top-bar menu drawer.
async function openMenuCommand(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Menu" }).click();
  await page
    .getByRole("dialog", { name: "Menu" })
    .getByRole("button", { name })
    .click();
}

// The desktop dock labels a select "Read through"; the top bar has the compact
// Read through chip (#topbar-read-through).
function dockReadThrough(page: Page) {
  return page.locator("#desktop-read-through");
}

async function expandAstronomyNotice(page: Page): Promise<void> {
  const chip = page.getByRole("button", { name: /^Astronomy data credits:/ });
  if ((await chip.getAttribute("aria-expanded")) !== "true") await chip.click();
}

async function settleMapCamera(page: Page): Promise<void> {
  // The bridge mounts with the WebGL map, which can lag a cold dev server.
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const bridge = window.__bob034MapPerformance;
        if (!bridge) {
          reject(new Error("Map performance bridge is unavailable."));
          return;
        }
        const distance = (left: readonly number[], right: readonly number[]) =>
          Math.hypot(
            left[0]! - right[0]!,
            left[1]! - right[1]!,
            left[2]! - right[2]!,
          );
        let previous = bridge.snapshot();
        let stableFrames = 0;
        const startedAt = performance.now();
        const sample = () => {
          const current = bridge.snapshot();
          stableFrames =
            distance(previous.camera, current.camera) < 1e-5 &&
            distance(previous.target, current.target) < 1e-5
              ? stableFrames + 1
              : 0;
          previous = current;
          if (!current.cameraTransitionActive && stableFrames >= 8) {
            resolve();
            return;
          }
          if (performance.now() - startedAt > 4_000) {
            reject(new Error("Map camera did not settle."));
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
}

// Step every animation frame, rather than allowing a slow software renderer to
// skip most of a wall-clock dolly. This tests interpolation, not GPU throughput.
// No fastForward: it coalesces timers and would hide intermediate camera poses.
async function withAnimationFrames<T>(
  page: Page,
  operation: () => Promise<T>,
): Promise<T> {
  let settled = false;
  const result = operation().finally(() => {
    settled = true;
  });
  // Attach a rejection handler immediately while the frame pump is running.
  void result.catch(() => {});
  for (let frame = 0; frame < 250 && !settled; frame += 1) {
    await page.clock.runFor(16);
  }
  if (!settled)
    throw new Error("Operation did not complete within 4s of frames.");
  return result;
}

// Trigger first, then advance the paused clock one 16ms frame at a time and read
// the map bridge from the test runner after each frame. page.waitForFunction polls
// on the browser's real animation frames, not the paused clock, so pumping frames
// concurrently with it races: on a slow WebKit renderer a whole camera transition
// can start and finish between two real polls, and a fixed frame budget spent
// during a slow click or resize can run out before the action lands. Here the
// frame budget only starts once the action has completed, and a transient state
// (an active transition) is observed on the first frame it exists.
async function advanceFramesUntil(
  page: Page,
  description: string,
  condition: () => Promise<boolean>,
): Promise<void> {
  for (let frame = 0; frame < 250; frame += 1) {
    if (await condition()) return;
    await page.clock.runFor(16);
  }
  if (await condition()) return;
  throw new Error(`${description} did not happen within 4s of frames.`);
}

function monitorCameraDirection(
  page: Page,
): Promise<{ maximumDirectionError: number; maximumStepFraction: number }> {
  return page.evaluate(
    () =>
      new Promise<{
        maximumDirectionError: number;
        maximumStepFraction: number;
      }>((resolve, reject) => {
        const bridge = window.__bob034MapPerformance;
        if (!bridge) {
          reject(new Error("Map performance bridge is unavailable."));
          return;
        }
        const direction = (snapshot: ReturnType<typeof bridge.snapshot>) => {
          const x = snapshot.camera[0] - snapshot.target[0];
          const y = snapshot.camera[1] - snapshot.target[1];
          const z = snapshot.camera[2] - snapshot.target[2];
          const length = Math.hypot(x, y, z);
          return [x / length, y / length, z / length] as const;
        };
        const start = direction(bridge.snapshot());
        let maximumError = 0;
        let maximumCameraStep = 0;
        let totalCameraTravel = 0;
        let moved = false;
        let stableFrames = 0;
        let previous = bridge.snapshot();
        const startedAt = performance.now();
        const sample = () => {
          const current = bridge.snapshot();
          const currentDirection = direction(current);
          maximumError = Math.max(
            maximumError,
            1 -
              (start[0] * currentDirection[0] +
                start[1] * currentDirection[1] +
                start[2] * currentDirection[2]),
          );
          const cameraDelta = Math.hypot(
            current.camera[0] - previous.camera[0],
            current.camera[1] - previous.camera[1],
            current.camera[2] - previous.camera[2],
          );
          const targetDelta = Math.hypot(
            current.target[0] - previous.target[0],
            current.target[1] - previous.target[1],
            current.target[2] - previous.target[2],
          );
          maximumCameraStep = Math.max(maximumCameraStep, cameraDelta);
          totalCameraTravel += cameraDelta;
          moved ||= cameraDelta > 1e-5 || targetDelta > 1e-5;
          stableFrames =
            cameraDelta < 1e-5 && targetDelta < 1e-5 ? stableFrames + 1 : 0;
          previous = current;
          if (moved && stableFrames >= 8) {
            resolve({
              maximumDirectionError: maximumError,
              maximumStepFraction: maximumCameraStep / totalCameraTravel,
            });
            return;
          }
          if (performance.now() - startedAt > 4_000) {
            reject(new Error("Camera transition did not settle."));
            return;
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
}

test("phone browser opens, selection opens inspector, and light-years remain fixed", async ({
  page,
}, testInfo) => {
  const startedAt = Date.now();
  const startupEvents: { elapsedMs: number; kind: string; detail: string }[] =
    [];
  const record = (kind: string, detail: string) => {
    startupEvents.push({ elapsedMs: Date.now() - startedAt, kind, detail });
  };
  page.on("console", (message) => {
    if (message.type() === "warning" || message.type() === "error") {
      record(message.type(), message.text());
    }
  });
  page.on("pageerror", (error) => record("pageerror", error.message));
  page.on("requestfailed", (request) =>
    record(
      "requestfailed",
      `${request.url()}: ${request.failure()?.errorText}`,
    ),
  );
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    record("navigation", "load event completed");
    expect(
      await page
        .getByTestId("star-map-canvas")
        .evaluate((canvas) => canvas.clientHeight),
    ).toBeGreaterThan(0);
    await page.waitForFunction(
      () => window.__bob034MapPerformance !== undefined,
    );
    record("map", "renderer bridge available");
    await openMenuCommand(page, "Search");
    await page.getByRole("button", { name: "Solar System" }).click();
    await expect(
      page.getByRole("heading", { name: "Solar System" }),
    ).toBeVisible();
    await page
      .getByRole("dialog", { name: "Selected object" })
      .getByRole("button", { name: "Close" })
      .click();
    await expect(page.getByLabel("Distance unit")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "pc", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "ly", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByTestId("map-scale-label")).toContainText("ly");
  } catch (error) {
    // Do not replace the canvas assertion with a fallback or a retry. Preserve
    // driver/startup errors even when the overall test deadline closes the page.
    await testInfo.attach("map-startup", {
      body: JSON.stringify(startupEvents, null, 2),
      contentType: "application/json",
    });
    throw error;
  }
});

/**
 * A canvas-local click position that is outside the coarse (22px) pick
 * radius — or the star's own projected pick quad, if larger — of every
 * currently rendered star centre, and at least that far from every
 * caption box. Chosen at runtime so a hard-coded point cannot drift
 * into range as the camera or layout changes.
 */
async function emptyMapClickPosition(
  page: Page,
): Promise<{ x: number; y: number }> {
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  return page.evaluate((clearancePx) => {
    const canvas = document.querySelector<HTMLElement>(
      "[data-testid=star-map-canvas]",
    );
    const bridge = window.__bob034MapPerformance;
    if (!canvas || !bridge) {
      throw new Error("Map canvas or performance bridge is unavailable.");
    }
    const bounds = canvas.getBoundingClientRect();
    const centres = bridge.fixture.componentIds.map((componentId) => {
      const radii = bridge.componentScreenRadii(componentId);
      return {
        x: radii.x,
        y: radii.y,
        radius: Math.max(clearancePx, radii.pickRadiusPx),
      };
    });
    const captions = [
      ...document.querySelectorAll<HTMLElement>(".narrative-map-label"),
    ].map((label) => {
      const box = label.getBoundingClientRect();
      return {
        left: box.left - clearancePx,
        right: box.right + clearancePx,
        top: box.top - clearancePx,
        bottom: box.bottom + clearancePx,
      };
    });
    const isClear = (clientX: number, clientY: number) => {
      if (
        centres.some(
          (centre) =>
            Math.hypot(centre.x - clientX, centre.y - clientY) <= centre.radius,
        )
      ) {
        return false;
      }
      if (
        captions.some(
          (box) =>
            clientX >= box.left &&
            clientX <= box.right &&
            clientY >= box.top &&
            clientY <= box.bottom,
        )
      ) {
        return false;
      }
      const hit = document.elementFromPoint(clientX, clientY);
      return hit === canvas || canvas.contains(hit);
    };
    const inset = 4;
    const step = 8;
    for (let y = bounds.top + inset; y <= bounds.bottom - inset; y += step) {
      for (let x = bounds.left + inset; x <= bounds.right - inset; x += step) {
        if (isClear(x, y)) {
          return { x: x - bounds.left, y: y - bounds.top };
        }
      }
    }
    throw new Error(
      "Could not find an empty map point outside every star pick radius and caption.",
    );
  }, COARSE_POINTER_PICK_RADIUS_PX);
}

async function clickEmptyMap(page: Page): Promise<void> {
  const position = await emptyMapClickPosition(page);
  await page.getByTestId("star-map-canvas").click({ position });
}

test("empty map clicks clear inspection selection", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Solar System" }).click();
  await expect(
    page.getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
  await settleMapCamera(page);
  await clickEmptyMap(page);
  await expect(
    page.getByText(
      "Select a map marker or browser item to inspect its reader-safe details.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Measure" })).toHaveCount(0);
});

test("compact Date mode opens Date context in the inspector panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.2",
        displayDate: "2133-06-24",
        mode: "date",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  });
  await page.goto("/");
  await openMenuCommand(page, "Timeline and progress");
  const timeline = page.getByRole("dialog", { name: "Timeline and progress" });
  await expect(
    timeline.getByRole("button", { name: "Date mode" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Inspect selection" }),
  ).toHaveCount(0);
  await timeline
    .getByRole("button", {
      name: "Story state 1 of 1 · 24 June 2133 · revealed in Chapter 1.2",
    })
    .click();
  const inspector = page.getByRole("dialog", { name: "Selected object" });
  await expect(inspector.getByText("Date context")).toBeVisible();
  await expect(
    inspector.getByRole("heading", { name: "24 June 2133", exact: true }),
  ).toBeVisible();
  await expect(
    inspector.getByText("Chapter 1.2", { exact: true }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("navigation", { name: "Inspector history" }),
  ).toHaveCount(0);
  await inspector.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
  await openMenuCommand(page, "Inspect selection");
  await expect(inspector.getByText("Date context")).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("bobiverse.app-state.v2")!),
    ),
  ).toMatchObject({
    furthestChapterRead: "1.2",
    viewChapter: "1.2",
    displayDate: "2133-06-24",
    mode: "date",
  });
});

test("empty map click clears an open Date context", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await dockReadThrough(page).selectOption("1.2");
  await page.getByRole("button", { name: "Confirm read through" }).click();
  await page.getByRole("button", { name: "Date mode" }).click();
  await page.locator(".date-event-dot").first().click();
  await expect(page.getByText("Date context")).toBeVisible();
  await settleMapCamera(page);
  await clickEmptyMap(page);
  await expect(page.getByText("Date context")).toHaveCount(0);
  await expect(
    page.getByText(
      "Select a map marker or browser item to inspect its reader-safe details.",
    ),
  ).toBeVisible();
});

test("canvas picking selects a known map system after framing settles", async ({
  page,
}) => {
  // Local observation (piotr, isolated --workers=1, 2026-11-30): Chromium
  // finishes this framing-plus-pick sequence in ~25–26s with Book 3 through
  // 3.60, but a 45s budget still expired (~47s) when all three browsers ran
  // under Playwright's default worker cap. Assertions are unchanged.
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.14",
        viewChapter: "1.14",
        displayDate: "2144",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await settleMapCamera(page);
  await expect
    .poll(() => page.locator(".narrative-map-label").count())
    .toBeGreaterThan(1);
  // Zoom through real OrbitControls so the fixed-size DOM caption is clear
  // of Sol's marker; at the overview framing it can cover the projected centre.
  await page
    .getByTestId("star-map-canvas")
    .hover({ position: { x: 100, y: 40 } });
  for (let step = 0; step < 35; step += 1) {
    await page.mouse.wheel(0, -120);
  }
  await page.mouse.move(1, 1);
  await settleMapCamera(page);
  const sol = await page.evaluate(() =>
    window.__bob034MapPerformance!.screenPoint("sol"),
  );
  // Sol has one component at the canonical system position, so its projected
  // centre is a marker hit target. A multi-component system need not put a
  // component at its canonical centre.
  // Use a real canvas click, not a DOM caption click, to exercise R3F picking.
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.tagName,
      sol,
    ),
  ).toBe("CANVAS");
  await page.mouse.click(sol.x, sol.y);
  await page.mouse.move(1, 1);
  await expect(
    page
      .getByRole("complementary", { name: "Object inspector" })
      .getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
  await expect(
    page.locator('.narrative-map-label[data-system-id="sol"]'),
  ).toHaveCount(1);
});

async function seedChapter(page: Page, chapter: string): Promise<void> {
  await page.addInitScript((viewChapter) => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: viewChapter,
        viewChapter,
        displayDate: null,
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  }, chapter);
}

/** The single component ID of a named system in the generated nearby-systems data. */
function nearbySystemComponentId(name: string): string {
  const { systems } = JSON.parse(
    readFileSync(path.resolve("src/data/nearby-systems.json"), "utf8"),
  ) as { systems: Array<{ name: string; components: Array<{ id: string }> }> };
  const [component, ...others] =
    systems.find((system) => system.name === name)?.components ?? [];
  if (!component || others.length)
    throw new Error(`${name} must have exactly one component.`);
  return component.id;
}

test("canvas picking still selects a star just outside its visible glyph", async ({
  page,
}) => {
  // Local observation: isolated Chromium finishes this
  // search-plus-zoom-plus-two-picks sequence in ~30s, but the previous 45s
  // budget expires mid-click when Playwright runs the chromium, firefox and
  // webkit projects in parallel. CI runs one browser per job with
  // --workers=1. Assertions are unchanged.
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedChapter(page, "1.61");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await settleMapCamera(page);
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  // WISE 0855-0714 is astronomy-only with a 0.05 visible quad. After zooming
  // in, a click between that glyph and the projected 0.09 pc pick radius
  // must still select it via screen-space picking.
  await page
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill("WISE 0855-0714");
  await page.getByRole("button", { name: /WISE 0855-0714/ }).click();
  await expect(
    inspector.getByRole("heading", { name: "WISE 0855-0714" }),
  ).toBeVisible();
  await settleMapCamera(page);
  const canvas = page.getByTestId("star-map-canvas");
  await canvas.hover({ position: { x: 100, y: 40 } });
  for (let step = 0; step < 80; step += 1) {
    await page.mouse.wheel(0, -120);
  }
  await settleMapCamera(page);
  await canvas.click({ position: { x: 100, y: 40 } });
  await expect(
    page.getByText(
      "Select a map marker or browser item to inspect its reader-safe details.",
    ),
  ).toBeVisible();
  await page.mouse.move(1, 1);
  await settleMapCamera(page);
  const probe = await page.evaluate(
    (componentId) =>
      window.__bob034MapPerformance!.componentScreenRadii(componentId),
    nearbySystemComponentId("WISE 0855-0714"),
  );
  expect(probe.pickRadiusPx - probe.visibleRadiusPx).toBeGreaterThan(8);
  const ring = {
    x: probe.x + (probe.visibleRadiusPx + probe.pickRadiusPx) / 2,
    y: probe.y,
  };
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.tagName,
      ring,
    ),
  ).toBe("CANVAS");
  await page.mouse.click(ring.x, ring.y);
  await page.mouse.move(1, 1);
  await expect(
    inspector.getByRole("heading", { name: "WISE 0855-0714" }),
  ).toBeVisible();
});

test("an idle map has no per-frame material or shader-program churn", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedChapter(page, "1.61");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page
      .locator(".map-narrative-badge")
      .filter({ hasText: "As of Chapter 1.61" }),
  ).toBeVisible();
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await settleMapCamera(page);
  await page.mouse.move(1, 1);
  // Count rendered animation frames rather than wall time, so a slow software
  // renderer measures the same 60 frames as a GPU.
  const { before, after } = await page.evaluate(
    () =>
      new Promise<{
        before: ReturnType<Bob034MapPerformanceBridge["renderStats"]>;
        after: ReturnType<Bob034MapPerformanceBridge["renderStats"]>;
      }>((resolve) => {
        const bridge = window.__bob034MapPerformance!;
        const start = bridge.renderStats();
        let frames = 0;
        const step = () => {
          frames += 1;
          if (frames < 60) requestAnimationFrame(step);
          else resolve({ before: start, after: bridge.renderStats() });
        };
        requestAnimationFrame(step);
      }),
  );
  expect(after.materials).toBeGreaterThan(300);
  // A transparent double-sided material without forceSinglePass is drawn in
  // two passes, each flagging needsUpdate, so its version climbs every frame.
  expect(after.twoPassMaterials).toBe(0);
  expect(after.materialVersionSum - before.materialVersionSum).toBe(0);
  expect(after.programs).toBe(before.programs);
});

test("Solar System enters and exits the fixed system mode", async ({
  page,
}) => {
  test.skip(!ENABLE_ENTER_SYSTEM, ENTER_SYSTEM_DISABLED);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Solar System" }).click();
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  const ordinaryTopbarHeight = await page
    .locator(".topbar")
    .evaluate((topbar) => topbar.getBoundingClientRect().height);
  await inspector.getByRole("button", { name: "Enter system" }).click();
  await expect(page.getByRole("button", { name: "Star Map" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Return to map" }),
  ).toBeVisible();
  const zoomedTopbarHeight = await page
    .locator(".topbar")
    .evaluate((topbar) => topbar.getBoundingClientRect().height);
  expect(zoomedTopbarHeight).toBe(ordinaryTopbarHeight);
  const breadcrumbTypography = await page
    .getByRole("navigation", { name: "Star map breadcrumb" })
    .evaluate((breadcrumb) => {
      const root = breadcrumb.querySelector("button");
      const current = breadcrumb.querySelector('[aria-current="page"]');
      if (!root || !current)
        throw new Error("Zoomed breadcrumb is incomplete.");
      const rootStyle = getComputedStyle(root);
      const currentStyle = getComputedStyle(current);
      return {
        root: [rootStyle.color, rootStyle.fontSize, rootStyle.fontWeight],
        current: [
          currentStyle.color,
          currentStyle.fontSize,
          currentStyle.fontWeight,
        ],
      };
    });
  expect(breadcrumbTypography.current).toEqual(breadcrumbTypography.root);
  await inspector
    .getByRole("button", { name: "Inspect component: Sol" })
    .click();
  await expect(inspector.getByRole("heading", { name: "Sol" })).toBeVisible();
  await page.goBack();
  await expect(
    inspector.getByRole("button", { name: "Enter system" }),
  ).toBeVisible();
  // screenPoint projects a canonical system coordinate, not a guaranteed
  // component hit target. In this fixture that click produced hover only
  // (the label vanished after mouse.move). After
  // system-mode exit, use the object-browser path (same as Sirius coverage) to
  // prove the map/inspector respond. Canvas picking for known narrative systems
  // remains covered separately. Pre-existing on 3c818b9; not a Date-timeline
  // regression.
  const search = page.getByRole("searchbox", {
    name: "Search visible objects",
  });
  await search.fill("alpha centauri");
  await page.getByRole("button", { name: /^Alpha Centauri/ }).click();
  await expect(
    inspector.getByRole("heading", { name: "Alpha Centauri" }),
  ).toBeVisible();
  await expect(
    page
      .locator(".narrative-map-label")
      .filter({ hasText: /^Alpha Centauri$/ }),
  ).toHaveCount(1);
});

test("immediate system entry completes ordinary focus before pose capture", async ({
  page,
}) => {
  test.skip(!ENABLE_ENTER_SYSTEM, ENTER_SYSTEM_DISABLED);
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await page.getByRole("button", { name: "Solar System" }).click();
  await settleMapCamera(page);
  const expectedFocusedPose = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );

  await page.reload();
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await page.getByRole("button", { name: "Solar System" }).click();
  await page.waitForFunction(
    () => window.__bob034MapPerformance!.snapshot().cameraTransitionActive,
  );
  await page
    .getByRole("complementary", { name: "Object inspector" })
    .getByRole("button", { name: "Enter system" })
    .click();
  await settleMapCamera(page);
  await page.getByRole("button", { name: "Return to map" }).click();
  await settleMapCamera(page);
  const restoredPose = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  expect(restoredPose.camera).toEqual(expectedFocusedPose.camera);
  expect(restoredPose.target).toEqual(expectedFocusedPose.target);
});

test("ordinary map reframes after a canvas resize", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await settleMapCamera(page);
  const beforeResize = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForFunction(
    (revision) =>
      window.__bob034MapPerformance!.snapshot().framingRevision > revision,
    beforeResize.framingRevision,
  );
  const afterResize = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  expect(afterResize.target).toEqual(beforeResize.target);
});

test("system-mode dollies preserve direction and restore the exact camera pose", async ({
  page,
}) => {
  test.skip(!ENABLE_ENTER_SYSTEM, ENTER_SYSTEM_DISABLED);
  // A fixed, future pause boundary cannot become stale between protocol calls.
  // Keep natural loading timers until the map is ready, as Playwright recommends.
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await page.getByRole("button", { name: "Solar System" }).click();
  await settleMapCamera(page);
  const originalPose = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );

  await page.clock.pauseAt(new Date("2026-01-02T00:00:00Z"));
  const entryDirectionMonitor = monitorCameraDirection(page);
  await page
    .getByRole("complementary", { name: "Object inspector" })
    .getByRole("button", { name: "Enter system" })
    .click();
  await advanceFramesUntil(page, "Entry transition", () =>
    page.evaluate(
      () => window.__bob034MapPerformance!.snapshot().cameraTransitionActive,
    ),
  );
  await page.locator("#map-stage").evaluate((stage) => {
    stage.style.width = "85%";
  });
  const entryMotion = await withAnimationFrames(
    page,
    () => entryDirectionMonitor,
  );
  expect(entryMotion.maximumDirectionError).toBeLessThan(1e-7);
  expect(entryMotion.maximumStepFraction).toBeLessThan(0.45);
  const enteredState = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  expect(enteredState.capturedCamera).toEqual(originalPose.camera);
  expect(enteredState.capturedTarget).toEqual(originalPose.target);

  const midExitAlphaCentauri = await page.evaluate(() =>
    window.__bob034MapPerformance!.screenPoint("stellar-system-005413"),
  );
  const exitDirectionMonitor = monitorCameraDirection(page);
  await page.getByRole("button", { name: "Return to map" }).click();
  await advanceFramesUntil(page, "Exit transition", () =>
    page.evaluate(
      () => window.__bob034MapPerformance!.snapshot().cameraTransitionActive,
    ),
  );
  await page.evaluate(({ x, y }) => {
    if (!window.__bob034MapPerformance!.snapshot().cameraTransitionActive) {
      throw new Error("Exit transition ended before the interaction probe.");
    }
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-testid="star-map-canvas"]',
    );
    if (!canvas) throw new Error("Star-map canvas is unavailable.");
    const init = { bubbles: true, clientX: x, clientY: y };
    canvas.dispatchEvent(new PointerEvent("pointerdown", init));
    canvas.dispatchEvent(new PointerEvent("pointerup", init));
    canvas.dispatchEvent(new MouseEvent("click", init));
  }, midExitAlphaCentauri);
  await page.locator("#map-stage").evaluate((stage) => {
    stage.style.removeProperty("width");
  });
  const exitMotion = await withAnimationFrames(
    page,
    () => exitDirectionMonitor,
  );
  expect(exitMotion.maximumDirectionError).toBeLessThan(1e-7);
  expect(exitMotion.maximumStepFraction).toBeLessThan(0.45);

  await expect(
    page
      .getByRole("complementary", { name: "Object inspector" })
      .getByRole("button", { name: "Enter system" }),
  ).toBeVisible();
  const restoredState = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  expect(restoredState).toMatchObject({
    controlsEnabled: true,
    cameraTransitionActive: false,
    restorePending: false,
  });
  expect(restoredState.framingRevision).toBe(originalPose.framingRevision);
  expect(restoredState.camera).toEqual(originalPose.camera);
  expect(restoredState.target).toEqual(originalPose.target);
  await expect(
    page.locator(".narrative-map-label").filter({ hasText: /^Solar System$/ }),
  ).toHaveCount(1);
  // Continue explicit frames through reset/resize/orbit. Resuming the clock here
  // needlessly put the final interaction back at the mercy of software GL cadence.
  // Each action completes before its frames start (see advanceFramesUntil).
  await page.getByRole("button", { name: "Reset view" }).click();
  await advanceFramesUntil(page, "Reset view framing", () =>
    page.evaluate(
      (revision) =>
        window.__bob034MapPerformance!.snapshot().framingRevision > revision,
      restoredState.framingRevision,
    ),
  );
  const resetState = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  await page.setViewportSize({ width: 1280, height: 740 });
  await advanceFramesUntil(page, "Resize framing", () =>
    page.evaluate(
      (revision) =>
        window.__bob034MapPerformance!.snapshot().framingRevision > revision,
      resetState.framingRevision,
    ),
  );
  const beforeRotation = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  const canvas = page.getByTestId("star-map-canvas");
  const bounds = await canvas.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(
    bounds!.x + bounds!.width / 2,
    bounds!.y + bounds!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds!.x + bounds!.width / 2 + 90,
    bounds!.y + bounds!.height / 2 + 45,
    { steps: 8 },
  );
  await page.mouse.up();
  await advanceFramesUntil(page, "Orbit rotation", () =>
    page.evaluate((before) => {
      const after = window.__bob034MapPerformance!.snapshot();
      return (
        Math.hypot(
          after.camera[0] - before[0],
          after.camera[1] - before[1],
          after.camera[2] - before[2],
        ) > 0.01
      );
    }, beforeRotation.camera),
  );
  const afterRotation = await page.evaluate(() =>
    window.__bob034MapPerformance!.snapshot(),
  );
  expect(
    Math.hypot(
      afterRotation.camera[0] - beforeRotation.camera[0],
      afterRotation.camera[1] - beforeRotation.camera[1],
      afterRotation.camera[2] - beforeRotation.camera[2],
    ),
  ).toBeGreaterThan(0.01);
});

test("mobile detail window has an X close icon and tap-sized history in one header row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await openMenuCommand(page, "Search");
  await page.getByRole("button", { name: "Solar System" }).click();
  const inspector = page.getByRole("dialog", { name: "Selected object" });
  await expect(
    inspector.getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
  const close = inspector.getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  await expect(close).not.toContainText("Close");
  await expect(
    inspector.getByRole("button", { name: "Enter system" }),
  ).toHaveCount(0);

  const panelBox = (await inspector.boundingBox())!;
  const closeBox = (await close.boundingBox())!;
  // 44px tap targets; allow sub-pixel layout rounding.
  expect(closeBox.width).toBeGreaterThanOrEqual(43.5);
  expect(closeBox.height).toBeGreaterThanOrEqual(43.5);
  // Top-right corner of the sheet, on the header row under the 24px grabber.
  expect(
    panelBox.x + panelBox.width - (closeBox.x + closeBox.width),
  ).toBeLessThan(16);
  expect(closeBox.y - panelBox.y).toBeLessThan(40);

  const closeCentre = closeBox.y + closeBox.height / 2;
  for (const name of ["Back", "Forward"]) {
    const box = (await inspector.getByRole("button", { name }).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    // Same header row as the close icon, left of it.
    expect(Math.abs(box.y + box.height / 2 - closeCentre)).toBeLessThan(1);
    expect(box.x + box.width).toBeLessThanOrEqual(closeBox.x);
  }
  const heading = (await inspector
    .getByRole("heading", { name: "Solar System" })
    .boundingBox())!;
  expect(heading.y).toBeGreaterThanOrEqual(closeBox.y + closeBox.height);

  await close.click();
  await expect(inspector).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
});

// BOB-20261114-H960PW: the phone detail view is a snap sheet over a live map.

test("phone detail sheet snaps over an interactive map and its trail follows links", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  await openMenuCommand(page, "Search");
  const browser = page.getByRole("dialog", { name: "Search" });
  await browser
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill("Earth");
  await browser.getByRole("button", { name: /^Earth/ }).click();

  const sheet = page.getByRole("dialog", { name: "Selected object" });
  await expect(sheet.getByRole("heading", { name: "Earth" })).toBeVisible();
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await expect(sheet).toHaveAttribute("aria-modal", "false");
  await expect(page.locator(".compact-panel-backdrop")).toHaveCount(0);
  const trail = sheet.getByRole("navigation", { name: "Object trail" });
  await expect(trail).toHaveText(/Solar System\s*›\s*Sol\s*›\s*Earth/);

  // Half: the map fills the space above the sheet and receives taps there.
  let box = (await sheet.boundingBox())!;
  expect(box.y).toBeGreaterThan(844 * 0.4);
  expect(box.y).toBeLessThan(844 * 0.6);
  expect(
    await page.evaluate(
      () => document.elementFromPoint(195, 200)?.closest("#map-stage") !== null,
    ),
  ).toBe(true);

  // Drag the grabber down: the sheet settles at peek (about 150px).
  const grabber = sheet.locator(".sheet-grabber");
  const grab = (await grabber.boundingBox())!;
  await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
  await page.mouse.down();
  await page.mouse.move(grab.x + grab.width / 2, grab.y + 150, { steps: 6 });
  await page.mouse.move(grab.x + grab.width / 2, grab.y + 300, { steps: 6 });
  await page.mouse.up();
  await expect(sheet).toHaveAttribute("data-snap", "peek");
  await expect
    .poll(async () => (await sheet.boundingBox())!.y)
    .toBeGreaterThan(844 - 190);
  box = (await sheet.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(130);
  await expect(sheet.getByRole("heading", { name: "Earth" })).toBeVisible();

  // A map tap above the open sheet still selects; the sheet keeps its snap.
  // The Sol caption is a touch target on the map and nothing covers it. A
  // real click must not also reach the canvas as a missed pointer, which
  // would clear the selection and close the sheet again.
  await settleMapCamera(page);
  const caption = page.locator('.narrative-map-label[data-system-id="sol"]');
  const captionBox = (await caption.boundingBox())!;
  expect(captionBox.y + captionBox.height).toBeLessThan(
    (await sheet.boundingBox())!.y,
  );
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest("#map-stage") !== null,
      {
        x: captionBox.x + captionBox.width / 2,
        y: captionBox.y + captionBox.height / 2,
      },
    ),
  ).toBe(true);
  // Click the system name, which sits next to Sol's centre, not the
  // whole caption box (the rail can sit nearer another star). A
  // coordinate click matches a real tap: Playwright's locator click
  // can hit the canvas first, hover-expand the tooltip, then treat
  // the aria-hidden name as invisible and time out (Firefox).
  const nameBox = (await caption
    .locator(".narrative-map-label-name")
    .boundingBox())!;
  await page.mouse.click(
    nameBox.x + nameBox.width / 2,
    nameBox.y + nameBox.height / 2,
  );
  await expect(
    sheet.getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
  await expect(sheet).toHaveAttribute("data-snap", "peek");
  await expect(trail).toHaveText("Solar System");

  // The grabber also cycles the snaps without a drag: peek, half, full.
  await sheet.getByRole("button", { name: "Expand details" }).click();
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await sheet.getByRole("button", { name: "Expand details" }).click();
  await expect(sheet).toHaveAttribute("data-snap", "full");
  const topbar = (await page.locator(".topbar").boundingBox())!;
  await expect
    .poll(async () => (await sheet.boundingBox())!.y)
    .toBeLessThan(topbar.y + topbar.height + 2);
  expect((await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(
    topbar.y + topbar.height - 1,
  );

  // Following a relationship link updates the trail.
  await sheet
    .locator(".sheet-body")
    .getByRole("button", { name: "Sol", exact: true })
    .click();
  await expect(sheet.getByRole("heading", { name: "Sol" })).toBeVisible();
  await expect(trail).toHaveText(/^Solar System\s*›\s*Sol$/);
  await trail.getByRole("button", { name: "Solar System" }).click();
  await expect(
    sheet.getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Back" })).toBeEnabled();

  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
});

test("landscape phone shows the detail as a right-hand drawer beside the map", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await openMenuCommand(page, "Search");
  const browser = page.getByRole("dialog", { name: "Search" });
  await browser
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill("Earth");
  await browser.getByRole("button", { name: /^Earth/ }).click();
  const drawer = page.getByRole("dialog", { name: "Selected object" });
  await expect(drawer.getByRole("heading", { name: "Earth" })).toBeVisible();
  const box = (await drawer.boundingBox())!;
  const topbar = (await page.locator(".topbar").boundingBox())!;
  expect(box.x).toBeGreaterThan(844 / 2);
  expect(box.width).toBeLessThanOrEqual(330);
  expect(844 - (box.x + box.width)).toBeLessThan(16);
  expect(box.y).toBeGreaterThanOrEqual(topbar.y + topbar.height);
  expect(box.y + box.height).toBeLessThanOrEqual(390);
  await expect(drawer.locator(".sheet-grabber")).toBeHidden();
  await expect(
    drawer.getByRole("navigation", { name: "Object trail" }),
  ).toContainText("Earth");
  for (const name of ["Back", "Forward", "Close"]) {
    const control = (await drawer.getByRole("button", { name }).boundingBox())!;
    expect(control.width).toBeGreaterThanOrEqual(43.5);
    expect(control.height).toBeGreaterThanOrEqual(43.5);
  }
  // The map left of the drawer stays uncovered.
  expect(
    await page.evaluate(
      () => document.elementFromPoint(200, 200)?.closest("#map-stage") !== null,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
});

test("desktop inspector hides Enter system and keeps its small history controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Solar System" }).click();
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  await expect(
    inspector.getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: "Enter system" }),
  ).toHaveCount(0);
  await expect(
    inspector.getByRole("navigation", { name: "Inspector history" }),
  ).toHaveCount(1);
  for (const name of ["Back", "Forward"]) {
    const box = (await inspector.getByRole("button", { name }).boundingBox())!;
    // The mouse-sized desktop controls are unchanged by the mobile fix.
    expect(box.height).toBeLessThan(30);
  }
});

test("compact inspector stays inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/");
  await openMenuCommand(page, "Search");
  await page.getByRole("button", { name: "Solar System" }).click();
  await expect(page.locator(".mobile-panel.inspector")).toBeVisible();
  const bounds = await page
    .locator(".mobile-panel.inspector")
    .evaluate((panel) => panel.getBoundingClientRect().toJSON());
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.bottom).toBeLessThanOrEqual(700.01);
});

// One test per viewport: each needs its own page load and timeout budget.
for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 900, height: 700 },
]) {
  test(`character lineage and travel history are responsive and support navigation at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.20",
          viewChapter: "1.20",
          displayDate: "2145",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    });

    await page.setViewportSize(viewport);
    await page.goto("/");
    if (viewport.width < 1200) {
      await openMenuCommand(page, "Search");
    }
    const browser =
      viewport.width < 1200
        ? page.getByRole("dialog", { name: "Search" })
        : page.getByRole("complementary", { name: "Object browser" });
    await browser
      .getByRole("searchbox", { name: "Search visible objects" })
      .fill("Garfield");
    await browser.getByRole("button", { name: /Garfield/ }).click();
    const inspector =
      viewport.width < 1200
        ? page.getByRole("dialog", { name: "Selected object" })
        : page.getByRole("complementary", { name: "Object inspector" });
    const lineage = inspector.getByRole("button", { name: "Lineage" });
    await expect(lineage).toHaveAttribute("aria-expanded", "false");
    await lineage.click();
    await expect(
      inspector.getByRole("heading", { name: "Lineage" }),
    ).toBeVisible();
    await expect(inspector.locator(".ancestor-name")).toHaveText([
      "Bill",
      "Bob",
      "Robert Johansson",
    ]);
    await expect(inspector.locator(".ancestor-arrow")).toHaveText(["↑", "↑"]);
    expect(
      await inspector
        .locator(".ancestor-arrow")
        .evaluateAll((arrows) =>
          arrows.every((arrow) => arrow.getAttribute("aria-hidden") === "true"),
        ),
    ).toBe(true);
    expect(
      await inspector.locator(".ancestor-arrow").evaluateAll((arrows) =>
        arrows.every((arrow) => {
          const row = arrow.closest("li");
          if (!row) return false;
          const arrowBounds = arrow.getBoundingClientRect();
          const rowBounds = row.getBoundingClientRect();
          const centerOffset = Math.abs(
            arrowBounds.left +
              arrowBounds.width / 2 -
              (rowBounds.left + rowBounds.width / 2),
          );
          return (
            centerOffset <= 1 &&
            Number(getComputedStyle(arrow).fontWeight) >= 700
          );
        }),
      ),
    ).toBe(true);
    await expect(inspector.locator(".ancestor-copy").first()).toContainText(
      "Chapter 1.17 · 2145",
    );
    const travelHistory = inspector.getByRole("button", {
      name: "Travel history",
    });
    await expect(travelHistory).toHaveAttribute("aria-expanded", "false");
    await travelHistory.click();
    await expect(travelHistory).toHaveAttribute("aria-expanded", "true");
    await expect(inspector.locator(".travel-history")).toContainText(
      "Epsilon Eridani",
    );
    const overflow = await inspector.evaluate(
      (element) => element.scrollWidth - element.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await inspector
      .getByRole("button", {
        name: "Birth or cloning chapter for Bill: Chapter 1.17",
      })
      .click();
    await expect(
      inspector.getByText("Book 1 · We Are Legion (We are Bob)"),
    ).toBeVisible();
  });
}

test("character routes expose animated direction and reduced-motion chevrons", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.21",
        viewChapter: "1.21",
        displayDate: "2157",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  });
  await page.goto("/");
  await page.getByRole("button", { name: /^Bob Last active/ }).click();
  await page.waitForFunction(
    () => (window.__bobTravelRoutePresentation?.legCount ?? 0) > 0,
  );
  const animated = await page.evaluate(
    () => window.__bobTravelRoutePresentation!,
  );
  expect(animated.legCount).toBeGreaterThan(0);
  expect(animated.pulseLayers).toBe(animated.legCount);
  expect(animated.chevrons).toBe(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => {
    const route = window.__bobTravelRoutePresentation;
    return Boolean(
      route && route.pulseLayers === 0 && route.chevrons === route.legCount * 2,
    );
  });

  await page.getByRole("button", { name: /^Earth Active$/ }).click();
  await page.waitForFunction(
    () => window.__bobTravelRoutePresentation === undefined,
  );
});

test("compact chapter inspection shares relationships and focus behavior", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.2",
        viewChapter: "1.1",
        displayDate: "2016",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  });
  await page.goto("/");

  await openMenuCommand(page, "Timeline and progress");
  const timeline = page.getByRole("dialog", {
    name: "Timeline and progress",
  });
  await timeline
    .getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" })
    .click();

  const inspector = page.getByRole("dialog", { name: "Selected object" });
  await expect(
    inspector.getByRole("heading", { name: "Bob Version 2.0" }),
  ).toBeVisible();
  await expect(inspector.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  expect(
    await inspector.evaluate((element) =>
      element.contains(document.activeElement),
    ),
  ).toBe(true);
  const location = inspector.getByRole("button", {
    name: "Location: New Handeltown",
  });
  await location.focus();
  await page.keyboard.press("Enter");
  await expect(
    inspector.getByRole("heading", { name: "New Handeltown" }),
  ).toBeVisible();
  const back = inspector.getByRole("button", { name: "Back" });
  const forward = inspector.getByRole("button", { name: "Forward" });
  await expect(back).toBeEnabled();
  await expect(forward).toBeDisabled();
  await back.click();
  await expect(
    inspector.getByRole("heading", { name: "Bob Version 2.0" }),
  ).toBeVisible();
  await expect(forward).toBeEnabled();
  await forward.click();
  await expect(
    inspector.getByRole("heading", { name: "New Handeltown" }),
  ).toBeVisible();
  await expect(page.locator(".map-narrative-badge")).toContainText(
    "As of Chapter 1.2",
  );

  await page.keyboard.press("Escape");
  await expect(inspector).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
});

test("compact reflow keeps timeline progress reachable and traps focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 700 });
  await page.goto("/");

  await expect(page.locator(".timeline-dock").first()).toBeHidden();
  const menuCommand = page.getByRole("button", { name: "Menu" });
  await openMenuCommand(page, "Timeline and progress");

  const panel = page.getByRole("dialog", { name: "Timeline and progress" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  expect(
    await panel.evaluate((element) => element.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("button", { name: "Close" })).toBeFocused();

  await panel.getByLabel("Read through").selectOption("1.2");
  await expect(
    page.getByRole("dialog", { name: "Confirm read progress" }),
  ).toBeVisible();
  await page
    .getByRole("dialog", { name: "Confirm read progress" })
    .getByRole("button", { name: "Confirm read through" })
    .click();
  await expect(panel.getByLabel("As of", { exact: true })).toHaveValue("1.2");
  await expect(page.locator(".map-narrative-badge")).toContainText(
    "As of Chapter 1.2",
  );

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(menuCommand).toBeFocused();
  await expandAstronomyNotice(page);
  await expect(
    page.getByRole("link", { name: /Astronomy backdrop:/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
});

test("crossing the desktop breakpoint closes compact timeline state safely", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 700 });
  await page.goto("/");
  await openMenuCommand(page, "Timeline and progress");
  const compactPanel = page.getByRole("dialog", {
    name: "Timeline and progress",
  });
  await compactPanel.getByLabel("Read through").selectOption("1.2");
  await expect(
    page.getByRole("dialog", { name: "Confirm read progress" }),
  ).toBeVisible();

  await page.setViewportSize({ width: 1200, height: 700 });
  await expect(page.locator(".mobile-panel.timeline")).toHaveCount(0);
  await expect(page.locator(".confirmation-layer")).toHaveCount(0);
  const desktopReadThrough = page.locator("#desktop-read-through");
  await expect(desktopReadThrough).toBeVisible();
  await expect(desktopReadThrough).toHaveValue("");
  await expect(desktopReadThrough).toBeFocused();

  await page.setViewportSize({ width: 720, height: 700 });
  await expect(page.locator(".timeline-dock").first()).toBeHidden();
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  await openMenuCommand(page, "Timeline and progress");
  await expect(
    page.getByRole("dialog", { name: "Timeline and progress" }),
  ).toBeVisible();
});

test("short phone viewport does not create page scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/");
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight),
  ).toBeLessThanOrEqual(500);
});

test("desktop astronomy notice remains within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto("/");
  await expandAstronomyNotice(page);
  const bounds = await page
    .getByText(/This work has made use of data from.*mission Gaia/)
    .evaluate((footerText) =>
      footerText.parentElement?.getBoundingClientRect().toJSON(),
    );
  expect(bounds?.bottom).toBeLessThanOrEqual(700);
});

test("desktop integration keeps all four surfaces usable with the map largest", async ({
  page,
}) => {
  // Local observation (piotr, isolated --workers=1, 2026-11-30): this test
  // does two page.goto("/") loads, one per viewport. Chromium / Firefox
  // finish in ~18.5–23s on master 1615e26 (188 chapters) and ~20.6–23s with
  // Book 3 3.51–3.60 data (198 chapters). WebKit takes ~25.8s on master and
  // ~29.6–31s with the extra ten chapters; repeated isolated runs have
  // reached 31s, so the default 30s budget expires even alone. Almost all
  // of the time is app startup / world generation, not extra test steps.
  // Assertions are unchanged.
  test.setTimeout(120_000);
  for (const viewport of [
    { width: 1200, height: 700 },
    { width: 1440, height: 1000 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByLabel("Distance unit")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "pc", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "ly", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByTestId("map-scale-label")).toContainText("ly");

    const browser = page.getByRole("complementary", {
      name: "Object browser",
    });
    const map = page.getByRole("region", {
      name: "Interactive three dimensional nearby stellar-system map",
    });
    const inspector = page.getByRole("complementary", {
      name: "Object inspector",
    });
    const timeline = page.getByRole("region", {
      name: "Reader progress and temporal navigation",
    });
    await expect(browser).toBeVisible();
    await expect(map).toBeVisible();
    await expect(inspector).toBeVisible();
    await expect(timeline).toBeVisible();

    const [browserBox, mapBox, inspectorBox, badgeBox] = await Promise.all([
      browser.boundingBox(),
      map.boundingBox(),
      inspector.boundingBox(),
      page.locator(".map-narrative-badge").boundingBox(),
    ]);
    expect(
      browserBox &&
        mapBox &&
        inspectorBox &&
        mapBox.width > browserBox.width &&
        mapBox.width > inspectorBox.width,
    ).toBe(true);
    expect(
      badgeBox &&
        mapBox &&
        badgeBox.x >= mapBox.x &&
        badgeBox.x + badgeBox.width <= mapBox.x + mapBox.width,
    ).toBe(true);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  }
});

test("the permanent local backdrop preserves responsive map interaction", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const appOrigin = new URL(baseURL!).origin;
  const attemptedCrossOriginRequests: string[] = [];
  await page.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (
      (requestUrl.protocol === "http:" || requestUrl.protocol === "https:") &&
      requestUrl.origin !== appOrigin
    ) {
      attemptedCrossOriginRequests.push(requestUrl.href);
      await route.abort("internetdisconnected");
      return;
    }
    await route.continue();
  });
  for (const viewport of [
    { width: 1280, height: 700 },
    { width: 900, height: 700 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-galactic-starfield",
      "permanent",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-star-sprite",
      "expressive-hybrid",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-component-render-calls",
      "1",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-context-emphasis",
      "0.25",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-known-core-halo-scale",
      "1.25",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-known-visible-footprint-scale",
      "2",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-known-marker",
      "caption-only",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-active-marker",
      "double-segmented-ring-and-tick",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-hover-marker",
      "tooltip",
    );
    await expect(page.getByTestId("star-map-canvas")).toHaveAttribute(
      "data-grid",
      "whisper",
    );
    await expandAstronomyNotice(page);
    await expect(
      page.getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toBeVisible();
  }
  const resourceOrigins = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((entry) => new URL(entry.name).origin),
  );
  expect(
    resourceOrigins.every((origin) => origin === new URL(page.url()).origin),
  ).toBe(true);
  expect(attemptedCrossOriginRequests).toEqual([]);
  await openMenuCommand(page, "Search");
  await page.getByRole("button", { name: "Solar System" }).click();
  await expect(
    page.getByRole("heading", { name: "Solar System" }),
  ).toBeVisible();
});

for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 900, height: 700 },
  { width: 390, height: 844 },
]) {
  test(`expressive map states preserve active, hover, and astronomy-only selection paths at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.setTimeout(45_000);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.14",
          viewChapter: "1.14",
          displayDate: "2144",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    });
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.waitForFunction(
      () => window.__bob034MapPerformance !== undefined,
    );
    const compact = viewport.width < 1200;
    if (compact) {
      await openMenuCommand(page, "Search");
    }
    await expect(
      page.getByRole("button", { name: "Epsilon Eridani Active" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Solar System Last active · Chapter 1.13",
      }),
    ).toBeVisible();
    if (compact) {
      await page
        .getByRole("dialog", { name: "Search" })
        .getByRole("button", { name: "Close" })
        .click();
    }

    const persistentCaptions = page.locator(".narrative-map-label");
    await expect.poll(() => persistentCaptions.count()).toBeGreaterThan(1);
    const captionOpacities = await persistentCaptions.evaluateAll((captions) =>
      captions.map((caption) =>
        Number(caption.getAttribute("data-caption-opacity")),
      ),
    );
    expect(
      captionOpacities.every((opacity) => opacity >= 0.3 && opacity <= 1),
    ).toBe(true);

    const sol = await page.evaluate(() =>
      window.__bob034MapPerformance!.screenPoint("sol"),
    );
    const solMapCaption = page.locator(
      '.narrative-map-label[data-system-id="sol"]',
    );
    const solStatusRail = solMapCaption.locator(".system-status-rail");
    const compactRailTop = await solStatusRail.evaluate(
      (rail) => rail.getBoundingClientRect().top,
    );
    await page.mouse.move(sol.x, sol.y);
    await expect(page.locator(".map-tooltip")).toContainText("Solar System");
    await expect(page.locator(".map-tooltip")).toContainText("Human homeworld");
    await expect(solMapCaption).toHaveCount(1);
    await expect(
      solMapCaption.locator(".narrative-map-label-name"),
    ).toBeHidden();
    await expect
      .poll(async () => {
        const expandedRailTop = await solStatusRail.evaluate(
          (rail) => rail.getBoundingClientRect().top,
        );
        return Math.abs(expandedRailTop - compactRailTop);
      })
      .toBeLessThanOrEqual(1);
    await solMapCaption
      .locator(".system-status-rail")
      .hover({ position: { x: 140, y: 20 } });
    await expect(page.locator(".map-tooltip")).toContainText("Human homeworld");
    await page.mouse.move(1, 1);
    await expect(page.locator(".map-tooltip")).toHaveCount(0);
    await solMapCaption
      .locator(".narrative-map-label-name")
      .hover({ position: { x: 4, y: 4 } });
    await expect(page.locator(".map-tooltip")).toContainText("Solar System");
    await page.mouse.move(1, 1);
    await solMapCaption
      .locator(".system-status-rail")
      .hover({ position: { x: 40, y: 3 } });
    await expect(page.locator(".map-tooltip")).toContainText("Human homeworld");
    await page.mouse.move(1, 1);
    await solMapCaption
      .locator(".narrative-map-label-name")
      .dispatchEvent("click");
    await expect(page.locator(".selection-label")).toHaveCount(0);
    if (compact) {
      await expect(
        page.getByRole("dialog", { name: "Selected object" }),
      ).toBeVisible();
      await page
        .getByRole("dialog", { name: "Selected object" })
        .getByRole("button", { name: "Close" })
        .click();
    }
    await page
      .getByTestId("star-map-canvas")
      .click({ position: { x: 100, y: 40 } });
    await page.mouse.move(1, 1);
    await solStatusRail.hover({ position: { x: 40, y: 3 } });
    await expect(page.locator(".map-tooltip")).toContainText("Human homeworld");
    await solStatusRail.click({ position: { x: 140, y: 20 } });
    await expect(solMapCaption).toHaveCount(1);
    if (compact) {
      await expect(
        page.getByRole("dialog", { name: "Selected object" }),
      ).toBeVisible();
      await page
        .getByRole("dialog", { name: "Selected object" })
        .getByRole("button", { name: "Close" })
        .click();
    }
    if (compact) {
      await openMenuCommand(page, "Search");
    }
    const search = page.getByRole("searchbox", {
      name: "Search visible objects",
    });
    await search.fill("sirius");
    await page.getByRole("button", { name: /^Sirius/ }).click();
    await expect(page.locator(".selection-label")).toHaveCount(0);
    await expect(
      page.locator(".narrative-map-label").filter({ hasText: /^Sirius$/ }),
    ).toHaveCount(1);
    const inspector = compact
      ? page.getByRole("dialog", { name: "Selected object" })
      : page.getByRole("complementary", { name: "Object inspector" });
    await expect(
      inspector.getByText("Not story-known at this view"),
    ).toBeVisible();
    await expect(
      inspector.getByRole("button", { name: "Enter system" }),
    ).toHaveCount(0);
    if (compact) {
      await inspector.getByRole("button", { name: "Close" }).click();
    }
    await settleMapCamera(page);
    const astronomyCaption = page
      .locator(".narrative-map-label")
      .filter({ hasText: /^Sirius$/ });
    await page
      .getByTestId("star-map-canvas")
      .click({ position: { x: 100, y: 40 } });
    // R3F/React can commit caption removal after the click protocol call returns.
    await expect(astronomyCaption).toHaveCount(0);
    await page.mouse.move(1, 1);
    await expect(page.locator(".map-tooltip")).toHaveCount(0);
    await settleMapCamera(page);
    await expect
      .poll(async () => {
        const sirius = await page.evaluate(() =>
          window.__bob034MapPerformance!.screenPoint("stellar-system-000072"),
        );
        await page.mouse.move(sirius.x, sirius.y);
        return page.locator(".map-tooltip").count();
      })
      .toBe(1);
    await page.waitForTimeout(150);
    await page.mouse.move(1, 1);
    await expect(astronomyCaption).toHaveCount(0);
  });
}

test("timeline uses global decorative scrollbars and compact chapter spacing", async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");

  const chapterNavigation = page.locator(".chapter-navigation");
  const scrollbarStyles = await chapterNavigation.evaluate((element) => ({
    standardColor: getComputedStyle(element).scrollbarColor,
    standardWidth: getComputedStyle(element).scrollbarWidth,
    trackBackground: getComputedStyle(element, "::-webkit-scrollbar-track")
      .backgroundColor,
    thumbBackground: getComputedStyle(element, "::-webkit-scrollbar-thumb")
      .backgroundImage,
    thumbRadius: getComputedStyle(element, "::-webkit-scrollbar-thumb")
      .borderRadius,
  }));
  if (browserName === "firefox") {
    expect(scrollbarStyles.standardColor).not.toBe("auto");
    expect(["thin", "none"]).toContain(scrollbarStyles.standardWidth);
  } else {
    expect(scrollbarStyles.standardColor).toBe("auto");
    expect(scrollbarStyles.standardWidth).toBe("auto");
    expect(scrollbarStyles.trackBackground).toBe("rgba(4, 10, 20, 0.55)");
    expect(scrollbarStyles.thumbBackground).toContain("linear-gradient");
    expect(scrollbarStyles.thumbRadius).toBe("999px");
  }

  const nativeSelectStyles = await dockReadThrough(page).evaluate(
    (element) => ({
      standardColor: getComputedStyle(element).scrollbarColor,
      standardWidth: getComputedStyle(element).scrollbarWidth,
      thumbBackground: getComputedStyle(element, "::-webkit-scrollbar-thumb")
        .backgroundImage,
    }),
  );
  expect(nativeSelectStyles.standardColor).toBe("auto");
  if (browserName === "firefox") {
    expect(["auto", "none"]).toContain(nativeSelectStyles.standardWidth);
  } else {
    expect(nativeSelectStyles.standardWidth).toBe("auto");
  }
  expect(nativeSelectStyles.thumbBackground).toBe(
    browserName === "firefox" ? "" : "none",
  );

  const entryWidth = await page
    .locator(".chapter-track-entry")
    .first()
    .evaluate((entry) => entry.getBoundingClientRect().width);
  expect(entryWidth).toBeCloseTo(88, 0);

  const centerlineInsets = await page
    .locator(".chapter-track")
    .evaluate((track) => {
      const style = getComputedStyle(track, "::before");
      return { left: style.left, right: style.right };
    });
  expect(centerlineInsets).toEqual({ left: "44px", right: "44px" });
});

test("reader progress is confirmed before chapter data is unlocked", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.locator(".map-narrative-badge")).toHaveText(
    "Pre-book zero state",
  );
  await expect(page.getByText("1 — Bob Version 1.0")).toHaveCount(0);
  await dockReadThrough(page).selectOption("1.1");
  await expect(
    page.getByRole("dialog", { name: "Confirm read progress" }),
  ).toBeVisible();
  await expect(page.locator(".confirmation-layer")).toHaveCSS(
    "z-index",
    "2147483647",
  );
  await expect(page.locator(".confirmation-backdrop")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Confirm read through" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Confirm read through" }).click();
  await expect(page.getByText("1 — Bob Version 1.0")).toBeVisible();
  await expect(page.locator(".map-narrative-badge")).toContainText(
    "As of Chapter 1.1",
  );
  await expect(
    page.getByRole("button", { name: "Book 1, Chapter 2, locked" }),
  ).toBeDisabled();
  await expect(page.locator(".chapter-track")).toHaveCSS("display", "flex");
  await expect(
    page.getByRole("button", { name: "Set read progress" }),
  ).toHaveCount(0);
  const dockHeight = await page
    .locator(".timeline-dock")
    .evaluate((dock) => dock.getBoundingClientRect().height);
  await page.getByRole("button", { name: "Date mode" }).click();
  await expect
    .poll(() =>
      page
        .locator(".timeline-dock")
        .evaluate((dock) => dock.getBoundingClientRect().height),
    )
    .toBe(dockHeight);
  await page.getByRole("button", { name: "Chapter mode" }).click();
  await page.getByRole("button", { name: "Zero state" }).click();
  await expect(
    page.getByRole("dialog", { name: "Confirm read progress" }),
  ).toHaveCount(0);
  await expect(page.locator(".map-narrative-badge")).toHaveText(
    "Pre-book zero state",
  );
  await expect(dockReadThrough(page)).toHaveValue("1.1");
  await expect(page.getByLabel("As of", { exact: true })).toHaveValue("");
  await dockReadThrough(page).selectOption("");
  await page.getByRole("button", { name: "Confirm read through" }).click();
  await expect(page.locator(".map-narrative-badge")).toHaveText(
    "Pre-book zero state",
  );
  await dockReadThrough(page).selectOption("1.2");
  await page.getByRole("button", { name: "Confirm read through" }).click();
  await page
    .getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" })
    .click();
  const chapterInspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  await expect(
    chapterInspector.getByRole("heading", { name: "Bob Version 2.0" }),
  ).toBeVisible();
  await expect(chapterInspector.getByText("Synopsis")).toBeVisible();
  await expect(
    chapterInspector.getByRole("button", {
      name: "Location: New Handeltown",
    }),
  ).toBeVisible();
  await chapterInspector
    .getByRole("button", { name: "Location: New Handeltown" })
    .click();
  await expect(
    chapterInspector.getByRole("heading", { name: "New Handeltown" }),
  ).toBeVisible();
  await expect(page.locator(".map-narrative-badge")).toContainText(
    "As of Chapter 1.2",
  );
  await page
    .getByRole("button", { name: "Book 1, 2 — Bob Version 2.0" })
    .click();
  await page.getByRole("button", { name: "Date mode" }).click();
  await expect(page.locator(".selection-status")).toHaveText(
    "Chapter inspection closed in Date mode.",
  );
  await expect(
    chapterInspector.getByText(
      "Select a map marker or browser item to inspect its reader-safe details.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Chapter mode" }).click();
  const chapterDotTops = await page
    .locator(".chapter-track .chapter-dot")
    .evaluateAll((dots) => dots.map((dot) => dot.getBoundingClientRect().top));
  expect(
    Math.max(...chapterDotTops) - Math.min(...chapterDotTops),
  ).toBeLessThan(1);
  const selectedChapter = page.locator(
    ".chapter-track-entry button[aria-current='true']",
  );
  const above = await selectedChapter.locator(".chapter-above").boundingBox();
  const dot = await selectedChapter.locator(".chapter-dot").boundingBox();
  expect(
    above && dot && above.y + above.height / 2 < dot.y + dot.height / 2,
  ).toBe(true);
  await expect(selectedChapter.locator(".chapter-details")).toHaveCount(0);
  await expect(selectedChapter).not.toContainText("2133");
  await expect(selectedChapter).not.toContainText(/story time|story year/i);
  const readThroughWidth = await page
    .locator(".spoiler-limit")
    .evaluate((element) => element.getBoundingClientRect().width);
  expect(readThroughWidth).toBeLessThan(210);
  const chapterModeBox = await page
    .getByRole("button", { name: "Chapter mode" })
    .boundingBox();
  const dateModeBox = await page
    .getByRole("button", { name: "Date mode" })
    .boundingBox();
  expect(
    chapterModeBox &&
      dateModeBox &&
      dateModeBox.y >= chapterModeBox.y + chapterModeBox.height,
  ).toBe(true);
  await page.getByRole("button", { name: "Date mode" }).click();
  await page.locator(".date-event-dot").first().click();
  await expect(page.locator(".map-narrative-badge")).toHaveText("As of 2016");
});

test("progressive browser search preserves collapse state and inspects a locale's map context", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Star Systems, 1 visible" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Characters,/ })).toHaveCount(
    0,
  );
  await expect(page.getByText("Astronomy systems")).toHaveCount(0);

  await dockReadThrough(page).selectOption("1.2");
  await page.getByRole("button", { name: "Confirm read through" }).click();
  await expect(
    page.getByRole("dialog", { name: "Confirm read progress" }),
  ).toHaveCount(0);
  const groupLabels = await page
    .locator(".browser-group h3 button")
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("aria-label")),
    );
  expect(groupLabels.map((label) => label?.split(",", 1)[0])).toEqual([
    "Characters",
    "Events",
    "Star Systems",
    "Other Locations",
    "Species",
    "Technologies",
    "Organizations",
  ]);

  const organizations = page.getByRole("button", {
    name: /Organizations, 4 visible/,
  });
  await organizations.click();
  await expect(organizations).toHaveAttribute("aria-expanded", "false");
  const search = page.getByRole("searchbox", {
    name: "Search visible objects",
  });
  await search.fill("applied");
  await expect(
    page.getByRole("button", { name: /Organizations, 1 visible/ }),
  ).toHaveAttribute("aria-expanded", "true");
  await search.fill("");
  await expect(organizations).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "New Handeltown" }).click();
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  // BE-22 dropped New Handeltown's explicit unmapped status: as a locale on
  // Earth it now resolves through its parents to Sol's mapped context.
  const mapContext = inspector.locator(".map-context-section");
  await expect(mapContext.getByText("Mapped", { exact: true })).toBeVisible();
  await expect(inspector.getByText("Explicitly unmapped")).toHaveCount(0);
  // No status tag row: Map context alone states the mapping.
  await expect(inspector.getByText("Narrative-known")).toHaveCount(0);
  await expect(inspector.getByText("Unmapped", { exact: true })).toHaveCount(0);
});

test("browser species rows use assigned icons while ordinary rows retain shared bullets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await dockReadThrough(page).selectOption("1.35");
  await page.getByRole("button", { name: "Confirm read through" }).click();

  const human = page.getByRole("button", { name: "Human" });
  const deltans = page.getByRole("button", { name: /Deltans/ });
  await expect(human.locator("[data-species-item-bullet]")).toHaveCSS(
    "background-color",
    "rgb(77, 217, 255)",
  );
  await expect(deltans.locator("[data-species-item-bullet]")).toHaveCSS(
    "background-color",
    "rgb(182, 156, 255)",
  );
  await expect(human.locator("[data-item-bullet]")).toHaveCount(0);
  await expect(
    page
      .getByRole("button", { name: "Solar System" })
      .locator("[data-item-bullet]"),
  ).toHaveCount(1);
});

test("icon asset specimen renders every production mask on the real UI surface", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1180, height: 760 });
  await page.goto("/");
  await page.evaluate(() => {
    const icons = [
      ["Human", "/assets/species-icons/human.svg", "#4DD9FF"],
      ["Deltan", "/assets/species-icons/deltan.svg", "#B69CFF"],
      ["Pav", "/assets/species-icons/pav.svg", "#FFB347"],
      ["The Others", "/assets/species-icons/others.svg", "#FF6274"],
      ["Quinlan", "/assets/species-icons/quinlan.svg", "#58E0C2"],
      ["Other / Unknown", "/assets/species-icons/unknown.svg", "#98A8B8"],
      ["Colony domes", "/assets/system-markers/colony.svg", "#DDEEFF"],
      ["Homeworld", "/assets/system-markers/homeworld.svg", "#DDEEFF"],
      ["Abandoned world", "/assets/system-markers/abandoned.svg", "#8191A4"],
      ["Colony target", "/assets/system-markers/colony-target.svg", "#7FE56B"],
      ["Installation", "/assets/system-markers/installation.svg", "#D4A7FF"],
    ];
    const specimen = document.createElement("main");
    specimen.id = "icon-asset-specimen";
    specimen.innerHTML = `<h1>Production icon asset specimen</h1><p>16, 20, and 24 CSS-pixel heights · monochrome mask rendering</p><div class="specimen-grid">${icons
      .map(
        ([label, icon, colour]) =>
          `<article><strong>${label}</strong><div>${[16, 20, 24]
            .map(
              (size) =>
                `<span aria-label="${label} at ${size} pixels" style="width:${size}px;height:${size}px;background:${colour};mask:url('${icon}') center/contain no-repeat;-webkit-mask:url('${icon}') center/contain no-repeat"></span>`,
            )
            .join("")}</div></article>`,
      )
      .join("")}</div>`;
    const style = document.createElement("style");
    style.textContent = `
      body { min-height: 100vh; margin: 0; background: radial-gradient(circle at 50% 30%, #111d35, #070b15 68%); color: #dcecff; }
      #icon-asset-specimen { box-sizing: border-box; width: 100%; min-height: 100vh; padding: 42px; font-family: "Noto Sans", sans-serif; }
      #icon-asset-specimen h1 { margin: 0; color: #75e9ff; font-size: 24px; letter-spacing: .14em; text-transform: uppercase; }
      #icon-asset-specimen > p { margin: 10px 0 30px; color: #7890ad; }
      .specimen-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
      .specimen-grid article { min-height: 105px; padding: 18px; border: 1px solid #29445f; border-radius: 10px; background: rgb(7 14 25 / 82%); box-shadow: inset 0 0 24px rgb(50 197 255 / 5%); }
      .specimen-grid strong { display: block; margin-bottom: 18px; font-size: 14px; }
      .specimen-grid article div { display: flex; align-items: center; gap: 24px; }
      .specimen-grid span { display: block; flex: 0 0 auto; }
    `;
    document.head.append(style);
    document.body.replaceChildren(specimen);
  });
  const specimen = page.locator("#icon-asset-specimen");
  await expect(specimen.locator("article")).toHaveCount(11);
  await expect(specimen.locator("article span")).toHaveCount(33);
  await specimen.screenshot({
    path: testInfo.outputPath("icon-asset-specimen.png"),
    animations: "disabled",
  });
  if (testInfo.project.name === "chromium") {
    await specimen.screenshot({
      path: path.resolve(
        "docs/design/artifacts/icon-asset-specimen-chromium.png",
      ),
    });
  }
});

test("nearby astronomy remains a query-only in-context inspector path", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const search = page.getByRole("searchbox", {
    name: "Search visible objects",
  });
  await search.fill("rigil kentaurus");
  await expect(
    page.getByRole("heading", { name: /Nearby astronomy/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Alpha Centauri/ }).click();
  await expect(page.getByText("Not story-known at this view")).toBeVisible();
  await search.fill("");
  await expect(
    page.getByRole("heading", { name: /Nearby astronomy/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Alpha Centauri" }),
  ).toBeVisible();
  await search.fill("GJ 11286");
  await page.getByRole("button", { name: /WISE 0855-0714/ }).click();
  await expect(
    page.getByRole("heading", { name: "WISE 0855-0714" }),
  ).toBeVisible();
  await expect(page.getByText(/brown dwarf · 250 K ± 50 K/)).toBeVisible();
});

test("desktop surfaces stay on one projection through chapter and date changes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await dockReadThrough(page).selectOption("1.2");
  await page.getByRole("button", { name: "Confirm read through" }).click();

  const sharedChapterStatus = "As of Chapter 1.2";
  // The badge's chapter link also names the read chapter's title
  // (BOB-20261116-35B47D); the top-bar status stays number-only.
  const badgeTitle = " · Bob Version 2.0";
  await expect(page.locator(".view-status")).toHaveText(sharedChapterStatus);
  await expect(page.locator(".map-narrative-badge")).toHaveText(
    sharedChapterStatus + badgeTitle,
  );
  await page.getByRole("button", { name: "Bob Active" }).click();
  await expect(
    page
      .getByRole("complementary", { name: "Object inspector" })
      .getByRole("heading", { name: "Bob" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Date mode" }).click();
  await page
    .getByRole("button", { name: /Story state 1 of 1 · 2016 ·/ })
    .click();
  // Date view names only the selected date: no chapter link (T6,
  // BOB-20261120-RQSMDX).
  const sharedDateStatus = "As of 2016";
  await expect(page.locator(".view-status")).toHaveText(sharedDateStatus);
  await expect(page.locator(".map-narrative-badge")).toHaveText(
    sharedDateStatus,
  );
  await expect(
    page.locator(".map-narrative-badge").getByRole("button"),
  ).toHaveCount(0);
  // Bob does not exist yet in 2016, but his card is not cleared (rule (g),
  // BOB-20261120-73F83F); the date marker shows its Date context meanwhile.
  await expect(
    page.getByText(
      "Selection cleared because the object is not eligible in this view.",
    ),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Chapter mode" }).click();
  await expect(page.locator(".view-status")).toHaveText(sharedChapterStatus);
  await expect(page.locator(".map-narrative-badge")).toHaveText(
    sharedChapterStatus + badgeTitle,
  );
  await expect(
    page
      .getByRole("complementary", { name: "Object inspector" })
      .getByRole("heading", { name: "Bob" }),
  ).toBeVisible();
});

test("chapter 1.11 Bob selection resolves through New Handeltown to Sol", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await dockReadThrough(page).selectOption("1.11");
  await page.getByRole("button", { name: "Confirm read through" }).click();

  await page.getByRole("button", { name: "Bob Active", exact: true }).click();

  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  await expect(inspector.getByRole("heading", { name: "Bob" })).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: "New Handeltown" }),
  ).toBeVisible();
  const back = inspector.getByRole("button", { name: "Back" });
  const forward = inspector.getByRole("button", { name: "Forward" });
  await expect(back).toBeDisabled();
  await inspector.getByRole("button", { name: "New Handeltown" }).click();
  await expect(
    inspector.getByRole("heading", { name: "New Handeltown" }),
  ).toBeVisible();
  await expect(back).toBeEnabled();
  await expect(forward).toBeDisabled();
  await back.click();
  await expect(inspector.getByRole("heading", { name: "Bob" })).toBeVisible();
  await expect(forward).toBeEnabled();
  await forward.click();
  await expect(
    inspector.getByRole("heading", { name: "New Handeltown" }),
  ).toBeVisible();
  await back.click();
  await expect(inspector.getByRole("heading", { name: "Bob" })).toBeVisible();
  await expect(page.locator(".selection-label")).toHaveCount(0);
  await expect(
    page.locator(".narrative-map-label").filter({ hasText: /^Solar System$/ }),
  ).toHaveCount(1);
  await expect(page.locator(".selection-status")).toHaveText(
    "Bob restored from inspector history.",
  );
});

test("classical catalogue aliases find reader-visible Eridani and Hydri names", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await dockReadThrough(page).selectOption("1.18");
  await page.getByRole("button", { name: "Confirm read through" }).click();

  const search = page.getByRole("searchbox", {
    name: "Search visible objects",
  });
  await search.fill("GJ 150");
  await page
    .getByRole("button", { name: /^Delta Eridani(?: Active)?$/ })
    .click();
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  await expect(
    inspector.getByRole("heading", { name: "Delta Eridani", exact: true }),
  ).toBeVisible();

  await search.fill("GJ 19");
  await page.getByRole("button", { name: /^Beta Hydri(?: Active)?$/ }).click();
  await expect(
    inspector.getByRole("heading", { name: "Beta Hydri", exact: true }),
  ).toBeVisible();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`mobile chrome gives the map the screen at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.waitForFunction(
      () => window.__bob034MapPerformance !== undefined,
    );

    const topbar = await page.locator(".topbar").boundingBox();
    expect(topbar!.height).toBeLessThanOrEqual(53);
    const canvas = await page.getByTestId("star-map-canvas").boundingBox();
    expect(canvas!.width).toBeGreaterThanOrEqual(viewport.width - 2);
    expect(canvas!.height).toBeGreaterThanOrEqual(
      viewport.height - topbar!.height - 2,
    );
    expect(
      await page.evaluate(() => ({
        height: document.documentElement.scrollHeight,
        width: document.documentElement.scrollWidth,
      })),
    ).toEqual({ height: viewport.height, width: viewport.width });

    // Read through stays in the bar as the compact chip; the mode and command
    // set moves to the menu drawer, which has no As of select
    // (BOB-20261114-CTS3FN).
    const readThrough = page.locator("#topbar-read-through");
    await expect(readThrough).toBeVisible();
    await expect(readThrough).toHaveText("Pre-book");
    const readThroughBox = (await readThrough.boundingBox())!;
    expect(readThroughBox.height).toBeGreaterThanOrEqual(43.5);
    expect(readThroughBox.width).toBeLessThan(150);
    await expect(
      page.locator("#map-stage").getByRole("button", { name: "Search" }),
    ).toBeVisible();
    await expect(
      page.locator(".topbar").getByRole("button", { name: "Search" }),
    ).toHaveCount(0);
    const menuButton = page.getByRole("button", { name: "Menu" });
    const menuBox = await menuButton.boundingBox();
    // 44px tap targets; allow sub-pixel layout rounding (Firefox reports 43.99998).
    expect(menuBox!.width).toBeGreaterThanOrEqual(43.5);
    expect(menuBox!.height).toBeGreaterThanOrEqual(43.5);
    await menuButton.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Close" })).toBeFocused();
    await expect(drawer.getByLabel("As of", { exact: true })).toHaveCount(0);
    for (const name of [
      "Close",
      "Chapter mode",
      "Search",
      "Timeline and progress",
      "Reset view",
    ]) {
      const box = await drawer.getByRole("button", { name }).boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(43.5);
    }
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(menuButton).toBeFocused();

    // Astronomy notice: a collapsed chip in the map's bottom-right corner.
    const chip = page.getByRole("button", { name: /^Astronomy data credits:/ });
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expect(
      page.getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toHaveCount(0);
    const chipBox = await chip.boundingBox();
    expect(chipBox!.height).toBeGreaterThanOrEqual(43.5);
    expect(chipBox!.x + chipBox!.width).toBeLessThanOrEqual(viewport.width);
    expect(chipBox!.x).toBeGreaterThan(viewport.width / 3);
    // The collapsed chip itself shows the short backdrop credit, unclipped.
    const summary = chip.locator(".astronomy-notice-summary");
    await expect(summary).toHaveText(/^NASA\/GSFC SVS\s·\sESA\/Gaia\/DPAC$/);
    expect(
      await summary.evaluate(
        (element) =>
          element.scrollHeight <= element.clientHeight + 1 &&
          element.scrollWidth <= element.clientWidth + 1,
      ),
    ).toBe(true);
    await chip.click();
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    const card = page.getByRole("region", { name: "Astronomy data credits" });
    await expect(card).toBeVisible();
    await expect(
      card.getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toBeVisible();
    const cardBox = await card.boundingBox();
    expect(cardBox!.y).toBeGreaterThanOrEqual(topbar!.height);
    expect(cardBox!.x).toBeGreaterThanOrEqual(0);
    expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(chipBox!.y);
    await chip.click();
    await expect(card).toHaveCount(0);
    await chip.click();
    await page.keyboard.press("Escape");
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expect(chip).toBeFocused();

    // Reset view: a 44px icon control in the map's top-right corner.
    const map = await page.locator("#map-stage").boundingBox();
    const reset = page
      .locator("#map-stage")
      .getByRole("button", { name: "Reset view" });
    const resetBox = await reset.boundingBox();
    expect(resetBox!.width).toBeCloseTo(44, 0);
    expect(resetBox!.height).toBeCloseTo(44, 0);
    expect(map!.x + map!.width - (resetBox!.x + resetBox!.width)).toBeLessThan(
      12,
    );
    expect(resetBox!.y - map!.y).toBeLessThan(12);
    const badge = await page.locator(".map-narrative-badge").boundingBox();
    expect(badge!.x + badge!.width).toBeLessThan(resetBox!.x);
    await settleMapCamera(page);
    const before = await page.evaluate(
      () => window.__bob034MapPerformance!.snapshot().framingRevision,
    );
    await reset.click();
    await page.waitForFunction(
      (revision) =>
        window.__bob034MapPerformance!.snapshot().framingRevision > revision,
      before,
    );
  });
}

test("compact Search pill does not overlap the badge or Reset view and opens search", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForFunction(() => window.__bob034MapPerformance !== undefined);
  const map = page.locator("#map-stage");
  const pill = map.getByRole("button", { name: "Search" });
  const reset = map.getByRole("button", { name: "Reset view" });
  const badge = page.locator(".map-narrative-badge");
  await expect(pill).toBeVisible();
  const pillBox = (await pill.boundingBox())!;
  const resetBox = (await reset.boundingBox())!;
  const badgeBox = (await badge.boundingBox())!;
  expect(pillBox.height).toBeCloseTo(44, 0);
  expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(pillBox.x + 0.5);
  expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(resetBox.x + 0.5);
  expect(resetBox.x - (pillBox.x + pillBox.width)).toBeGreaterThan(70);
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) =>
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;
  expect(overlaps(pillBox, badgeBox)).toBe(false);
  expect(overlaps(pillBox, resetBox)).toBe(false);
  await pill.click();
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search).toBeVisible();
  await expect(
    search.getByRole("searchbox", { name: "Search visible objects" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(pill).toBeFocused();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`compact 1.61 badge wraps without truncation or overlap at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await seedChapter(page, "1.61");
    await page.setViewportSize(viewport);
    await page.goto("/");
    const map = page.locator("#map-stage");
    const pill = map.getByRole("button", { name: "Search" });
    const reset = map.getByRole("button", { name: "Reset view" });
    const badge = page.locator(".map-narrative-badge");
    await expect(badge).toHaveText("As of Chapter 1.61");
    await expect(pill).toBeVisible();
    const [pillBox, resetBox, badgeBox] = (await Promise.all([
      pill.boundingBox(),
      reset.boundingBox(),
      badge.boundingBox(),
    ])) as { x: number; y: number; width: number; height: number }[];
    const overlaps = (
      a: { x: number; y: number; width: number; height: number },
      b: { x: number; y: number; width: number; height: number },
    ) =>
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y;
    expect(overlaps(badgeBox, pillBox)).toBe(false);
    expect(overlaps(badgeBox, resetBox)).toBe(false);
    expect(overlaps(pillBox, resetBox)).toBe(false);
    // The pill and Reset view keep their full size.
    expect(pillBox.height).toBeCloseTo(44, 0);
    expect(resetBox.width).toBeCloseTo(44, 0);
    expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(viewport.width);
    expect(resetBox.x + resetBox.width).toBeLessThanOrEqual(viewport.width);
    // The whole text, including the chapter number, is shown: nothing is
    // clipped horizontally or vertically, and it takes at most two lines.
    const metrics = await badge.evaluate((element) => {
      const style = getComputedStyle(element);
      const range = document.createRange();
      range.selectNodeContents(element);
      // The chapter is a button (inline-block in Chromium), whose box and
      // text rects sit a pixel or so off the line's text rect; tops within
      // 3px are one visual line.
      const lineTops: number[] = [];
      for (const rect of range.getClientRects())
        if (lineTops.every((top) => Math.abs(top - rect.top) > 3))
          lineTops.push(rect.top);
      return {
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        lineHeight: parseFloat(style.lineHeight),
        paddingY:
          parseFloat(style.paddingTop) + parseFloat(style.paddingBottom),
        lines: lineTops.length,
      };
    });
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight);
    expect(metrics.lines).toBeLessThanOrEqual(2);
    expect(metrics.clientHeight).toBeLessThanOrEqual(
      2 * metrics.lineHeight + metrics.paddingY + 1,
    );
  });
}

test("desktop search stays in the object browser and the map has no Search pill", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(
    page.locator("#map-stage").getByRole("button", { name: "Search" }),
  ).toHaveCount(0);
  const browser = page.getByRole("complementary", { name: "Object browser" });
  await expect(browser).toBeVisible();
  await expect(
    browser.getByRole("searchbox", { name: "Search visible objects" }),
  ).toBeVisible();
});

test("desktop chrome keeps the workspace with a slimmer bar and a larger map", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const topbar = await page.locator(".topbar").boundingBox();
  expect(topbar!.height).toBeLessThanOrEqual(53);
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  await expect(page.locator("#topbar-read-through")).toBeVisible();
  await expect(dockReadThrough(page)).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Object browser" }),
  ).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Object inspector" }),
  ).toBeVisible();
  const map = await page.locator("#map-stage").boundingBox();
  // Master f4177fd measured a 523px map at this viewport.
  expect(map!.height).toBeGreaterThan(560);
  const reset = page
    .locator("#map-stage")
    .getByRole("button", { name: "Reset view" });
  const resetBox = await reset.boundingBox();
  expect(resetBox!.width).toBeCloseTo(44, 0);
  expect(map!.x + map!.width - (resetBox!.x + resetBox!.width)).toBeLessThan(
    12,
  );
  // The only desktop top-bar buttons are the "What is this?" About and
  // "What's new" links and the compact Read through chip (no text Reset view).
  await expect(page.locator(".topbar").getByRole("button")).toHaveText([
    "What is this?",
    "What\u2019s new",
    "Pre-book",
  ]);
  await reset.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Reset view");
  await expect(page.getByRole("tooltip")).toBeVisible();
});

async function expectAboutDialogContent(page: Page) {
  const dialog = page.getByRole("dialog", { name: "What is this?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);
  const credit =
    "Admiral Ackbar illustration by Michael Sutfin, from The New Essential Guide to Characters. Star Wars © Lucasfilm Ltd. Used under fair use.";
  const image = dialog.getByRole("img", { name: credit });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("alt", credit);
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBe(150);
  await expect(dialog.locator("figcaption")).toHaveText(
    "GUPPI, or Admiral Ackbar",
  );
  const captionLink = dialog.getByRole("link", { name: "Admiral Ackbar" });
  await expect(captionLink).toHaveAttribute(
    "href",
    "https://starwars.fandom.com/wiki/File:Ackbar-NEGTC.png",
  );
  await expect(captionLink).toHaveAttribute("target", "_blank");
  await expect(captionLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(dialog.locator(".about-copy").getByRole("listitem")).toHaveCount(
    4,
  );
  await expect(dialog.getByRole("heading", { name: "Credits" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Forget my progress" }),
  ).toBeVisible();
  for (const [name, href] of [
    ["Dennis E. Taylor", "http://dennisetaylor.org/status-of-things/"],
    ["maciek@bobiverse.space", "mailto:maciek@bobiverse.space"],
    [
      "github.com/maciekgajewski/bobiverse",
      "https://github.com/maciekgajewski/bobiverse",
    ],
  ] as const) {
    await expect(dialog.getByRole("link", { name })).toHaveAttribute(
      "href",
      href,
    );
  }
  await expect(
    dialog.getByRole("link", { name: "Dennis E. Taylor" }),
  ).toHaveAttribute("rel", "noopener noreferrer");
  const closeBox = await dialog
    .getByRole("button", { name: "Close" })
    .boundingBox();
  expect(closeBox!.width).toBeGreaterThanOrEqual(43.5);
  expect(closeBox!.height).toBeGreaterThanOrEqual(43.5);
  return dialog;
}

test("desktop About dialog opens from the title link and closes three ways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const link = page
    .locator(".topbar-title")
    .getByRole("button", { name: "What is this?" });
  await expect(link).toBeVisible();

  await link.click();
  let dialog = await expectAboutDialogContent(page);
  const box = await dialog.boundingBox();
  // Centred, 520px wide.
  expect(box!.width).toBeCloseTo(520, 0);
  expect(Math.abs(box!.x + box!.width / 2 - 640)).toBeLessThan(2);
  // Focus stays inside: Close, the caption link, the three body links,
  // Credits links, Forget my progress, then back to Close.
  for (const name of [
    "Admiral Ackbar",
    "Dennis E. Taylor",
    "maciek@bobiverse.space",
    "github.com/maciekgajewski/bobiverse",
  ]) {
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("link", { name })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("link", {
      name: "Astronomy backdrop: NASA/Goddard Space Flight Center Scientific Visualization Studio, Deep Star Maps 2020; Gaia DR2: ESA/Gaia/DPAC.",
    }),
  ).toBeFocused();
  await dialog.getByRole("button", { name: "Forget my progress" }).focus();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(link).toBeFocused();

  await link.click();
  dialog = await expectAboutDialogContent(page);
  await page.mouse.click(20, 400);
  await expect(dialog).toHaveCount(0);
  await expect(link).toBeFocused();

  await link.click();
  dialog = await expectAboutDialogContent(page);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(link).toBeFocused();
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`compact About dialog opens from the menu at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(
      page.locator(".topbar").getByRole("button", { name: "What is this?" }),
    ).toHaveCount(0);
    const menuButton = page.getByRole("button", { name: "Menu" });
    await menuButton.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    const row = drawer.getByRole("button", { name: "What is this?" });
    await expect(drawer.getByRole("button").last()).toHaveText("What is this?");
    await row.scrollIntoViewIfNeeded();
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await row.click();
    await expect(drawer).toHaveCount(0);
    let dialog = await expectAboutDialogContent(page);
    const box = await dialog.boundingBox();
    const image = await dialog
      .getByRole("img", {
        name: "Admiral Ackbar illustration by Michael Sutfin, from The New Essential Guide to Characters. Star Wars © Lucasfilm Ltd. Used under fair use.",
      })
      .boundingBox();
    if (viewport.height > 500) {
      // Bottom sheet with the picture above the text.
      expect(box!.width).toBeCloseTo(viewport.width, 0);
      expect(box!.y + box!.height).toBeCloseTo(viewport.height, 0);
      expect(image!.width).toBeCloseTo(150, 0);
      const copy = await dialog.locator(".about-copy").boundingBox();
      expect(copy!.y).toBeGreaterThan(image!.y + image!.height);
    } else {
      // Short landscape: picture beside the text, inside 390px of height.
      expect(image!.width).toBeCloseTo(108, 0);
      expect(image!.height).toBeCloseTo(144, 0);
      const copy = await dialog.locator(".about-copy").boundingBox();
      expect(copy!.x).toBeGreaterThan(image!.x + image!.width);
    }

    // Outside the sheet (portrait) and the 0.5rem-inset dialog (landscape).
    await page.mouse.click(3, 3);
    await expect(dialog).toHaveCount(0);
    await expect(menuButton).toBeFocused();

    await openMenuCommand(page, "What is this?");
    dialog = await expectAboutDialogContent(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(menuButton).toBeFocused();

    await openMenuCommand(page, "What is this?");
    dialog = await expectAboutDialogContent(page);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(menuButton).toBeFocused();
  });
}

// The About caption's "GUPPI" opens GUPPI's card only once GUPPI is known
// (introduced in Chapter 1.2); before that, and in zero state, it is plain text.
async function storeKnowledgeChapter(page: Page, chapter: string) {
  await page.addInitScript((value) => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: value,
        viewChapter: value,
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  }, chapter);
}

for (const chapter of [null, "1.1"] as const) {
  test(`About caption keeps GUPPI as plain text ${chapter ? `at Chapter ${chapter}` : "in zero state"}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    if (chapter) await storeKnowledgeChapter(page, chapter);
    await page.goto("/");
    await page
      .locator(".topbar-title")
      .getByRole("button", { name: "What is this?" })
      .click();
    const dialog = await expectAboutDialogContent(page);
    const caption = dialog.locator("figcaption");
    await expect(caption.getByRole("button")).toHaveCount(0);
    await expect(caption.getByRole("link")).toHaveText(["Admiral Ackbar"]);
    await caption.getByText(/^GUPPI/).click();
    await expect(dialog).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "GUPPI interface" }),
    ).toHaveCount(0);
  });
}

test("desktop About caption opens GUPPI's card once GUPPI is known", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await storeKnowledgeChapter(page, "1.2");
  await page.goto("/");
  const link = page
    .locator(".topbar-title")
    .getByRole("button", { name: "What is this?" });
  await link.click();
  const dialog = await expectAboutDialogContent(page);
  await expect(dialog.locator("figcaption")).toHaveText(
    "GUPPI, or Admiral Ackbar",
  );
  await dialog.getByRole("button", { name: "GUPPI" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .locator(".right-rail")
      .getByRole("heading", { level: 2, name: "GUPPI interface" }),
  ).toBeVisible();
  await expect(link).toBeFocused();
});

test("compact About caption opens GUPPI's card in the detail sheet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await storeKnowledgeChapter(page, "1.2");
  await page.goto("/");
  await openMenuCommand(page, "What is this?");
  const dialog = await expectAboutDialogContent(page);
  await dialog.getByRole("button", { name: "GUPPI" }).click();
  await expect(dialog).toHaveCount(0);
  const sheet = page.getByRole("dialog", { name: "Selected object" });
  await expect(
    sheet.getByRole("heading", { level: 2, name: "GUPPI interface" }),
  ).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Close" })).toBeFocused();
});

// Compact chapter selector (Variant A): top-bar chip and chapter picker.
async function chooseTopbarChapter(page: Page, name: string): Promise<void> {
  await page.locator("#topbar-read-through").click();
  await page
    .getByRole("dialog", { name: "Read through" })
    .getByRole("radio", { name, exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Read through" })).toHaveCount(
    0,
  );
  await page
    .getByRole("dialog", { name: "Confirm read progress" })
    .getByRole("button", { name: "Confirm read through" })
    .click();
}

async function expectTapSizedCells(page: Page): Promise<void> {
  const picker = page.getByRole("dialog", { name: "Read through" });
  // 44px targets; allow sub-pixel layout rounding (Firefox reports 43.99998).
  for (const control of [
    picker.getByRole("button", { name: "Close" }),
    picker.getByRole("radio", { name: "Pre-book zero state" }),
    picker.getByRole("tab", { name: /^Book 1,/ }),
  ]) {
    const box = (await control.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    expect(box.width).toBeGreaterThanOrEqual(43.5);
  }
  const cells = await picker
    .locator(".chapter-picker-cell")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top, width: rect.width, height: rect.height };
      }),
    );
  expect(cells.length).toBeGreaterThan(0);
  for (const cell of cells) {
    expect(cell.width).toBeGreaterThanOrEqual(43.5);
    expect(cell.height).toBeGreaterThanOrEqual(43.5);
  }
  // Five columns: the first five cells share a row and the sixth wraps.
  const firstRow = cells.slice(0, 5).map(({ top }) => top);
  expect(Math.max(...firstRow) - Math.min(...firstRow)).toBeLessThan(1);
  if (cells.length > 5) expect(cells[5]!.top).toBeGreaterThan(cells[0]!.top);
}

test("desktop Read through chip opens a popover and confirms a chapter", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const chip = page.locator("#topbar-read-through");
  await expect(chip).toHaveAccessibleName("Read through, Pre-book zero state");
  await expect(chip).toHaveText("Pre-book");
  await expect(chip).toHaveAttribute("aria-haspopup", "dialog");
  const chipBox = (await chip.boundingBox())!;
  expect(chipBox.height).toBeGreaterThanOrEqual(43.5);
  await expect(page.locator(".read-through-chip-pill")).toHaveCSS(
    "height",
    "34px",
  );

  await chip.click();
  await expect(chip).toHaveAttribute("aria-expanded", "true");
  const picker = page.getByRole("dialog", { name: "Read through" });
  await expect(picker).toBeVisible();
  await expect(picker).toHaveAttribute("aria-modal", "true");
  await expect(
    picker.getByRole("radio", { name: "Pre-book zero state" }),
  ).toBeFocused();
  // A right-anchored popover just under the chip, not a full-width sheet.
  const pickerBox = (await picker.boundingBox())!;
  expect(pickerBox.y).toBeGreaterThanOrEqual(chipBox.y + chipBox.height - 1);
  expect(pickerBox.y).toBeLessThan(chipBox.y + chipBox.height + 16);
  expect(
    Math.abs(pickerBox.x + pickerBox.width - (chipBox.x + chipBox.width)),
  ).toBeLessThan(2);
  expect(pickerBox.width).toBeGreaterThan(340);
  expect(pickerBox.width).toBeLessThan(380);
  expect(pickerBox.y + pickerBox.height).toBeLessThanOrEqual(800);
  await expect(page.locator("main.app-shell")).toHaveAttribute("inert", "");
  await expectTapSizedCells(page);

  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(chip).toBeFocused();
  await expect(dockReadThrough(page)).toHaveValue("");

  await chooseTopbarChapter(page, "Book 1 · Chapter 2");
  await expect(chip).toHaveText("1 · Ch 2");
  await expect(chip).toHaveAccessibleName("Read through, Book 1 Chapter 2");
  await expect(chip).toBeFocused();
  await expect(dockReadThrough(page)).toHaveValue("1.2");
  await expect(page.locator(".map-narrative-badge")).toContainText(
    "As of Chapter 1.2",
  );
  // Reopening highlights the confirmed chapter.
  await chip.click();
  const current = page
    .getByRole("dialog", { name: "Read through" })
    .getByRole("radio", { name: "Book 1 · Chapter 2", exact: true });
  await expect(current).toHaveAttribute("aria-checked", "true");
  await expect(current).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("radio", { name: "Book 1 · Chapter 3", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dockReadThrough(page)).toHaveValue("1.2");
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`compact Read through picker is a tap-sized sheet at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const chip = page.locator("#topbar-read-through");
    const chipBox = (await chip.boundingBox())!;
    expect(chipBox.height).toBeGreaterThanOrEqual(43.5);
    await expect(page.locator(".read-through-chip-pill")).toHaveCSS(
      "height",
      "36px",
    );
    await chip.click();
    const picker = page.getByRole("dialog", { name: "Read through" });
    await expect(picker).toBeVisible();
    await expect(
      picker.getByRole("heading", { name: "Read through" }),
    ).toBeVisible();
    const box = (await picker.boundingBox())!;
    // Portrait: a full-width bottom sheet. Short landscape: a right drawer.
    expect(box.x + box.width).toBeGreaterThanOrEqual(viewport.width - 1);
    expect(box.y + box.height).toBeGreaterThanOrEqual(viewport.height - 1);
    expect(box.y).toBeGreaterThanOrEqual(-1);
    if (viewport.height > viewport.width) {
      expect(box.x).toBeLessThanOrEqual(1);
    }
    await expectTapSizedCells(page);
    expect(
      await page.evaluate(() => ({
        height: document.documentElement.scrollHeight,
        width: document.documentElement.scrollWidth,
      })),
    ).toEqual({ height: viewport.height, width: viewport.width });

    await picker.getByRole("button", { name: "Close" }).click();
    await expect(picker).toHaveCount(0);
    await expect(chip).toBeFocused();

    await chooseTopbarChapter(page, "Book 1 · Chapter 2");
    await expect(chip).toHaveText("1 · Ch 2");
    await expect(page.locator(".map-narrative-badge")).toContainText(
      "As of Chapter 1.2",
    );
    await openMenuCommand(page, "Timeline and progress");
    await expect(
      page
        .getByRole("dialog", { name: "Timeline and progress" })
        .getByLabel("Read through"),
    ).toHaveValue("1.2");
  });
}

// BOB-20261114-CTS3FN: confirming a Read through chapter, forwards or backwards,
// shows that chapter's universe, and the phone menu has no As of select.
for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`picking a read-through chapter shows that chapter at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    // Local observation (piotr, isolated --workers=1, 2026-11-30): this
    // test does a page.goto("/") plus a reload. Chromium / Firefox finish
    // in ~20–24s; WebKit takes ~27–28s on master 1615e26 and ~35s (one
    // isolated run 54s) with Book 3 3.51–3.60 data. The default 30s budget
    // is already expired in isolation on WebKit once the corpus includes
    // 3.60. Assertions are unchanged.
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem("cts3fn-seeded")) return;
      window.sessionStorage.setItem("cts3fn-seeded", "1");
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.3",
          viewChapter: "1.1",
          displayDate: "2016",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    });
    await page.goto("/");
    const compact = viewport.width < 1200;
    const badge = page.locator(".map-narrative-badge");
    const chip = page.locator("#topbar-read-through");
    const stored = () =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("bobiverse.app-state.v2")!) as {
            furthestChapterRead: string | null;
            viewChapter: string | null;
            mode: string;
          },
      );
    await expect(badge).toContainText("As of Chapter 1.1");
    await expect(chip).toHaveText("1 · Ch 3");

    if (compact) {
      await page.getByRole("button", { name: "Menu" }).click();
      const drawer = page.getByRole("dialog", { name: "Menu" });
      await expect(
        drawer.getByRole("button", { name: "Chapter mode" }),
      ).toBeVisible();
      await expect(drawer.getByLabel("As of", { exact: true })).toHaveCount(0);
      await expect(drawer.locator("select")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
    } else {
      // Desktop keeps the dock's As of select (out of scope).
      await expect(page.locator("#desktop-knowledge-through")).toHaveValue(
        "1.1",
      );
    }

    // Forwards, from an earlier knowledge view.
    await chooseTopbarChapter(page, "Book 1 · Chapter 5");
    await expect(chip).toHaveText("1 · Ch 5");
    await expect(badge).toContainText("As of Chapter 1.5");
    await expect.poll(stored).toMatchObject({
      furthestChapterRead: "1.5",
      viewChapter: "1.5",
      mode: "chapter",
    });
    if (!compact) {
      await expect(page.locator("#desktop-knowledge-through")).toHaveValue(
        "1.5",
      );
      await expect(
        page.getByRole("button", { name: "Book 1, Chapter 6, locked" }),
      ).toBeDisabled();
    }

    // Backwards, from Date mode: the ceiling and the view both move back.
    if (compact) {
      await openMenuCommand(page, "Date mode");
      if (await page.getByRole("dialog", { name: "Menu" }).count())
        await page.keyboard.press("Escape");
    } else {
      await page.getByRole("button", { name: "Date mode" }).click();
    }
    await expect(badge).toHaveText(/^As of (?!Chapter )[^·]*\d{4}$/);
    await chooseTopbarChapter(page, "Book 1 · Chapter 2");
    await expect(chip).toHaveText("1 · Ch 2");
    await expect(badge).toContainText("As of Chapter 1.2");
    await expect.poll(stored).toMatchObject({
      furthestChapterRead: "1.2",
      viewChapter: "1.2",
      mode: "chapter",
    });
    if (!compact) {
      await expect(
        page.getByRole("button", { name: "Chapter mode" }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.getByRole("button", { name: "Book 1, Chapter 3, locked" }),
      ).toBeDisabled();
      const options = await page
        .locator("#desktop-knowledge-through option")
        .evaluateAll((elements) =>
          elements.map((element) => (element as HTMLOptionElement).value),
        );
      expect(options).toEqual(["", "1.1", "1.2"]);
    }

    // The choice survives a reload.
    await page.reload();
    await expect(badge).toContainText("As of Chapter 1.2");
    await expect(chip).toHaveText("1 · Ch 2");
  });
}

// After merging the compact chapter selector, the picker must stack above an
// open detail sheet, take focus, and be the only layer Escape dismisses.
for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`chapter picker stacks over the open detail sheet at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.waitForFunction(
      () => window.__bob034MapPerformance !== undefined,
    );
    await openMenuCommand(page, "Search");
    const browser = page.getByRole("dialog", { name: "Search" });
    await browser
      .getByRole("searchbox", { name: "Search visible objects" })
      .fill("Earth");
    await browser.getByRole("button", { name: /^Earth/ }).click();

    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(sheet.getByRole("heading", { name: "Earth" })).toBeVisible();

    const chip = page.locator("#topbar-read-through");
    await chip.click();
    const picker = page.getByRole("dialog", { name: "Read through" });
    await expect(picker).toBeVisible();
    await expect(picker).toHaveAttribute("aria-modal", "true");
    await expect(sheet).toBeVisible();

    const box = (await picker.boundingBox())!;
    const hit = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return {
          picker: el?.closest(".chapter-picker") != null,
          sheet: el?.closest(".detail-sheet") != null,
        };
      },
      { x: box.x + box.width / 2, y: box.y + Math.min(48, box.height / 2) },
    );
    expect(hit).toEqual({ picker: true, sheet: false });
    await expect(
      picker.getByRole("radio", { name: "Pre-book zero state" }),
    ).toBeFocused();
    await expect(picker.getByRole("button", { name: "Close" })).toBeVisible();
    await expect(
      picker.getByRole("radio", { name: "Book 1 · Chapter 1", exact: true }),
    ).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(sheet.getByRole("heading", { name: "Earth" })).toBeVisible();
    await expect(chip).toBeFocused();

    await chip.click();
    await expect(picker).toBeVisible();
    await picker.getByRole("button", { name: "Close" }).click();
    await expect(picker).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(chip).toBeFocused();

    await chip.click();
    await expect(picker).toBeVisible();
    // Portrait: the sheet sits under the top of the viewport. Landscape: the
    // left half is free. Either point is the picker's backdrop, not the sheet.
    const backdropPoint =
      viewport.height > viewport.width
        ? { x: 20, y: 80 }
        : { x: 20, y: Math.round(viewport.height / 2) };
    expect(
      await page.evaluate(
        ({ x, y }) =>
          document
            .elementFromPoint(x, y)
            ?.closest(".chapter-picker-backdrop") != null,
        backdropPoint,
      ),
    ).toBe(true);
    await page.mouse.click(backdropPoint.x, backdropPoint.y);
    await expect(picker).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(chip).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });
}

// Inspector header (BOB-20261114-AYW3EN): kind under the name, Map context
// last, and a header illustration for species and GUPPI, on desktop and in
// the compact detail sheet.
const ACKBAR_CREDIT =
  "Admiral Ackbar illustration by Michael Sutfin, from The New Essential Guide to Characters. Star Wars © Lucasfilm Ltd. Used under fair use.";

async function inspectFromBrowser(page: Page, query: string, name: RegExp) {
  const compact = page.viewportSize()!.width < 1200;
  if (compact) await openMenuCommand(page, "Search");
  const browser = compact
    ? page.getByRole("dialog", { name: "Search" })
    : page.getByRole("complementary", { name: "Object browser" });
  await browser
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill(query);
  await browser.getByRole("button", { name }).first().click();
  return compact
    ? page.getByRole("dialog", { name: "Selected object" })
    : page.getByRole("complementary", { name: "Object inspector" });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`inspector header shows kind, illustrations and Map context last at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "bobiverse.app-state.v2",
        JSON.stringify({
          furthestChapterRead: "1.2",
          viewChapter: "1.2",
          displayDate: "2133",
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    });
    await page.goto("/");

    let inspector = await inspectFromBrowser(page, "Earth", /^Earth/);
    const earth = inspector.getByRole("heading", { level: 2, name: "Earth" });
    await expect(earth).toBeVisible();
    const kind = inspector.locator(".inspector-header .entity-kind");
    await expect(kind).toHaveText("planet");
    const nameBox = (await earth.boundingBox())!;
    const kindBox = (await kind.boundingBox())!;
    expect(kindBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1);
    expect(
      await kind.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeLessThan(
      await earth.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    );
    await expect(inspector.getByText("Location kind")).toHaveCount(0);
    const lastSection = inspector.locator(".narrative-details > :last-child");
    await expect(lastSection).toHaveClass(/map-context-section/);
    await expect(lastSection.getByRole("heading")).toHaveText("Map context");
    await expect(lastSection).toContainText("Mapped");
    await expect(inspector.locator(".joined-astronomy")).toHaveCount(1);
    if (viewport.width < 1200)
      await inspector.getByRole("button", { name: "Close" }).click();

    inspector = await inspectFromBrowser(page, "Human", /^Human/);
    await expect(
      inspector.getByRole("heading", { level: 2, name: "Human" }),
    ).toBeVisible();
    const icon = inspector.getByRole("img", { name: "Human species icon" });
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute(
      "data-header-illustration",
      "species-icon",
    );
    if (viewport.width < 1200)
      await inspector.getByRole("button", { name: "Close" }).click();

    inspector = await inspectFromBrowser(page, "GUPPI", /^GUPPI interface/);
    const guppiHeading = inspector.getByRole("heading", {
      level: 2,
      name: "GUPPI interface",
    });
    await expect(guppiHeading).toBeVisible();
    const guppi = inspector.getByRole("img", { name: ACKBAR_CREDIT });
    await expect(guppi).toBeVisible();
    await expect(guppi).toHaveAttribute(
      "src",
      "/assets/guppi-ackbar-head.webp",
    );
    await expect
      .poll(() =>
        guppi.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBe(66);
    const imageBox = (await guppi.boundingBox())!;
    const headingBox = (await guppiHeading.boundingBox())!;
    // Beside the name, inside the header row.
    expect(imageBox.x).toBeGreaterThan(headingBox.x);
    expect(imageBox.y).toBeLessThan(headingBox.y + headingBox.height);
  });
}

test("GUPPI's header illustration never appears before GUPPI is known", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.1",
        viewChapter: "1.1",
        displayDate: "2133",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  });
  await page.goto("/");
  const browser = page.getByRole("complementary", { name: "Object browser" });
  await browser
    .getByRole("searchbox", { name: "Search visible objects" })
    .fill("GUPPI");
  await expect(browser.getByRole("button", { name: /GUPPI/ })).toHaveCount(0);
  await expect(
    page.locator('img[src="/assets/guppi-ackbar-head.webp"]'),
  ).toHaveCount(0);
});

/**
 * BOB-20261115-4CNJ7E: no canonical chapter data has inline entity links yet,
 * so this test-only route rewrites one prose field of the dev server's JSON
 * module before the app prepares (and validates) the corpus. Vite serves each
 * top-level JSON key as an `export const name = <JSON>;` line.
 */
async function injectProse(
  page: Page,
  modulePath: string,
  id: string,
  field: string,
  text: string,
): Promise<void> {
  const setProse = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(setProse);
    if (!value || typeof value !== "object") return false;
    const record = value as Record<string, unknown>;
    if (record.id === id || record.entity_id === id) {
      record[field] = text;
      return true;
    }
    return Object.values(record).some(setProse);
  };
  await page.route(`**${modulePath}?import*`, async (route) => {
    const response = await route.fetch();
    let injected = false;
    const body = (await response.text()).replace(
      /^export const (\w+) = (.*);$/gm,
      (line, name: string, json: string) => {
        if (injected) return line;
        let value: unknown;
        try {
          value = JSON.parse(json);
        } catch {
          return line;
        }
        if (!setProse(value)) return line;
        injected = true;
        return `export const ${name} = ${JSON.stringify(value)};`;
      },
    );
    if (!injected) throw new Error(`No ${id} record in ${modulePath}.`);
    await route.fulfill({ response, body });
  });
}

test("an inline entity link in a description opens its target like a relationship link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await injectProse(
    page,
    "/data/narrative/baseline/zero-state.json",
    "location:earth",
    "description",
    "Test-only prose: a planet that orbits [[location:sol|its star]] with the [[location:moon]] nearby.",
  );
  await page.goto("/");
  const inspector = await inspectFromBrowser(page, "Earth", /^Earth/);
  await expect(inspector.getByRole("heading", { name: "Earth" })).toBeVisible();
  const description = inspector
    .locator(".inspector-section")
    .filter({ has: page.getByRole("heading", { name: "Description" }) })
    .locator("p");
  await expect(description).toHaveText(
    "Test-only prose: a planet that orbits its star with the Moon nearby.",
  );
  const links = description.locator("button.inline-entity-link");
  await expect(links).toHaveText(["its star", "Moon"]);

  await links.first().click();
  await expect(inspector.getByRole("heading", { name: "Sol" })).toBeVisible();
  await inspector.getByRole("button", { name: "Back" }).click();
  await expect(inspector.getByRole("heading", { name: "Earth" })).toBeVisible();
  await inspector.getByRole("button", { name: "Forward" }).click();
  await expect(inspector.getByRole("heading", { name: "Sol" })).toBeVisible();
});

test("merged Epsilon Eridani Contains lists uniquely named children at chapter 1.61", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedChapter(page, "1.61");
  await page.goto("/");
  const inspector = await inspectFromBrowser(
    page,
    "Epsilon Eridani",
    /^Epsilon Eridani(?! One)/,
  );
  await expect(
    inspector.getByRole("heading", { level: 2, name: "Epsilon Eridani" }),
  ).toBeVisible();
  await expect(inspector.locator(".entity-kind")).toHaveText("star system");
  await expect(
    inspector.getByRole("button", { name: "Epsilon Eridani (star)" }),
  ).toHaveCount(0);
  await expect(
    inspector.getByRole("button", { name: "Bill's skunkworks" }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: "Epsilon Eridani One" }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: "Epsilon Eridani", exact: true }),
  ).toHaveCount(0);
  const trail = inspector.getByRole("navigation", { name: "Object trail" });
  await expect(trail.getByText("Epsilon Eridani")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(trail.getByRole("button")).toHaveCount(0);

  await inspector.getByRole("button", { name: "Epsilon Eridani One" }).click();
  await expect(inspector.locator(".entity-kind")).toHaveText("planet");
  const childTrail = inspector.getByRole("navigation", {
    name: "Object trail",
  });
  await expect(childTrail).toHaveText("Epsilon Eridani›Epsilon Eridani One");
  await expect(
    childTrail.getByRole("button", { name: "Epsilon Eridani" }),
  ).toBeVisible();
  await expect(childTrail.getByText("Epsilon Eridani One")).toHaveAttribute(
    "aria-current",
    "page",
  );
});

async function expectWhatsNewDialog(page: Page) {
  const dialog = page.getByRole("dialog", { name: "What\u2019s new" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", {
      name: `Version ${NEWEST_RELEASE_NOTES_VERSION}`,
    }),
  ).toBeVisible();
  const image = dialog.getByRole("img", { name: /^Jeeves illustration/ });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBe(150);
  return dialog;
}

test("compact What's new opens from the menu and returns focus to it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("dialog", { name: "What\u2019s new" }),
  ).toHaveCount(0);
  const menuButton = page.getByRole("button", { name: "Menu" });
  await menuButton.click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  const row = drawer.getByRole("button", { name: "What\u2019s new" });
  await row.scrollIntoViewIfNeeded();
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await row.click();
  await expect(drawer).toHaveCount(0);
  const dialog = await expectWhatsNewDialog(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(menuButton).toBeFocused();
});

test("desktop What's new opens from the title link", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const link = page
    .locator(".topbar-title")
    .getByRole("button", { name: "What\u2019s new" });
  await link.click();
  const dialog = await expectWhatsNewDialog(page);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(link).toBeFocused();
});

test("What's new opens once by itself for a returning reader", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((key) => {
    if (window.sessionStorage.getItem("whats-new-seeded")) return;
    window.sessionStorage.setItem("whats-new-seeded", "1");
    window.localStorage.setItem(key, "0.0.1");
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.1",
        viewChapter: "1.1",
        displayDate: null,
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  }, WHATS_NEW_KEY);
  await page.goto("/");
  const dialog = await expectWhatsNewDialog(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(
    await page.evaluate(
      (key) => window.localStorage.getItem(key),
      WHATS_NEW_KEY,
    ),
  ).toBe(NEWEST_RELEASE_NOTES_VERSION);
  await page.reload();
  await expect(page.locator(".map-narrative-badge")).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "What\u2019s new" }),
  ).toHaveCount(0);
});
