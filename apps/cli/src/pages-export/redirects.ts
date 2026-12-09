// Run after `DEPLOY_TARGET=pages next build`: static export has no redirects,
// so write a meta-refresh stub at each old URL listed in `apps/blog/src/config/redirects`.
// Stubs overwrite any page already at that path: on Vercel, `next.config` redirects take precedence over pages.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { WIKI_DOMAINS } from "@howardism/article-contract";
import type { RedirectRule } from "../../../blog/src/config/redirects";
import { redirects } from "../../../blog/src/config/redirects";
import { BLOG_ROOT, RETIRED_ARTICLES_FILE } from "../content/paths";

const PARAM_PATTERN = /:(?<name>\w+)/u;
const CANONICAL_ORIGIN = "https://www.howard86.com";
const OUT_DIR = join(BLOG_ROOT, "out");

// The five `topic` buckets retired by the domain-MOC migration (741b78ec),
// recovered from `WIKI_TOPICS` in git history.
const LEGACY_TOPICS = [
  "interaction",
  "architecture",
  "harness",
  "alignment",
  "orgs",
];

const PARAM_VALUES: Record<string, readonly string[]> = {
  "/articles/topic/:slug": LEGACY_TOPICS,
  "/articles/moc-:domain": WIKI_DOMAINS,
};

/** Expand parameterised redirect rules into concrete `{ source, destination }` pairs. */
export function expandRedirects(
  rules: readonly RedirectRule[],
  paramValues: Record<string, readonly string[]> = PARAM_VALUES
): { source: string; destination: string }[] {
  return rules.flatMap(({ source, destination }) => {
    const param = source.match(PARAM_PATTERN)?.[1];
    if (!param) {
      return [{ source, destination }];
    }
    const values = paramValues[source];
    if (!values) {
      console.warn(`pages-redirects: no values for "${source}", skipping`);
      return [];
    }
    return values.map((value) => ({
      source: source.replace(`:${param}`, value),
      destination: destination.replace(`:${param}`, value),
    }));
  });
}

const withTrailingSlash = (path: string) =>
  path.endsWith("/") ? path : `${path}/`;

export function renderRedirectStub(destination: string): string {
  const target = withTrailingSlash(destination);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Redirecting…</title>
<meta http-equiv="refresh" content="0; url=${target}">
<link rel="canonical" href="${CANONICAL_ORIGIN}${target}">
<meta name="robots" content="noindex">
</head>
<body><a href="${target}">Continue to ${target}</a></body>
</html>
`;
}

/** Write every stub under `outDir`, replacing existing files; returns counts. */
export async function writeStubs(
  outDir: string,
  rules: readonly RedirectRule[] = redirects
): Promise<{ written: number; replaced: number }> {
  const stubs = expandRedirects(rules).map(({ source, destination }) => ({
    file: join(outDir, source, "index.html"),
    destination,
  }));
  const replaced = stubs.filter(({ file }) => existsSync(file)).length;
  await Promise.all(
    stubs.map(({ file, destination }) =>
      Bun.write(file, renderRedirectStub(destination))
    )
  );
  return { written: stubs.length, replaced };
}

interface RetiredArticles {
  articles: { domain: string | null; slug: string }[];
}

/**
 * A `local` article the production prepare dropped (see
 * `RETIRED_ARTICLES_FILE`) has no page, so its URL, indexed while it was
 * public, would 404. Send it to its domain page instead, the closest surviving
 * listing; the zh-TW URL too, since there is no zh-TW domain page. No list
 * (any build that is not a production prepare) means no rules.
 */
export async function retiredArticleRules(
  blogRoot: string = BLOG_ROOT
): Promise<RedirectRule[]> {
  const file = Bun.file(join(blogRoot, RETIRED_ARTICLES_FILE));
  if (!(await file.exists())) {
    return [];
  }
  const { articles } = (await file.json()) as RetiredArticles;
  return articles.flatMap(({ slug, domain }) => {
    const destination = domain ? `/articles/domain/${domain}` : "/articles";
    return [
      { source: `/articles/${slug}`, destination, permanent: true },
      { source: `/zh-TW/articles/${slug}`, destination, permanent: true },
    ];
  });
}

async function main() {
  if (!existsSync(OUT_DIR)) {
    console.error(`pages-redirects: ${OUT_DIR} not found; build first`);
    process.exit(1);
  }
  const retired = await retiredArticleRules();
  const { written, replaced } = await writeStubs(OUT_DIR, [
    ...redirects,
    ...retired,
  ]);
  console.log(
    `pages-redirects: wrote ${written} stubs (${replaced} replaced pages, ${retired.length / 2} retired articles)`
  );
}

if (import.meta.main) {
  await main();
}
