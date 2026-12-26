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

/**
 * Pixels of the warm burst colours on the map canvas. The rings lie in the
 * world XY plane, so the view is edge-on to them when the camera sits in that
 * plane, that is when its z offset from the target is about zero.
 */
async function burstPixels(page: Page): Promise<number> {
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
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      if (r > 150 && r - b > 30 && r >= g && g > b) count += 1;
    }
    return count;
  }, shot.toString("base64"));
}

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

    console.log("HOOK", JSON.stringify((await hook(page))?.effects));
    await page.getByTestId("star-map-canvas").screenshot({ path: "/tmp/btd92a-before.png" });
    const before = await burstPixels(page);
    expect(before).toBeGreaterThan(150);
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
    console.log("POSE start", JSON.stringify(pose));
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
      console.log("POSE", step, JSON.stringify(pose), edgeOnness(pose).toFixed(3));
    }
    expect(edgeOnness(pose)).toBeLessThan(0.1);
    let turned = Math.abs(azimuth(pose) - startAzimuth);
    if (turned > Math.PI) turned = 2 * Math.PI - turned;
    // About a quarter turn from the default view.
    expect(turned).toBeGreaterThan(Math.PI / 4);
    expect(turned).toBeLessThan((Math.PI * 3) / 4);
    expect(await burstShown()).toBe(true);

    await page.getByTestId("star-map-canvas").screenshot({ path: "/tmp/btd92a-after.png" });
    const after = await burstPixels(page);
    console.log(
      "BURST_PIXELS",
      before,
      after,
      "turned_deg",
      ((turned * 180) / Math.PI).toFixed(1),
      "edge",
      edgeOnness(pose).toFixed(3),
    );
    // A camera-facing effect keeps most of its pixels; an edge-on flat ring
    // loses them.
    expect(after).toBeGreaterThan(before * 0.5);
  });
});
