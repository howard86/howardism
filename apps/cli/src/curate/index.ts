/**
 * Propose a production `visibility` for every wiki article, and write the
 * author-approved values back into the vault.
 *
 *   bun run content:curate                    # write the proposal TSV (cached AI grades)
 *   bun run content:curate --judge            # grade new/edited articles with codex first
 *   bun run content:curate --judge --engine claude --judge-limit 30   # pilot
 *   bun run content:curate --retire           # propose local for decided unlisted
 *   bun run content:curate --apply <tsv>      # write the TSV into vault frontmatter
 *
 * The score blends an AI relevance grade (cached per article in
 * `curate-judgments.json` beside the content root) with age-adjusted citations.
 * The script proposes; the vault decides. A page whose frontmatter already has
 * `visibility` keeps it, and `--apply` only ever edits that one line.
 */
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { WIKI_DOMAINS } from "@howardism/article-contract";
import type { ArticlesMetaManifest } from "@howardism/article-contract/manifests/articles-meta";
import { parseArticlesMeta } from "@howardism/article-contract/manifests/articles-meta";
import type { ArticleGraph } from "@howardism/article-contract/manifests/graph";
import { parseArticleGraph } from "@howardism/article-contract/manifests/graph";
import type { TranslationsManifest } from "@howardism/article-contract/manifests/translations";
import { parseTranslations } from "@howardism/article-contract/manifests/translations";
import { runWithConcurrency } from "../concurrency.ts";
import { contentPaths } from "../content/paths.ts";
import { discoverWikiSources, parseWikiFile } from "../import-wiki/parse.ts";
import type { EngineRunner, EngineUsage } from "../translate/engines.ts";
import type { PageState } from "./apply.ts";
import { isVisibility, parseProposalTsv, planApply } from "./apply.ts";
import type {
  JudgeEngine,
  JudgeReport,
  JudgeTarget,
  JudgmentCache,
} from "./judge.ts";
import {
  aiScore,
  DEFAULT_JUDGE_BATCH,
  DEFAULT_JUDGE_CONCURRENCY,
  freshJudgment,
  loadJudgments,
  parseJudgeEngine,
  runJudge,
} from "./judge.ts";
import type { ArticleFacts, Proposal } from "./score.ts";
import {
  compareProposals,
  DEFAULT_DOMAIN_MIN,
  DEFAULT_TARGET,
  isMoc,
  publicByDomain,
  rank,
  toTsv,
} from "./score.ts";

const READ_CONCURRENCY = 16;
const MAX_CANDIDATES = 8;
const NO_DECISION = "(none)";
export const VAULT_NOTICE =
  "Vault frontmatter changed: run _system/build.py in the vault before the next import (the importer rejects a stale catalog).";

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await Bun.file(path).text());
}

function requireWikiPath(): string {
  const { WIKI_PATH } = process.env;
  if (!WIKI_PATH) {
    throw new Error(
      "WIKI_PATH is required. Point it at the Obsidian wiki root (the directory containing `concepts/` and `derived/`)."
    );
  }
  return resolve(WIKI_PATH);
}

export interface JudgeRun {
  batchSize: number;
  concurrency: number;
  engine: JudgeEngine;
  limit?: number;
  log?: (line: string) => void;
  model?: string;
  /** Test seam: replaces the real subprocess spawn. */
  runner?: EngineRunner;
}

export interface ProposeOptions {
  contentRoot: string;
  domainMin: number;
  /** Run the AI pass before ranking; without it only cached grades are used. */
  judge?: JudgeRun;
  /** The judgment cache file. */
  judgmentsPath: string;
  retire: boolean;
  target: number;
  wikiPath: string;
}

export interface AiSummary {
  /** Ranked articles carrying a grade that still matches their source. */
  graded: number;
  /** Set when `--judge` ran. */
  report?: JudgeReport;
  /** Articles that compete on citations alone (`moc-*` hubs are never graded). */
  unjudged: number;
}

export interface ProposeResult {
  ai: AiSummary;
  /** Articles with no vault page; left out of the proposal. */
  missingFromVault: string[];
  /** Vault pages with no articles-meta entry (not imported yet); left out. */
  notImported: string[];
  proposals: Proposal[];
}

