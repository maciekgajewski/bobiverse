import { expect, test, type Locator, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

// Stray :focus-visible rings on touch taps (BOB-20261202-touch-focus-visible).
// Maciej's phone painted the keyboard focus ring on the round X of the info
// card and on trigger buttons (Menu, Search, As of) after a panel or picker
// closed. Panels now take initial focus on their own container (WAI-ARIA APG)
// and every focus move runs in the committing render's layout phase instead
// of a timer, so the browser keeps the modality of the tap or key press.
// Touch taps must paint no ring; keyboard use must still paint one and must
// still move and return focus.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(page: Page) {
  await page.addInitScript(
    ([key, version]) => {
      if (window.sessionStorage.getItem("tfv-seeded")) return;
      window.sessionStorage.setItem("tfv-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: "1.27",
          viewChapter: "1.12",
          displayDate: null,
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [PROGRESS_KEY, NEWEST_RELEASE_NOTES_VERSION] as const,
  );
}

/**
 * Whether the element matches :focus-visible and paints an outline (on the
 * element itself, or on `paint` inside it: the Read through chip rings its
 * pill).
 */
async function ring(locator: Locator, paint?: string) {
  return locator.evaluate((element, paintSelector) => {
    const painted = paintSelector
      ? (element.querySelector(paintSelector) ?? element)
      : element;
    const style = getComputedStyle(painted);
    return {
      focused: document.activeElement === element,
      focusVisible: element.matches(":focus-visible"),
      outline:
        style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0,
    };
  }, paint);
}

async function expectNoRing(locator: Locator, paint?: string) {
  expect(await ring(locator, paint)).toMatchObject({
    focusVisible: false,
    outline: false,
  });
}

async function expectRing(locator: Locator, paint?: string) {
  await expect(locator).toBeFocused();
  expect(await ring(locator, paint)).toMatchObject({
    focusVisible: true,
    outline: true,
  });
}

/** The focused element is the dialog itself and paints no ring. */
async function expectContainerFocus(dialog: Locator) {
  await expect(dialog).toBeFocused();
  await expect(dialog).toHaveAttribute("tabindex", "-1");
  expect((await ring(dialog)).outline).toBe(false);
}

const CHIP_PILL = ".read-through-chip-pill";
const menuButton = (page: Page) => page.getByRole("button", { name: "Menu" });
const menuDialog = (page: Page) => page.getByRole("dialog", { name: "Menu" });
const searchDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Search" });
const mapSearch = (page: Page) =>
  page.locator("#map-stage").getByRole("button", { name: "Search" });
const asOfPill = (page: Page) => page.getByTestId("as-of-pill");
const asOfDialog = (page: Page) => page.getByRole("dialog", { name: "As of" });
const layersButton = (page: Page) =>
  page.getByRole("button", { name: "Map layers" });

test.describe("touch taps paint no focus ring @smoke", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: async ({ browserName }, provide) =>
      provide(browserName !== "firefox"),
  });

  test.beforeEach(async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await expect(menuButton(page)).toBeVisible();
  });

  test("Menu: the panel takes focus, the X and Menu stay ring-free", async ({
    page,
  }) => {
    await menuButton(page).tap();
    const menu = menuDialog(page);
    await expectContainerFocus(menu);
    const close = menu.getByRole("button", { name: "Close" });
    await expectNoRing(close);
    await close.tap();
    await expect(menu).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
    await expectNoRing(menuButton(page));
  });

  test("Search from the map pill, and from Menu", async ({ page }) => {
    await mapSearch(page).tap();
    const search = searchDialog(page);
    await expectContainerFocus(search);
    await expectNoRing(search.getByRole("button", { name: "Close" }));
    await search.getByRole("button", { name: "Close" }).tap();
    await expect(search).toHaveCount(0);
    await expect(mapSearch(page)).toBeFocused();
    await expectNoRing(mapSearch(page));

    await menuButton(page).tap();
    await menuDialog(page).getByRole("button", { name: "Search" }).tap();
    await expectContainerFocus(search);
    await expectNoRing(search.getByRole("button", { name: "Close" }));
    await search.getByRole("button", { name: "Close" }).tap();
    await expect(menuButton(page)).toBeFocused();
    await expectNoRing(menuButton(page));
  });

  test("the info card: the sheet takes focus, its round X paints no ring", async ({
    page,
  }) => {
    await mapSearch(page).tap();
    await searchDialog(page).getByRole("button", { name: "Bob Active" }).tap();
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expect(sheet).toBeVisible();
    await expectContainerFocus(sheet);
    const close = sheet.getByRole("button", { name: "Close" });
    await expectNoRing(close);
    await close.tap();
    await expect(sheet).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
    await expectNoRing(menuButton(page));
  });

  test("About and What's new from Menu", async ({ page }) => {
    await menuButton(page).tap();
    await menuDialog(page).getByRole("button", { name: "What is this?" }).tap();
    const about = page.getByRole("dialog", { name: "What is this?" });
    await expectContainerFocus(about);
    await expectNoRing(about.getByRole("button", { name: "Close" }));
    await about.getByRole("button", { name: "Close" }).tap();
    await expect(about).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
    await expectNoRing(menuButton(page));

    await menuButton(page).tap();
    await menuDialog(page).getByRole("button", { name: /new/ }).tap();
    const notes = page.getByRole("dialog", { name: /new/ });
    await expectContainerFocus(notes);
    await notes.getByRole("button", { name: "Close" }).tap();
    await expect(notes).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
    await expectNoRing(menuButton(page));
  });

  test("As of picker: no ring on the row, the X or the pill", async ({
    page,
  }) => {
    await asOfPill(page).tap();
    const picker = asOfDialog(page);
    await expect(picker).toBeVisible();
    const row = picker.getByRole("radio", { name: "Book 1, Chapter 12" });
    await expect(row).toBeFocused();
    await expectNoRing(row);
    await expectNoRing(picker.getByRole("button", { name: "Close" }));
    await picker.getByRole("button", { name: "Close" }).tap();
    await expect(picker).toHaveCount(0);
    await expect(asOfPill(page)).toBeFocused();
    await expectNoRing(asOfPill(page));
  });

  test("Read through picker: no ring on the row, the X or the chip", async ({
    page,
  }) => {
    const chip = page.locator("#topbar-read-through");
    await chip.tap();
    const picker = page.locator(".chapter-picker:not(.as-of-picker)");
    await expect(picker).toBeVisible();
    await expectNoRing(picker.getByRole("button", { name: "Close" }));
    const focused = picker.locator(":focus");
    await expect(focused).toHaveCount(1);
    await expectNoRing(focused);
    await picker.getByRole("button", { name: "Close" }).tap();
    await expect(picker).toHaveCount(0);
    await expect(chip).toBeFocused();
    await expectNoRing(chip, CHIP_PILL);
  });

  test("Layers popover: no ring on the switch, its X or the button", async ({
    page,
  }) => {
    await layersButton(page).tap();
    const popover = page.getByRole("dialog", { name: "Map layers" });
    await expect(popover).toBeVisible();
    const switches = popover.getByRole("switch");
    const switchCount = await switches.count();
    expect(switchCount).toBeGreaterThan(0);
    for (let i = 0; i < switchCount; i += 1)
      await expectNoRing(switches.nth(i));
    await expectNoRing(popover.getByRole("button", { name: "Close layers" }));
    await popover.getByRole("button", { name: "Close layers" }).tap();
    await expect(popover).toHaveCount(0);
    await expect(layersButton(page)).toBeFocused();
    await expectNoRing(layersButton(page));
  });

  test("astronomy credits chip: no ring after a tap", async ({ page }) => {
    // The chip is desktop-only now; compact layouts list the credits in the menu.
    await page.setViewportSize({ width: 1280, height: 800 });
    const chip = page.locator(".astronomy-notice-chip");
    await chip.tap();
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await expectNoRing(chip);
    await chip.tap();
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expectNoRing(chip);
  });
});

