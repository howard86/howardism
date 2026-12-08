// Run after `DEPLOY_TARGET=pages next build` + `pages:redirects`:
// asserts the static export is sound before it is published.
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { redirects } from "../../../blog/src/config/redirects";
import { runWithConcurrency } from "../concurrency.ts";
import { BLOG_ROOT } from "../content/paths";
import { expandRedirects } from "./redirects";

const REQUIRED_FILES = [
  "index.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  "rss/feed.xml",
  "rss/feed.json",
  "llms.txt",
  "compare/index.html",
  "articles/index.html",
  "zh-TW/articles/index.html",
];
const ARTICLE_PAGE = /^articles\/[^/]+\/index\.html$/u;
// The Vercel fallback exports without trailing slashes: `x.html`, not `x/index.html`.
const VERCEL_REQUIRED_FILES = [
  "index.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  "rss/feed.xml",
  "rss/feed.json",
  "llms.txt",
  "compare.html",
  "articles.html",
  "zh-TW/articles.html",
];
const VERCEL_ARTICLE_PAGE = /^articles\/[^/]+\.html$/u;
// Slashed twins of the required pages: any of these means trailingSlash leaked. (articles/tag/index.html is a real route, the "index" tag, so a blanket */index.html check would misfire.)
const VERCEL_SLASHED_TWINS = [
  "compare/index.html",
  "articles/index.html",
  "zh-TW/articles/index.html",
];
const SAMPLE_CAP = 20;
const IO_CONCURRENCY = 8;
// Expected not-found renders; any other path that renders one is warned about.
const EXPECTED_NOT_FOUND = new Set([
  "404.html",
  "404/index.html",
  "_not-found/index.html",
]);
// The Pages export is the canonical, indexed deployment, so its pages must NOT carry a robots noindex meta (a stray one silently de-indexes the site). The exceptions are pages that opt out on purpose via their own metadata (/compare, /shelf, archived articles), so the indexability check covers the pages that must be indexed, listed in MUST_BE_INDEXABLE. src/app/not-found.tsx renders outside (blog)/layout.tsx, so it has no CSP meta and robots is exactly `noindex`; the blog layout always emits a CSP meta. A route that calls notFound() at build (e.g. a zh-TW slug with no translation, or a URL-encoded tag) exports that render at its own path, so detect it by shape rather than by path.
const MUST_BE_INDEXABLE = [
  "index.html",
  "articles/index.html",
  "zh-TW/articles/index.html",
];
const ROBOTS_NOINDEX_ONLY = /<meta[^>]+name="robots"[^>]*content="noindex"/iu;
const NOINDEX_META = /<meta[^>]+name="robots"[^>]*noindex/iu;
const CSP_META = /http-equiv="Content-Security-Policy"/iu;
const SITEMAP_LINE = /^\s*Sitemap:/imu;
const EXTENSION = /\.[a-z0-9]+$/iu;
const EDGE_SLASHES = /^\/|\/$/gu;
const VERIFY_REFRESH = /http-equiv="refresh"/iu;
const VERIFY_SITEMAP = /^\s*Sitemap:/imu;
const VERIFY_CSP_META = /http-equiv="Content-Security-Policy"/iu;
const VERIFY_ARTICLE_BODY = "data-article-body";

const capped = (paths: readonly string[]) =>
  paths.length > SAMPLE_CAP
    ? `${paths.slice(0, SAMPLE_CAP).join(", ")} (+${paths.length - SAMPLE_CAP} more)`
    : paths.join(", ");

