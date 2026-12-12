/**
 * Content-integrity gate for the wiki-generated blog. Runs locally and in CI
 * (see `.github/workflows/ci.yml`). Type-check alone happily passes when hero
 * images are missing or the link graph points at deleted articles — a real
 * incident shipped 30 missing images with exit 0 — so this script is the
 * enforced check that those never reach `main`.
 *
 *   bun apps/cli/src/content-check.ts   # exit 1 if any FAILURE, else 0
 *
 * FAILURES (exit 1): hero-image imports that resolve to a real file, every slug
 * referenced by the committed manifests existing as an article, required
 * frontmatter (`title`, `description`, `imageAlt`) being present,
 * `articles-meta.json` mirroring the committed MDX exactly, the `syntheses`
 * fallback domain staying under a third of all articles, and every curated
 * domain owning at least one article.
 *
 * WARNINGS (never affect exit code; emitted as GitHub `::warning::` annotations
 * under CI): orphan articles with no backlinks, domains without a `moc-<domain>`
 * "start here" article, orphan hero images with no article, and WebP heroes
 * missing a `<slug>-<width>.webp` srcset variant (the article still renders,
 * at full size, without them). These are editorial signals, not build breakers.
 *
 * The check functions are pure and unit-tested against small in-memory
 * fixtures; only `main` touches the filesystem.
 */
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { WIKI_DOMAINS } from "@howardism/article-contract";
import {
  HERO_VARIANT_WIDTHS,
  heroVariantFilename,
  isHeroVariant,
} from "@howardism/article-contract/hero";
import { ArticlesMetaManifestSchema } from "@howardism/article-contract/manifests/articles-meta";
import type { ArticleGraph } from "@howardism/article-contract/manifests/graph";
import { parseArticleGraph } from "@howardism/article-contract/manifests/graph";
import type { OpenQuestionsManifest } from "@howardism/article-contract/manifests/open-questions";
import type { WikiSourcesManifest } from "@howardism/article-contract/manifests/wiki-sources";
import { surfaceHashFrom } from "@howardism/article-contract/surface";
import matter from "gray-matter";
import { runWithConcurrency } from "./concurrency";
import { checkJournalReferences, readJournal } from "./content/journal";
import { contentPaths } from "./content/paths";

const ARTICLES_DIR = contentPaths().articles;
const ASSETS_DIR = contentPaths().assets;
const DATA_DIR = contentPaths().data;

const MDX_SUFFIX = /\.mdx$/u;
// Heroes are WebP since the `images:webp` migration. `.png` stays matched so a
// pre-migration article still resolves its hero while the two coexist.
const HERO_SUFFIX = /\.(?:png|webp)$/u;
const PNG_SUFFIX = /\.png$/u;
const MOC_PREFIX = "moc-";
/** Enough to keep the disk busy without exhausting file descriptors. */
const READ_CONCURRENCY = 16;
/** Catch-all domain for notes no MOC claims. */
const FALLBACK_DOMAIN = "syntheses";
/**
 * `syntheses` normally holds ~10% of articles (25-30 of ~278). A vault-side
 * taxonomy rename once made every unclaimed concept silently fall into it
 * instead, pushing it to 64% (178 of 278) while import still exited 0. A
 * third leaves wide margin on both sides.
 */
const SYNTHESES_FALLBACK_CEILING = 1 / 3;
// The `export { default as heroImage } from "../assets/<file>.png";` line every
// emitted MDX carries after its frontmatter. Capture the referenced filename.
const HERO_IMPORT_RE =
  /export\s*\{\s*default as heroImage\s*\}\s*from\s*["']\.\.\/assets\/(?<file>[^"']+)["']/u;

/** One article reduced to just the fields the integrity checks need. */
export interface ArticleRecord {
  description: string;
  domain: string | null;
  /** hero filename from the import line (e.g. `foo.webp`), or null if absent. */
  heroImage: string | null;
  imageAlt: string;
  retiredLocales?: unknown;
  slug: string;
  /** Hash of the article's translatable surface — see `articles-meta.json`. */
  sourceHash: string;
  tag?: unknown;
  title: string;
  visibility?: unknown;
}

