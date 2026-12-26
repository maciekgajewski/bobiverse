import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// ADR-0045 task 6: date-card Play from here / Play to here. Dates and labels only.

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

async function openDesktopCard(page: Page, index: number) {
  const dots = page.locator("button.date-point");
  await expect(dots.first()).toBeVisible();
  const count = await dots.count();
  await dots.nth(index < 0 ? count + index : index).click();
  const card = page.locator(".date-point-details");
  await expect(card).toBeVisible();
  return card;
}

// Card previous/next also moves As of, which stops playback, so tests read
// the range from the handles and step only while playback is not checked.

test.describe("desktop date-card playback actions", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Play from here starts playback and sets IN", async ({ page }) => {
    await seed(page, "2.20", "date", null);
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    const card = await openDesktopCard(page, 2);
    const key = await card.getAttribute("data-date-point");
    await card.getByRole("button", { name: "Play from here" }).click();
    await expect(transport).toHaveAttribute("data-status", "playing", {
      timeout: 15_000,
    });
    await expect(page.getByTestId("playback-range-band")).toBeVisible();
    await expect(
      page.getByRole("slider", { name: "Range start (IN)" }),
    ).toHaveAttribute("aria-valuenow", "3");
    // Task 8: during playback the inspector follows the playhead's date
    // card, so the IN chip is checked on the range handle above.
    await expect(page.getByTestId("date-card-playback-status")).toContainText(
      /^Playing .+ → /,
    );
    const playhead = page.getByTestId("playback-playhead");
    await expect(playhead).toBeVisible();
    expect((await playhead.getAttribute("data-date-point"))! >= key!).toBe(
      true,
    );
  });

  test("Play from here is disabled at Read through", async ({ page }) => {
    await seed(page, "2.20", "date", null);
    await page.goto("/");
    const card = await openDesktopCard(page, -1);
    await expect(
      card.getByRole("button", { name: "Play from here" }),
    ).toBeDisabled();
    await expect(
      card.getByRole("button", { name: "Play to here" }),
    ).toBeEnabled();
    await expect(page.getByTestId("playback-transport")).toHaveAttribute(
      "data-status",
      "idle",
    );
  });

  test("Play to here sets OUT, and ends on the wrong side swap", async ({
    page,
  }) => {
    await seed(page, "2.20", "date", null);
    await page.goto("/");
    const transport = page.getByTestId("playback-transport");
    const inHandle = page.getByRole("slider", { name: "Range start (IN)" });
    const outHandle = page.getByRole("slider", { name: "Range end (OUT)" });

    const card = await openDesktopCard(page, 2);
    await card.getByRole("button", { name: "Play from here" }).click();
    await expect(inHandle).toHaveAttribute("aria-valuenow", "3");
    await expect(transport).not.toHaveAttribute("data-status", "idle");

    // Task 8 (ADR-0045 §8): the card follows the playhead while playing, so
    // pausing may land past point 3. Open point 5 explicitly from the track
    // (which stops playback while keeping IN=3) and set OUT there.
    await transport.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(transport).toHaveAttribute("data-status", "paused");
    await page.locator("button.date-point").nth(4).click();
    await card.getByRole("button", { name: "Play to here" }).click();
    await expect(inHandle).toHaveAttribute("aria-valuenow", "3");
    await expect(outHandle).toHaveAttribute("aria-valuenow", "5");
    // Wait for the normal end, then check OUT. The last animation point can
    // be linked to an earlier date (August 2133) than OUT (August 2144).
    await expect(transport).toHaveAttribute("data-status", "ended", {
      timeout: 60_000,
    });
    const outKey = await page
      .locator("button.date-point")
      .nth(4)
      .getAttribute("data-date-point");
    const outLabel = await outHandle.getAttribute("aria-valuetext");
    expect(outKey).toBe("2144-08");
    await expect(card).toHaveAttribute("data-date-point", outKey!);
    await expect(card.getByText("OUT", { exact: true })).toBeVisible();
    await expect(page.locator(".map-narrative-badge")).toContainText(
      "As of " + outLabel,
    );
    await expect(page.getByTestId("playback-playhead")).toHaveAttribute(
      "data-date-point",
      outKey!,
    );

    // Play to here before IN swaps the ends. Open the first date point
    // from the track.
    await page.locator("button.date-point").nth(0).click();
    await expect(card).toHaveAttribute("data-date-point", "2016");
    await card.getByRole("button", { name: "Play to here" }).click();
    await expect(inHandle).toHaveAttribute("aria-valuenow", "1");
    await expect(outHandle).toHaveAttribute("aria-valuenow", "3");
    await expect(transport).not.toHaveAttribute("data-status", "idle");
  });
});

