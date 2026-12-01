import os from "node:os";
import { expect, test, type Page } from "@playwright/test";

const samplesPerScenario = 10;
const maximumMedianMs = 100;
const maximumSampleMs = 150;

function characterButton(page: Page, name: "Bob" | "Riker") {
  return page
    .getByRole("complementary", { name: "Object browser" })
    .getByRole("button", {
      name: new RegExp(
        `^${name}(?: Active| Last active · Chapter \\d+\\.\\d+)?$`,
      ),
    });
}

async function selectCharacter(
  page: Page,
  name: "Bob" | "Riker",
): Promise<number> {
  const button = characterButton(page, name);
  await button.evaluate((element, characterName) => {
    window.__bobTravelSelectionDuration = undefined;
    element.addEventListener(
      "click",
      () => {
        const start = performance.now();
        const finishWhenRendered = () => {
          const heading = document.querySelector(
            ".right-rail .narrative-details h2",
          );
          const travel = document.querySelector(
            '.right-rail [aria-controls="character-section-travel-history"]',
          );
          if (heading?.textContent !== characterName || !travel) return;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              window.__bobTravelSelectionDuration = performance.now() - start;
            }),
          );
          observer.disconnect();
        };
        const observer = new MutationObserver(finishWhenRendered);
        observer.observe(document.body, {
          attributes: true,
          childList: true,
          characterData: true,
          subtree: true,
        });
      },
      { capture: true, once: true },
    );
  }, name);
  await button.click();
  await expect(
    page
      .getByRole("complementary", { name: "Object inspector" })
      .getByRole("heading", { name }),
  ).toBeVisible();
  await page.waitForFunction(
    () => window.__bobTravelSelectionDuration !== undefined,
  );
  return page.evaluate(() => window.__bobTravelSelectionDuration!);
}

function median(samples: readonly number[]): number {
  const sorted = [...samples].sort((left, right) => left - right);
  return (sorted[4]! + sorted[5]!) / 2;
}

test("warmed character travel selection stays within budget", async ({
  browser,
  page,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    // A reader who has seen every What's new release so far (src/whats-new.ts).
    window.localStorage.setItem("bobiverse.whats-new.last-seen", "999.0.0");
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "1.21",
        viewChapter: "1.21",
        displayDate: "2145",
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
      }),
    );
  });
  await page.goto("/");
  await expect(characterButton(page, "Bob")).toBeVisible();
  await expect(characterButton(page, "Riker")).toBeVisible();
  for (let cycle = 0; cycle < 2; cycle += 1) {
    await selectCharacter(page, "Bob");
    await selectCharacter(page, "Riker");
  }
  const samples: number[] = [];
  for (let index = 0; index < samplesPerScenario; index += 1) {
    samples.push(
      await selectCharacter(page, index % 2 === 0 ? "Bob" : "Riker"),
    );
  }
  const scenarioMedian = median(samples);
  const scenarioMaximum = Math.max(...samples);
  console.log(
    JSON.stringify({
      scenario: "character-travel-selection",
      samples_ms: samples.map((sample) => Number(sample.toFixed(2))),
      median_ms: Number(scenarioMedian.toFixed(2)),
      maximum_ms: Number(scenarioMaximum.toFixed(2)),
      browser: `${browser.browserType().name()} ${browser.version()}`,
      node: process.version,
      platform: `${os.hostname()} ${os.platform()} ${os.release()} ${os.arch()}`,
      cpu: os.cpus()[0]?.model ?? "unknown",
    }),
  );
  expect(scenarioMedian).toBeLessThanOrEqual(maximumMedianMs);
  expect(scenarioMaximum).toBeLessThanOrEqual(maximumSampleMs);
});

// ADR-0038: the Bob travels layer at the latest chapter, where every corridor
// renders the full travel beam on the shared pulse clock and a selected route
// skips and mutes corridors. Measured against the same chapter with the layer
// off in the same run, so the comparison is fair on a loaded machine; logs the
// draw calls and the animated frame interval for the review.
async function measureLatestChapter(page: Page, bobTravels: boolean) {
  await page.addInitScript((layer) => {
    window.localStorage.setItem("bobiverse.whats-new.last-seen", "999.0.0");
    window.localStorage.setItem(
      "bobiverse.app-state.v2",
      JSON.stringify({
        furthestChapterRead: "3.76",
        viewChapter: "3.76",
        displayDate: null,
        mode: "chapter",
        timelineZoom: 1,
        timelinePan: 0,
        mapLayers: { bobTravels: layer },
      }),
    );
  }, bobTravels);
  await page.goto("/");
  if (bobTravels)
    await page.waitForFunction(
      () => (window.__bobExplorationLayerPresentation?.corridorCount ?? 0) > 0,
    );
  await expect(characterButton(page, "Bob")).toBeVisible();
  await expect(characterButton(page, "Riker")).toBeVisible();
  for (let cycle = 0; cycle < 2; cycle += 1) {
    await selectCharacter(page, "Bob");
    await selectCharacter(page, "Riker");
  }
  const samples: number[] = [];
  for (let index = 0; index < samplesPerScenario; index += 1) {
    samples.push(
      await selectCharacter(page, index % 2 === 0 ? "Bob" : "Riker"),
    );
  }
  const frames = await page.evaluate(
    () =>
      new Promise<{ median: number; p95: number }>((resolve) => {
        const intervals: number[] = [];
        let last = performance.now();
        const started = last;
        const step = (now: number) => {
          intervals.push(now - last);
          last = now;
          if (now - started < 2000) requestAnimationFrame(step);
          else {
            intervals.sort((left, right) => left - right);
            resolve({
              median: intervals[Math.floor(intervals.length / 2)]!,
              p95: intervals[Math.floor(intervals.length * 0.95)]!,
            });
          }
        };
        requestAnimationFrame(step);
      }),
  );
  const stats = await page.evaluate(() => ({
    presentation: window.__bobExplorationLayerPresentation ?? null,
    drawCalls: window.__bob034MapPerformance?.renderStats().drawCalls ?? null,
  }));
  return {
    median_ms: Number(median(samples).toFixed(2)),
    maximum_ms: Number(Math.max(...samples).toFixed(2)),
    frame_median_ms: Number(frames.median.toFixed(2)),
    frame_p95_ms: Number(frames.p95.toFixed(2)),
    ...stats,
  };
}

test("Bob travels adds little to character selection and frame time at the latest chapter", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const viewport = { width: 1440, height: 1000 };
  const offPage = await browser.newPage({ viewport });
  const off = await measureLatestChapter(offPage, false);
  await offPage.close();
  const onPage = await browser.newPage({ viewport });
  const on = await measureLatestChapter(onPage, true);
  await onPage.close();
  console.log(
    JSON.stringify({ scenario: "bob-travels-latest-chapter", off, on }),
  );
  expect(on.presentation?.emphasis).toBe(0.45);
  // Selection: within 25% (plus 10 ms of noise) of the layer-off run.
  expect(on.median_ms).toBeLessThanOrEqual(off.median_ms * 1.25 + 10);
  // Frames: the shared clock keeps the animated layer within one extra
  // 60 Hz frame of the layer-off median.
  expect(on.frame_median_ms).toBeLessThanOrEqual(off.frame_median_ms + 17);
});

declare global {
  interface Window {
    __bobTravelSelectionDuration?: number;
  }
}