/** Extract the hero-image filename from raw MDX, or null when no import line. */
export function extractHeroImage(raw: string): string | null {
  return raw.match(HERO_IMPORT_RE)?.[1] ?? null;
}

/** Parse one MDX article's raw source into an {@link ArticleRecord}. */
export function parseArticle(raw: string, slug: string): ArticleRecord {
  // `{}` opts out of gray-matter's global cache, which would otherwise hold
  // every article's full text for the process' lifetime.
  const parsed = matter(raw, {});
  const { data } = parsed;
  return {
    slug,
    title: String(data.title ?? "").trim(),
    description: String(data.description ?? "").trim(),
    imageAlt: String(data.imageAlt ?? "").trim(),
    domain: data.domain ? String(data.domain) : null,
    ...(data.retiredLocales !== undefined && {
      retiredLocales: data.retiredLocales,
    }),
    ...(data.visibility !== undefined && { visibility: data.visibility }),
    ...(data.tag !== undefined && { tag: data.tag }),
    heroImage: extractHeroImage(raw),
    // Hand the parse over rather than let surfaceHash redo it. Same
    // gray-matter defaults on both sides, so the digest is unchanged.
    sourceHash: surfaceHashFrom(parsed),
  };
}

// ---- FAILURE checks: return one message per broken invariant ----

/** Every article must import a hero image that exists in the assets dir. */
export function checkHeroImages(
  articles: ArticleRecord[],
  assetFilenames: Set<string>
): string[] {
  const failures: string[] = [];
  for (const article of articles) {
    if (article.heroImage === null) {
      failures.push(`${article.slug}: no heroImage import line`);
    } else if (!assetFilenames.has(article.heroImage)) {
      failures.push(
        `${article.slug}: hero image "${article.heroImage}" not found in assets/`
      );
    }
  }
  return failures;
}

/** Every slug used as a key or value in the link graph must be a real article. */
export function checkGraphSlugRefs(
  graph: ArticleGraph,
  articleSlugs: Set<string>
): string[] {
  const failures: string[] = [];
  // Both relations are walked in place. Normalising backlinks into the shape of
  // `related` first meant rebuilding the whole 1.7MB map to read one field.
  for (const [source, edges] of Object.entries(graph.backlinks ?? {})) {
    if (!articleSlugs.has(source)) {
      failures.push(`graph.backlinks key "${source}" has no article`);
    }
    for (const edge of edges) {
      if (!articleSlugs.has(edge.slug)) {
        failures.push(
          `graph.backlinks["${source}"] → "${edge.slug}" has no article`
        );
      }
    }
  }
  for (const [source, targets] of Object.entries(graph.related ?? {})) {
    if (!articleSlugs.has(source)) {
      failures.push(`graph.related key "${source}" has no article`);
    }
    for (const target of targets) {
      if (!articleSlugs.has(target)) {
        failures.push(
          `graph.related["${source}"] → "${target}" has no article`
        );
      }
    }
  }
  return failures;
}

/** Every concept slug in the open-questions manifest must be a real article. */
export function checkOpenQuestionSlugRefs(
  manifest: OpenQuestionsManifest,
  articleSlugs: Set<string>
): string[] {
  const failures: string[] = [];
  for (const concept of manifest.byConcept ?? []) {
    if (!articleSlugs.has(concept.slug)) {
      failures.push(`open-questions concept "${concept.slug}" has no article`);
    }
  }
  return failures;
}

/** Every `citedBy` slug in the wiki-sources manifest must be a real article. */
export function checkWikiSourceSlugRefs(
  manifest: WikiSourcesManifest,
  articleSlugs: Set<string>
): string[] {
  const failures: string[] = [];
  for (const source of manifest.sources ?? []) {
    for (const slug of source.citedBy ?? []) {
      if (!articleSlugs.has(slug)) {
        failures.push(
          `wiki-sources "${source.title}" citedBy "${slug}" has no article`
        );
      }
    }
  }
  return failures;
}

/** Required frontmatter must be present and non-empty on every article. */
export function checkFrontmatter(articles: ArticleRecord[]): string[] {
  const failures: string[] = [];
  for (const article of articles) {
    const missing = (["title", "description", "imageAlt"] as const).filter(
      (field) => article[field].length === 0
    );
    if (missing.length > 0) {
      failures.push(`${article.slug}: missing ${missing.join(", ")}`);
    }
  }
  return failures;
}

