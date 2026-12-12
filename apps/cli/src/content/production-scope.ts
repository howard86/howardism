/** biome-ignore-all lint/performance/noAwaitInLoops: Removals are serialized so the removed-path list stays in a deterministic order. */
import { readdir, rm } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type {
  ArticleLocale,
  ArticleVisibility,
  WikiDomain,
} from "@howardism/article-contract";
import { articleVisibility } from "@howardism/article-contract";
import {
  HERO_VARIANT_WIDTHS,
  heroVariantFilename,
} from "@howardism/article-contract/hero";
import { parseJournal } from "@howardism/article-contract/manifests";
import { ArticlesMetaManifestSchema } from "@howardism/article-contract/manifests/articles-meta";
import { runWithConcurrency } from "../concurrency";
import { extractHeroImage } from "../content-check";
import { filterJournal, JOURNAL_MANIFEST } from "./journal";
import type { ContentPaths } from "./paths";
import { contentPaths } from "./paths";
import { sha256 } from "./release";

/** A local article with author-confirmed former public URLs. */
export interface RetiredArticle {
  domain: WikiDomain | null;
  locales: ArticleLocale[];
  slug: string;
}

export interface ProductionProjection {
  counts: Record<ArticleVisibility, number>;
  digests: Map<string, string>;
  removed: string[];
  /** Dropped articles that have old public URLs to redirect. */
  retired: RetiredArticle[];
}

type SlugRecord<V> = Record<string, V>;

interface CorpusState {
  bodies: SlugRecord<unknown>;
  resolved: SlugRecord<unknown>;
  sources: SlugRecord<unknown>;
}

