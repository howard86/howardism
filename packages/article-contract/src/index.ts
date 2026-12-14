export const WIKI_TAGS = ["Concept", "Entity", "Essay", "Index"] as const;

export type WikiTag = (typeof WIKI_TAGS)[number];

/**
 * Entity-type taxonomy for Entity-tagged articles, sourced from the vault's
 * `moc-entities.md` `### <Heading>` sections (People/Organizations/Software/
 * Models/Documents). Only Entity-tagged articles carry one.
 */
export const ENTITY_TYPES = [
  "person",
  "organization",
  "software",
  "model",
  "document",
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

/**
 * The wiki's curated knowledge domains — the blog's primary browse axis.
 *
 * The first fourteen mirror the vault's `moc-*` Map-of-Content pages (slug =
 * `moc-<domain>` minus the prefix) and are sourced from `index.md`'s
 * `### <Domain> ([[moc-…|MOC]])` headings. `syntheses` is the catch-all for
 * `derived/` essays, which the vault does not file under a single domain.
 */
export const WIKI_DOMAINS = [
  "agent-systems",
  "agent-security",
  "ai-coding-practice",
  "evals-and-benchmarks",
  "model-capability-and-training",
  "alignment-and-safety",
  "interpretability",
  "interaction-multimodal",
  "formal-math",
  "startup-founder",
  "product-org",
  "ai-economics-and-labor",
  "superintelligence-trajectory",
  "entities",
  "syntheses",
] as const;

export type WikiDomain = (typeof WIKI_DOMAINS)[number];

export const DOMAIN_PAGE_BY_MOC = new Map(
  WIKI_DOMAINS.filter((domain) => domain !== "syntheses").map((domain) => [
    `moc-${domain}`,
    `/articles/domain/${domain}`,
  ])
);

export const MOC_BY_DOMAIN_PAGE = new Map(
  [...DOMAIN_PAGE_BY_MOC].map(([slug, path]) => [path, slug])
);

/**
 * Where an article may appear, set per page by the vault's `visibility:`
 * frontmatter and always written by the importer. A vault page without one is
 * `local`, so a new page stays off production until the author decides.
 *
 * - `public`: listed, searchable and indexed in the production build.
 * - `unlisted`: built in production but hidden from lists, search and the
 *   sitemap, and noindex. The one-release step between `public` and `local`,
 *   so an indexed URL is retired before it disappears.
 * - `local`: dropped from the production build; full local builds keep it.
 *
 * A release imported before the field existed carries none on any article:
 * read a missing value as `public` (see {@link articleVisibility}).
 */
export const ARTICLE_VISIBILITIES = ["public", "unlisted", "local"] as const;

export type ArticleVisibility = (typeof ARTICLE_VISIBILITIES)[number];

export const ARTICLE_LOCALES = ["en", "zh-TW"] as const;
export type ArticleLocale = (typeof ARTICLE_LOCALES)[number];

/** An article's visibility, with a pre-visibility release read as `public`. */
export const articleVisibility = (meta: {
  visibility?: ArticleVisibility;
}): ArticleVisibility => meta.visibility ?? "public";

export interface SourceRef {
  title: string;
  url?: string;
}

/**
 * Write-side article contract: exactly the fields the wiki importer emits into
 * MDX frontmatter and the blog validates on read. Blog-only read-time fields
 * (archived, dropCap, imageAlt) are NOT here — see ./schema and the blog.
 */
export interface ArticleContract {
  date: string;
  description: string;
  /**
   * Curated knowledge domain the note belongs to, resolved by the importer
   * from `index.md`'s MOC groupings (derived notes fall back to `syntheses`).
   * Drives the home page's domain plate stack and `/articles/domain/[domain]`.
   */
  domain?: WikiDomain;
  /**
   * Entity subtype, resolved by the importer from `moc-entities.md`'s section
   * headings (People/Organizations/Software/Models/Documents). Only set on
   * Entity-tagged articles.
   */
  entityType?: EntityType;
  readingTime: number;
  /** Previously published locale URLs to redirect while this article is local. */
  retiredLocales?: ArticleLocale[];
  /**
   * Audit trail of external source documents the article was synthesised from.
   * Set by the wiki importer from `raw/<slug>.md` frontmatter; the rendered
   * `## Sources` block in the MDX body is derived from this list.
   */
  sources?: SourceRef[];
  /** The article "kind" (Concept/Entity/Essay/Index). */
  tag: WikiTag;
  /**
   * The wiki note's free-form subject labels (lowercase kebab), passed through
   * verbatim by the importer. Distinct from singular `tag` (the kind) and from
   * `domain` (the single curated bucket); these drive the tag chips and
   * `/articles/tagged/[tag]` routes. Omitted when the note has no tags.
   */
  tags?: string[];
  title: string;
  /** Production visibility; see {@link ARTICLE_VISIBILITIES}. */
  visibility?: ArticleVisibility;
}
