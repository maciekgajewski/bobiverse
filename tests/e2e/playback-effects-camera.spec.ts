import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0045 amendment (26 Dec 2026), task A: playback effects face the camera.
// Reproduces the report that the flat effect rings disappear when the camera
// orbits to look along their plane. Chromium only: a pixel check of behaviour
// that does not depend on the browser engine.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(page: Page, readThrough: string) {
  await page.addInitScript(
    ([key, version, furthest]) => {
      if (window.sessionStorage.getItem("playback-seeded")) return;
      window.sessionStorage.setItem("playback-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: furthest,
          viewChapter: furthest,
          displayDate: null,
          mode: "date",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [PROGRESS_KEY, NEWEST_RELEASE_NOTES_VERSION, readThrough],
  );
}

const hook = (page: Page) =>
  page.evaluate(() => window.__bobPlaybackMap ?? null);

interface Pose {
  camera: number[];
  target: number[];
}

const cameraPose = (page: Page) =>
  page.evaluate((): Pose | null => {
    const bridge = window.__bob034MapPerformance;
    if (!bridge) return null;
    const snapshot = bridge.snapshot();
    return { camera: snapshot.camera, target: snapshot.target };
  });

interface RingShape {
  pixels: number;
  width: number;
  height: number;
}

/**
 * Shape of the largest connected group of burst-ring pixels on the map
 * canvas. A settled burst ring is peach from the default view and grey from
 * the edge-on side, so both colour ranges count. A ring facing the camera is
 * round (width close to height); a flat ring seen edge-on is a thin upright
 * ellipse (width much smaller than height).
 *
 * The rings lie in the world XY plane, so the view is edge-on to them when
 * the camera sits in that plane, that is when its z offset from the target
 * is about zero.
 */
async function burstRingShape(page: Page): Promise<RingShape> {
  const shot = await page.getByTestId("star-map-canvas").screenshot();
  return page.evaluate(async (b64) => {
    const image = new Image();
    image.src = "data:image/png;base64," + b64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { width, height } = canvas;
    const data = context.getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(width * height);
    for (let p = 0; p < width * height; p += 1) {
      const r = data[p * 4]!;
      const g = data[p * 4 + 1]!;
      const b = data[p * 4 + 2]!;
      const warm = r > 110 && r - b > 25 && r >= g;
      const grey =
        r > 60 && r < 170 && Math.abs(r - g) < 16 && Math.abs(g - b) < 16;
      if (warm || grey) mask[p] = 1;
    }
    const seen = new Uint8Array(width * height);
    let best: RingShape = { pixels: 0, width: 0, height: 0 };
    const stack: number[] = [];
    for (let start = 0; start < mask.length; start += 1) {
      if (!mask[start] || seen[start]) continue;
      seen[start] = 1;
      stack.push(start);
      let pixels = 0;
      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;
      while (stack.length > 0) {
        const p = stack.pop()!;
        const x = p % width;
        const y = (p - x) / width;
        pixels += 1;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const q = ny * width + nx;
            if (mask[q] && !seen[q]) {
              seen[q] = 1;
              stack.push(q);
            }
          }
        }
      }
      if (pixels > best.pixels) {
        best = { pixels, width: maxX - minX + 1, height: maxY - minY + 1 };
      }
    }
    return best;
  }, shot.toString("base64"));
}

const roundness = (shape: RingShape) =>
  shape.height > 0 ? shape.width / shape.height : 0;

async function settleCamera(page: Page) {
  // OrbitControls damping keeps moving the camera slightly; a fixed wait is
  // enough for the view to come to rest for a screenshot.
  await page.waitForTimeout(1500);
}

const azimuth = (pose: Pose) =>
  Math.atan2(
    pose.camera[0]! - pose.target[0]!,
    pose.camera[2]! - pose.target[2]!,
  );

/** How far the view is from edge-on to the world XY plane, as |dz| / distance. */
const edgeOnness = (pose: Pose) => {
  const dx = pose.camera[0]! - pose.target[0]!;
  const dy = pose.camera[1]! - pose.target[1]!;
  const dz = pose.camera[2]! - pose.target[2]!;
  return Math.abs(dz) / Math.hypot(dx, dy, dz);
};

test.describe("playback effects face the camera", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "pixel check runs on Chromium only");
  });
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a paused burst stays visible after orbiting the camera to where the old ring was edge-on", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seed(page, "4.67");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    await transport.getByRole("button", { name: "4×" }).click();
    await transport.getByRole("button", { name: "Play", exact: true }).click();

    const burstShown = async () =>
      (await hook(page))?.effects.some(
        (effect) => effect.kind === "destruction" && effect.progress >= 1,
      ) ?? false;
    await expect.poll(burstShown, { timeout: 150_000 }).toBe(true);
    await transport.getByRole("button", { name: "Pause" }).click();
    await expect(transport.getByText(/^Paused at /)).toBeVisible();
    await settleCamera(page);

    const before = await burstRingShape(page);
    expect(before.pixels).toBeGreaterThan(150);
    const startPose = await cameraPose(page);
    expect(startPose).not.toBeNull();
    const startAzimuth = azimuth(startPose!);

    const canvas = page.getByTestId("star-map-canvas");
    const box = (await canvas.boundingBox())!;
    const cx = box.x + box.width * 0.5;
    const cy = box.y + box.height * 0.3;
    const drag = async (dx: number) => {
      await page.mouse.move(cx - dx / 2, cy);
      await page.mouse.down();
      await page.mouse.move(cx + dx / 2, cy, { steps: 10 });
      await page.mouse.up();
      await settleCamera(page);
    };

    // Orbit horizontally until the camera is about in the world XY plane.
    let pose = startPose!;
    for (let step = 0; step < 30 && edgeOnness(pose) > 0.1; step += 1) {
      const current = edgeOnness(pose);
      await drag(40);
      let next = (await cameraPose(page))!;
      if (edgeOnness(next) > current && step === 0) {
        // Wrong direction: go back and turn the other way.
        await drag(-80);
        next = (await cameraPose(page))!;
      }
      pose = next;
    }
    expect(edgeOnness(pose)).toBeLessThan(0.1);
    let turned = Math.abs(azimuth(pose) - startAzimuth);
    if (turned > Math.PI) turned = 2 * Math.PI - turned;
    // About a quarter turn or more from the default view.
    expect(turned).toBeGreaterThan(Math.PI / 4);
    expect(turned).toBeLessThan((Math.PI * 3) / 4);
    expect(await burstShown()).toBe(true);

    const after = await burstRingShape(page);
    // A camera-facing burst stays round; the old flat ring seen edge-on
    // collapses to a thin upright ellipse.
    expect(roundness(after)).toBeGreaterThan(0.6);
  });
});
