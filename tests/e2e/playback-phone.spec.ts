import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "logic e2e runs on Chromium only");
});

// ADR-0045 task 5: phone Play/Pause replay. Dates and labels only.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(
  page: Page,
  readThrough: string,
  mode: "chapter" | "date",
  displayDate: string | null,
) {
  await page.addInitScript(
    ([key, version, furthest, m, date]) => {
      if (window.sessionStorage.getItem("playback-seeded")) return;
      window.sessionStorage.setItem("playback-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: furthest,
          viewChapter: furthest,
          displayDate: date === "" ? null : date,
          mode: m === "date" ? "date" : "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [
      PROGRESS_KEY,
      NEWEST_RELEASE_NOTES_VERSION,
      readThrough,
      mode,
      displayDate ?? "",
    ],
  );
}

const pill = (page: Page) => page.getByTestId("phone-playback-pill");
const chip = (page: Page) => page.getByTestId("phone-playback-chip");
const barLabel = (page: Page) => page.getByTestId("phone-playback-bar-label");
const progress = async (page: Page) =>
  Number(await page.getByTestId("phone-playback-slider").getAttribute("value"));

for (const phone of [
  { name: "portrait 390x844", width: 390, height: 844 },
  { name: "landscape 844x390", width: 844, height: 390 },
]) {
  test.describe("phone playback " + phone.name, () => {
    test.slow();
    test.use({
      viewport: { width: phone.width, height: phone.height },
      hasTouch: true,
      isMobile: true,
    });

    test("plays, pauses and resumes from the pill, with no desktop transport", async ({
      page,
    }) => {
      await seed(page, "2.20", "date", "2150-01");
      await page.goto("/");
      await expect(page.getByTestId("phone-playback")).toBeVisible();
      await expect(page.getByTestId("playback-transport")).toHaveCount(0);
      await expect(pill(page)).toHaveAttribute("aria-label", "Play");
      await expect(barLabel(page)).toContainText(/to Read through$/);
      const box = await pill(page).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);

      await pill(page).tap();
      await expect(pill(page)).toHaveAttribute("aria-label", "Pause", {
        timeout: 15_000,
      });
      if (phone.width < phone.height)
        await expect(chip(page)).toHaveAccessibleName(
          /^Pause playback, playing /,
        );
      if (phone.width < phone.height) {
        // Portrait: playback opens the date-card sheet at peek, which hides
        // the bar; the status chip pauses and resumes instead.
        await expect(page.getByTestId("phone-playback-strip")).toBeVisible();
        const chipBox = await chip(page).boundingBox();
        expect(chipBox!.height).toBeGreaterThanOrEqual(44);
      } else {
        // Landscape: the drawer opens beside the bar, which stays visible.
        await expect(page.getByTestId("phone-playback")).toBeVisible();
        await expect(barLabel(page)).toContainText(/^Playing · /);
      }

      // Task 8: playback opens the date-card sheet at peek, which covers the
      // pill; the status chip above the sheet pauses and resumes instead.
      if (phone.width < phone.height)
        await expect(page.locator(".detail-sheet")).toHaveAttribute(
          "data-snap",
          "peek",
        );
      await (phone.width < phone.height ? chip(page) : pill(page)).tap();
      await expect(pill(page)).toHaveAttribute("aria-label", "Play");
      if (phone.width < phone.height)
        await expect(chip(page)).toHaveAccessibleName(
          /^Resume playback, paused at /,
        );
      else await expect(barLabel(page)).toContainText(/^Paused · /);
      const paused = await progress(page);
      await page.waitForTimeout(1500);
      expect(await progress(page)).toBe(paused);

      await (phone.width < phone.height ? chip(page) : pill(page)).tap();
      await expect(pill(page)).toHaveAttribute("aria-label", "Pause");
      await expect
        .poll(() => progress(page), { timeout: 15_000 })
        .toBeGreaterThan(paused);
    });

    test("hides the phone controls in Chapter mode", async ({ page }) => {
      test.skip(
        phone.width > phone.height,
        "layout-independent; covered by the portrait run",
      );
      await seed(page, "2.20", "chapter", null);
      await page.goto("/");
      await expect(page.getByTestId("as-of-pill")).toBeVisible();
      await expect(page.getByTestId("phone-playback")).toHaveCount(0);
    });
  });
}

