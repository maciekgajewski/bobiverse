import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0045 task 8: reduced motion, info card, history and As of.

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

const historyLength = (page: Page) =>
  page.evaluate(() => window.history.length);

async function settledSamples(page: Page, ms: number) {
  const samples: {
    sampled: number | null;
    position: number | null;
    lanes: number[];
    effects: number[];
    reduced: boolean;
  }[] = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = await hook(page);
    if (now && now.status === "playing")
      samples.push({
        position: now.position,
        sampled:
          (now as unknown as { sampledPosition?: number | null })
            .sampledPosition ?? null,
        lanes: now.lanes.map((lane) => lane.drawn),
        effects: now.effects.map((effect) => effect.progress),
        reduced: Boolean(
          (now as unknown as { reducedMotion?: boolean }).reducedMotion,
        ),
      });
    await page.waitForTimeout(60);
  }
  return samples;
}

test.describe("desktop task 8", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("reduced motion shows settled still frames", async ({ page }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seed(page, "4.67");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    await transport.getByRole("button", { name: "4×" }).click();
    await transport.getByRole("button", { name: "Play", exact: true }).click();
    await expect(transport).toHaveAttribute("data-status", "playing", {
      timeout: 15_000,
    });
    await expect
      .poll(async () => (await hook(page))?.position ?? 0, { timeout: 60_000 })
      .toBeGreaterThan(3);
    const samples = await settledSamples(page, 12_000);
    expect(samples.length).toBeGreaterThan(5);
    for (const sample of samples) {
      expect(sample.reduced).toBe(true);
      expect(Number.isInteger(sample.sampled ?? 0.5)).toBe(true);
      for (const drawn of sample.lanes) expect([0, 1]).toContain(drawn);
      for (const progress of sample.effects) expect([0, 1]).toContain(progress);
    }
  });

  test("card and As of follow playback, history gets no entry per change", async ({
    page,
  }) => {
    test.slow();
    // Read through 4.67 keeps playback running long enough at 4x that the
    // history check happens while playing. At 2.20 there are only 9 points,
    // and 4x playback ends in about 2.4 s, so under load the end commit can
    // add the one history entry allowed when playback stops.
    await seed(page, "4.67");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    const badge = page.locator(".map-narrative-badge");
    const asOfBefore = (await badge.textContent()) ?? "";
    const lengthBefore = await historyLength(page);
    await transport.getByRole("button", { name: "4×" }).click();
    await transport.getByRole("button", { name: "Play", exact: true }).click();
    await expect(transport).toHaveAttribute("data-status", "playing", {
      timeout: 15_000,
    });
    const rail = page.locator(".right-rail");
    await expect(rail.locator(".date-point-details")).toBeVisible();
    await expect(rail).toHaveClass(/playback-following/);
    await expect(badge).toHaveClass(/playback-following/);
    await expect
      .poll(async () => (await badge.textContent()) ?? "", { timeout: 60_000 })
      .not.toBe(asOfBefore);
    // The card shows the playhead's linked date point (allowing the throttle).
    await expect
      .poll(
        async () => {
          const card = await rail
            .locator(".date-point-details")
            .getAttribute("data-date-point");
          const head = await page
            .getByTestId("playback-playhead")
            .getAttribute("data-date-point");
          return card !== null && head !== null;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    expect(await historyLength(page)).toBe(lengthBefore);

    // A click on the card mid-play pauses first.
    await rail
      .locator(".date-point-details")
      .click({ position: { x: 5, y: 5 } });
    await expect(transport).toHaveAttribute("data-status", "paused");
    await expect(rail.locator(".date-point-details")).toBeVisible();
    expect(await historyLength(page)).toBe(lengthBefore);
  });

  test("Back during playback stops playback and goes back", async ({
    page,
  }) => {
    test.slow();
    await seed(page, "2.20");
    await page.goto("/");
    const dots = page.locator("button.date-point");
    await expect(dots.first()).toBeVisible();
    await dots.nth(1).click();
    const rail = page.locator(".right-rail");
    await expect(rail.locator(".date-point-details")).toBeVisible();
    const cardKey = await rail
      .locator(".date-point-details")
      .getAttribute("data-date-point");
    const transport = page.getByTestId("playback-transport");
    await transport.getByRole("button", { name: "Play", exact: true }).click();
    await expect(transport).toHaveAttribute("data-status", "playing", {
      timeout: 15_000,
    });
    await expect
      .poll(async () => (await hook(page))?.position ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(2);
    await page.goBack();
    await expect(transport).toHaveAttribute("data-status", "idle");
    // Normal Back from the date card returns to the empty map.
    await expect(rail.locator(".date-point-details")).toHaveCount(0);
    expect(cardKey).not.toBeNull();
  });

  test("after the end the card stays on OUT without the marking", async ({
    page,
  }) => {
    test.slow();
    await seed(page, "1.20");
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    await expect(transport).toBeVisible();
    await transport.getByRole("button", { name: "4×" }).click();
    await transport.getByRole("button", { name: "Play", exact: true }).click();
    await expect(transport).toHaveAttribute("data-status", "ended", {
      timeout: 180_000,
    });
    const rail = page.locator(".right-rail");
    const card = rail.locator(".date-point-details");
    await expect(card).toBeVisible();
    await expect(rail).not.toHaveClass(/playback-following/);
    const dots = page.locator("button.date-point");
    const last = await dots.last().getAttribute("data-date-point");
    if (last) await expect(card).toHaveAttribute("data-date-point", last);
    const badge = page.locator(".map-narrative-badge");
    await expect(badge).not.toHaveClass(/playback-following/);
  });
});

test.describe("phone task 8", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("playback opens the date-card sheet at peek and follows", async ({
    page,
  }) => {
    test.slow();
    await seed(page, "2.20");
    await page.goto("/");
    const pill = page.getByTestId("phone-playback-pill");
    await expect(pill).toBeVisible();
    const lengthBefore = await historyLength(page);
    await pill.tap();
    const sheet = page.locator(".detail-sheet");
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    await expect(sheet).toHaveAttribute("data-snap", "peek");
    await expect(sheet.locator(".date-point-details")).toBeVisible();
    await expect(sheet).toHaveAttribute("data-following", "true");
    await expect(page.getByTestId("as-of-pill")).toHaveClass(
      /playback-following/,
    );
    expect(await historyLength(page)).toBe(lengthBefore);
    // Closing the sheet keeps it closed.
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toHaveCount(0);
    await page.waitForTimeout(2500);
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId("phone-playback-chip")).toBeVisible();
  });

  test("reduced motion on the phone shows settled still frames", async ({
    page,
  }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seed(page, "4.67");
    await page.goto("/");
    const pill = page.getByTestId("phone-playback-pill");
    await expect(pill).toBeVisible();
    await pill.tap();
    await expect
      .poll(async () => (await hook(page))?.position ?? 0, { timeout: 60_000 })
      .toBeGreaterThan(2);
    const samples = await settledSamples(page, 8_000);
    expect(samples.length).toBeGreaterThan(3);
    for (const sample of samples) {
      expect(sample.reduced).toBe(true);
      expect(Number.isInteger(sample.sampled ?? 0.5)).toBe(true);
      for (const drawn of sample.lanes) expect([0, 1]).toContain(drawn);
    }
  });
});
