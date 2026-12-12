"use client";

import Link from "next/link";
import type { JournalSource } from "@/lib/editorial/model";
import { useJournal } from "../shell";
import { copy } from "./copy";
import { Hub, WikiArticleLink } from "./index";

export function ReadingList({ sources }: { sources: JournalSource[] }) {
  const { lang } = useJournal();
  return (
    <Hub current="/reading-list" title={copy.readingList[lang]}>
      <section className="editorial-hub__aside">
        <h2>
          <Link href="/shelf">{copy.shelf[lang]}</Link>
        </h2>
        <p>{copy.shelfIntro[lang]}</p>
      </section>
      <section>
        <h2>{copy.sources[lang]}</h2>
        {sources.length ? (
          <ul className="editorial-hub__rows">
            {sources.map(
              ({ articles, author, kind, published, title, url }) => (
                <li key={JSON.stringify([title, url])}>
                  <h3>
                    {url ? <a href={url}>{title}</a> : <span>{title}</span>}
                  </h3>
                  <p className="editorial-hub__meta">
                    {[author, kind, published].filter(Boolean).join(" · ")}
                  </p>
                  <details>
                    <summary>
                      {lang === "zh-TW"
                        ? `${articles.length} 篇文章引用`
                        : `Cited by ${articles.length} ${articles.length === 1 ? "article" : "articles"}`}
                    </summary>
                    <ul className="editorial-hub__links">
                      {articles.map((article) => (
                        <li key={article.slug}>
                          <WikiArticleLink article={article} />
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              )
            )}
          </ul>
        ) : (
          <p>{copy.emptySources[lang]}</p>
        )}
      </section>
    </Hub>
  );
}