/**
 * `articles-meta.json` is both the blog's article list and its stale-translation
 * check, so it has to mirror the committed MDX exactly: one entry per article,
 * frontmatter that still validates, and a `sourceHash` matching the file as it
 * stands. Drift is otherwise silent — the blog serves the frontmatter the
 * manifest was built from, not the one on disk.
 */
export function checkArticlesMeta(
  articles: ArticleRecord[],
  manifest: unknown
): string[] {
  const parsed = ArticlesMetaManifestSchema.safeParse(manifest);
  if (!parsed.success) {
    return [
      `articles-meta.json does not match the contract: ${parsed.error.message}`,
    ];
  }
  const failures: string[] = [];
  const entries = new Map(
    parsed.data.articles.map((entry) => [entry.slug, entry])
  );
  if (entries.size !== parsed.data.articles.length) {
    failures.push("articles-meta.json has duplicate slug entries");
  }
  for (const article of articles) {
    const entry = entries.get(article.slug);
    if (!entry) {
      failures.push(
        `${article.slug}: missing from articles-meta.json — run bun run build:articles-meta`
      );
      continue;
    }
    entries.delete(article.slug);
    if (
      entry.sourceHash !== article.sourceHash ||
      (article.visibility === undefined ? "public" : article.visibility) !==
        (entry.meta.visibility ?? "public") ||
      JSON.stringify(
        article.retiredLocales === undefined ? [] : article.retiredLocales
      ) !== JSON.stringify(entry.meta.retiredLocales ?? [])
    ) {
      failures.push(
        `${article.slug}: articles-meta.json is stale — run bun run build:articles-meta`
      );
    }
  }
  for (const slug of entries.keys()) {
    failures.push(`articles-meta.json entry "${slug}" has no article`);
  }
  return failures;
}

