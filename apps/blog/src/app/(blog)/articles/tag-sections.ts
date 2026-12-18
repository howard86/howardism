import "server-only";
import type { ArticleEntity, ArticleTag } from "./service";
import { getArticlesByTag } from "./service";

export interface TagSection {
  /** Short marketing-y sentence shown under the section heading / page intro. */
  intro: string;
  /** Meta-description used for `/articles/tag/[tag]` SEO. */
  metaDescription: string;
  metaTitle: string;
  /** URL slug used for `/articles/tag/[slug]`. */
  slug: TagSectionSlug;
  /** Set of `ArticleTag`s that compose this display section. */
  tags: readonly ArticleTag[];
  /** Display heading. */
  title: string;
}

/**
 * URL slugs surfaced by `generateStaticParams` and the index page. Keep this
 * list in lockstep with `TAG_SECTIONS` and `RECOGNISED_TAG_SLUGS`.
 */
export type TagSectionSlug = "concept" | "entity" | "essay" | "index";

/**
 * Canonical display sections for the dense `/articles` ledger and the
 * `/articles/tag/[tag]` dynamic route. The order here drives section order
 * on the index page.
 */
export const TAG_SECTIONS: readonly TagSection[] = [
  {
    slug: "concept",
    tags: ["Concept"],
    title: "Concept",
    metaTitle: "Concept notes",
    intro: "Patterns, frameworks, and abstractions worth a name.",
    metaDescription:
      "Notes on patterns, frameworks, and ideas from AI research and engineering practice.",
  },
  {
    slug: "entity",
    tags: ["Entity"],
    title: "Entity",
    metaTitle: "Entity profiles",
    intro: "Short profiles of people, products, and organisations.",
    metaDescription:
      "Profiles of the people, labs, products, and projects referenced in the Howardism wiki.",
  },
  {
    slug: "essay",
    tags: ["Essay"],
    title: "Essay",
    metaTitle: "Essays",
    intro: "Longer-form arguments and reflections.",
    metaDescription:
      "Long-form arguments and reflections that connect ideas across the Howardism wiki.",
  },
  {
    slug: "index",
    tags: ["Index"],
    title: "Index",
    metaTitle: "Wiki indexes",
    intro: "Catalogs and meta-articles about the wiki itself.",
    metaDescription:
      "Catalogs and guides to the topics, collections, and structure of the Howardism wiki.",
  },
];

const SECTIONS_BY_SLUG: ReadonlyMap<string, TagSection> = new Map(
  TAG_SECTIONS.map((section) => [section.slug, section])
);

/**
 * Resolve a (possibly user-supplied) URL segment to a canonical section.
 * Returns `null` if the slug isn't a recognised tag — callers should
 * surface a `notFound()`.
 */
export function resolveTagSection(rawSlug: string): TagSection | null {
  return SECTIONS_BY_SLUG.get(rawSlug.toLowerCase()) ?? null;
}

/**
 * Materialise the articles for a section, merging multiple `ArticleTag`s
 * into a single date-desc list. Inherits visibility filtering from
 * `getArticlesByTag`.
 */
export async function getSectionArticles(
  section: TagSection
): Promise<ArticleEntity[]> {
  const groups = await Promise.all(
    section.tags.map((t) => getArticlesByTag(t))
  );
  return groups.flat().sort((a, b) => b.dateMs - a.dateMs);
}
