"use client";

import { createFuse, searchEntries } from "@howardism/article-contract/search";
import { useEffect } from "react";
import type { SearchEntry } from "./search-data";
import { loadSearchIndex } from "./search-data";

/**
 * Minimal ambient shape for the experimental WebMCP imperative API (Chrome
 * 150+, behind `--enable-features=WebMCP`, `[SecureContext]` only). There are
 * no upstream type declarations yet, so this is kept as narrow as the calls
 * below actually need. `navigator.modelContext` is deprecated as of Chrome
 * 150 in favour of `document.modelContext` — only the latter is declared.
 */
interface ModelContextToolDescriptor<TInput> {
  annotations?: { readOnlyHint?: boolean };
  description: string;
  execute: (input: TInput) => Promise<string>;
  inputSchema: Record<string, unknown>;
  name: string;
}

interface ModelContext {
  /**
   * The explainer types this as returning a Promise, but Chrome 150 returns
   * `undefined` synchronously — hence the union and the defensive `register`
   * helper below.
   */
  registerTool: <TInput>(
    descriptor: ModelContextToolDescriptor<TInput>,
    options?: { signal?: AbortSignal }
  ) => Promise<unknown> | undefined;
}

declare global {
  interface Document {
    modelContext?: ModelContext;
  }
}

const SEARCH_ARTICLES_TOOL = "search_articles";
const GET_ARTICLE_TOOL = "get_article";

interface SearchArticlesInput {
  limit?: number;
  query: string;
}

interface SearchArticlesResult {
  description: string;
  domain: string | undefined;
  slug: string;
  tag: string;
  title: string;
  url: string;
}

/**
 * Ranks `entries` against `input.query` and shapes the agent-facing payload.
 * Deliberately omits `keywords` and `tags` — they exist to be matched on, not
 * read, and a ranked list of them per result would crowd the calling agent's
 * context; `get_article` returns them for one slug. Pure and browser-free so it
 * is unit-testable without `document.modelContext`.
 *
 * `input` arrives from a calling agent, so `limit` is whatever it chose to
 * send; `searchEntries` clamps it rather than letting one call rank out the
 * whole corpus.
 */
export function searchArticles(
  entries: SearchEntry[],
  input: SearchArticlesInput,
  origin: string
): string {
  const fuse = createFuse(entries);
  const results = searchEntries(fuse, input.query, input.limit);
  const payload: SearchArticlesResult[] = results.map((entry) => ({
    slug: entry.slug,
    title: entry.title,
    description: entry.description,
    domain: entry.domain,
    tag: entry.tag,
    url: `${origin}/articles/${entry.slug}`,
  }));
  return JSON.stringify(payload);
}

interface GetArticleInput {
  slug: string;
}

/**
 * Slug→entry indexes keyed on the entry array they index. Every caller shares
 * the one array `loadSearchIndex` caches, so repeat `get_article` calls —
 * previously a linear scan per call — get an O(1) lookup for free. Weak so a
 * discarded index does not pin its Map. Mirrors createFuse's cache.
 */
const slugIndexCache = new WeakMap<SearchEntry[], Map<string, SearchEntry>>();

function slugIndex(entries: SearchEntry[]): Map<string, SearchEntry> {
  const cached = slugIndexCache.get(entries);
  if (cached) {
    return cached;
  }
  const index = new Map(entries.map((entry) => [entry.slug, entry]));
  slugIndexCache.set(entries, index);
  return index;
}

/**
 * Returns everything the loaded index knows about one slug — summary, domain,
 * kind, tags and related keywords — with no network fetch. The index carries no
 * article text (see the CLI's index builder), so `url` is how an agent reaches
 * the prose, and the payload says so rather than implying this is the article.
 * Pure and browser-free so it is unit-testable without `document.modelContext`.
 */
export function getArticle(
  entries: SearchEntry[],
  input: GetArticleInput,
  origin: string
): string {
  const entry = slugIndex(entries).get(input.slug);
  if (!entry) {
    return `No article found for slug "${input.slug}".`;
  }
  return JSON.stringify({
    slug: entry.slug,
    title: entry.title,
    description: entry.description,
    domain: entry.domain,
    tag: entry.tag,
    tags: entry.tags ?? [],
    relatedKeywords: entry.keywords.split(" ").filter(Boolean),
    url: `${origin}/articles/${entry.slug}`,
    note: "Metadata only — fetch `url` for the article text.",
  });
}

/**
 * Registers `search_articles` and `get_article` as WebMCP tools so an
 * agentic browser can query the article knowledge base directly, without
 * scraping rendered pages. A complete no-op wherever `document.modelContext`
 * is absent (every browser without the WebMCP flag, and any non-secure
 * context) — renders nothing either way.
 */
export function WebMcpTools() {
  useEffect(() => {
    if (typeof document === "undefined" || !document.modelContext) {
      return;
    }

    const { modelContext } = document;
    const controller = new AbortController();

    /**
     * WebMCP is experimental and its return contract is unstable — Chrome 150
     * returns `undefined` where the explainer promises a Promise, so chaining
     * `.catch` directly throws and takes the whole render down with it. Both
     * shapes are normalised here, and any throw is swallowed: failing to
     * register an optional agent tool must never break the page.
     */
    const register = <TInput,>(
      descriptor: ModelContextToolDescriptor<TInput>
    ) => {
      try {
        Promise.resolve(
          modelContext.registerTool<TInput>(descriptor, {
            signal: controller.signal,
          })
        ).catch(() => {
          // Registration can also lose a race with unmount (the signal aborts
          // before it resolves) — nothing to do but drop the rejection.
        });
      } catch {
        // Synchronous throw from an unstable experimental API.
      }
    };

    register<SearchArticlesInput>({
      name: SEARCH_ARTICLES_TOOL,
      description:
        "Search the howardism.dev article knowledge base by keyword. Returns matching articles' metadata (title, description, domain, tag, url) ranked by relevance — not the full article body.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search keywords." },
          limit: {
            type: "number",
            description: "Maximum number of results (default 12, max 50).",
          },
        },
        required: ["query"],
      },
      annotations: { readOnlyHint: true },
      // `loadSearchIndex()` pulls the index chunk; it is called only here,
      // inside `execute`, never at registration/mount time.
      execute: async (input) => {
        const entries = await loadSearchIndex();
        return searchArticles(entries, input, window.location.origin);
      },
    });

    register<GetArticleInput>({
      name: GET_ARTICLE_TOOL,
      description:
        "Fetch one howardism.dev article's metadata by slug, as returned by search_articles: summary, domain, kind, tags, and the keywords of neighbouring articles. This is not the article text — fetch the returned url for that.",
      inputSchema: {
        type: "object",
        properties: {
          slug: { type: "string", description: "The article slug." },
        },
        required: ["slug"],
      },
      annotations: { readOnlyHint: true },
      execute: async (input) => {
        const entries = await loadSearchIndex();
        return getArticle(entries, input, window.location.origin);
      },
    });

    return () => {
      controller.abort();
    };
  }, []);

  return null;
}
