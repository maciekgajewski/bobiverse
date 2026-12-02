import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Touch focus-visible rings (BOB-20261202-touch-focus-visible): programmatic
// focus that runs on a timer loses the browser's record of how the user
// opened or dismissed a layer, so a touch tap could paint a keyboard focus
// ring on a close button or an opener. Focus moves in the commit's layout
// phase instead (useLayoutEffect, or useFocusAfterCommit for returns).

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const TIMER = /\b(?:setTimeout|requestAnimationFrame|queueMicrotask)\(/g;

describe("programmatic focus", () => {
  it("never runs on a timer or animation frame", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(resolve("src"))) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(TIMER)) {
        // The callback is the first argument; look at the code up to the
        // end of that call's statement.
        const rest = source.slice(match.index, match.index + 600);
        const call = rest.split(
          /\n\s*\n|\n {2}(?:const|let|useEffect|return)\b/,
        )[0]!;
        if (/\.focus\(/.test(call)) offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("does not hand initial focus to a panel's close button by query", () => {
    const app = readFileSync(resolve("src/App.tsx"), "utf8");
    expect(app).not.toMatch(
      /querySelector<HTMLElement>\(["']\.close-panel["']\)/,
    );
  });
});
