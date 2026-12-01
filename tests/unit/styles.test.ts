import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const styles = readFileSync(resolve("src/styles.css"), "utf8");

describe("shared visual-system styles", () => {
  it("defines decorative scrollbars globally", () => {
    expect(styles).toMatch(
      /@supports not selector\(::-webkit-scrollbar\)\s*{[^}]*:where\(\*:not\(select\):not\(option\):not\(optgroup\)\)\s*{[^}]*scrollbar-color:\s*var\(--line-accent\) transparent;[^}]*scrollbar-width:\s*thin;/s,
    );
    expect(styles).toMatch(
      /:where\(select, option, optgroup\)\s*{[^}]*scrollbar-color:\s*auto;[^}]*scrollbar-width:\s*auto;/s,
    );
    const applicationSurface =
      ":where(*:not(select):not(option):not(optgroup))";
    expect(styles).toContain(`${applicationSurface}::-webkit-scrollbar {`);
    expect(styles).toContain(
      `${applicationSurface}::-webkit-scrollbar-track {`,
    );
    expect(styles).toContain(
      `${applicationSurface}::-webkit-scrollbar-thumb {`,
    );
    expect(styles).toContain(
      `${applicationSurface}::-webkit-scrollbar-thumb:hover {`,
    );
    expect(styles).not.toMatch(/^select::-(?:webkit-)?scrollbar/m);
  });

  it("sizes Chronicle entries to the inspector body and travel-history rhythm", () => {
    expect(styles).toMatch(
      /\.chronicle li\s*{[^}]*font-size:\s*0\.78rem;[^}]*line-height:\s*1\.55;/s,
    );
    expect(styles).toMatch(
      /\.inspector-section p\s*{[^}]*font-size:\s*0\.78rem;[^}]*line-height:\s*1\.55;/s,
    );
    expect(styles).toMatch(
      /\.relationship-context\s*{[^}]*font-size:\s*0\.68rem;/s,
    );
    expect(styles).toMatch(
      /\.inspector-section p\.chronicle-divider\s*{[^}]*font-size:\s*0\.68rem;/s,
    );
    expect(styles).not.toMatch(
      /\.chronicle-divider\s*{[^}]*font-size:\s*0\.85em;/s,
    );
  });

  it("keeps the compact chapter timeline centered on its endpoint dots", () => {
    expect(styles).toMatch(
      /\.chapter-track::before\s*{[^}]*right:\s*2\.75rem;[^}]*left:\s*2\.75rem;/s,
    );
    expect(styles).toMatch(
      /\.chapter-track-entry,\s*\.chapter-track-zero\s*{[^}]*min-width:\s*5\.5rem;/s,
    );
  });

  it("opens map-control tooltips to the left so Reset view never covers Layers (PDM-33)", () => {
    const tooltip = /\.reset-view-tooltip \{([^}]*)\}/.exec(styles)![1]!;
    expect(tooltip).toMatch(/right:\s*calc\(100% \+ 0\.4rem\)/);
    expect(tooltip).toMatch(/top:\s*50%/);
    expect(tooltip).not.toMatch(/top:\s*calc\(100%/);
    const controls = /\.map-controls \{([^}]*)\}/.exec(styles)![1]!;
    expect(controls).toMatch(/flex-direction:\s*column/);
    expect(controls).toMatch(/gap:\s*0\.4rem/);
  });
});
