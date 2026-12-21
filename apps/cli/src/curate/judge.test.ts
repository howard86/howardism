import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EngineRunner } from "../translate/engines.ts";
import type { JudgeTarget, JudgmentCache } from "./judge.ts";
import {
  extractExcerpt,
  JUDGE_OUTPUT_SCHEMA,
  loadJudgments,
  parseJudgeEngine,
  runJudge,
  validateBatch,
} from "./judge.ts";

const WORD_BREAK = /\s+/u;
const UNKNOWN_ENGINE = /--engine must be one of codex, claude/u;
const CORRUPT_CACHE = /unreadable/u;

let dir: string;
let articlesDir: string;
let cachePath: string;

const target = (
  slug: string,
  overrides: Partial<JudgeTarget> = {}
): JudgeTarget => ({
  slug,
  sourceHash: "h1",
  title: `Title ${slug}`,
  tag: "Concept",
  domain: "agent-systems",
  description: "d",
  date: "2026-01-01",
  candidates: [],
  ...overrides,
});

const judgmentFor = (slug: string, extra: Record<string, unknown> = {}) => ({
  slug,
  standalone: 4,
  insight: 3,
  durability: 5,
  audience: 4,
  duplicateOf: null,
  reason: `reason for ${slug}`,
  ...extra,
});

interface PromptArticle {
  duplicateCandidates: { slug: string; title: string }[];
  slug: string;
}

/** The article list a judge prompt carries, parsed back out of the prompt. */
function promptArticles(prompt: string): PromptArticle[] {
  return JSON.parse(prompt.slice(prompt.indexOf("Articles:\n") + 10));
}

interface Harness {
  /** Every call: argv, plus the slugs it asked about. */
  calls: { argv: string[]; cwd: string; slugs: string[] }[];
  runner: EngineRunner;
}

/**
 * A fake engine. `answer` gets the slugs of one call (and its 1-based call
 * number) and returns the JSON the engine would produce, or throws.
 */
function harness(
  answer: (slugs: string[], call: number) => unknown,
  flavour: "codex" | "claude" = "codex"
): Harness {
  const calls: Harness["calls"] = [];
  const runner: EngineRunner = async (argv, spawn) => {
    const prompt = argv.at(-1) ?? "";
    const slugs = promptArticles(prompt).map((a) => a.slug);
    calls.push({ argv, cwd: spawn.cwd, slugs });
    const out = answer(slugs, calls.length);
    if (flavour === "codex") {
      await Bun.write(argv[argv.indexOf("-o") + 1] ?? "", JSON.stringify(out));
      return { stdout: "", stderr: "" };
    }
    return {
      stdout: JSON.stringify({
        type: "result",
        structured_output: out,
        total_cost_usd: 0.25,
        usage: { input_tokens: 100, output_tokens: 20 },
        modelUsage: { "claude-test": {} },
      }),
      stderr: "",
    };
  };
  return { calls, runner };
}

const allValid = (slugs: string[]) => ({
  judgments: slugs.map((s) => judgmentFor(s)),
});

async function seedArticles(slugs: string[]): Promise<void> {
  await mkdir(articlesDir, { recursive: true });
  for (const slug of slugs) {
    await writeFile(
      join(articlesDir, `${slug}.mdx`),
      `---\ntitle: ${slug}\n---\n\n## Heading ${slug}\n\nBody of ${slug}.\n`
    );
  }
}

function judge(
  targets: JudgeTarget[],
  h: Harness,
  extra: Partial<Parameters<typeof runJudge>[0]> = {},
  cache: JudgmentCache = {}
) {
  return runJudge({
    articlesDir,
    batchSize: 2,
    cache,
    cachePath,
    concurrency: 1,
    engine: "codex",
    log: () => undefined,
    runner: h.runner,
    targets,
    ...extra,
  });
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "judge-"));
  articlesDir = join(dir, "content", "articles");
  cachePath = join(dir, "curate-judgments.json");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("parseJudgeEngine", () => {
  it("accepts codex and claude only", () => {
    expect(parseJudgeEngine("codex")).toBe("codex");
    expect(parseJudgeEngine("claude")).toBe("claude");
    expect(() => parseJudgeEngine("agy")).toThrow(UNKNOWN_ENGINE);
  });
});

