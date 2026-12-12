import type { PassageSource } from "@/components/passage-sources";
import { PassageSources } from "@/components/passage-sources";
import type { ArticleHeading, ArticleLink } from "../service";
import { getArticleConnections } from "../service";
import { ArticleLinkRow } from "./article-link-row";
import { ArticleToc } from "./article-toc";
import { formatBacklinkLabel } from "./backlinks-disclosure";

interface ArticleRailProps {
  chinese?: boolean;
  headings: ArticleHeading[];
  references?: PassageSource[];
  slug: string;
}

export async function ArticleRail({
  headings,
  slug,
  references,
  chinese,
}: ArticleRailProps) {
  const { backlinks, related } = await getArticleConnections(slug);

  const isEmpty =
    headings.length === 0 &&
    related.length === 0 &&
    backlinks.length === 0 &&
    !references?.length;
  if (isEmpty) {
    return null;
  }

  const hasConnections =
    related.length > 0 || backlinks.length > 0 || Boolean(references?.length);

  return (
    <>
      {headings.length >= 2 && (
        <aside aria-label="Article navigation rail" className="reader-left">
          <div className="pr-3">
            <ArticleToc headings={headings} />
          </div>
        </aside>
      )}
      {hasConnections ? (
        <aside aria-label="Article connections" className="reader-right">
          <div className="flex flex-col gap-8 pr-3 pb-4">
            <PassageSources chinese={chinese} sources={references} />
            <RailSection label="Related articles" links={related} />
            <RailSection
              label={formatBacklinkLabel(backlinks.length)}
              links={backlinks}
            />
          </div>
        </aside>
      ) : null}
    </>
  );
}

interface RailSectionProps {
  label: string;
  links: ArticleLink[];
}

function RailSection({ label, links }: RailSectionProps) {
  if (links.length === 0) {
    return null;
  }
  return (
    <section>
      <div className="mb-3 font-mono text-[10.5px] font-medium tracking-[0.22em] text-[var(--article-accent)] uppercase">
        {label}
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 pl-0">
        {links.map((link) => (
          <ArticleLinkRow key={link.slug} link={link} />
        ))}
      </ul>
    </section>
  );
}