/** `[text](/articles/<slug>…)`: an inline markdown link to an article page. */
const ARTICLE_LINK =
  /\[(?<text>[^\]\n]+)\]\(\/articles\/(?<slug>[a-z0-9-]+)\/?(?:[#?][^)\s]*)?\)/gu;

/**
 * Open-question and resolved-question text carries the vault's inline markup,
 * links to other articles included. A link to a removed article would 404, so
 * it keeps its text and loses its target. The blog cannot do this when it
 * renders: `/questions` reads the manifest in the browser, which has no
 * article list.
 */
export function unlinkRemovedArticles(
  text: string,
  removed: ReadonlySet<string>
): string {
  return text.replace(ARTICLE_LINK, (link, ...args) => {
    const groups = args.at(-1) as { slug: string; text: string };
    return removed.has(groups.slug) ? groups.text : link;
  });
}

type QuestionEntry = string | { text: string };

interface ReleaseHistory {
  base: CorpusState | null;
  head: CorpusState;
  notes: SlugRecord<unknown>;
  releases: {
    new: string[];
    resolved: { slug: string; text: string }[];
    revised: string[];
    sourcesGained: SlugRecord<unknown>;
  }[];
}

/**
 * Project the content root at `root` in place to what the production build may
 * show. A `local` article is removed everywhere: its MDX in both locales, its
 * hero and srcset variants (unless a kept article uses the same art), and every
 * manifest reference. An `unlisted` article keeps its page but leaves the
 * listings the browser loads directly: the search index, the open-questions
 * worklist, source citations and journal curation. A release with no `local`
 * or `unlisted` article is left byte-identical.
 */
export async function projectProductionScope(
  root: string
): Promise<ProductionProjection> {
  const paths = contentPaths(root);
  const meta = ArticlesMetaManifestSchema.parse(
    await Bun.file(paths.manifest("articles-meta.json")).json()
  );
  const counts: Record<ArticleVisibility, number> = {
    public: 0,
    unlisted: 0,
    local: 0,
  };
  const local = new Set<string>();
  const hidden = new Set<string>();
  for (const article of meta.articles) {
    const visibility = articleVisibility(article.meta);
    counts[visibility] += 1;
    if (visibility !== "public") {
      hidden.add(article.slug);
    }
    if (visibility === "local") {
      local.add(article.slug);
    }
  }
  // An un-curated vault defaults every page to local: refuse to empty production.
  if (counts.public === 0) {
    throw new Error(
      `Production content would have no public article (${counts.unlisted} unlisted, ${counts.local} local); set visibility: public on the pages to publish`
    );
  }
  const projection: ProductionProjection = {
    counts,
    digests: new Map(),
    removed: [],
    retired: meta.articles
      .filter(
        ({ slug, meta: article }) =>
          local.has(slug) && article.retiredLocales?.length
      )
      .map((article) => ({
        slug: article.slug,
        domain: article.meta.domain ?? null,
        locales: [...new Set(article.meta.retiredLocales)],
      }))
      .sort((a, b) => a.slug.localeCompare(b.slug)),
  };
  if (hidden.size === 0) {
    return projection;
  }
  await removeLocalFiles(paths, local, projection.removed);
  const kept = (slug: string): boolean => !local.has(slug);
  const keptRecord = <V>(record: SlugRecord<V>): SlugRecord<V> =>
    Object.fromEntries(Object.entries(record).filter(([slug]) => kept(slug)));
  const rewrite = async <T>(
    name: string,
    project: (raw: T) => T
  ): Promise<void> => {
    const file = Bun.file(paths.manifest(name));
    if (!(await file.exists())) {
      return;
    }
    const raw: T = await file.json();
    const next = project(raw);
    if (JSON.stringify(next) === JSON.stringify(raw)) {
      return;
    }
    const bytes = new TextEncoder().encode(
      `${JSON.stringify(next, null, 2)}\n`
    );
    await Bun.write(paths.manifest(name), bytes);
    projection.digests.set(`data/${name}`, sha256(bytes));
  };
  const keptArticles = (raw: { articles: { slug: string }[] }) => ({
    ...raw,
    articles: raw.articles.filter((article) => kept(article.slug)),
  });
  await rewrite("articles-meta.json", keptArticles);
  await rewrite("articles-meta.zh-TW.json", keptArticles);
  await rewrite<{
    backlinks: SlugRecord<(string | { slug: string })[]>;
    related: SlugRecord<string[]>;
  }>("article-graph.json", (raw) => ({
    ...raw,
    backlinks: Object.fromEntries(
      Object.entries(keptRecord(raw.backlinks)).map(([slug, edges]) => [
        slug,
        edges.filter((edge) =>
          kept(typeof edge === "string" ? edge : edge.slug)
        ),
      ])
    ),
    related: Object.fromEntries(
      Object.entries(keptRecord(raw.related)).map(([slug, slugs]) => [
        slug,
        slugs.filter(kept),
      ])
    ),
  }));
  await rewrite<{ entries: { slug: string }[] }>(
    "search-index.json",
    (raw) => ({
      ...raw,
      entries: raw.entries.filter((entry) => !hidden.has(entry.slug)),
    })
  );
  await rewrite<unknown>(JOURNAL_MANIFEST, (raw) =>
    filterJournal(parseJournal(raw), (slug) => !hidden.has(slug))
  );
  const unlink = (text: string) => unlinkRemovedArticles(text, local);
  const unlinkEntry = (entry: QuestionEntry): QuestionEntry =>
    typeof entry === "string"
      ? unlink(entry)
      : { ...entry, text: unlink(entry.text) };
  await rewrite<{
    byConcept: {
      questions: QuestionEntry[];
      resolved?: string[];
      slug: string;
    }[];
  }>("open-questions.json", (raw) => ({
    ...raw,
    byConcept: raw.byConcept
      .filter((concept) => !hidden.has(concept.slug))
      .map((concept) => ({
        ...concept,
        questions: concept.questions.map(unlinkEntry),
        ...(concept.resolved ? { resolved: concept.resolved.map(unlink) } : {}),
      })),
  }));
  await rewrite<{ sources: { citedBy: string[] }[] }>(
    "wiki-sources.json",
    (raw) => ({
      ...raw,
      sources: raw.sources
        .map((source) => ({
          ...source,
          citedBy: source.citedBy.filter((slug) => !hidden.has(slug)),
        }))
        .filter((source) => source.citedBy.length > 0),
    })
  );
  await rewrite<{ articles: SlugRecord<unknown> }>(
    "translations.json",
    (raw) => ({ ...raw, articles: keptRecord(raw.articles) })
  );
  const keptCorpus = (state: CorpusState): CorpusState => ({
    ...state,
    bodies: keptRecord(state.bodies),
    resolved: keptRecord(state.resolved),
    sources: keptRecord(state.sources),
  });
  await rewrite<ReleaseHistory>("release-history.json", (raw) => ({
    ...raw,
    base: raw.base && keptCorpus(raw.base),
    head: keptCorpus(raw.head),
    notes: keptRecord(raw.notes),
    releases: raw.releases.map((release) => ({
      ...release,
      new: release.new.filter(kept),
      resolved: release.resolved
        .filter((question) => kept(question.slug))
        .map((question) => ({ ...question, text: unlink(question.text) })),
      revised: release.revised.filter(kept),
      sourcesGained: keptRecord(release.sourcesGained),
    })),
  }));
  return projection;
}

/** Delete local articles in both locales, then any hero art no kept article still uses. */
async function removeLocalFiles(
  paths: ContentPaths,
  local: ReadonlySet<string>,
  removed: string[]
): Promise<void> {
  const locales = [
    [paths.articles, "content/articles"],
    [paths.translated, "content/articles-zh-TW"],
  ] as const;
  const heroes = new Set<string>();
  for (const slug of [...local].sort()) {
    for (const [dir, prefix] of locales) {
      const hero = await removeArticle(resolve(dir, `${slug}.mdx`));
      if (hero !== undefined) {
        removed.push(`${prefix}/${slug}.mdx`);
      }
      if (hero) {
        heroes.add(hero);
      }
    }
  }
  if (heroes.size === 0) {
    return;
  }
  // Reused hero art stays while any remaining article in either locale imports it.
  for (const [dir] of locales) {
    const names = (await readdir(dir)).filter((name) => name.endsWith(".mdx"));
    const used = await runWithConcurrency(names, 16, async (name) =>
      extractHeroImage(await Bun.file(resolve(dir, name)).text())
    );
    for (const hero of used) {
      heroes.delete(hero ?? "");
    }
  }
  for (const hero of [...heroes].sort()) {
    const variants = HERO_VARIANT_WIDTHS.map((width) =>
      heroVariantFilename(hero, width)
    ).filter((variant) => variant !== null);
    for (const asset of [hero, ...variants]) {
      const path = resolve(paths.assets, asset);
      if (await Bun.file(path).exists()) {
        await rm(path);
        removed.push(`content/assets/${asset}`);
      }
    }
  }
}

/** Remove one MDX file; its hero filename, `null` without one, `undefined` if absent. */
async function removeArticle(path: string): Promise<string | null | undefined> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    return;
  }
  const hero = extractHeroImage(await file.text());
  if (hero !== null && basename(hero) !== hero) {
    throw new Error(`Unsafe hero asset reference: ${hero}`);
  }
  await rm(path);
  return hero;
}
