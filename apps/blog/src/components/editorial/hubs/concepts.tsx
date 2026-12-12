"use client";

import Link from "next/link";
import type { ChangeEvent } from "react";
import { useCallback, useState } from "react";
import { DOMAIN_META, DOMAIN_ORDER } from "@/app/(blog)/articles/domain-meta";
import type {
  ArticleTitle,
  ConceptDomain,
  ConceptGroup,
} from "@/lib/editorial/model";
import { conceptDomainHref } from "@/lib/editorial/model";
import { useJournal } from "../shell";
import { copy } from "./copy";
import { ArticleGloss, Hub, WikiArticleLink } from "./index";

interface DomainSummary {
  count: number;
  domain: ConceptDomain;
}

function DomainName({ domain }: { domain: ConceptDomain }) {
  const { lang } = useJournal();
  return domain === "uncategorized" ? (
    copy.uncategorized[lang]
  ) : (
    <span lang="en">{DOMAIN_META[domain].label}</span>
  );
}

function conceptCount(count: number, lang: "en" | "zh-TW") {
  if (lang === "zh-TW") {
    return `${count} 個概念`;
  }
  return count === 1 ? "1 concept" : `${count} concepts`;
}

export function Concepts({ domains }: { domains: DomainSummary[] }) {
  const { lang } = useJournal();
  return (
    <Hub current="/concepts" title={copy.concepts[lang]}>
      {domains.length ? (
        <nav aria-label={copy.domainIndex[lang]}>
          <ul className="editorial-hub__rows">
            {domains.map(({ count, domain }) => (
              <li className="editorial-hub__split" key={domain}>
                <Link href={conceptDomainHref(domain)}>
                  <DomainName domain={domain} />
                </Link>
                <span className="editorial-hub__meta">
                  {conceptCount(count, lang)}
                </span>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <p>{copy.emptyConcepts[lang]}</p>
      )}
    </Hub>
  );
}

function ConnectionList({
  label,
  links,
}: {
  label: string;
  links: ArticleTitle[];
}) {
  return links.length ? (
    <div>
      <p>{label}</p>
      <ul className="editorial-hub__links">
        {links.map((article) => (
          <li key={article.slug}>
            <WikiArticleLink article={article} />
          </li>
        ))}
      </ul>
    </div>
  ) : null;
}

export function ConceptMap({ group }: { group: ConceptGroup }) {
  const { lang } = useJournal();
  const [query, setQuery] = useState("");
  const { concepts, domain, questionCount } = group;
  const filter = query.trim().toLowerCase();
  const visible = concepts.filter(
    ({ title, translatedTitle }) =>
      title.toLowerCase().includes(filter) ||
      translatedTitle?.toLowerCase().includes(filter)
  );
  const changeQuery = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.currentTarget.value);
  }, []);
  const questionsHref =
    domain !== "uncategorized" && DOMAIN_ORDER.includes(domain)
      ? `/questions?domain=${domain}`
      : "/questions";

  return (
    <Hub current="/concepts" title={<DomainName domain={domain} />}>
      <div className="editorial-hub__jump">
        <Link href="/concepts">{copy.concepts[lang]}</Link>
        {questionCount > 0 ? (
          <Link href={questionsHref}>
            {copy.questions[lang]} ({questionCount})
          </Link>
        ) : null}
      </div>
      <div>
        <label className="editorial-hub__filter">
          {copy.filterConcepts[lang]}
          <input onChange={changeQuery} type="search" value={query} />
        </label>
        <p className="editorial-hub__meta" role="status">
          {visible.length
            ? conceptCount(visible.length, lang)
            : copy.emptyConcepts[lang]}
        </p>
      </div>
      {visible.length ? (
        <ul className="editorial-hub__rows">
          {visible.map((concept) => {
            const { incoming, outgoing, slug, translatedDescription } = concept;
            const translated = lang === "zh-TW" && translatedDescription;
            return (
              <li id={slug} key={slug}>
                <h2>
                  <WikiArticleLink article={concept} />
                  <ArticleGloss article={concept} />
                </h2>
                <p lang={translated ? lang : "en"}>
                  {translated || concept.description}
                </p>
                {incoming.length || outgoing.length ? (
                  <details>
                    <summary>
                      {copy.connections[lang]} (
                      {incoming.length + outgoing.length})
                    </summary>
                    <div className="editorial-hub__connections">
                      <ConnectionList
                        label={copy.outgoing[lang]}
                        links={outgoing}
                      />
                      <ConnectionList
                        label={copy.incoming[lang]}
                        links={incoming}
                      />
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Hub>
  );
}
