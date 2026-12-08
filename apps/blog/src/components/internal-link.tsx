"use client";

import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@howardism/ui/components/hover-card";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, MouseEvent, TouchEvent } from "react";
import { useState } from "react";

import {
  ARTICLES_PREFIX,
  extractArticleSlug,
} from "@/components/internal-link-shared";
import { TagChip } from "@/components/tag-chip";

// Constants and helpers shared with server components live in internal-link-shared.ts: a value exported from a "use client" module reaches a server component as a client-reference proxy, not the value.
const HOVER_OPEN_DELAY_MS = 200;
const HOVER_CLOSE_DELAY_MS = 100;
const TRAILING_SLASH_RE = /\/$/u;

type LinkProps = ComponentProps<typeof Link>;

/** The hover-preview payload — just what `InternalLinkPreviewBody` renders. */
export interface ArticlePreview {
  description: string;
  tag: string;
  title: string;
}

export interface InternalLinkProps extends Omit<LinkProps, "href"> {
  href: string;
  /**
   * Pre-resolved preview for the destination (description already truncated
   * to `PREVIEW_DESCRIPTION_MAX`). When provided, the hover-card renders
   * without an extra client-side fetch.
   */
  previewMeta?: ArticlePreview;
}

export function InternalLink({
  href,
  previewMeta,
  className,
  children,
  onMouseEnter,
  onTouchStart,
  prefetch,
  ...linkProps
}: InternalLinkProps) {
  // Viewport prefetch of every link floods ISR reads: prefetch only once hovered or touched, unless the caller chose.
  const [active, setActive] = useState(false);
  const linkPrefetch = prefetch ?? (active ? null : false);
  const hoverProps = {
    onMouseEnter: (event: MouseEvent<HTMLAnchorElement>) => {
      setActive(true);
      onMouseEnter?.(event);
    },
    onTouchStart: (event: TouchEvent<HTMLAnchorElement>) => {
      setActive(true);
      onTouchStart?.(event);
    },
    prefetch: linkPrefetch,
  };
  const pathname = usePathname();
  const slug = extractArticleSlug(href);
  const isCurrentArticle =
    slug !== null &&
    String(pathname).replace(TRAILING_SLASH_RE, "") ===
      `${ARTICLES_PREFIX}${slug}`;
  const shouldShowPreview =
    slug !== null && !isCurrentArticle && previewMeta !== undefined;

  if (!shouldShowPreview) {
    return (
      <Link className={className} href={href} {...linkProps} {...hoverProps}>
        {children}
      </Link>
    );
  }

  const describedById = `internal-link-preview-${slug}`;

  return (
    <HoverCard
      closeDelay={HOVER_CLOSE_DELAY_MS}
      openDelay={HOVER_OPEN_DELAY_MS}
    >
      <HoverCardTrigger asChild>
        <Link
          aria-describedby={describedById}
          className={className}
          href={href}
          {...linkProps}
          {...hoverProps}
        >
          {children}
        </Link>
      </HoverCardTrigger>
      <HoverCardContent
        align="start"
        className="bg-background/90 max-w-[320px] p-3.5"
        id={describedById}
        role="dialog"
        side="top"
        sideOffset={8}
      >
        <InternalLinkPreviewBody meta={previewMeta} />
      </HoverCardContent>
    </HoverCard>
  );
}

interface InternalLinkPreviewBodyProps {
  meta: ArticlePreview;
}

/**
 * Separate export so tests can render the body in isolation — Radix's portal
 * + open-state behaviour doesn't unwrap cleanly under happy-dom. The
 * description arrives already truncated (see `PREVIEW_DESCRIPTION_MAX`).
 */
export function InternalLinkPreviewBody({
  meta,
}: InternalLinkPreviewBodyProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <TagChip tag={meta.tag} />
      <span className="font-display text-foreground text-[0.95rem] leading-snug font-semibold">
        {meta.title}
      </span>
      <p className="font-body text-muted-foreground m-0 text-xs leading-normal">
        {meta.description}
      </p>
      <span className="text-brand mt-0.5 font-mono text-[0.625rem] font-medium tracking-[0.14em] uppercase">
        Read →
      </span>
    </div>
  );
}
