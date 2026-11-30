import { describe, expect, it } from "vitest";
import { shouldValidateNearbySystems } from "../../src/domain/data";
import { narrativeCorpus } from "../../src/narrative/runtime";
import {
  narrativeProjectedLocationConstraintPassCount,
  prepareNarrativeCorpus,
  shouldSkipNarrativeSemantics,
  shouldSkipProjectedLocationConstraints,
} from "../../src/narrative/model";

describe("browser startup validation policy", () => {
  it("runs the projected-location constraint pass in Vitest", () => {
    expect(import.meta.env.VITEST).toBeTruthy();
    // These no-arg checks must stay on even if NODE_ENV=production makes
    // import.meta.env.PROD true; the Vitest guard wins.
    expect(shouldSkipProjectedLocationConstraints()).toBe(false);
    expect(shouldSkipNarrativeSemantics()).toBe(false);
    expect(shouldValidateNearbySystems()).toBe(true);
    // runtime.ts prepares the canonical corpus at import; under Vitest
    // that prepare must still execute the constraint pass.
    expect(narrativeCorpus).not.toBeNull();
    expect(narrativeProjectedLocationConstraintPassCount()).toBeGreaterThan(0);
  });

  it("keeps both passes on for the CLI, which has no Vite env", () => {
    expect(shouldSkipProjectedLocationConstraints(undefined)).toBe(false);
    expect(shouldSkipNarrativeSemantics(undefined)).toBe(false);
    expect(shouldValidateNearbySystems(undefined)).toBe(true);
  });

  it("skips the constraint pass in Vite app runtime, including dev and e2e", () => {
    expect(shouldSkipProjectedLocationConstraints({ DEV: true })).toBe(true);
    expect(shouldSkipProjectedLocationConstraints({ PROD: false })).toBe(true);
    expect(shouldSkipProjectedLocationConstraints({ PROD: true })).toBe(true);
    expect(shouldSkipNarrativeSemantics({ DEV: true })).toBe(false);
    expect(shouldSkipNarrativeSemantics({ PROD: false })).toBe(false);
  });

  it("skips remaining semantics and nearby-systems Zod only in production Vite builds", () => {
    expect(shouldSkipNarrativeSemantics({ PROD: true })).toBe(true);
    expect(shouldValidateNearbySystems({ PROD: true })).toBe(false);
    expect(shouldValidateNearbySystems({ PROD: false })).toBe(true);
  });

  it("still runs nearby-systems Zod under Vitest when NODE_ENV is production", () => {
    expect(import.meta.env.VITEST).toBeTruthy();
    // No-arg path must ignore a production NODE_ENV / PROD flag while Vitest
    // is running, matching the narrative skip helpers.
    expect(shouldValidateNearbySystems()).toBe(true);
    expect(shouldValidateNearbySystems({ PROD: true, VITEST: true })).toBe(
      true,
    );
    expect(shouldValidateNearbySystems({ PROD: true, VITEST: "true" })).toBe(
      true,
    );
  });

  it("does not increment the constraint-pass count when the runtime skip is set", () => {
    if (!narrativeCorpus) {
      throw new Error("Canonical narrative preparation failed.");
    }
    const before = narrativeProjectedLocationConstraintPassCount();
    prepareNarrativeCorpus(narrativeCorpus, {
      skipProjectedLocationConstraints: true,
    });
    expect(narrativeProjectedLocationConstraintPassCount()).toBe(before);
  });
});