test.describe("phone date-card playback actions", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test.slow();

  async function openPhoneCard(page: Page) {
    await page.getByTestId("as-of-pill").tap();
    const picker = page.getByRole("dialog", { name: "As of" });
    await picker.getByRole("tab", { name: "Timeline" }).tap();
    await picker.getByRole("button", { name: /^Inspect / }).tap();
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(sheet.locator(".date-point-details")).toBeVisible();
    return sheet;
  }

  const cardKey = (sheet: ReturnType<Page["locator"]>) =>
    sheet.locator(".date-point-details").getAttribute("data-date-point");

  test("Play from here starts playback, closes the sheet, and the range persists for Replay", async ({
    page,
  }) => {
    await seed(page, "1.30", "date", "2165-01");
    await page.goto("/");
    const sheet = await openPhoneCard(page);
    // As of starts at the first date point; move forward so the range is short.
    for (let i = 0; i < 12; i += 1)
      await sheet.getByRole("button", { name: /^Next date point, / }).tap();
    const from = sheet.getByRole("button", { name: "Play from here" });
    const box = await from.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await from.tap();
    await expect(sheet).toHaveCount(0);
    const pill = page.getByTestId("phone-playback-pill");
    await expect(pill).toHaveAccessibleName(/^(Pause|Replay)$/, {
      timeout: 15_000,
    });

    await expect(pill).toHaveAccessibleName("Replay", { timeout: 80_000 });
    const chip = page.getByTestId("phone-playback-chip");
    await expect(chip).toContainText(/Finished · /);
    await expect(chip.locator(".phone-playback-icon")).toHaveText("▶");

    // The card shows the range set by the action, kept for Replay.
    const again = await openPhoneCard(page);
    // Opening the card does not change As of; walk to the IN end if needed.
    for (let i = 0; i < 12; i += 1) {
      if ((await again.getByText("IN", { exact: true }).count()) > 0) break;
      const prev = again.getByRole("button", {
        name: /^Previous date point, /,
      });
      if (await prev.isDisabled()) break;
      await prev.tap();
    }
    await expect(again.getByText("IN", { exact: true })).toBeVisible();
    const rangeText =
      (await again.getByTestId("date-card-playback-status").textContent()) ??
      "";
    expect(rangeText).toMatch(/→/);

    await again.getByRole("button", { name: "Close" }).tap();
    await pill.tap();
    await expect(pill).toHaveAccessibleName(/^(Pause|Replay)$/, {
      timeout: 15_000,
    });
    // Replay starts inside the kept range, not from As of.
    const reopened = await openPhoneCard(page);
    for (let i = 0; i < 12; i += 1) {
      if ((await reopened.getByText("IN", { exact: true }).count()) > 0) break;
      const prev = reopened.getByRole("button", {
        name: /^Previous date point, /,
      });
      if (await prev.isDisabled()) break;
      await prev.tap();
    }
    const rangeSpan = rangeText.replace(
      /^(Playing |Paused · |Finished · |Range )/,
      "",
    );
    await expect(
      reopened.getByTestId("date-card-playback-status"),
    ).toContainText(rangeSpan);
  });

  test("a new range from a date card replaces the old one", async ({
    page,
  }) => {
    await seed(page, "2.20", "date", "2150-01");
    await page.goto("/");
    let sheet = await openPhoneCard(page);
    // Start a few date points in, so earlier points exist.
    for (let i = 0; i < 4; i += 1)
      await sheet.getByRole("button", { name: /^Next date point, / }).tap();
    const firstKey = await cardKey(sheet);
    await sheet.getByRole("button", { name: "Play from here" }).tap();
    await expect(sheet).toHaveCount(0);
    const pill = page.getByTestId("phone-playback-pill");
    await expect(pill).toHaveAccessibleName("Pause", { timeout: 15_000 });
    await pill.tap();

    sheet = await openPhoneCard(page);
    // Task 8: while paused the sheet shows the playhead's date card, at or
    // after the card playback started from.
    expect((await cardKey(sheet))! >= firstKey!).toBe(true);
    for (let i = 0; i < 20; i += 1) {
      if ((await cardKey(sheet)) === firstKey) break;
      const prev = sheet.getByRole("button", {
        name: /^Previous date point, /,
      });
      if (await prev.isDisabled()) break;
      await prev.tap();
    }
    expect(await cardKey(sheet)).toBe(firstKey);
    await expect(sheet.getByText("IN", { exact: true })).toBeVisible();
    const oldStatus = await sheet
      .getByTestId("date-card-playback-status")
      .textContent();

    // Play to here on an earlier date point sets a new range.
    await sheet.getByRole("button", { name: /^Previous date point, / }).tap();
    await sheet.getByRole("button", { name: /^Previous date point, / }).tap();
    const earlier = await cardKey(sheet);
    await sheet.getByRole("button", { name: "Play to here" }).tap();
    await expect(sheet).toHaveCount(0);

    // Task 8 (ADR-0045 §8): As of follows the playhead forward from earlier
    // toward firstKey, so pause if still playing and step back to earlier.
    await expect(pill).toHaveAccessibleName(/^(Pause|Replay)$/, {
      timeout: 15_000,
    });
    if ((await pill.getAttribute("aria-label")) === "Pause") await pill.tap();
    sheet = await openPhoneCard(page);
    for (let i = 0; i < 20; i += 1) {
      const current = await cardKey(sheet);
      if (current === earlier) break;
      const dir =
        current !== null && earlier !== null && current > earlier
          ? /^Previous date point, /
          : /^Next date point, /;
      const step = sheet.getByRole("button", { name: dir });
      if (await step.isDisabled()) break;
      await step.tap();
    }
    expect(await cardKey(sheet)).toBe(earlier);
    // Play to here starts from the existing IN, which is after the earlier
    // point, so the ends swap: the earlier point becomes IN of the new range.
    await expect(sheet.getByText("IN", { exact: true })).toBeVisible();
    await expect(sheet.getByText("OUT", { exact: true })).toHaveCount(0);
    const newStatus = await sheet
      .getByTestId("date-card-playback-status")
      .textContent();
    expect(newStatus).not.toBe(oldStatus);
    // The old IN is now OUT of the new range.
    await sheet.getByRole("button", { name: /^Next date point, / }).tap();
    await sheet.getByRole("button", { name: /^Next date point, / }).tap();
    expect(await cardKey(sheet)).toBe(firstKey);
    await expect(sheet.getByText("OUT", { exact: true })).toBeVisible();
    await expect(sheet.getByText("IN", { exact: true })).toHaveCount(0);
  });
});
