import "server-only";

import { cache } from "react";

import { PREVIEW_DESCRIPTION_MAX } from "@/components/internal-link-shared";
import { truncate } from "@/utils/text";

import type { ArticleLink } from "../service";
import type { ArticleLinkRowData } from "./article-link-row-client";
import { ArticleLinkRowClient } from "./article-link-row-client";

interface ArticleLinkRowProps {
  link: ArticleLink;
  preview?: boolean;
}

const projectRow = cache(
  ({ slug, meta, citedIn, citedCount }: ArticleLink): ArticleLinkRowData => ({
    slug,
    title: meta.title,
    tag: meta.tag,
    description: truncate(meta.description, PREVIEW_DESCRIPTION_MAX),
    ...(meta.domain && { domain: meta.domain }),
    ...(citedIn && { citedIn }),
    ...(citedCount !== undefined && citedCount > 1 && { citedCount }),
  })
);

export function ArticleLinkRow({ link, preview = true }: ArticleLinkRowProps) {
  return <ArticleLinkRowClient data={projectRow(link)} preview={preview} />;
}
