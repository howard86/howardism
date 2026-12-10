import type { MDXComponents } from "mdx/types";
import type {
  AnchorHTMLAttributes,
  ComponentPropsWithoutRef,
  ReactNode,
  TableHTMLAttributes,
} from "react";
import { Children, isValidElement } from "react";

import {
  getArticles,
  isHiddenArticleSlug,
} from "@/app/(blog)/articles/service";
import type { ArticlePreview } from "@/components/internal-link";
import { InternalLink } from "@/components/internal-link";
import {
  ARTICLES_PREFIX,
  articlePageSlug,
  extractArticleSlug,
  isMissingArticleHref,
  PREVIEW_DESCRIPTION_MAX,
} from "@/components/internal-link-shared";
import { isPagesExport } from "@/config/deploy-target";
import { truncate } from "@/utils/text";

interface MdxLinkLikeProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  children?: ReactNode;
  href?: string;
}

const EXTERNAL_HREF_RE = /^https?:\/\//iu;

function MdxTable(props: TableHTMLAttributes<HTMLTableElement>) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: The named region is a focusable table scroll container.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to focus and scroll this region.
    <div aria-label="Table" className="table-scroll" role="region" tabIndex={0}>
      <table {...props} />
    </div>
  );
}

async function ArticleLinkResolver({
  href,
  children,
  ...rest
}: MdxLinkLikeProps) {
  if (typeof href !== "string" || href.length === 0) {
    return <>{children}</>;
  }

  if (EXTERNAL_HREF_RE.test(href)) {
    return (
      <a href={href} rel="noopener noreferrer" target="_blank" {...rest}>
        {children}
      </a>
    );
  }

  // Heading anchors jump within the page: a router Link would prefetch the
  // current page's own segments on every view.
  if (href.startsWith("#")) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }

  if (!href.startsWith(ARTICLES_PREFIX)) {
    return (
      <InternalLink href={href} {...rest}>
        {children}
      </InternalLink>
    );
  }

  const { entities } = await getArticles();
  if (
    isMissingArticleHref(
      href,
      (target) => entities[target] !== undefined,
      isPagesExport
    )
  ) {
    return <span>{children}</span>;
  }

  const slug = extractArticleSlug(href);
  const previewMeta = slug ? await resolveArticleMeta(slug) : undefined;

  return (
    <InternalLink href={href} previewMeta={previewMeta} {...rest}>
      {children}
    </InternalLink>
  );
}

async function resolveArticleMeta(
  slug: string
): Promise<ArticlePreview | undefined> {
  const articles = await getArticles();
  const meta = articles.entities[slug]?.meta;
  if (!meta) {
    return;
  }
  return {
    description: truncate(meta.description, PREVIEW_DESCRIPTION_MAX),
    tag: meta.tag,
    title: meta.title,
  };
}

export function useMDXComponents(components: MDXComponents): MDXComponents {
  return {
    ...components,
    a: ArticleLinkResolver,
    table: MdxTable,
  };
}

function mocArticleSlug(href: string): string | null {
  const localePrefix = "/zh-TW";
  return articlePageSlug(
    href.startsWith(`${localePrefix}/`) ? href.slice(localePrefix.length) : href
  );
}

function firstMocArticle(children: ReactNode): string | null {
  for (const child of Children.toArray(children)) {
    if (
      !isValidElement<{ children?: ReactNode; href?: string }>(child) ||
      child.type === "ul" ||
      child.type === "ol"
    ) {
      continue;
    }
    const slug =
      (child.props.href && mocArticleSlug(child.props.href)) ||
      firstMocArticle(child.props.children);
    if (slug) {
      return slug;
    }
  }
  return null;
}

/** Domain MOCs are public listings. Keep ordinary article-body links intact. */
export function mocListingComponents(
  production = isPagesExport,
  isHidden = (slug: string) => isHiddenArticleSlug(slug, true)
): MDXComponents {
  if (!production) {
    return {};
  }
  return {
    a: (props: MdxLinkLikeProps) => {
      const slug = props.href ? mocArticleSlug(props.href) : null;
      return slug && isHidden(slug) ? null : <ArticleLinkResolver {...props} />;
    },
    li: ({ children, ...props }: ComponentPropsWithoutRef<"li">) => {
      const slug = firstMocArticle(children);
      return slug && isHidden(slug) ? null : <li {...props}>{children}</li>;
    },
  };
}
