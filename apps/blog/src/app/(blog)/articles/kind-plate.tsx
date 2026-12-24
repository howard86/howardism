import { DomainGroup } from "./domain-group";
import type { DomainGroup as DomainGroupData } from "./domain-groups";
import { IndexRow } from "./index-row";
import { KIND_META } from "./kind-meta";
import type { ArticleEntity } from "./service";
import type { TagSectionSlug } from "./tag-sections";

interface KindPlateProps {
  articles: ArticleEntity[];
  blurb: string;
  /** When set, render per-domain sub-sections instead of a flat list. */
  groups?: DomainGroupData[];
  /** Subject tags with their own page — used to decide which chips link. */
  navigable: ReadonlySet<string>;
  /** 1-based plate position. */
  position: number;
  /** Section slug used for the anchor id + tag link + kind styling. */
  slug: TagSectionSlug;
  title: string;
  visibleLimit: number;
}

export function KindPlate({
  articles,
  slug,
  blurb,
  groups,
  navigable,
  position,
  title,
  visibleLimit,
}: KindPlateProps) {
  const meta = KIND_META[slug];
  const visible = articles.slice(0, visibleLimit);
  const banded = position % 2 === 0;

  return (
    <section
      className="border-border px-gutter scroll-mt-16 border-b py-7 lg:py-10"
      id={slug}
      style={banded ? { background: "var(--card)" } : undefined}
    >
      <div className="grid grid-cols-1 gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
        <div>
          <h2 className="font-display text-foreground flex flex-wrap items-baseline gap-x-3 text-[clamp(1.75rem,2.5vw,2.25rem)] leading-tight font-normal tracking-tight">
            {title}
            <span className="text-muted-foreground font-mono text-sm tracking-normal">
              {articles.length}
            </span>
          </h2>
          <p className="font-body text-muted-foreground mt-2 hidden max-w-[24em] text-base leading-normal lg:block">
            {blurb}
          </p>
        </div>

        <div className="min-w-0">
          {groups ? (
            <div className="flex flex-col gap-7">
              {groups.map((group) => (
                <DomainGroup
                  articles={group.articles}
                  domain={group.domain}
                  key={group.domain}
                  navigable={navigable}
                />
              ))}
            </div>
          ) : (
            <>
              <ol className="m-0 list-none p-0">
                {visible.map((article, i) => (
                  <IndexRow
                    accent={meta.color}
                    article={article}
                    first={i === 0}
                    key={article.slug}
                    navigable={navigable}
                    ordinal={i + 1}
                    prefix={meta.prefix}
                  />
                ))}
              </ol>

              {articles.length > visible.length && (
                <a
                  className="text-foreground hover:text-brand mt-2 inline-flex min-h-11 items-center text-base underline underline-offset-4"
                  href={`/articles/tag/${slug}`}
                >
                  All {articles.length} {title.toLowerCase()} →
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
