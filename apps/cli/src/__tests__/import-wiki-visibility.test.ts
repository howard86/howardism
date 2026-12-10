import { describe, expect, it } from "bun:test";
import { surfaceHash } from "@howardism/article-contract/surface";
import { buildArticleSource } from "../import-wiki/emit.ts";
import {
  assertValidVisibilities,
  CURATE_HINT,
  resolveVisibility,
  visibilitySummaryLines,
} from "../import-wiki/visibility.ts";

describe("resolveVisibility", () => {
  it("defaults an absent value to local and flags it", () => {
    expect(resolveVisibility(undefined)).toEqual({
      visibility: "local",
      defaulted: true,
    });
  });

  it.each(["public", "unlisted", "local"] as const)(
    "passes %s through as an explicit value",
    (value) => {
      expect(resolveVisibility(value)).toEqual({
        visibility: value,
        defaulted: false,
      });
    }
  );

  it("rejects an unknown value", () => {
    expect(() => resolveVisibility("private")).toThrow("private");
  });
});

describe("assertValidVisibilities", () => {
  it("accepts absent and allowed values", () => {
    expect(() =>
      assertValidVisibilities([
        { slug: "a", visibility: undefined },
        { slug: "b", visibility: "public" },
        { slug: "c", visibility: "unlisted" },
        { slug: "d", visibility: "local" },
      ])
    ).not.toThrow();
  });

  it("validates the explicit list of former public locale URLs", () => {
    expect(() =>
      assertValidVisibilities([
        { slug: "retired", visibility: "local", retiredLocales: ["en"] },
      ])
    ).not.toThrow();
    expect(() =>
      assertValidVisibilities([
        { slug: "retired", visibility: "local", retiredLocales: ["fr"] },
      ])
    ).toThrow("Invalid retiredLocales");
  });

  it("names every offending slug and the allowed values in one error", () => {
    let thrown: unknown;
    try {
      assertValidVisibilities([
        { slug: "ok", visibility: "public" },
        { slug: "typo", visibility: "secret" },
        { slug: "bool", visibility: true },
        { slug: "empty", visibility: "" },
      ]);
    } catch (error) {
      thrown = error;
    }
    const { message } = thrown as Error;
    expect(message).toContain("3 vault page(s)");
    expect(message).toContain("allowed: public, unlisted, local");
    expect(message).toContain("typo");
    expect(message).toContain("bool");
    expect(message).toContain("empty");
    expect(message).not.toContain("ok:");
  });
});

describe("visibilitySummaryLines", () => {
  it("is silent when nothing was defaulted", () => {
    expect(visibilitySummaryLines(0)).toEqual([]);
  });

  it("reports the count with the curate hint", () => {
    const lines = visibilitySummaryLines(42);
    expect(lines[0]).toContain("42");
    expect(lines[0]).toContain("local");
    expect(lines.join("\n")).toContain(
      'run "bun run --cwd apps/cli content:curate" to propose values'
    );
    expect(lines.join("\n")).toContain(CURATE_HINT);
  });
});

describe("visibility and the translation surface hash", () => {
  const source = (visibility: "public" | "unlisted" | "local") =>
    buildArticleSource({
      imageFile: "a.webp",
      imageAlt: "alt",
      body: "Body text.",
      meta: {
        date: "2026-01-01",
        title: "T",
        description: "D",
        tag: "Concept",
        readingTime: 1,
        visibility,
      },
    });

  it("does not change when only visibility changes", () => {
    expect(surfaceHash(source("public"))).toBe(surfaceHash(source("local")));
    expect(surfaceHash(source("unlisted"))).toBe(surfaceHash(source("local")));
  });
});
