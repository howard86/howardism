"use client";

import { DomainDot } from "@/components/howardism/domain-dot";
import { InternalLink } from "@/components/internal-link";
import { truncate } from "@/utils/text";

import type { ArticleDomain } from "../service";

const ARTICLE_LINK_DESCRIPTION_MAX = 120;

export interface ArticleLinkRowData {
  citedCount?: number;
  citedIn?: string;
  description: string;
  domain?: ArticleDomain;
  slug: string;
  tag: string;
  title: string;
}

interface ArticleLinkRowClientProps {
  data: ArticleLinkRowData;
  preview: boolean;
}

export function ArticleLinkRowClient({
  data,
  preview,
}: ArticleLinkRowClientProps) {
  const { slug, title, tag, description, domain, citedIn, citedCount } = data;
  return (
    <li className="article-link-row">
      <span className="leading-[1.25]">
        {domain ? <DomainDot domain={domain} size={6} /> : null}
        <InternalLink
          className="article-link-title font-display"
          href={`/articles/${slug}`}
          previewMeta={preview ? { tag, title, description } : undefined}
        >
          {title}
        </InternalLink>
        {citedCount !== undefined && (
          <span
            className="article-link-count font-mono"
            title={`Links here ${citedCount} times`}
          >
            ×{citedCount}
          </span>
        )}
      </span>
      {citedIn ? (
        <p className="article-link-text article-link-cite font-body">
          {citedIn}
        </p>
      ) : (
        <p className="article-link-text font-body">
          {truncate(description, ARTICLE_LINK_DESCRIPTION_MAX)}
        </p>
      )}
    </li>
  );
}
