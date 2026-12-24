import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// Compact layouts move the astronomy data credits off the map into the menu
// (Maciej, 24 December 2026). Desktop keeps the map-corner credits chip.

const WHATS_NEW_KEY = "bobiverse.whats-new.last-seen";
const SHORT_CREDIT = /^NASA\/GSFC SVS\s·\sESA\/Gaia\/DPAC$/;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ([key, version]) => {
      if (window.localStorage.getItem(key) === null)
        window.localStorage.setItem(key, version);
    },
    [WHATS_NEW_KEY, NEWEST_RELEASE_NOTES_VERSION] as const,
  );
});

const mapChip = (page: Page) =>
  page.locator("#map-stage .astronomy-notice-chip");
const menuCredits = (page: Page) =>
  page
    .getByRole("dialog", { name: "Menu" })
    .getByRole("region", { name: "Astronomy data credits" });

async function expectMenuCredits(page: Page) {
  const credits = menuCredits(page);
  await credits.scrollIntoViewIfNeeded();
  await expect(credits).toBeVisible();
  await expect(credits.locator(".menu-astronomy-credits-short")).toHaveText(
    SHORT_CREDIT,
  );
  await expect(credits).toContainText("GCNS · CNS5 · Gaia DR3");
  await expect(credits).toContainText(/mission Gaia/);
  const link = credits.getByRole("link", { name: /Astronomy backdrop:/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://svs.gsfc.nasa.gov/4851/");
  return credits;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
]) {
  test(`compact ${viewport.width}x${viewport.height}: no credits chip on the map, credits in the menu`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByTestId("star-map-canvas")).toBeVisible();
    await expect(page.locator(".astronomy-notice")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^Astronomy data credits:/ }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu).toBeVisible();
    await expectMenuCredits(page);

    // Keyboard: Tab from the last menu row reaches the credits link.
    await menu.getByRole("button", { name: "What is this?" }).focus();
    await page.keyboard.press("Tab");
    await expect(
      menuCredits(page).getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
    await expect(page.locator(".astronomy-notice")).toHaveCount(0);
  });
}

test("desktop keeps the map-corner credits chip and the menu-free top bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const chip = mapChip(page);
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("aria-expanded", "false");
  await expect(chip.locator(".astronomy-notice-summary")).toHaveText(
    SHORT_CREDIT,
  );
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  await expect(page.locator(".menu-astronomy-credits")).toHaveCount(0);
  await chip.click();
  const card = page.getByRole("region", { name: "Astronomy data credits" });
  await expect(card).toBeVisible();
  await expect(
    card.getByRole("link", { name: /Astronomy backdrop:/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(chip).toBeFocused();
});

test("crossing the compact breakpoint moves the credits between map and menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(mapChip(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".astronomy-notice")).toHaveCount(0);
  await page.getByRole("button", { name: "Menu" }).click();
  await expectMenuCredits(page);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(mapChip(page)).toBeVisible();
  await expect(mapChip(page)).toHaveAttribute("aria-expanded", "false");
});

for (const width of [390, 360, 320]) {
  test(`compact menu rows stay inside the ${width}px viewport`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu).toBeVisible();
    await expectMenuCredits(page);
    const buttons = menu.getByRole("button");
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let index = 0; index < count; index += 1) {
      const button = buttons.nth(index);
      const box = (await button.boundingBox())!;
      const name =
        (await button.getAttribute("aria-label")) ??
        (await button.textContent());
      expect(box.x, name ?? "").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, name ?? "").toBeLessThanOrEqual(width);
    }
    // The menu itself does not scroll sideways.
    expect(
      await menu.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
  });
}

for (const focused of ["chip", "link"] as const) {
  test(`resizing to compact with the desktop credits ${focused} focused closes the card and moves focus to Menu`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const chip = mapChip(page);
    await chip.click();
    const card = page.getByRole("region", { name: "Astronomy data credits" });
    await expect(card).toBeVisible();
    if (focused === "chip") await chip.focus();
    else await card.getByRole("link", { name: /Astronomy backdrop:/ }).focus();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".astronomy-notice")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();

    // Back on desktop the chip is collapsed again.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(mapChip(page)).toBeVisible();
    await expect(mapChip(page)).toHaveAttribute("aria-expanded", "false");
    await expect(
      page.getByRole("region", { name: "Astronomy data credits" }),
    ).toHaveCount(0);
  });
}