describe("JUDGE_OUTPUT_SCHEMA", () => {
  it("is strict: every property required, nothing extra, duplicateOf nullable", () => {
    const item = JUDGE_OUTPUT_SCHEMA.properties.judgments.items;
    expect(item.additionalProperties).toBe(false);
    const required: string[] = [...item.required];
    const properties: string[] = Object.keys(item.properties);
    expect(required.sort()).toEqual(properties.sort());
    expect(item.properties.duplicateOf.type).toEqual(["string", "null"]);
    expect(JUDGE_OUTPUT_SCHEMA.additionalProperties).toBe(false);
  });
});

describe("validateBatch", () => {
  const batch = [
    target("a", { candidates: [{ slug: "b", title: "B" }] }),
    target("b"),
  ];
  const errorsOf = (raw: unknown) => {
    const result = validateBatch(raw, batch);
    return result.ok ? [] : result.errors;
  };

  it("accepts a complete answer and keeps a duplicateOf from the candidates", () => {
    const result = validateBatch(
      {
        judgments: [
          judgmentFor("a", { duplicateOf: "b" }),
          judgmentFor("b", { reason: "  padded  " }),
        ],
      },
      batch
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.judgments.get("a")?.duplicateOf).toBe("b");
      expect(result.judgments.get("b")?.reason).toBe("padded");
    }
  });

  it("rejects a missing slug", () => {
    expect(errorsOf({ judgments: [judgmentFor("a")] })).toEqual([
      'missing slug "b"',
    ]);
  });

  it("rejects a repeated slug", () => {
    expect(
      errorsOf({
        judgments: [judgmentFor("a"), judgmentFor("a"), judgmentFor("b")],
      })
    ).toEqual(['slug "a" judged more than once']);
  });

  it("rejects an unknown slug", () => {
    expect(
      errorsOf({
        judgments: [judgmentFor("a"), judgmentFor("b"), judgmentFor("zzz")],
      })
    ).toEqual(['unknown slug "zzz"']);
  });

  it("rejects scores outside 1-5 or not integers", () => {
    expect(
      errorsOf({
        judgments: [
          judgmentFor("a", { insight: 6 }),
          judgmentFor("b", { audience: 2.5 }),
        ],
      }).length
    ).toBeGreaterThan(0);
    expect(
      errorsOf({
        judgments: [judgmentFor("a", { standalone: 0 }), judgmentFor("b")],
      }).length
    ).toBeGreaterThan(0);
  });

  it("coerces a duplicateOf that is not one of the article's candidates to null", () => {
    const result = validateBatch(
      {
        judgments: [
          judgmentFor("a", { duplicateOf: "elsewhere" }),
          // `b` has no candidates at all, and `a` is not one of them.
          judgmentFor("b", { duplicateOf: "a" }),
        ],
      },
      batch
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.judgments.get("a")?.duplicateOf).toBeNull();
      expect(result.judgments.get("b")?.duplicateOf).toBeNull();
    }
  });

  it("rejects a malformed answer", () => {
    expect(errorsOf({ nope: true }).length).toBeGreaterThan(0);
    expect(errorsOf(null).length).toBeGreaterThan(0);
  });
});

describe("extractExcerpt", () => {
  it("drops frontmatter, module lines and Sources, and keeps ## and ### headings", () => {
    const mdx = [
      "---",
      "title: T",
      "---",
      "",
      'export { default as heroImage } from "../assets/x.webp";',
      "",
      "## Sources",
      "",
      "- [A cited paper](https://example.com)",
      "",
      "## Summary",
      "",
      "First paragraph here.",
      "",
      "### Detail",
      "",
      "```ts",
      "// not a heading",
      "```",
      "#### too deep",
    ].join("\n");
    const { headings, excerpt } = extractExcerpt(mdx);
    expect(headings).toEqual(["Summary", "Detail"]);
    expect(excerpt).toContain("First paragraph here.");
    expect(excerpt).not.toContain("heroImage");
    expect(excerpt).not.toContain("A cited paper");
    expect(excerpt).not.toContain("title: T");
  });

  it("stops after the word limit", () => {
    const body = `${"word ".repeat(50)}\n\n${"late ".repeat(50)}`;
    const { excerpt } = extractExcerpt(`---\na: b\n---\n\n${body}`, 60);
    expect(excerpt.split(WORD_BREAK).length).toBe(60);
    expect(excerpt).toContain("late");
    expect(excerpt.split("late").length - 1).toBe(10);
  });
});