export interface Corpus {
  graph: ArticleGraph;
  meta: ArticlesMetaManifest;
  translations: TranslationsManifest;
}

export async function loadCorpus(contentRoot: string): Promise<Corpus> {
  const paths = contentPaths(contentRoot);
  const [metaRaw, graphRaw, translationsRaw] = await Promise.all([
    readJson(paths.manifest("articles-meta.json")),
    readJson(paths.manifest("article-graph.json")),
    readJson(paths.manifest("translations.json")),
  ]);
  return {
    meta: parseArticlesMeta(metaRaw),
    graph: parseArticleGraph(graphRaw),
    translations: parseTranslations(translationsRaw),
  };
}

/** Everything in the vault except the always-public `moc-*` hubs, with duplicate candidates. */
function judgeTargets(
  corpus: Corpus,
  inVault: ReadonlySet<string>,
  generated: ReadonlySet<string>
): JudgeTarget[] {
  const titles = new Map(
    corpus.meta.articles.map((a) => [a.slug, a.meta.title])
  );
  return corpus.meta.articles
    .filter(
      ({ slug }) => inVault.has(slug) && !isMoc(slug) && !generated.has(slug)
    )
    .map(({ slug, sourceHash, meta: article }) => ({
      slug,
      sourceHash,
      title: article.title,
      tag: article.tag,
      domain: article.domain ?? "",
      description: article.description,
      date: article.date,
      candidates: (corpus.graph.related[slug] ?? [])
        .filter((other) => other !== slug && titles.has(other))
        .slice(0, MAX_CANDIDATES)
        .map((other) => ({ slug: other, title: titles.get(other) ?? "" })),
    }));
}

