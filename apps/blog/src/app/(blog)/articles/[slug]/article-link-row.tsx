import { DomainDot } from "@/components/howardism/domain-dot";
import { InternalLink } from "@/components/internal-link";
import { PREVIEW_DESCRIPTION_MAX } from "@/components/internal-link-shared";
import { truncate } from "@/utils/text";

import type { ArticleLink } from "../service";

const ARTICLE_LINK_DESCRIPTION_MAX = 120;

interface ArticleLinkRowProps {
  link: ArticleLink;
  preview?: boolean;
}

export function ArticleLinkRow({ link, preview = true }: ArticleLinkRowProps) {
  const { slug, meta, citedIn, citedCount } = link;
  return (
    <li className="flex flex-col gap-0.5">
      <span className="leading-[1.25]">
        {meta.domain ? <DomainDot domain={meta.domain} size={6} /> : null}
        <InternalLink
          className="font-display text-foreground text-[0.95rem] font-medium no-underline hover:text-[var(--article-accent)]"
          href={`/articles/${slug}`}
          previewMeta={
            preview
              ? {
                  tag: meta.tag,
                  title: meta.title,
                  description: truncate(
                    meta.description,
                    PREVIEW_DESCRIPTION_MAX
                  ),
                }
              : undefined
          }
        >
          {meta.title}
        </InternalLink>
        {citedCount !== undefined && citedCount > 1 && (
          <span
            className="text-muted-foreground ml-1.5 font-mono text-[0.7rem]"
            title={`Links here ${citedCount} times`}
          >
            ×{citedCount}
          </span>
        )}
      </span>
      {citedIn ? (
        <p className="border-border font-body text-muted-foreground m-0 border-l-2 pl-2 text-xs leading-[1.45] italic">
          {citedIn}
        </p>
      ) : (
        <p className="font-body text-muted-foreground m-0 text-xs leading-[1.45]">
          {truncate(meta.description, ARTICLE_LINK_DESCRIPTION_MAX)}
        </p>
      )}
    </li>
  );
}
