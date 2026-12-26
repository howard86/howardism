"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";
import type { ChangeEvent, ReactNode } from "react";
import { useCallback, useState, useSyncExternalStore } from "react";

import { DOMAIN_META, DOMAIN_ORDER } from "./domain-meta";
import type { IndexArticle } from "./index-row";
import { IndexRow } from "./index-row";
import { kindMetaFor } from "./kind-meta";
import type { ArticleDomain } from "./service";

const TIMES = [
  {
    id: "short",
    label: "Up to 10 min",
    matches: (n: number) => n > 0 && n <= 10,
  },
  {
    id: "medium",
    label: "11–30 min",
    matches: (n: number) => n > 10 && n <= 30,
  },
  { id: "long", label: "Over 30 min", matches: (n: number) => n > 30 },
];

const PAGE_SIZE = 20;
const WORD_BREAKS = /[\s-]+/u;
const FILTER_EVENT = "articles:filters";
const getSearch = () => window.location.search;
const serverSearch = () => "";

function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(FILTER_EVENT, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(FILTER_EVENT, notify);
  };
}

// Keep the static index linkable without adding a history entry for each key.
function updateFilters(
  changes: Partial<Record<"q" | "domain" | "time", string>>
) {
  const url = new URL(window.location.href);
  url.hash = "";
  for (const [key, value] of Object.entries(changes)) {
    if (value) {
      url.searchParams.set(key, value);
    } else {
      url.searchParams.delete(key);
    }
  }
  window.history.replaceState(null, "", url);
  window.dispatchEvent(new Event(FILTER_EVENT));
}

function changeFilter({
  currentTarget,
}: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
  updateFilters({ [currentTarget.name]: currentTarget.value });
}

function clearFilters() {
  updateFilters({ q: "", domain: "", time: "" });
  document.getElementById("article-query")?.focus();
}

interface ResultsProps {
  articles: IndexArticle[];
  navigable: ReadonlySet<string>;
}

function Results({ articles, navigable }: ResultsProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const loadMore = useCallback(() => {
    setLimit((current) => current + PAGE_SIZE);
  }, []);
  return (
    <section aria-label="Filtered articles" className="px-gutter pb-10">
      <div className="font-interface flex min-h-14 items-center justify-between gap-4 text-sm">
        <p role="status">
          {articles.length} {articles.length === 1 ? "article" : "articles"}
        </p>
        <Button
          className="text-brand hover:text-foreground min-h-11 font-semibold underline-offset-4 hover:underline"
          data-appearance="editorial"
          onClick={clearFilters}
        >
          Clear filters
        </Button>
      </div>
      {articles.length === 0 ? (
        <p className="border-border text-muted-foreground border-t py-8">
          No matching articles. Try a shorter search or a different reading
          time.
        </p>
      ) : (
        <ol className="m-0 list-none p-0">
          {articles.slice(0, limit).map((article, i) => {
            const kind = kindMetaFor(article.meta.tag);
            return (
              <IndexRow
                accent={kind.color}
                article={article}
                first={i === 0}
                key={article.slug}
                navigable={navigable}
                ordinal={i + 1}
                prefix={kind.prefix}
              />
            );
          })}
        </ol>
      )}
      {limit < articles.length && (
        <Button
          className="font-interface text-brand hover:text-foreground mx-auto mt-4 flex min-h-11 items-center px-4 text-sm font-semibold"
          data-appearance="editorial"
          onClick={loadMore}
        >
          Show more articles
        </Button>
      )}
    </section>
  );
}

const CONTROL =
  "bg-card border-foreground-subtle/80 focus-visible:outline-ring h-11 w-full min-w-0 rounded-lg border px-3 focus-visible:outline-2 focus-visible:outline-offset-2";

export function ArticleFinder({
  articles,
  children,
  domains,
  navigable,
}: ResultsProps & {
  children: ReactNode;
  domains: ReadonlySet<ArticleDomain>;
}) {
  const search = useSyncExternalStore(subscribe, getSearch, serverSearch);
  const params = new URLSearchParams(search);
  const query = params.get("q") ?? "";
  const terms = query.toLowerCase().split(WORD_BREAKS).filter(Boolean);
  const topics = DOMAIN_ORDER.filter((key) => domains.has(key));
  const domain = topics.find((topic) => topic === params.get("domain"));
  const time = TIMES.find(({ id }) => id === params.get("time"));
  const filtered = Boolean(terms.length || time || domain);
  const matches = filtered
    ? articles.filter(({ meta }) => {
        if (
          (domain && domain !== meta.domain) ||
          (time && !time.matches(meta.readingTime))
        ) {
          return false;
        }
        const topic = meta.domain ? DOMAIN_META[meta.domain].label : "";
        const text = [meta.title, meta.tag, topic, ...(meta.tags ?? [])]
          .join(" ")
          .toLowerCase();
        return terms.every((term) => text.includes(term));
      })
    : [];

  return (
    <>
      <div className="px-gutter font-interface grid grid-cols-2 gap-2 pb-1 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_minmax(10rem,25%)_minmax(9rem,18%)] sm:gap-3 sm:pb-2">
        <label className="relative col-span-2 min-w-0 sm:col-span-1">
          <HugeiconsIcon
            aria-hidden="true"
            className="text-muted-foreground absolute top-3 left-3.5 size-5"
            icon={Search01Icon}
          />
          <input
            aria-label="Search articles"
            className={`${CONTROL} placeholder:text-foreground-subtle pl-11 text-base`}
            id="article-query"
            name="q"
            onChange={changeFilter}
            placeholder="Search titles and subjects"
            type="search"
            value={query}
          />
        </label>
        <select
          aria-label="Filter by topic"
          className={CONTROL}
          name="domain"
          onChange={changeFilter}
          value={domain ?? ""}
        >
          <option value="">All topics</option>
          {topics.map((topic) => (
            <option key={topic} value={topic}>
              {DOMAIN_META[topic].label}
            </option>
          ))}
        </select>
        <select
          aria-label="Reading time"
          className={CONTROL}
          name="time"
          onChange={changeFilter}
          value={time?.id ?? ""}
        >
          <option value="">Any length</option>
          {TIMES.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {filtered ? (
        <Results articles={matches} key={search} navigable={navigable} />
      ) : (
        children
      )}
    </>
  );
}
