/**
 * Propose a production `visibility` for every wiki article, and write the
 * author-approved values back into the vault.
 *
 *   bun run content:curate                    # write the proposal TSV
 *   bun run content:curate --retire           # propose local for decided unlisted
 *   bun run content:curate --apply <tsv>      # write the TSV into vault frontmatter
 *
 * The script proposes; the vault decides. A page whose frontmatter already has
 * `visibility` keeps it, and `--apply` only ever edits that one line.
 */
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { WIKI_DOMAINS } from "@howardism/article-contract";
import { parseArticlesMeta } from "@howardism/article-contract/manifests/articles-meta";
import { parseArticleGraph } from "@howardism/article-contract/manifests/graph";
import { parseTranslations } from "@howardism/article-contract/manifests/translations";
import { runWithConcurrency } from "../concurrency.ts";
import { contentPaths } from "../content/paths.ts";
import { discoverWikiSources, parseWikiFile } from "../import-wiki/parse.ts";
import type { PageState } from "./apply.ts";
import { isVisibility, parseProposalTsv, planApply } from "./apply.ts";
import type { ArticleFacts, Proposal } from "./score.ts";
import {
  compareProposals,
  DEFAULT_ENTITY_MIN_CITATIONS,
  DEFAULT_MIN_CITATIONS,
  propose,
  publicByDomain,
  toTsv,
} from "./score.ts";

const READ_CONCURRENCY = 16;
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

export interface ProposeOptions {
  contentRoot: string;
  entityMinCitations: number;
  minCitations: number;
  retire: boolean;
  wikiPath: string;
}

export interface ProposeResult {
  /** Articles with no vault page; left out of the proposal. */
  missingFromVault: string[];
  proposals: Proposal[];
}

export async function buildProposals(
  options: ProposeOptions
): Promise<ProposeResult> {
  const paths = contentPaths(options.contentRoot);
  const [metaRaw, graphRaw, translationsRaw, sources] = await Promise.all([
    readJson(paths.manifest("articles-meta.json")),
    readJson(paths.manifest("article-graph.json")),
    readJson(paths.manifest("translations.json")),
    discoverWikiSources(options.wikiPath),
  ]);
  const meta = parseArticlesMeta(metaRaw);
  const graph = parseArticleGraph(graphRaw);
  const translations = parseTranslations(translationsRaw);

  const parsed = await runWithConcurrency(
    sources,
    READ_CONCURRENCY,
    parseWikiFile
  );
  const decided = new Map<string, ArticleFacts["current"]>();
  const failures: string[] = [];
  for (const page of parsed) {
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

  const proposals: Proposal[] = [];
  const missingFromVault: string[] = [];
  for (const { slug, meta: article } of meta.articles) {
    if (!decided.has(slug)) {
      missingFromVault.push(slug);
      continue;
    }
    proposals.push(
      propose(
        {
          slug,
          title: article.title,
          tag: article.tag,
          domain: article.domain ?? "",
          citations: graph.backlinks[slug]?.length ?? 0,
          translated: slug in translations.articles,
          current: decided.get(slug),
        },
        {
          minCitations: options.minCitations,
          entityMinCitations: options.entityMinCitations,
        },
        options.retire
      )
    );
  }
  proposals.sort(compareProposals);
  return { proposals, missingFromVault };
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

function positiveInt(value: string, flag: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${flag} must be a non-negative integer, got "${value}"`);
  }
  return n;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      apply: { type: "string" },
      force: { type: "boolean", default: false },
      "entity-min-citations": { type: "string" },
      "min-citations": { type: "string" },
      out: { type: "string" },
      retire: { type: "boolean", default: false },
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
  const { proposals, missingFromVault } = await buildProposals({
    contentRoot: root,
    wikiPath,
    retire: values.retire,
    minCitations: values["min-citations"]
      ? positiveInt(values["min-citations"], "--min-citations")
      : DEFAULT_MIN_CITATIONS,
    entityMinCitations: values["entity-min-citations"]
      ? positiveInt(values["entity-min-citations"], "--entity-min-citations")
      : DEFAULT_ENTITY_MIN_CITATIONS,
  });
  await Bun.write(out, toTsv(proposals));
  console.log(`Wrote ${proposals.length} proposals to ${out}`);
  if (missingFromVault.length > 0) {
    console.warn(
      `WARNING: ${missingFromVault.length} article(s) have no vault page and were skipped: ${missingFromVault.slice(0, 10).join(", ")}${missingFromVault.length > 10 ? ", ..." : ""}`
    );
  }
  for (const line of summarise(proposals)) {
    console.log(line);
  }
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