test.describe("keyboard use keeps the ring and the focus moves @smoke", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await seed(page);
    await page.goto("/");
    await expect(menuButton(page)).toBeVisible();
  });

  test("Menu: Enter opens, Tab reaches the X with a ring, Shift+Tab wraps, Enter and Escape return focus with a ring", async ({
    page,
  }) => {
    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    const menu = menuDialog(page);
    await expectContainerFocus(menu);
    const close = menu.getByRole("button", { name: "Close" });
    await page.keyboard.press("Tab");
    await expectRing(close);
    // Shift+Tab from the X wraps to the last control; Tab wraps back.
    await page.keyboard.press("Shift+Tab");
    // The last control is the credits link after the menu rows
    // (BOB-20261224-HFGMBN).
    await expect(
      menu.getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expectRing(menuButton(page));

    await page.keyboard.press("Enter");
    await expectContainerFocus(menu);
    // Shift+Tab straight from the container wraps to the last control.
    await page.keyboard.press("Shift+Tab");
    // The last control is the credits link after the menu rows
    // (BOB-20261224-HFGMBN).
    await expect(
      menu.getByRole("link", { name: /Astronomy backdrop:/ }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expectRing(menuButton(page));
  });

  test("Search from Menu, then Escape returns to Menu", async ({ page }) => {
    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await menuDialog(page).getByRole("button", { name: "Search" }).focus();
    await page.keyboard.press("Enter");
    const search = searchDialog(page);
    await expectContainerFocus(search);
    await page.keyboard.press("Tab");
    await expectRing(search.getByRole("button", { name: "Close" }));
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    await expectRing(menuButton(page));
  });

  test("the info card: Enter on a result focuses the sheet, Tab reaches the X, Escape returns", async ({
    page,
  }) => {
    await mapSearch(page).focus();
    await page.keyboard.press("Enter");
    await expectContainerFocus(searchDialog(page));
    await searchDialog(page)
      .getByRole("button", { name: "Bob Active" })
      .focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Selected object" });
    await expectContainerFocus(sheet);
    await page.keyboard.press("Shift+Tab");
    // Shift+Tab from the sheet wraps inside it, never behind it.
    expect(
      await sheet.evaluate((element) =>
        element.contains(document.activeElement),
      ),
    ).toBe(true);
    await sheet.focus();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expectRing(menuButton(page));
  });

  test("About: Tab reaches the X with a ring, Escape returns to Menu", async ({
    page,
  }) => {
    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await menuDialog(page)
      .getByRole("button", { name: "What is this?" })
      .focus();
    await page.keyboard.press("Enter");
    const about = page.getByRole("dialog", { name: "What is this?" });
    await expectContainerFocus(about);
    await page.keyboard.press("Tab");
    await expectRing(about.getByRole("button", { name: "Close" }));
    await page.keyboard.press("Shift+Tab");
    expect(
      await about.evaluate((element) =>
        element.contains(document.activeElement),
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(about).toHaveCount(0);
    await expectRing(menuButton(page));
  });

  test("As of picker: Enter opens on the active row with a ring, Escape returns to the pill", async ({
    page,
  }) => {
    await asOfPill(page).focus();
    await page.keyboard.press("Enter");
    const picker = asOfDialog(page);
    await expectRing(picker.getByRole("radio", { name: "Book 1, Chapter 12" }));
    await page.keyboard.press("ArrowDown");
    await expectRing(picker.getByRole("radio", { name: "Book 1, Chapter 13" }));
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expectRing(asOfPill(page));
  });

  test("Read through picker: Enter opens, Escape returns to the chip with a ring", async ({
    page,
  }) => {
    const chip = page.locator("#topbar-read-through");
    await chip.focus();
    await page.keyboard.press("Enter");
    const picker = page.locator(".chapter-picker:not(.as-of-picker)");
    await expect(picker).toBeVisible();
    await expectRing(picker.locator(":focus"));
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expectRing(chip, CHIP_PILL);
  });

  test("Layers: L opens on the switch with a ring, Escape returns to the button", async ({
    page,
  }) => {
    await page.locator("#map-stage").focus();
    await page.keyboard.press("l");
    const popover = page.getByRole("dialog", { name: "Map layers" });
    const switches = popover.getByRole("switch");
    await expectRing(switches.first());
    // Tab walks the remaining layer switches, then reaches Close layers.
    const switchCount = await switches.count();
    for (let i = 1; i < switchCount; i += 1) {
      await page.keyboard.press("Tab");
      await expect(switches.nth(i)).toBeFocused();
    }
    await page.keyboard.press("Tab");
    await expect(
      popover.getByRole("button", { name: "Close layers" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
    await expectRing(layersButton(page));
  });

  test("astronomy credits: Enter opens, Escape closes and keeps focus on the chip with a ring", async ({
    page,
  }) => {
    // The chip is desktop-only now; compact layouts list the credits in the menu.
    await page.setViewportSize({ width: 1280, height: 800 });
    const chip = page.locator(".astronomy-notice-chip");
    await chip.focus();
    await page.keyboard.press("Enter");
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(chip).toHaveAttribute("aria-expanded", "false");
    await expectRing(chip);
  });
});