describe("runJudge", () => {
  it("runs codex in structured read-only mode and caches the grades", async () => {
    await seedArticles(["a", "b"]);
    let schemaFile = "";
    const h = harness((slugs) => allValid(slugs));
    const inner = h.runner;
    const runner: EngineRunner = async (argv, spawn) => {
      schemaFile = await Bun.file(
        argv[argv.indexOf("--output-schema") + 1] ?? ""
      ).text();
      return inner(argv, spawn);
    };
    const cache: JudgmentCache = {};
    const report = await judge(
      [target("a"), target("b")],
      { ...h, runner },
      {},
      cache
    );

    expect(report).toMatchObject({
      judged: 2,
      reused: 0,
      limited: 0,
      failed: [],
    });
    const [call] = h.calls;
    // The scope is a temp dir outside git, which codex refuses without the flag.
    expect(call?.argv.slice(0, 4)).toEqual([
      "codex",
      "exec",
      "--skip-git-repo-check",
      "--json",
    ]);
    expect(call?.argv).toContain("read-only");
    expect(call?.argv).toContain("--output-schema");
    expect(call?.argv).toContain("-o");
    expect(call?.cwd).not.toBe(dir);
    expect(JSON.parse(schemaFile)).toEqual(JUDGE_OUTPUT_SCHEMA);
    expect(cache.a).toMatchObject({
      sourceHash: "h1",
      engine: "codex",
      model: "gpt-6-luna",
      standalone: 4,
      insight: 3,
      durability: 5,
      audience: 4,
      duplicateOf: null,
      reason: "reason for a",
    });
    expect(await loadJudgments(cachePath)).toEqual(cache);
  });

  it("sends the article text, headings and duplicate candidates in the prompt", async () => {
    await seedArticles(["a", "b"]);
    const h = harness(allValid);
    await judge(
      [
        target("a", { candidates: [{ slug: "b", title: "Title b" }] }),
        target("b"),
      ],
      h
    );
    const [first] = promptArticles(h.calls[0]?.argv.at(-1) ?? "");
    expect(first?.duplicateCandidates).toEqual([
      { slug: "b", title: "Title b" },
    ]);
    expect(h.calls[0]?.argv.at(-1)).toContain("Body of a.");
    expect(h.calls[0]?.argv.at(-1)).toContain("Heading a");
  });

  it("runs claude with --json-schema and reads structured_output", async () => {
    await seedArticles(["a"]);
    const h = harness(allValid, "claude");
    const cache: JudgmentCache = {};
    const report = await judge(
      [target("a")],
      h,
      { engine: "claude", model: "sonnet" },
      cache
    );
    const argv = h.calls[0]?.argv ?? [];
    expect(argv.slice(0, 9)).toEqual([
      "claude",
      "-p",
      "--output-format",
      "json",
      "--tools",
      "",
      "--no-session-persistence",
      "--json-schema",
      JSON.stringify(JUDGE_OUTPUT_SCHEMA),
    ]);
    expect(argv.slice(9, 11)).toEqual(["--model", "sonnet"]);
    expect(report.judged).toBe(1);
    expect(report.usage).toMatchObject({
      costUsd: 0.25,
      inputTokens: 100,
      outputTokens: 20,
    });
    expect(cache.a).toMatchObject({ engine: "claude", model: "claude-test" });
  });

  it("reuses an entry while its sourceHash matches and regrades when it changes", async () => {
    await seedArticles(["a", "b"]);
    const h = harness(allValid);
    const cache: JudgmentCache = {};
    await judge([target("a"), target("b")], h, {}, cache);
    expect(h.calls).toHaveLength(1);

    const again = await judge([target("a"), target("b")], h, {}, cache);
    expect(again).toMatchObject({ judged: 0, reused: 2 });
    expect(h.calls).toHaveLength(1);

    const edited = await judge(
      [target("a"), target("b", { sourceHash: "h2" })],
      h,
      {},
      cache
    );
    expect(edited).toMatchObject({ judged: 1, reused: 1 });
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1]?.slugs).toEqual(["b"]);
    expect(cache.b?.sourceHash).toBe("h2");
  });

  it("grades at most --judge-limit uncached articles", async () => {
    await seedArticles(["a", "b", "c", "d", "e"]);
    const h = harness(allValid);
    const cache: JudgmentCache = {};
    const targets = ["a", "b", "c", "d", "e"].map((s) => target(s));
    const report = await judge(targets, h, { limit: 3 }, cache);
    expect(report).toMatchObject({ judged: 3, limited: 2, reused: 0 });
    expect(Object.keys(cache).sort()).toEqual(["a", "b", "c"]);

    const next = await judge(targets, h, { limit: 3 }, cache);
    expect(next).toMatchObject({ judged: 2, limited: 0, reused: 3 });
  });

  it("splits into batches of --judge-batch", async () => {
    await seedArticles(["a", "b", "c", "d", "e"]);
    const h = harness(allValid);
    await judge(
      ["a", "b", "c", "d", "e"].map((s) => target(s)),
      h,
      {
        batchSize: 2,
      }
    );
    expect(h.calls.map((c) => c.slugs)).toEqual([
      ["a", "b"],
      ["c", "d"],
      ["e"],
    ]);
  });

  it("retries a batch once with the rejection reasons, then accepts it", async () => {
    await seedArticles(["a", "b"]);
    const h = harness((slugs, call) =>
      call === 1 ? { judgments: [judgmentFor("a")] } : allValid(slugs)
    );
    const report = await judge([target("a"), target("b")], h);
    expect(report).toMatchObject({ judged: 2, failed: [] });
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1]?.argv.at(-1)).toContain('missing slug "b"');
  });

  it("keeps a twice-failing batch unjudged, persists the rest, and resumes", async () => {
    await seedArticles(["a", "b", "c", "d"]);
    const flaky = harness((slugs) => {
      if (slugs.includes("c")) {
        throw new Error("quota exhausted");
      }
      return allValid(slugs);
    });
    const cache: JudgmentCache = {};
    const targets = ["a", "b", "c", "d"].map((s) => target(s));
    const first = await judge(targets, flaky, {}, cache);
    expect(first).toMatchObject({ judged: 2, failed: ["c", "d"] });
    // Batch 1 plus two attempts at batch 2.
    expect(flaky.calls).toHaveLength(3);
    expect(Object.keys(await loadJudgments(cachePath)).sort()).toEqual([
      "a",
      "b",
    ]);

    const healthy = harness(allValid);
    const resumed = await judge(
      targets,
      healthy,
      {},
      await loadJudgments(cachePath)
    );
    expect(resumed).toMatchObject({ judged: 2, reused: 2, failed: [] });
    expect(healthy.calls.map((c) => c.slugs)).toEqual([["c", "d"]]);
    expect(Object.keys(await loadJudgments(cachePath)).sort()).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("leaves an article with no MDX file unjudged", async () => {
    await seedArticles(["a"]);
    const h = harness(allValid);
    const report = await judge([target("a"), target("ghost")], h);
    expect(report).toMatchObject({ judged: 1, failed: ["ghost"] });
    expect(h.calls[0]?.slugs).toEqual(["a"]);
  });

  it("writes the cache atomically, leaving no temp file behind", async () => {
    await seedArticles(["a", "b"]);
    await judge([target("a"), target("b")], harness(allValid), {
      batchSize: 1,
      concurrency: 2,
    });
    expect(await readdir(dir)).not.toContainEqual(
      expect.stringContaining(".tmp")
    );
    expect(Object.keys(await loadJudgments(cachePath)).sort()).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("loadJudgments", () => {
  it("treats a missing file as empty and a corrupt one as an error", async () => {
    expect(await loadJudgments(cachePath)).toEqual({});
    await writeFile(cachePath, '{"a": {"standalone": 9}}');
    await expect(loadJudgments(cachePath)).rejects.toThrow(CORRUPT_CACHE);
  });
});
