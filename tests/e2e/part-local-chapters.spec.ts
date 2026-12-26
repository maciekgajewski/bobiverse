import { expect, test, type Page } from "@playwright/test";
import { NEWEST_RELEASE_NOTES_VERSION } from "../../src/release-notes";

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "logic e2e runs on Chromium only");
});

// Part-local chapter numbers (BOB-20261206-C74S5X): in a book with parts,
// a read chapter 4.35 is shown as "Book 4 · Chapter 2.1" (part.chapter). IDs stay 4.35.
// Unread picker cells use part-local numbers and hide their titles.
// Locked timeline entries keep the plain ID.

const PROGRESS_KEY = "bobiverse.app-state.v2";

async function seed(page: Page, viewChapter: string, furthest: string) {
  await page.addInitScript(
    ([key, version, chapter, ceiling]) => {
      if (window.sessionStorage.getItem("part-local-chapters-seeded")) return;
      window.sessionStorage.setItem("part-local-chapters-seeded", "1");
      window.localStorage.setItem("bobiverse.whats-new.last-seen", version);
      window.localStorage.setItem(
        key,
        JSON.stringify({
          furthestChapterRead: ceiling,
          viewChapter: chapter,
          displayDate: null,
          mode: "chapter",
          timelineZoom: 1,
          timelinePan: 0,
        }),
      );
    },
    [
      PROGRESS_KEY,
      NEWEST_RELEASE_NOTES_VERSION,
      viewChapter,
      furthest,
    ] as const,
  );
}

async function savedProgress(page: Page) {
  return page.evaluate(
    (key) =>
      JSON.parse(window.localStorage.getItem(key)!) as {
        furthestChapterRead: string;
        viewChapter: string;
      },
    PROGRESS_KEY,
  );
}

async function openChapterFromBadge(page: Page, label: string) {
  const badge = page.locator(".map-narrative-badge");
  await expect(badge).toContainText(`As of ${label}`);
  await badge.getByRole("button", { name: label }).click();
  const inspector = page.getByRole("complementary", {
    name: "Object inspector",
  });
  await expect(inspector).toBeVisible();
  return inspector;
}

test("desktop: a read Book 4 chapter uses part-local numbers and keeps its id", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "4.35", "4.36");
  await page.goto("/");

  const chip = page.locator("#topbar-read-through");
  await expect(chip).toHaveAccessibleName("Read through, Book 4 Chapter 2.2");
  await expect(chip).toHaveText(/4\s*·\s*Ch 2\.2/);

  const inspector = await openChapterFromBadge(page, "Book 4 · Chapter 2.1");
  const card = inspector.locator("article[data-chapter='4.35']");
  await expect(card).toBeVisible();
  await expect(card.locator(".chapter-part-label")).toHaveCount(0);
  await expect(card.locator(".chapter-seq-current")).toHaveText("2.1");
  await expect(
    card.getByRole("heading", { level: 2, name: "Escape" }),
  ).toBeVisible();
  expect((await savedProgress(page)).viewChapter).toBe("4.35");
  expect((await savedProgress(page)).furthestChapterRead).toBe("4.36");

  await inspector
    .getByRole("button", {
      name: "Previous chapter, Book 4 · Chapter 1.34 · Higher-Ups",
    })
    .click();
  const previous = inspector.locator("article[data-chapter='4.34']");
  await expect(previous).toBeVisible();
  await expect(previous.locator(".chapter-part-label")).toHaveCount(0);
  await expect(previous.locator(".chapter-seq-current")).toHaveText("1.34");
  expect((await savedProgress(page)).viewChapter).toBe("4.34");
  expect((await savedProgress(page)).furthestChapterRead).toBe("4.36");
});

test("desktop: the Read-through list uses part-local numbers; locked timeline entries stay plain", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "4.35", "4.36");
  await page.goto("/");

  await page.locator("#topbar-read-through").click();
  const picker = page.getByRole("dialog", { name: "Read through" });
  await picker.getByRole("tab", { name: /Book 4/ }).click();
  const cell = (chapter: string) =>
    picker.locator(`.chapter-picker-cell[data-chapter="${chapter}"]`);

  await expect(picker.locator(".chapter-picker-cell-part")).toHaveCount(0);
  await expect(cell("4.1")).toHaveAccessibleName("Book 4 · Chapter 1.1");
  await expect(cell("4.1")).toHaveText("1.1");
  await expect(cell("4.34")).toHaveText("1.34");
  await expect(cell("4.35")).toHaveAccessibleName("Book 4 · Chapter 2.1");
  await expect(cell("4.35")).not.toHaveAttribute("data-part-start");
  await expect(cell("4.35")).toHaveText("2.1");
  await expect(cell("4.36")).toHaveAccessibleName("Book 4 · Chapter 2.2");
  await expect(cell("4.36")).toHaveText("2.2");
  // An unread cell still uses part.chapter notation, but has no title.
  await expect(cell("4.37")).toHaveAccessibleName("Book 4 · Chapter 2.3");
  await expect(cell("4.37")).not.toHaveAttribute("data-part-start");
  await expect(cell("4.37")).toHaveText("2.3");
  await expect(cell("4.37")).not.toHaveAttribute("title");
  await expect(picker).not.toContainText("Up the Creek");
  await picker.getByRole("button", { name: "Close" }).click();

  const locked = page.getByRole("button", {
    name: "Book 4, Chapter 37, locked",
  });
  await expect(locked).toBeDisabled();
  await expect(locked).toHaveText("Chapter 4.37");
  const read = page.getByRole("button", {
    name: "Book 4, Chapter 2.1 — Escape",
  });
  await expect(read).toBeEnabled();
  await expect(read).toHaveText("4 · Ch 2.1 — Escape");
});

test("desktop: books without parts are unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, "1.12", "1.12");
  await page.goto("/");

  await expect(page.locator("#topbar-read-through")).toHaveAccessibleName(
    "Read through, Book 1 Chapter 12",
  );
  await expect(page.locator("#topbar-read-through")).toHaveText(
    /1\s*·\s*Ch 12/,
  );
  const inspector = await openChapterFromBadge(page, "Chapter 1.12");
  const card = inspector.locator("article[data-chapter='1.12']");
  await expect(card).toBeVisible();
  await expect(card.locator(".chapter-part-label")).toHaveCount(0);
  await expect(card.locator(".chapter-seq-current")).toHaveText("1.12");
});

test("phone: the As of pill and picker use part-local numbers for a read chapter", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, "4.35", "4.36");
  await page.goto("/");

  const pill = page.getByTestId("as-of-pill");
  await expect(pill).toHaveText("As of Book 4 · Chapter 2.1");
  await pill.click();
  const dialog = page.getByRole("dialog", { name: "As of" });
  await expect(
    dialog.getByRole("button", { name: "Inspect Book 4 · Chapter 2.1" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Latest read, Book 4 · Chapter 2.2" }),
  ).toHaveText(/Ch 2\.2/);
  const rows = dialog.getByRole("radio", { name: /^Book 4, / });
  await expect(rows).toHaveCount(36);
  const row21 = dialog.getByRole("radio", { name: "Book 4, Chapter 2.1" });
  await expect(row21).toBeVisible();
  await expect(row21.locator(".as-of-row-name")).toHaveText("Chapter 2.1");
  await expect(
    dialog.getByRole("radio", { name: "Book 4, Chapter 2.2" }),
  ).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Chapter 37/ })).toHaveCount(
    0,
  );
  await expect(dialog).not.toContainText("4.37");
});