async function readDecisions(wikiPath: string): Promise<{
  decided: Map<string, ArticleFacts["current"]>;
  generated: Set<string>;
}> {
  const sources = await discoverWikiSources(wikiPath);
  const parsed = await runWithConcurrency(
    sources,
    READ_CONCURRENCY,
    parseWikiFile
  );
  const decided = new Map<string, ArticleFacts["current"]>();
  const generated = new Set<string>();
  const failures: string[] = [];
  for (const page of parsed) {
    if (page.isGenerated) {
      generated.add(page.source.slug);
    }
    const value = (page.frontmatter as { visibility?: unknown }).visibility;
    if (value === undefined || value === null) {
      decided.set(page.source.slug, undefined);
    } else if (isVisibility(value)) {
      decided.set(page.source.slug, value);
    } else {
      failures.push(
        `${page.source.absolutePath}: invalid visibility ${JSON.stringify(value)}`
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
  return { decided, generated };
}

export async function buildProposals(
  options: ProposeOptions
): Promise<ProposeResult> {
  const corpus = await loadCorpus(options.contentRoot);
  const { meta, graph, translations } = corpus;
  const { decided, generated } = await readDecisions(options.wikiPath);

  const metaSlugs = new Set(meta.articles.map((a) => a.slug));
  const notImported = [...decided.keys()]
    .filter((slug) => !metaSlugs.has(slug))
    .sort();
  const inVault = new Set(
    meta.articles.map((a) => a.slug).filter((slug) => decided.has(slug))
  );

  const cache: JudgmentCache = await loadJudgments(options.judgmentsPath);
  let report: JudgeReport | undefined;
  if (options.judge) {
    report = await runJudge({
      ...options.judge,
      articlesDir: contentPaths(options.contentRoot).articles,
      cache,
      cachePath: options.judgmentsPath,
      targets: judgeTargets(corpus, inVault, generated),
    });
  }

  const facts: ArticleFacts[] = [];
  const missingFromVault: string[] = [];
  let graded = 0;
  let unjudged = 0;
  for (const { slug, sourceHash, meta: article } of meta.articles) {
    if (!decided.has(slug)) {
      missingFromVault.push(slug);
      continue;
    }
    const judgment = freshJudgment(cache, slug, sourceHash);
    if (judgment) {
      graded += 1;
    } else if (!(isMoc(slug) || generated.has(slug))) {
      unjudged += 1;
    }
    facts.push({
      slug,
      title: article.title,
      tag: article.tag,
      domain: article.domain ?? "",
      date: article.date,
      citations: graph.backlinks[slug]?.length ?? 0,
      translated: slug in translations.articles,
      current: decided.get(slug),
      ai: judgment ? aiScore(judgment) : undefined,
      aiReason: judgment?.reason,
      duplicateOf: judgment?.duplicateOf,
      generated: generated.has(slug),
    });
  }
  const proposals = rank(facts, {
    target: options.target,
    domainMin: options.domainMin,
    retire: options.retire,
  }).sort(compareProposals);
  return {
    proposals,
    missingFromVault,
    notImported,
    ai: { graded, unjudged, report },
  };
}

export function summarise(proposals: readonly Proposal[]): string[] {
  const lines: string[] = [];
  const totals = new Map<string, number>();
  for (const { proposed } of proposals) {
    totals.set(proposed, (totals.get(proposed) ?? 0) + 1);
  }
  lines.push("Proposed totals:");
  for (const value of ["public", "unlisted", "local", ""]) {
    const count = totals.get(value);
    if (count) {
      lines.push(`  ${value || NO_DECISION}: ${count}`);
    }
  }
  const domains = publicByDomain(proposals, WIKI_DOMAINS);
  lines.push("Public per domain:");
  const empty: string[] = [];
  for (const [domain, count] of [...domains].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  )) {
    lines.push(`  ${String(count).padStart(4)}  ${domain}`);
    if (count === 0) {
      empty.push(domain);
    }
  }
  for (const domain of empty) {
    lines.push(`WARNING: domain "${domain}" would have zero public articles`);
  }
  return lines;
}

const USAGE_FIELDS = [
  ["inputTokens", "input tokens"],
  ["cachedInputTokens", "cached input tokens"],
  ["outputTokens", "output tokens"],
  ["reasoningOutputTokens", "reasoning tokens"],
] as const;

export function summariseUsage(usage: EngineUsage): string[] {
  const parts: string[] = [];
  for (const [key, label] of USAGE_FIELDS) {
    const value = usage[key];
    if (value !== undefined) {
      parts.push(`${value} ${label}`);
    }
  }
  if (usage.costUsd !== undefined) {
    parts.push(`$${usage.costUsd.toFixed(4)}`);
  }
  return parts.length > 0 ? [`  engine usage: ${parts.join(", ")}`] : [];
}

export function summariseAi(ai: AiSummary): string[] {
  const { report } = ai;
  const lines = ["AI grades:"];
  if (report) {
    lines.push(
      `  ${report.judged} newly graded, ${report.reused} reused from cache, ${report.limited} deferred by --judge-limit, ${report.failed.length} failed`
    );
  }
  lines.push(
    `  ${ai.graded} article(s) ranked with a grade, ${ai.unjudged} on citations alone`
  );
  if (report) {
    lines.push(...summariseUsage(report.usage));
  }
  return lines;
}

export interface ApplyResult {
  changed: number;
  errors: string[];
  unchanged: number;
}

export async function applyTsv(args: {
  force: boolean;
  tsvPath: string;
  wikiPath: string;
}): Promise<ApplyResult> {
  const rows = parseProposalTsv(await Bun.file(args.tsvPath).text());
  const sources = await discoverWikiSources(args.wikiPath);
  const wanted = new Set(rows.map((row) => row.slug));
  const pages = new Map<string, PageState>();
  await runWithConcurrency(
    sources.filter((source) => wanted.has(source.slug)),
    READ_CONCURRENCY,
    async (source) => {
      pages.set(source.slug, {
        path: source.absolutePath,
        text: await Bun.file(source.absolutePath).text(),
      });
    }
  );
  const plan = planApply(rows, pages, args.force);
  if (plan.errors.length > 0) {
    return { changed: 0, unchanged: plan.unchanged, errors: plan.errors };
  }
  await Promise.all(
    plan.changes.map((change) => Bun.write(change.path, change.text))
  );
  return {
    changed: plan.changes.length,
    unchanged: plan.unchanged,
    errors: [],
  };
}

function nonNegativeInt(value: string, flag: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${flag} must be a non-negative integer, got "${value}"`);
  }
  return n;
}

function atLeastOne(value: string, flag: string): number {
  const n = nonNegativeInt(value, flag);
  if (n < 1) {
    throw new Error(`${flag} must be at least 1, got "${value}"`);
  }
  return n;
}

interface JudgeFlags {
  engine?: string;
  "judge-batch"?: string;
  "judge-concurrency"?: string;
  "judge-limit"?: string;
  model?: string;
}

function judgeRunFromFlags(flags: JudgeFlags): JudgeRun {
  const limit = flags["judge-limit"];
  const batch = flags["judge-batch"];
  const concurrency = flags["judge-concurrency"];
  return {
    engine: parseJudgeEngine(flags.engine ?? "codex"),
    model: flags.model,
    limit: limit ? nonNegativeInt(limit, "--judge-limit") : undefined,
    batchSize: batch ? atLeastOne(batch, "--judge-batch") : DEFAULT_JUDGE_BATCH,
    concurrency: concurrency
      ? atLeastOne(concurrency, "--judge-concurrency")
      : DEFAULT_JUDGE_CONCURRENCY,
  };
}

function warnList(slugs: readonly string[], what: string): void {
  if (slugs.length > 0) {
    console.warn(
      `WARNING: ${slugs.length} ${what}: ${slugs.slice(0, 10).join(", ")}${slugs.length > 10 ? ", ..." : ""}`
    );
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      apply: { type: "string" },
      "domain-min": { type: "string" },
      engine: { type: "string" },
      force: { type: "boolean", default: false },
      judge: { type: "boolean", default: false },
      "judge-batch": { type: "string" },
      "judge-concurrency": { type: "string" },
      "judge-limit": { type: "string" },
      judgments: { type: "string" },
      model: { type: "string" },
      out: { type: "string" },
      retire: { type: "boolean", default: false },
      target: { type: "string" },
    },
    strict: true,
  });
  const wikiPath = requireWikiPath();

  if (values.apply !== undefined) {
    const result = await applyTsv({
      tsvPath: resolve(values.apply),
      wikiPath,
      force: values.force,
    });
    if (result.errors.length > 0) {
      console.error(
        `Refusing to apply; nothing was written:\n${result.errors.map((e) => `  - ${e}`).join("\n")}`
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `${result.changed} page(s) changed, ${result.unchanged} already matched.`
    );
    if (result.changed > 0) {
      console.log(VAULT_NOTICE);
    }
    return;
  }

  const { root } = contentPaths();
  const out = resolve(
    values.out ?? resolve(dirname(root), "visibility-proposal.tsv")
  );
  const judgmentsPath = resolve(
    values.judgments ?? resolve(dirname(root), "curate-judgments.json")
  );
  const judgeOnly = [
    values.engine,
    values.model,
    values["judge-limit"],
    values["judge-batch"],
    values["judge-concurrency"],
  ];
  if (!values.judge && judgeOnly.some((flag) => flag !== undefined)) {
    console.warn(
      "WARNING: --engine/--model/--judge-* only apply with --judge; using cached grades."
    );
  }
  const { proposals, missingFromVault, notImported, ai } = await buildProposals(
    {
      contentRoot: root,
      wikiPath,
      retire: values.retire,
      judgmentsPath,
      target: values.target
        ? nonNegativeInt(values.target, "--target")
        : DEFAULT_TARGET,
      domainMin: values["domain-min"]
        ? nonNegativeInt(values["domain-min"], "--domain-min")
        : DEFAULT_DOMAIN_MIN,
      judge: values.judge ? judgeRunFromFlags(values) : undefined,
    }
  );
  await Bun.write(out, toTsv(proposals));
  console.log(`Wrote ${proposals.length} proposals to ${out}`);
  warnList(missingFromVault, "article(s) have no vault page and were skipped");
  warnList(
    notImported,
    "vault page(s) are not in articles-meta (not imported yet) and were skipped"
  );
  for (const line of summarise(proposals)) {
    console.log(line);
  }
  for (const line of summariseAi(ai)) {
    console.log(line);
  }
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
