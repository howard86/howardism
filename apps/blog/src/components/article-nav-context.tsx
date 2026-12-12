"use client";

import type { ReactNode } from "react";
import { createContext, useContext } from "react";

import type { ArticleHeading } from "@/app/(blog)/articles/service";
import type { PassageSource } from "./passage-sources";

export interface ArticleNav {
  chinese?: boolean;
  headings: ArticleHeading[];
  /** Whole-article reading time in minutes, for the running head's time left. */
  readingTime?: number;
  references?: PassageSource[];
  slug: string;
  /** The same article in the other locale, when a translation exists. */
  translationHref?: string;
}

const ArticleNavContext = createContext<ArticleNav | null>(null);

export function ArticleNavProvider({
  children,
  nav,
}: {
  children: ReactNode;
  nav: ArticleNav | null;
}) {
  return <ArticleNavContext value={nav}>{children}</ArticleNavContext>;
}

export function useArticleNav(): ArticleNav | null {
  return useContext(ArticleNavContext);
}
