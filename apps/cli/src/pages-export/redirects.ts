// Run after `DEPLOY_TARGET=pages next build`: static export has no redirects,
// so write a meta-refresh stub at each old URL listed in `apps/blog/src/config/redirects`.
// Stubs overwrite any page already at that path: on Vercel, `next.config` redirects take precedence over pages.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { WIKI_DOMAINS } from "@howardism/article-contract";
import { RetiredLocalesSchema } from "@howardism/article-contract/schema";
import { z } from "zod";
import type { RedirectRule } from "../../../blog/src/config/redirects";
import { redirects } from "../../../blog/src/config/redirects";
import articleIndex from "../../../blog/src/data/articles-meta.json";
import { BLOG_ROOT, RETIRED_ARTICLES_FILE } from "../content/paths";
import { sha256 } from "../content/release";

const PARAM_PATTERN = /:(?<name>\w+)/u;
const ARTICLE_SLUG = /^[a-z0-9][a-z0-9-]*$/u;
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

function journalSlugs(tag: string): string[] {
  return articleIndex.articles
    .filter(({ meta, slug }) => meta.tag === tag && ARTICLE_SLUG.test(slug))
    .map(({ slug }) => slug);
}

const PARAM_VALUES: Record<string, readonly string[]> = {
  "/essays/:slug": journalSlugs("Essay"),
  "/concepts/:slug": journalSlugs("Concept"),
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
  const bySource = new Map(
    expandRedirects(rules).map(({ source, destination }) => [
      source,
      destination,
    ])
  );
  const stubs = [...bySource].map(([source, destination]) => ({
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

const RetiredArticlesSchema = z.object({
  schemaVersion: z.literal(1),
  articles: z.array(
    z.object({
      domain: z.enum(WIKI_DOMAINS).nullable(),
      locales: RetiredLocalesSchema,
      slug: z.string().regex(ARTICLE_SLUG),
    })
  ),
});

/**
 * Redirect only locale URLs the author marked as previously published.
 */
export async function retiredArticleRules(
  blogRoot: string = BLOG_ROOT
): Promise<RedirectRule[]> {
  const file = Bun.file(join(blogRoot, RETIRED_ARTICLES_FILE));
  const stateFile = Bun.file(join(blogRoot, ".content-state.json"));
  const state = (await stateFile.exists()) ? await stateFile.json() : undefined;
  if (!(await file.exists())) {
    if (state?.scope === "production") {
      throw new Error(
        "Missing retired article list. Prepare production content again."
      );
    }
    return [];
  }
  const text = await file.text();
  if (state?.scope !== "production" || state.retiredSha256 !== sha256(text)) {
    throw new Error("Retired article list does not match prepared content.");
  }
  const { articles } = RetiredArticlesSchema.parse(JSON.parse(text));
  return articles.flatMap(({ slug, domain, locales }) => {
    const destination = domain ? `/articles/domain/${domain}` : "/articles";
    return locales.map((locale) => ({
      source: `${locale === "en" ? "" : "/zh-TW"}/articles/${slug}`,
      destination,
      permanent: true,
    }));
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
    `pages-redirects: wrote ${written} stubs (${replaced} replaced pages, ${retired.length} retired URLs)`
  );
}

if (import.meta.main) {
  await main();
}
