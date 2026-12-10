import type { ArticleVisibility } from "@howardism/article-contract";
import { ARTICLE_VISIBILITIES } from "@howardism/article-contract";
import { RetiredLocalesSchema } from "@howardism/article-contract/schema";

/**
 * What a vault page with no `visibility:` frontmatter is emitted as. New pages
 * stay off production until the author decides, so the default is the most
 * restrictive value rather than the reader-side `public` fallback.
 */
export const DEFAULT_VISIBILITY: ArticleVisibility = "local";

/** Run hint printed with the count of articles that took the default. */
export const CURATE_HINT =
  'run "bun run --cwd apps/cli content:curate" to propose values';

function isArticleVisibility(value: unknown): value is ArticleVisibility {
  return (ARTICLE_VISIBILITIES as readonly unknown[]).includes(value);
}

/**
 * Fail loudly when any page carries a `visibility:` that is not an allowed
 * value. Collects every offender into one error, like the other vault
 * validation passes, so the author fixes them in one go.
 */
export function assertValidVisibilities(
  pages: readonly {
    retiredLocales?: unknown;
    slug: string;
    visibility: unknown;
  }[]
): void {
  const invalidLocales = pages
    .filter(
      ({ retiredLocales }) =>
        retiredLocales !== undefined &&
        !RetiredLocalesSchema.safeParse(retiredLocales).success
    )
    .map(({ slug }) => slug);
  if (invalidLocales.length > 0) {
    throw new Error(
      `Invalid retiredLocales for ${invalidLocales.join(", ")}. Use a list of previously published locales (en, zh-TW). Nothing was written.`
    );
  }
  const offenders = pages.filter(
    ({ visibility }) =>
      visibility !== undefined && !isArticleVisibility(visibility)
  );
  if (offenders.length === 0) {
    return;
  }
  throw new Error(
    `${offenders.length} vault page(s) have an invalid \`visibility:\` ` +
      `(allowed: ${ARTICLE_VISIBILITIES.join(", ")}); nothing was written.\n` +
      offenders
        .map(
          ({ slug, visibility }) => `  - ${slug}: ${JSON.stringify(visibility)}`
        )
        .join("\n")
  );
}

/**
 * Resolve an article's visibility from its vault frontmatter. `defaulted`
 * reports that the page named none, so the importer can count them.
 */
export function resolveVisibility(frontmatterVisibility: unknown): {
  defaulted: boolean;
  visibility: ArticleVisibility;
} {
  if (frontmatterVisibility === undefined) {
    return { visibility: DEFAULT_VISIBILITY, defaulted: true };
  }
  if (!isArticleVisibility(frontmatterVisibility)) {
    throw new Error(
      `Invalid visibility ${JSON.stringify(frontmatterVisibility)} — must be one of ${ARTICLE_VISIBILITIES.join(", ")}`
    );
  }
  return { visibility: frontmatterVisibility, defaulted: false };
}

/** Import-summary lines for articles that took the default; empty when none. */
export function visibilitySummaryLines(defaultedCount: number): string[] {
  if (defaultedCount === 0) {
    return [];
  }
  return [
    `Articles with no vault \`visibility:\` (defaulted to ${DEFAULT_VISIBILITY}): ${defaultedCount}`,
    `  ${CURATE_HINT}`,
  ];
}
