"use client";

import { Button } from "@ui-sdk/react/button";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import { MAX_COMPARE } from "@/lib/compare-ids";

import { CompareEmpty } from "./compare-empty";
import type { ComparePanel } from "./compare-view";
import { CompareView } from "./compare-view";

/** Marker the article reader puts on its prose wrapper (`article-layout.tsx`). */
const ARTICLE_BODY_SELECTOR = "[data-article-body]";

const COMPARE_PATH_RE = /\/compare\/?$/u;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/**
 * Pull the rendered prose node out of a prerendered article page. Returns its
 * `outerHTML` — the wrapper carries the `prose`/drop-cap classes — or `null`
 * when the page has no article body (e.g. a 404 page).
 */
export function extractArticleBody(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.querySelector(ARTICLE_BODY_SELECTOR)?.outerHTML ?? null;
}

export function extractArticleTitle(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const heading = doc.querySelector("article h1") ?? doc.querySelector("h1");
  return heading?.textContent?.trim() || doc.title || null;
}

/**
 * The URL of an article's prerendered page, built off the current `/compare`
 * URL: its prefix is the site's base path (a GitHub Pages project prefix, or
 * empty at the Vercel root), and its trailing slash follows the route
 * convention — `/compare/` on a `trailingSlash` static export, `/compare` on
 * Vercel. Matching the convention matters: the static host 301s a slash-less
 * path, and under the CSP's `upgrade-insecure-requests` an HTTP redirect is
 * upgraded to HTTPS and fails.
 */
export function articleUrlFrom(comparePathname: string, slug: string): string {
  const match = COMPARE_PATH_RE.exec(comparePathname);
  const basePath = match
    ? comparePathname.slice(0, match.index)
    : comparePathname;
  const trailingSlash = match?.[0].endsWith("/") ? "/" : "";
  return `${basePath}/articles/${slug}${trailingSlash}`;
}

/**
 * `"missing"` when the slug has no page (404): without a server-side title map,
 * that is how an unknown `?ids=` value is recognised and dropped. `null` for
 * any other failure, which the panel reports.
 */
export async function fetchArticlePage(
  url: string,
  signal?: AbortSignal
): Promise<{ body: string; title: string } | "missing" | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) {
    return "missing";
  }
  if (!res.ok) {
    return null;
  }
  const html = await res.text();
  const body = extractArticleBody(html);
  const title = extractArticleTitle(html);
  return body && title ? { body, title } : null;
}

/** `undefined` while loading, `null` when the body could not be loaded. */
type BodyState = { body: string; title: string } | null | undefined;
type FetchState = Exclude<BodyState, undefined> | "missing";

const EMPTY_PAGES: ReadonlyMap<string, FetchState> = new Map();

function createCompareStore(slugs: string[]) {
  let pages = EMPTY_PAGES;
  let subscription:
    | {
        controller: AbortController;
        notify: () => void;
        pathname: string;
      }
    | undefined;

  const load = (slug: string) => {
    if (!subscription) {
      return;
    }
    const { controller, notify, pathname } = subscription;
    fetchArticlePage(articleUrlFrom(pathname, slug), controller.signal)
      .catch(() => null)
      .then((page) => {
        if (!controller.signal.aborted) {
          pages = new Map(pages).set(slug, page);
          notify();
        }
      });
  };

  return {
    getSnapshot: () => pages,
    getServerSnapshot: () => EMPTY_PAGES,
    subscribe(notify: () => void) {
      const controller = new AbortController();
      subscription = { controller, notify, pathname: window.location.pathname };
      for (const slug of slugs) {
        if (!pages.has(slug)) {
          load(slug);
        }
      }
      return () => {
        subscription = undefined;
        controller.abort();
      };
    },
    retry(slug: string) {
      if (pages.get(slug) === null && subscription) {
        const pending = new Map(pages);
        pending.delete(slug);
        pages = pending;
        subscription.notify();
        load(slug);
      }
    },
  };
}

function PanelBody({
  page,
  retry,
  slug,
}: {
  page: BodyState;
  retry: (slug: string) => void;
  slug: string;
}) {
  const retryArticle = useCallback(() => retry(slug), [retry, slug]);
  if (page === undefined) {
    return (
      <p className="text-foreground-subtle font-mono text-[11px] tracking-[0.16em] uppercase">
        Loading…
      </p>
    );
  }
  if (page === null) {
    return (
      <>
        <p
          className="font-body text-muted-foreground text-[15px]"
          role="status"
        >
          This article could not be loaded.
        </p>
        <Button
          className="text-brand hover:text-foreground mt-2 font-mono text-[11px] tracking-[0.16em] uppercase"
          data-appearance="editorial"
          onClick={retryArticle}
          type="button"
        >
          Retry article
        </Button>
      </>
    );
  }
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: same-origin HTML from this site's own prerendered article page
    <div dangerouslySetInnerHTML={{ __html: page.body }} />
  );
}

/**
 * Client half of `/compare`: resolves slug-shaped `?ids=` values and
 * loads each article's body from its prerendered page, so the route needs no
 * server-side `searchParams` and works under a static export.
 */
export function CompareLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const accepted = new Set<string>();
  for (const candidate of searchParams.getAll("ids").join(",").split(",")) {
    if (SLUG_RE.test(candidate)) {
      accepted.add(candidate);
    }
    if (accepted.size === MAX_COMPARE) {
      break;
    }
  }
  const slugs = [...accepted];
  return (
    <CompareResults
      key={JSON.stringify([pathname, slugs])}
      pathname={pathname}
      slugs={slugs}
    />
  );
}

function CompareResults({
  pathname,
  slugs,
}: {
  pathname: string;
  slugs: string[];
}) {
  const [store] = useState(() => createCompareStore(slugs));
  const pages = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const articlesHref = pathname.replace(COMPARE_PATH_RE, "/articles");
  const shelfHref = pathname.replace(COMPARE_PATH_RE, "/shelf");
  const panels: ComparePanel[] = [];
  for (const slug of slugs) {
    const page = pages.get(slug);
    if (page !== "missing") {
      panels.push({
        slug,
        title: page?.title ?? slug,
        href: articleUrlFrom(pathname, slug),
        body: <PanelBody page={page} retry={store.retry} slug={slug} />,
      });
    }
  }
  return panels.length > 0 ? (
    <CompareView
      articlesHref={articlesHref}
      panels={panels}
      shelfHref={shelfHref}
    />
  ) : (
    <CompareEmpty articlesHref={articlesHref} shelfHref={shelfHref} />
  );
}