/** domain → article count, descending, for reporting a distribution failure. */
function domainCounts(articles: ArticleRecord[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const { domain } of articles) {
    if (domain) {
      counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/** `domain: count` lines, descending, so a failure shows the whole shape. */
function formatDistribution(articles: ArticleRecord[]): string[] {
  return domainCounts(articles).map(([domain, count]) => `${domain}: ${count}`);
}

/**
 * `syntheses` is the fallback domain for notes no MOC claims. If it holds
 * more than a third of all articles, something upstream is silently dumping
 * notes into it instead of resolving their real domain — see
 * {@link SYNTHESES_FALLBACK_CEILING}.
 */
export function checkFallbackCeiling(articles: ArticleRecord[]): string[] {
  if (articles.length === 0) {
    return [];
  }
  const fallbackCount = articles.filter(
    (a) => a.domain === FALLBACK_DOMAIN
  ).length;
  if (fallbackCount / articles.length <= SYNTHESES_FALLBACK_CEILING) {
    return [];
  }
  const pct = Math.round((fallbackCount / articles.length) * 100);
  const ceilingPct = Math.round(SYNTHESES_FALLBACK_CEILING * 100);
  return [
    `${FALLBACK_DOMAIN} holds ${fallbackCount}/${articles.length} articles (${pct}%), over the ${ceilingPct}% ceiling`,
    ...formatDistribution(articles),
  ];
}

/**
 * Every curated domain other than the `syntheses` fallback must own at least
 * one article. Zero means its MOC vanished or stopped resolving.
 */
export function checkEmptyDomains(articles: ArticleRecord[]): string[] {
  const counts = new Map(domainCounts(articles));
  const empty = WIKI_DOMAINS.filter(
    (domain) => domain !== FALLBACK_DOMAIN && !counts.get(domain)
  );
  if (empty.length === 0) {
    return [];
  }
  return [
    ...empty.map((domain) => `${domain}: 0 articles`),
    ...formatDistribution(articles),
  ];
}

// ---- WARNING checks: editorial signals, never fail the build ----

/**
 * Articles no other article links to are dead ends for readers. MOC ("start
 * here") pages are entry points by design and exempt.
 */
export function findOrphanArticles(
  articles: ArticleRecord[],
  backlinks: Record<string, readonly unknown[]>
): string[] {
  const orphans: string[] = [];
  for (const { slug } of articles) {
    if (slug.startsWith(MOC_PREFIX)) {
      continue;
    }
    if ((backlinks[slug]?.length ?? 0) === 0) {
      orphans.push(slug);
    }
  }
  return orphans;
}

/**
 * Domains without a `moc-<domain>` article have no curated spine — the domain
 * page falls back to a bare date-sorted table. The `syntheses` fallback is
 * exempt: it is the catch-all for notes no MOC claims, so a `moc-syntheses`
 * can never exist and flagging it is a permanent unactionable warning.
 */
export function findDomainsWithoutMoc(articles: ArticleRecord[]): string[] {
  const slugs = new Set(articles.map((a) => a.slug));
  const domains = new Set<string>();
  for (const { domain } of articles) {
    if (domain && domain !== FALLBACK_DOMAIN) {
      domains.add(domain);
    }
  }
  return [...domains]
    .filter((domain) => !slugs.has(`${MOC_PREFIX}${domain}`))
    .sort();
}

/** Hero images in assets/ with no article that imports them — dead weight. */
export function findOrphanHeroImages(
  assetFilenames: Set<string>,
  articleSlugs: Set<string>
): string[] {
  const orphans: string[] = [];
  for (const filename of assetFilenames) {
    // A variant belongs to its base hero, which this loop judges on its own.
    if (isHeroVariant(filename, assetFilenames)) {
      continue;
    }
    const slug = filename.replace(HERO_SUFFIX, "");
    if (!articleSlugs.has(slug)) {
      orphans.push(filename);
    }
  }
  return orphans.sort();
}

/**
 * WebP heroes missing a srcset variant. Not fatal: the blog falls back to the
 * full-size hero alone. `bun run images:webp` backfills them.
 */
export function findMissingHeroVariants(
  articles: ArticleRecord[],
  assetFilenames: Set<string>
): string[] {
  const missing: string[] = [];
  for (const article of articles) {
    if (article.heroImage === null || !assetFilenames.has(article.heroImage)) {
      continue;
    }
    for (const width of HERO_VARIANT_WIDTHS) {
      const variant = heroVariantFilename(article.heroImage, width);
      if (variant !== null && !assetFilenames.has(variant)) {
        missing.push(`${article.slug}: no ${variant}`);
      }
    }
  }
  return missing;
}

/**
 * Source PNGs still sitting in assets/. The importer generates PNG and then
 * transcodes to WebP, so a `.png` surviving means that step was skipped — and
 * an unnoticed one costs ~2MB of deploy payload each, which is how the corpus
 * reached 586MB before the migration.
 */
export function findStrayPngs(assetFilenames: Set<string>): string[] {
  return [...assetFilenames].filter((name) => PNG_SUFFIX.test(name)).sort();
}

// ---- Orchestration (filesystem I/O lives only below this line) ----

interface CheckResult {
  messages: string[];
  name: string;
}

async function readMdxSlugs(dir: string): Promise<string[]> {
  const entries = await readdir(dir);
  return entries
    .filter((name) => MDX_SUFFIX.test(name))
    .map((name) => name.replace(MDX_SUFFIX, ""))
    .sort();
}

async function loadArticles(
  articlesDir = ARTICLES_DIR
): Promise<ArticleRecord[]> {
  const slugs = await readMdxSlugs(articlesDir);
  return runWithConcurrency(slugs, READ_CONCURRENCY, async (slug) => {
    const raw = await Bun.file(resolve(articlesDir, `${slug}.mdx`)).text();
    return parseArticle(raw, slug);
  });
}

async function loadAssetFilenames(
  assetsDir = ASSETS_DIR
): Promise<Set<string>> {
  const entries = await readdir(assetsDir);
  return new Set(entries.filter((name) => HERO_SUFFIX.test(name)));
}

async function loadJson<T>(filename: string, dataDir = DATA_DIR): Promise<T> {
  const raw = await Bun.file(resolve(dataDir, filename)).text();
  return JSON.parse(raw) as T;
}

function printResults(title: string, results: CheckResult[]): void {
  console.log(`\n${title}`);
  for (const { name, messages } of results) {
    console.log(`  ${name.padEnd(24)} ${String(messages.length).padStart(4)}`);
    for (const message of messages) {
      console.log(`      ${message}`);
    }
  }
}

/** One `::warning::` per warning message so CI surfaces them as annotations. */
function emitWarningAnnotations(results: CheckResult[]): void {
  for (const { name, messages } of results) {
    for (const message of messages) {
      console.log(`::warning::[content-check] ${name}: ${message}`);
    }
  }
}

export async function validateContent(
  root = contentPaths().root,
  profile: "full" | "sample" = "full",
  projected = false
): Promise<string[]> {
  const paths = contentPaths(root);
  const [
    articles,
    assetFilenames,
    graph,
    openQuestions,
    wikiSources,
    articlesMeta,
    journal,
  ] = await Promise.all([
    loadArticles(paths.articles),
    loadAssetFilenames(paths.assets),
    loadJson<unknown>("article-graph.json", paths.data).then(parseArticleGraph),
    loadJson<OpenQuestionsManifest>("open-questions.json", paths.data),
    loadJson<WikiSourcesManifest>("wiki-sources.json", paths.data),
    loadJson<unknown>("articles-meta.json", paths.data),
    readJournal(paths),
  ]);
  const articleSlugs = new Set(articles.map((a) => a.slug));

  const failures: CheckResult[] = [
    {
      name: "hero-images",
      messages: checkHeroImages(articles, assetFilenames),
    },
    {
      name: "graph-slug-refs",
      messages: checkGraphSlugRefs(graph, articleSlugs),
    },
    {
      name: "open-question-slug-refs",
      messages: checkOpenQuestionSlugRefs(openQuestions, articleSlugs),
    },
    {
      name: "wiki-source-slug-refs",
      messages: checkWikiSourceSlugRefs(wikiSources, articleSlugs),
    },
    {
      name: "journal-references",
      messages: await checkJournalReferences(
        journal,
        paths,
        new Map(articles.map((article) => [article.slug, article])),
        projected
      ),
    },
    { name: "frontmatter-required", messages: checkFrontmatter(articles) },
    {
      name: "articles-meta",
      messages: checkArticlesMeta(articles, articlesMeta),
    },
    {
      name: "domain-fallback-ceiling",
      messages:
        profile === "full" && !projected ? checkFallbackCeiling(articles) : [],
    },
    {
      name: "empty-domains",
      messages:
        profile === "full" && !projected ? checkEmptyDomains(articles) : [],
    },
  ];
  const warnings: CheckResult[] = [
    {
      name: "orphan-articles",
      messages: findOrphanArticles(articles, graph.backlinks ?? {}),
    },
    {
      name: "domains-without-moc",
      messages: findDomainsWithoutMoc(articles),
    },
    {
      name: "orphan-heroes",
      messages: findOrphanHeroImages(assetFilenames, articleSlugs),
    },
    {
      name: "hero-variants",
      messages: findMissingHeroVariants(articles, assetFilenames),
    },
    { name: "stray-pngs", messages: findStrayPngs(assetFilenames) },
  ];

  const failCount = failures.reduce((n, r) => n + r.messages.length, 0);
  const warnCount = warnings.reduce((n, r) => n + r.messages.length, 0);

  console.log("=== Content integrity check ===");
  console.log(`Articles: ${articles.length}   Assets: ${assetFilenames.size}`);
  printResults("FAILURES", failures);
  printResults("WARNINGS", warnings);

  if (process.env.GITHUB_ACTIONS) {
    emitWarningAnnotations(warnings);
  }

  console.log(
    `\nResult: ${failCount === 0 ? "PASS" : "FAIL"} (${failCount} failure${
      failCount === 1 ? "" : "s"
    }, ${warnCount} warning${warnCount === 1 ? "" : "s"})`
  );

  return failures.flatMap((result) => result.messages);
}

if (import.meta.main) {
  validateContent(
    contentPaths().root,
    process.env.CONTENT_PROFILE === "sample" ? "sample" : "full"
  )
    .then((failures) => {
      if (failures.length > 0) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
