import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0045 task 7: map animation layers. Uses the dev-only test hook.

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

test.describe("desktop map animation layers", { tag: "@smoke" }, () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("ships glide, lanes draw in and events burst during playback", async ({
    page,
  }) => {
    test.slow();
    await seed(page, "4.67");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    // Desktop (fine pointer) builds the chain on idle without pressing Play.
    await expect
      .poll(async () => (await hook(page))?.status ?? "none", {
        timeout: 15_000,
      })
      .toBe("idle");
    expect((await hook(page))!.ships).toHaveLength(0);
    expect((await hook(page))!.lanes.every((lane) => lane.drawn === 0)).toBe(
      true,
    );
    await transport.getByRole("button", { name: "4×" }).click();
    await transport.getByRole("button", { name: "Play", exact: true }).click();

    await expect
      .poll(async () => (await hook(page))?.ships.length ?? 0, {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    const early = await hook(page);
    await expect
      .poll(
        async () => {
          const now = await hook(page);
          return now?.ships.some((ship) => {
            const before = early?.ships.find(
              (item) => item.journey === ship.journey,
            );
            return (
              before !== undefined &&
              ship.progress > before.progress &&
              ship.progress < 1
            );
          });
        },
        { timeout: 30_000 },
      )
      .toBe(true);

    await expect
      .poll(
        async () =>
          (await hook(page))?.lanes.filter((lane) => lane.drawn >= 1).length ??
          0,
        { timeout: 120_000 },
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        async () =>
          (await hook(page))?.effects.some((effect) =>
            ["battle", "destruction", "star_destruction"].includes(effect.kind),
          ) ?? false,
        { timeout: 120_000 },
      )
      .toBe(true);
  });
});

test.describe("phone map animation layers", { tag: "@smoke" }, () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("playback on the phone shows ships on the map", async ({ page }) => {
    test.slow();
    await seed(page, "2.20");
    await page.goto("/");
    const pill = page.getByTestId("phone-playback-pill");
    await expect(pill).toBeVisible();
    await pill.tap();
    await expect
      .poll(async () => (await hook(page))?.ships.length ?? 0, {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await hook(page))?.position ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(1);
  });
});
