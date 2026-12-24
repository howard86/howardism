import { Book3D, Bookshelf } from "@/components/book3d/book3d";
import { formatDateShort } from "@/utils/time";

import { DOMAIN_META, DOMAIN_ORDER } from "../articles/domain-meta";
import type { ArticleDomain, ArticleEntity } from "../articles/service";
import type { ArchiveRelease } from "./release-archive";

/** The domain with the most articles among `slugs`; ties go to the earlier entry of DOMAIN_ORDER; undefined when no article has a domain. */
export function leadDomain(
  slugs: readonly string[],
  entities: Record<string, ArticleEntity | undefined>
): ArticleDomain | undefined {
  const counts = new Map<ArticleDomain, number>();
  for (const slug of slugs) {
    const domain = entities[slug]?.meta.domain;
    if (domain) {
      counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
  }
  let lead: ArticleDomain | undefined;
  let leadCount = 0;
  for (const domain of DOMAIN_ORDER) {
    const count = counts.get(domain) ?? 0;
    if (count > leadCount) {
      lead = domain;
      leadCount = count;
    }
  }
  return lead;
}

/** The `size` at which `bookThickness` reaches its widest spine. */
const FULL_SIZE = 92;

/**
 * One 3D issue volume per release, newest first, as a shelf of books. A
 * volume takes the colour of the domain its new articles mostly belong to
 * (its revised ones when it added none): counting revisions first would give
 * almost every issue the colour of the largest domain. Its thickness is
 * relative to the largest issue on the shelf.
 */
export function IssueVolumes({
  entities,
  releases,
}: {
  entities: Record<string, ArticleEntity | undefined>;
  releases: ArchiveRelease[];
}) {
  if (releases.length === 0) {
    return null;
  }
  const largest = Math.max(
    1,
    ...releases.map((release) => release.added.length + release.revised.length)
  );
  return (
    <nav aria-labelledby="issue-volumes-heading">
      <h2
        className="font-display text-foreground mb-3 text-2xl font-medium max-sm:sr-only"
        id="issue-volumes-heading"
      >
        Issues on the shelf
      </h2>
      <div className="overflow-x-auto overscroll-x-contain">
        <div className="w-max min-w-full">
          <Bookshelf label="Issues">
            {releases.map((release) => {
              const lead =
                leadDomain(release.added, entities) ??
                leadDomain(release.revised, entities);
              const articles = release.added.length + release.revised.length;
              return (
                <Book3D
                  accent={lead ? DOMAIN_META[lead].color : "var(--brand)"}
                  href={`#issue-${release.no}`}
                  key={release.no}
                  label={formatDateShort(release.date)}
                  meta={`${release.added.length} new · ${release.revised.length} revised`}
                  size={(articles / largest) * FULL_SIZE}
                  title={`Issue ${release.no}`}
                />
              );
            })}
          </Bookshelf>
        </div>
      </div>
    </nav>
  );
}
