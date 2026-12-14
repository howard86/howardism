import type { ArticleLocale } from "@howardism/article-contract";
import type { SearchIndexEntry } from "@howardism/article-contract/manifests/search-index";
import { createFuse, resolveLimit } from "@howardism/article-contract/search";

export type SearchTranslation = Pick<SearchIndexEntry, "description" | "title">;

export interface SearchEntry
  extends Pick<
    SearchIndexEntry,
    "description" | "domain" | "keywords" | "slug" | "tag" | "tags" | "title"
  > {
  translation?: SearchTranslation;
}

export interface SearchFeedEntry extends Omit<SearchEntry, "translation"> {
  translation?: Partial<SearchTranslation>;
}

let indexPromise: Promise<SearchEntry[]> | null = null;

/**
 * Fetch searchable text on first open or WebMCP execution. Successful requests
 * are shared across the palette and tools.
 */
export function loadSearchIndex(): Promise<SearchEntry[]> {
  if (!indexPromise) {
    indexPromise = fetch("/api/search/articles.json")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            `Couldn't load search articles (HTTP ${response.status})`
          );
        }
        const entries: SearchFeedEntry[] = await response.json();
        return entries.map(({ translation, ...entry }) =>
          translation
            ? {
                ...entry,
                translation: {
                  title: translation.title ?? entry.title,
                  description: translation.description ?? entry.description,
                },
              }
            : entry
        );
      })
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

export function createArticleRanker(entries: SearchEntry[]) {
  const english = createFuse(entries);
  const translatedEntries = entries.flatMap((entry) => {
    const { slug, translation } = entry;
    if (!translation) {
      return [];
    }
    const text = { slug, keywords: "", tag: "", ...translation };
    return [{ entry, text }];
  });
  const chinese = createFuse(translatedEntries.map(({ text }) => text));

  return (query: string, limit: number): SearchEntry[] => {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }
    const size = resolveLimit(limit);
    const results = [
      ...english.search(trimmed, { limit: size }),
      ...chinese.search(trimmed, { limit: size }).map((result) => ({
        ...result,
        item: translatedEntries[result.refIndex].entry,
      })),
    ];
    const ranked = results.sort(
      (left, right) => (left.score ?? 1) - (right.score ?? 1)
    );
    return Array.from(new Set(ranked.map(({ item }) => item))).slice(0, size);
  };
}

type LocalizedText = Record<ArticleLocale, string>;

export interface SearchPath {
  id: string;
  notes: LocalizedText[];
  title: LocalizedText;
}

let pathsPromise: Promise<SearchPath[]> | null = null;

export function loadSearchPaths(): Promise<SearchPath[]> {
  if (!pathsPromise) {
    pathsPromise = fetch("/api/search/paths.json")
      .then((response) => {
        if (!response.ok) {
          throw new Error(
            `Couldn't load search paths (HTTP ${response.status})`
          );
        }
        return response.json() as Promise<SearchPath[]>;
      })
      .catch((error) => {
        pathsPromise = null;
        throw error;
      });
  }
  return pathsPromise;
}

export function findSearchPaths(paths: SearchPath[], lowerQuery: string) {
  if (!lowerQuery) {
    return [];
  }
  return paths.filter(({ id, title, notes }) =>
    [
      id,
      ...Object.values(title),
      ...notes.flatMap((note) => Object.values(note)),
    ].some((text) => text.toLowerCase().includes(lowerQuery))
  );
}

export function searchPathHref(id: string): string {
  return `/paths#${encodeURIComponent(id)}`;
}

export interface Snippet {
  after: string;
  before: string;
  match: string;
}

const SNIPPET_RADIUS = 90;
const TOKEN_SPLIT_RE = /\s+/u;
const MIN_TOKEN_LENGTH = 2;

/**
 * Carve a short window of `text` around the first occurrence of `query` (or one
 * of its tokens), splitting it into the text before / the matched span / the
 * text after so the caller can emphasise the match. Returns `null` when the
 * query doesn't appear in `text` — e.g. the row matched on its title, or on a
 * keyword that the summary never spells out.
 */
export function buildSnippet(
  text: string,
  query: string,
  radius = SNIPPET_RADIUS
): Snippet | null {
  const trimmed = query.trim();
  if (trimmed.length === 0 || text.length === 0) {
    return null;
  }

  const lowerText = text.toLowerCase();
  let index = lowerText.indexOf(trimmed.toLowerCase());
  let matchLength = trimmed.length;

  if (index === -1) {
    // Longest token first, not query order: "the attention mechanism" would
    // otherwise highlight the leading "The" — the least selective word in the
    // query, and usually the first character of the article.
    const [token] = trimmed
      .toLowerCase()
      .split(TOKEN_SPLIT_RE)
      .filter(
        (part) => part.length >= MIN_TOKEN_LENGTH && lowerText.includes(part)
      )
      .sort((a, b) => b.length - a.length);
    if (!token) {
      return null;
    }
    index = lowerText.indexOf(token);
    matchLength = token.length;
  }

  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + matchLength + radius);

  return {
    before: (start > 0 ? "…" : "") + text.slice(start, index),
    match: text.slice(index, index + matchLength),
    after:
      text.slice(index + matchLength, end) + (end < text.length ? "…" : ""),
  };
}

/**
 * Boolean form of `buildSnippet`'s match test, without allocating a Snippet.
 * `lowerQuery` is the already-trimmed, already-lowercased query — callers
 * testing many texts against one query (e.g. a row's tags) compute it once
 * per render instead of re-lowercasing per call.
 */
export function matchesQuery(text: string, lowerQuery: string): boolean {
  if (lowerQuery.length === 0 || text.length === 0) {
    return false;
  }

  const lowerText = text.toLowerCase();
  if (lowerText.includes(lowerQuery)) {
    return true;
  }

  return lowerQuery
    .split(TOKEN_SPLIT_RE)
    .some(
      (part) => part.length >= MIN_TOKEN_LENGTH && lowerText.includes(part)
    );
}
