/**
 * The parts of `internal-link.tsx` that server components need.
 *
 * They cannot live in `internal-link.tsx` itself: that module is
 * `"use client"`, and Next hands a server component a client-reference proxy
 * — not the value — for every export of a client module. `PREVIEW_DESCRIPTION_MAX`
 * arrived as a proxy, so `truncate(description, proxy)` computed
 * `slice(0, NaN)` and every shipped preview description was a bare "…";
 * `href.startsWith(ARTICLES_PREFIX)` in `mdx-components.tsx` was false for
 * every href, so in-article links never got a preview at all.
 */

export const ARTICLES_PREFIX = "/articles/";
export const ARTICLE_PREFETCH_DISABLED_BUILD_ID_PREFIX = "_p_n_o_p_";

/** Callers truncate the description to this before it reaches the preview. */
export const PREVIEW_DESCRIPTION_MAX = 140;

const SLUG_TERMINATOR_RE = /[?#/]/u;

export function extractArticleSlug(href: string): string | null {
  if (!href.startsWith(ARTICLES_PREFIX)) {
    return null;
  }
  const remainder = href.slice(ARTICLES_PREFIX.length);
  const [slug] = remainder.split(SLUG_TERMINATOR_RE);
  return slug.length > 0 ? slug : null;
}

/** Segments under `/articles/` that are listing routes, not article slugs. */
const ARTICLE_LISTING_SEGMENTS: ReadonlySet<string> = new Set([
  "domain",
  "tag",
  "tagged",
]);

/** `/articles/<slug>`, then an optional trailing slash, query or hash. */
const ARTICLE_PAGE_RE = /^\/articles\/(?<slug>[^/?#]+)\/?(?:[?#].*)?$/u;

/**
 * The slug of an href that is exactly one article page, or `null` for anything
 * else — including the listing routes under `/articles/` and deeper paths.
 * Narrower than {@link extractArticleSlug}, which takes the first segment of
 * any `/articles/` href.
 */
export function articlePageSlug(href: string): string | null {
  const slug = ARTICLE_PAGE_RE.exec(href)?.groups?.slug;
  return slug === undefined || ARTICLE_LISTING_SEGMENTS.has(slug) ? null : slug;
}

export function isArticlePageHref(href: string): boolean {
  const locale = "/zh-TW";
  const articleHref = href.startsWith(`${locale}/`)
    ? href.slice(locale.length)
    : href;
  return articlePageSlug(articleHref) !== null;
}

/**
 * Whether `href` links to an article page this build does not contain, so the
 * caller renders the link text without a link. Only the production export
 * (`production`) degrades: content preparation drops `local` articles from it,
 * and a link to one would 404. Every other build keeps the link — the public
 * sample profile deliberately links to articles it does not ship.
 */
const MARKDOWN_LINK_RE = /\[(?<text>[^\]\n]+)\]\((?<href>[^)\s]+)\)/gu;

/**
 * Inline-markup text (an open question) with every `[text](href)` that
 * {@link isMissingArticleHref} rejects reduced to its text, so the line keeps
 * reading but no longer links to a page the build does not have.
 */
export function unlinkMissingArticles(
  text: string,
  isKnownSlug: (slug: string) => boolean,
  production: boolean
): string {
  if (!production) {
    return text;
  }
  return text.replace(MARKDOWN_LINK_RE, (link, ...args) => {
    const groups = args.at(-1) as { href: string; text: string };
    return isMissingArticleHref(groups.href, isKnownSlug, production)
      ? groups.text
      : link;
  });
}

export function isMissingArticleHref(
  href: string,
  isKnownSlug: (slug: string) => boolean,
  production: boolean
): boolean {
  if (!production) {
    return false;
  }
  const slug = articlePageSlug(href);
  return slug !== null && !isKnownSlug(slug);
}