test.describe("phone playback with the date-card sheet", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test.slow();

  test("pauses and resumes with the chip while the date-card sheet is open", async ({
    page,
  }) => {
    await seed(page, "2.20", "date", "2150-01");
    await page.goto("/");
    await pill(page).tap();
    await expect(pill(page)).toHaveAttribute("aria-label", "Pause", {
      timeout: 15_000,
    });

    // Open the viewed date point's card from the As-of picker, without
    // changing As of.
    await page.getByTestId("as-of-pill").tap();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Timeline" }).tap();
    await picker.getByRole("button", { name: /^Inspect / }).tap();
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(sheet).toBeVisible();
    // Task 8: the sheet opened by playback stays at peek.
    await expect(sheet).toHaveAttribute("data-snap", "peek");

    const grabber = sheet.locator("button.sheet-grabber");
    for (const snap of ["peek", "half", "full"]) {
      await expect(sheet).toHaveAttribute("data-snap", snap);
      const toggle = page.getByRole("button", {
        name: /^(Pause|Resume) playback, /,
      });
      await expect(toggle).toHaveCount(1);
      await expect(toggle).toBeVisible();
      const [chipBox, sheetBox] = await Promise.all([
        toggle.boundingBox(),
        sheet.boundingBox(),
      ]);
      expect(chipBox!.height).toBeGreaterThanOrEqual(44);
      if (snap !== "full")
        expect(chipBox!.y + chipBox!.height).toBeLessThanOrEqual(
          sheetBox!.y + 1,
        );
      else expect(await toggle.getAttribute("data-placement")).toBe("sheet");
      if (snap !== "full") await grabber.tap();
    }
    // Back to peek for the pause and resume checks.
    await grabber.tap();
    await expect(sheet).toHaveAttribute("data-snap", "peek");

    const toggle = page.getByRole("button", {
      name: /^Pause playback, playing /,
    });
    await toggle.tap();
    const resume = page.getByRole("button", {
      name: /^Resume playback, paused at /,
    });
    await expect(resume).toBeVisible();
    const paused = await progress(page);
    await page.waitForTimeout(1500);
    expect(await progress(page)).toBe(paused);

    await resume.tap();
    await expect(
      page.getByRole("button", { name: /^Pause playback, playing / }),
    ).toBeVisible();
    await expect
      .poll(() => progress(page), { timeout: 15_000 })
      .toBeGreaterThan(paused);
  });

  test("ends at Read through and offers Replay", async ({ page }) => {
    await seed(page, "1.20", "date", null);
    await page.goto("/");
    await expect(barLabel(page)).toContainText(/to Read through$/);
    await pill(page).tap();
    // Task 8: the peek sheet opened by playback covers the pill; the chip
    // shows the finished state.
    await expect(chip(page)).toContainText(/Finished · /, { timeout: 120_000 });
    await expect(pill(page)).toHaveAttribute("aria-label", "Replay");
    await expect(chip(page)).toContainText(/Finished · /);
    expect(await progress(page)).toBe(
      Number(
        await page.getByTestId("phone-playback-slider").getAttribute("max"),
      ),
    );
    // Close the peek sheet (which stays on OUT after playback ends) to reach
    // the Replay pill underneath.
    await page.getByRole("button", { name: "Close" }).tap();
    await pill(page).tap();
    await expect(pill(page)).toHaveAttribute("aria-label", "Pause", {
      timeout: 15_000,
    });
  });
});

test.describe("phone playback with reduced motion", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("the chip is shown and pauses playback", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seed(page, "2.20", "date", "2150-01");
    await page.goto("/");
    await pill(page).tap();
    const pause = page.getByRole("button", {
      name: /^Pause playback, playing /,
    });
    await expect(pause).toBeVisible({ timeout: 15_000 });
    await pause.tap();
    const resume = page.getByRole("button", {
      name: /^Resume playback, paused at /,
    });
    await expect(resume).toBeVisible();
  });
});

test.describe("phone playback landscape with the drawer open", () => {
  test.use({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });

  test("keeps the bar beside the right-hand drawer", async ({ page }) => {
    await seed(page, "2.20", "date", "2150-01");
    await page.goto("/");
    const bar = page.getByTestId("phone-playback");
    await expect(bar).toBeVisible();
    await page.getByTestId("as-of-pill").tap();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Timeline" }).tap();
    await picker.getByRole("button", { name: /^Inspect / }).tap();
    const drawer = page.locator(".detail-sheet");
    await expect(drawer).toBeVisible();
    await expect(bar).toBeVisible();
    const [barBox, drawerBox] = await Promise.all([
      bar.boundingBox(),
      drawer.boundingBox(),
    ]);
    expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(drawerBox!.x);
    await expect(bar.getByTestId("phone-playback-pill")).toBeVisible();
    await expect(
      page.getByRole("slider", { name: "Playback date" }),
    ).toBeVisible();
  });
});