function pageCheckFlags(
  path: string,
  text: string,
  includeArticleBody: boolean,
  articlePage: RegExp = ARTICLE_PAGE
): { articleBody: boolean; flags: string } {
  const refresh = VERIFY_REFRESH.test(text);
  const hasNoindex = NOINDEX_META.test(text);
  const bareNoindex = hasNoindex && ROBOTS_NOINDEX_ONLY.test(text);
  let robots = "";
  if (bareNoindex) {
    robots = '<meta name="robots" content="noindex">';
  } else if (hasNoindex) {
    robots = '<meta name="robots" content="noindex, nofollow">';
  }
  const csp = VERIFY_CSP_META.test(text)
    ? 'http-equiv="Content-Security-Policy"'
    : "";
  const articleBody =
    includeArticleBody &&
    articlePage.test(path) &&
    text.includes(VERIFY_ARTICLE_BODY);
  return {
    articleBody,
    flags: `${refresh ? 'http-equiv="refresh"' : ""}${robots}${csp}${articleBody ? VERIFY_ARTICLE_BODY : ""}`,
  };
}

/**
 * Pure checks over the export. `paths` lists every file (relative, posix);
 * `contents` holds the text of `*.html` files and `robots.txt`.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: flat list of independent assertions
export function checkExport(
  paths: readonly string[],
  contents: ReadonlyMap<string, string>,
  redirectSources: readonly string[],
  warnings: string[] = []
): string[] {
  const failures: string[] = [];
  const present = new Set(paths);

  for (const file of REQUIRED_FILES) {
    if (!present.has(file)) {
      failures.push(`missing required file: ${file}`);
    }
  }

  const robots = contents.get("robots.txt");
  if (robots !== undefined) {
    if (!robots.includes("Allow: /")) {
      failures.push("robots.txt lacks `Allow: /`");
    }
    if (!SITEMAP_LINE.test(robots)) {
      failures.push("robots.txt lacks a `Sitemap:` line");
    }
  }

  const noindexed: string[] = [];
  const noCsp: string[] = [];
  const notFound: string[] = [];
  for (const path of paths) {
    if (!(path.endsWith("index.html") || path === "404.html")) {
      continue;
    }
    const html = contents.get(path);
    if (html === undefined || html.includes('http-equiv="refresh"')) {
      continue;
    }
    if (NOINDEX_META.test(html) && MUST_BE_INDEXABLE.includes(path)) {
      noindexed.push(path);
    }
    if (!CSP_META.test(html)) {
      if (ROBOTS_NOINDEX_ONLY.test(html)) {
        if (!EXPECTED_NOT_FOUND.has(path)) {
          notFound.push(path);
        }
      } else {
        noCsp.push(path);
      }
    }
  }
  if (notFound.length) {
    warnings.push(
      `${notFound.length} not-found render(s) at real paths: ${capped(notFound)}`
    );
  }
  if (noindexed.length) {
    failures.push(
      `${noindexed.length} page(s) carry a robots noindex meta: ${capped(noindexed)}`
    );
  }
  if (noCsp.length) {
    failures.push(
      `${noCsp.length} page(s) lack a Content-Security-Policy meta: ${capped(noCsp)}`
    );
  }

  const missingStubs = redirectSources
    .map((source) => `${source.replace(EDGE_SLASHES, "")}/index.html`)
    .filter((file) => !present.has(file));
  if (missingStubs.length) {
    failures.push(
      `${missingStubs.length} redirect stub(s) missing: ${capped(missingStubs)}`
    );
  }

  const hasArticleBody = paths.some(
    (path) =>
      ARTICLE_PAGE.test(path) &&
      contents.get(path)?.includes("data-article-body")
  );
  if (!hasArticleBody) {
    failures.push("no articles/<slug>/index.html contains data-article-body");
  }

  const mdx = paths.filter((path) => path.endsWith(".mdx"));
  if (mdx.length) {
    failures.push(`${mdx.length} .mdx file(s) published: ${capped(mdx)}`);
  }

  return failures;
}

/**
 * Checks for the Vercel fallback export (`DEPLOY_TARGET=vercel`): no trailing
 * slashes, no redirect stubs (vercel.json redirects), every page noindex, CSP via header.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: flat list of independent assertions
export function checkVercelExport(
  paths: readonly string[],
  contents: ReadonlyMap<string, string>,
  warnings: string[] = []
): string[] {
  const failures: string[] = [];
  const present = new Set(paths);

  for (const file of VERCEL_REQUIRED_FILES) {
    if (!present.has(file)) {
      failures.push(`missing required file: ${file}`);
    }
  }

  const slashed = VERCEL_SLASHED_TWINS.filter((file) => present.has(file));
  if (slashed.length) {
    failures.push(
      `${slashed.length} trailing-slash page(s) (x/index.html) in a no-trailing-slash export: ${capped(slashed)}`
    );
  }

  const robots = contents.get("robots.txt");
  if (robots !== undefined && !robots.includes("Allow: /")) {
    failures.push("robots.txt lacks `Allow: /`");
  }

  const indexable: string[] = [];
  const notFound: string[] = [];
  for (const path of paths) {
    if (!path.endsWith(".html")) {
      continue;
    }
    const html = contents.get(path);
    if (html === undefined) {
      continue;
    }
    // Vercel sends the CSP as a header (vercel.json), so there is no CSP meta to assert. A not-found render has robots exactly `noindex`; real pages have `noindex, nofollow`.
    if (ROBOTS_NOINDEX_ONLY.test(html)) {
      if (!EXPECTED_NOT_FOUND.has(path) && path !== "_not-found.html") {
        notFound.push(path);
      }
      continue;
    }
    if (!NOINDEX_META.test(html)) {
      indexable.push(path);
    }
  }
  if (notFound.length) {
    warnings.push(
      `${notFound.length} not-found render(s) at real paths: ${capped(notFound)}`
    );
  }
  if (indexable.length) {
    failures.push(
      `${indexable.length} page(s) lack a robots noindex meta: ${capped(indexable)}`
    );
  }
  const hasArticleBody = paths.some(
    (path) =>
      VERCEL_ARTICLE_PAGE.test(path) &&
      contents.get(path)?.includes("data-article-body")
  );
  if (!hasArticleBody) {
    failures.push("no articles/<slug>.html contains data-article-body");
  }

  const mdx = paths.filter((path) => path.endsWith(".mdx"));
  if (mdx.length) {
    failures.push(`${mdx.length} .mdx file(s) published: ${capped(mdx)}`);
  }

  return failures;
}

async function main() {
  const vercel = process.env.DEPLOY_TARGET === "vercel";
  const outDir = process.argv[2] ?? join(BLOG_ROOT, "out");
  let entries: string[];
  try {
    entries = await readdir(outDir, { recursive: true });
  } catch {
    console.error(`verify-export: ${outDir} not found; build first`);
    process.exit(1);
  }
  const paths = entries
    .map((entry) => relative(outDir, join(outDir, entry)).replaceAll("\\", "/"))
    .filter((path) => EXTENSION.test(path));
  const contentPaths = paths.filter(
    (path) => path.endsWith(".html") || path === "robots.txt"
  );
  const contents = new Map<string, string>();
  let hasArticleBody = false;
  await runWithConcurrency(contentPaths, IO_CONCURRENCY, async (path) => {
    const text = await Bun.file(join(outDir, path)).text();
    if (path === "robots.txt") {
      contents.set(
        path,
        `${text.includes("Allow: /") ? "Allow: /" : ""}${VERIFY_SITEMAP.test(text) ? "\nSitemap:" : ""}`
      );
      return;
    }
    const summary = pageCheckFlags(
      path,
      text,
      !hasArticleBody,
      vercel ? VERCEL_ARTICLE_PAGE : ARTICLE_PAGE
    );
    if (summary.articleBody) {
      hasArticleBody = true;
    }
    contents.set(path, summary.flags);
  });

  const warnings: string[] = [];
  const failures = vercel
    ? checkVercelExport(paths, contents, warnings)
    : checkExport(
        paths,
        contents,
        expandRedirects(redirects).map(({ source }) => source),
        warnings
      );
  for (const warning of warnings) {
    console.warn(`verify-export: warning: ${warning}`);
  }
  if (failures.length) {
    console.error(`verify-export: ${failures.length} failure(s)`);
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exit(1);
  }
  const pages = paths.filter((path) => path.endsWith(".html")).length;
  console.log(`verify-export: OK (${paths.length} files, ${pages} html pages)`);
}

if (import.meta.main) {
  await main();
}
