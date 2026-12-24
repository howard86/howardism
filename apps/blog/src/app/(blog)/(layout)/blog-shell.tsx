import type { ReactNode } from "react";

import type { ArticleNav } from "@/components/article-nav-context";
import { ArticleNavProvider } from "@/components/article-nav-context";
import { FragmentHistory } from "@/components/fragment-history";
import { SearchProvider } from "@/components/search/search-provider";

import { Footer } from "./footer";
import { SiteBar } from "./header";

export function BlogShell({
  articleNav = null,
  children,
  lang,
}: {
  articleNav?: ArticleNav | null;
  children: ReactNode;
  lang?: string;
}) {
  return (
    <ArticleNavProvider nav={articleNav}>
      <SearchProvider lang={lang === "zh-TW" ? "zh-TW" : "en"}>
        <div className="relative flex flex-1 flex-col">
          <FragmentHistory />
          <SiteBar />
          <main
            className="flex flex-1 flex-col"
            id="main-content"
            lang={lang}
            tabIndex={-1}
          >
            {children}
          </main>
          <Footer />
        </div>
      </SearchProvider>
    </ArticleNavProvider>
  );
}
