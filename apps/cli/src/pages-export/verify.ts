// Run after `DEPLOY_TARGET=pages next build` + `pages:redirects`:
// asserts the static export is sound before it is published.
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { redirects } from "../../../blog/src/config/redirects";
import { runWithConcurrency } from "../concurrency.ts";
import { BLOG_ROOT } from "../content/paths";
import { expandRedirects, retiredArticleRules } from "./redirects";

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

const isNotFoundRender = (html: string): boolean =>
  !(CSP_META.test(html) || VERIFY_REFRESH.test(html)) &&
  ROBOTS_NOINDEX_ONLY.test(html);

const QUERY_OR_HASH = /[?#]/u;
const ANCHOR_HREF = /<a\b[^>]*?\shref="(?<href>\/[^"]*)"/giu;

/** Every site-internal `<a href>` in a page, as written (`/x/`, `/x#y`, …). */
export function internalLinks(html: string): string[] {
  const hrefs = new Set<string>();
  for (const match of html.matchAll(ANCHOR_HREF)) {
    const href = match.groups?.href ?? "";
    if (!(href.startsWith("//") || href.startsWith("/_next/"))) {
      hrefs.add(href);
    }
  }
  return [...hrefs];
}

/** The export file an internal href is served from, as candidates in order. */
function targetFiles(href: string): string[] {
  const raw = href.split(QUERY_OR_HASH)[0] ?? "";
  let path = raw;
  try {
    path = decodeURIComponent(raw);
  } catch {
    // A malformed escape is checked as written.
  }
  const bare = path.replace(EDGE_SLASHES, "");
  if (bare === "") {
    return ["index.html"];
  }
  if (path.endsWith("/")) {
    return [`${bare}/index.html`];
  }
  return EXTENSION.test(bare) ? [bare] : [`${bare}/index.html`, `${bare}.html`];
}

/**
 * Links whose target the export does not contain: on GitHub Pages each is a
 * 404. A page that drops an article (a `local` one leaving production) must
 * not leave links to it behind, and nothing else catches one.
 */
export function brokenLinks(
  present: ReadonlySet<string>,
  linksByPage: ReadonlyMap<string, readonly string[]>,
  contents: ReadonlyMap<string, string>
): string[] {
  const broken: string[] = [];
  for (const [page, hrefs] of linksByPage) {
    for (const href of hrefs) {
      const target = targetFiles(href).find((file) => present.has(file));
      if (
        target === undefined ||
        isNotFoundRender(contents.get(target) ?? "")
      ) {
        broken.push(`${page} -> ${href}`);
      }
    }
  }
  return broken.sort();
}

const capped = (paths: readonly string[]) =>
  paths.length > SAMPLE_CAP
    ? `${paths.slice(0, SAMPLE_CAP).join(", ")} (+${paths.length - SAMPLE_CAP} more)`
    : paths.join(", ");

function pageCheckFlags(
  path: string,
  text: string,
  includeArticleBody: boolean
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
    ARTICLE_PAGE.test(path) &&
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
      if (isNotFoundRender(html)) {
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

async function main() {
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
  const linksByPage = new Map<string, string[]>();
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
    linksByPage.set(path, internalLinks(text));
    const summary = pageCheckFlags(path, text, !hasArticleBody);
    if (summary.articleBody) {
      hasArticleBody = true;
    }
    contents.set(path, summary.flags);
  });

  const warnings: string[] = [];
  const retired = await retiredArticleRules();
  const failures = checkExport(
    paths,
    contents,
    expandRedirects([...redirects, ...retired]).map(({ source }) => source),
    warnings
  );
  const broken = brokenLinks(new Set(paths), linksByPage, contents);
  if (broken.length) {
    failures.push(
      `${broken.length} internal link(s) point at no page: ${capped(broken)}`
    );
  }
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
