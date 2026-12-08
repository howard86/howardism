import { IndexRow } from "./index-row";
import { kindMetaFor } from "./kind-meta";
import type { ArticleEntity } from "./service";

const NO_NAVIGABLE: ReadonlySet<string> = new Set();

interface ArticlesTableProps {
  /** Uniform numeral tint (e.g. a domain color); defaults to per-row kind. */
  accent?: string;
  articles: ArticleEntity[];
  /** Subject tags with their own page — decides which chips link. */
  navigable?: ReadonlySet<string>;
  /** Show the domain column — false on single-domain (domain) pages. */
  showDomain?: boolean;
  /**
   * Caption rendered for screen readers describing the rows. Defaults to a
   * generic article-listing caption.
   */
  srCaption?: string;
  title?: string;
}

const DEFAULT_SR_CAPTION = "List of articles, sorted by date, newest first.";

export function ArticlesTable({
  articles,
  srCaption = DEFAULT_SR_CAPTION,
  title,
  accent,
  showDomain = true,
  navigable = NO_NAVIGABLE,
}: ArticlesTableProps) {
  return (
    <section>
      {title ? (
        <header className="border-foreground mb-4 flex items-baseline justify-between border-b-[1.5px] pb-2.5">
          <h2 className="font-display text-foreground m-0 text-[26px] font-medium tracking-[-0.02em]">
            {title}
          </h2>
          <span className="text-foreground-subtle font-mono text-[11px] tracking-[0.14em] uppercase">
            {articles.length} {articles.length === 1 ? "piece" : "pieces"}
          </span>
        </header>
      ) : null}
      <ol aria-label={srCaption} className="m-0 list-none p-0">
        {articles.map((article, i) => {
          const kind = kindMetaFor(article.meta.tag);
          return (
            <IndexRow
              accent={accent ?? kind.color}
              article={article}
              first={i === 0}
              key={article.slug}
              navigable={navigable}
              ordinal={i + 1}
              prefix={kind.prefix}
              showDomain={showDomain}
            />
          );
        })}
      </ol>
    </section>
  );
}
