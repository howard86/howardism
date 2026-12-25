import { SITE_NAME } from "@/app/constants";
import { DomainDot } from "@/components/howardism/domain-dot";
import JsonLd from "@/components/json-ld";
import { env } from "@/config/env";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "./_shell/plate-page";
import { DOMAIN_META, DOMAIN_ORDER } from "./articles/domain-meta";
import {
  domainIssueStats,
  latestActivityMs,
  RECENT_RELEASE_COUNT,
  recentSources,
  sortByActivity,
} from "./articles/release-view";
import type {
  ArticleDomain,
  ArticleEntity,
  Normalise,
  NoteActivity,
  ReleaseIssue,
  WikiSource,
} from "./articles/service";
import {
  getArticlesGroupedByDomain,
  getDomainCounts,
  getDomainLeadSource,
  getDomainSparklines,
  getNoteActivity,
  getNoteHistory,
  getRecentIssues,
  getVisibleArticles,
  getWikiSources,
} from "./articles/service";
import { buildWebSite } from "./articles/structured-data";
import { Desk } from "./desk";
import type { IssueSource } from "./domain-plate";
import { DomainPlate } from "./domain-plate";
import { HomeCover } from "./home-cover";
import { LatestNotes, latestNotes } from "./latest-notes";
import { ThisIssue } from "./this-issue";

/** Domains below this note count are listed in the compact tail, not plated. */
const MIN_PLATE_COUNT = 6;
/** With a release history, at most this many touched domains get a plate. */
const MAX_ISSUE_PLATES = 6;
const DESK_RECENT_LIMIT = 24;

const pluralize = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

interface IssuePlan {
  activity: Record<string, NoteActivity>;
  featured: ArticleDomain[];
  issueSources: Partial<Record<ArticleDomain, IssueSource>>;
  tail: ArticleDomain[];
}

/**
 * With a release history: plate only the domains the latest release touched
 * (top {@link MAX_ISSUE_PLATES} by notes touched, ties by total count); the
 * rest go to the quiet row.
 */
function planIssuePlates({
  latest,
  counts,
  visible,
  articlesByDomain,
  sourceByTitle,
}: {
  articlesByDomain: Record<ArticleDomain, ArticleEntity[]>;
  counts: Record<ArticleDomain, number>;
  latest: ReleaseIssue;
  sourceByTitle: ReadonlyMap<string, WikiSource>;
  visible: Normalise<ArticleEntity>;
}): IssuePlan {
  const stats = domainIssueStats(latest.entry, (slug) => {
    const meta = visible.entities[slug]?.meta;
    return meta && meta.tag !== "Index" ? meta.domain : undefined;
  });
  const touched = (domain: ArticleDomain) =>
    stats.get(domain)?.slugs.length ?? 0;
  const featured = DOMAIN_ORDER.filter((domain) => stats.has(domain))
    .sort((a, b) => touched(b) - touched(a) || counts[b] - counts[a])
    .slice(0, MAX_ISSUE_PLATES);
  const tail = DOMAIN_ORDER.filter(
    (domain) => counts[domain] > 0 && !featured.includes(domain)
  );
  const issueSources: IssuePlan["issueSources"] = {};
  const activity: IssuePlan["activity"] = {};
  for (const domain of featured) {
    const top = stats.get(domain)?.topSource;
    if (top) {
      const info = sourceByTitle.get(top.title);
      issueSources[domain] = {
        kind: info?.kind ?? "Source",
        title: top.title,
        touched: top.touched,
        url: info?.url,
      };
    }
    for (const entity of articlesByDomain[domain] ?? []) {
      activity[entity.slug] = getNoteActivity(entity.slug);
    }
  }
  return { featured, tail, issueSources, activity };
}

export default async function Home() {
  const [
    counts,
    sparklines,
    visible,
    leadSources,
    articlesByDomain,
    recentIssues,
  ] = await Promise.all([
    getDomainCounts(),
    getDomainSparklines(),
    getVisibleArticles(),
    Promise.all(
      DOMAIN_ORDER.map(
        async (domain) => [domain, await getDomainLeadSource(domain)] as const
      )
    ),
    getArticlesGroupedByDomain(),
    getRecentIssues(),
  ]);

  const [latest] = recentIssues;
  const leadSourceByDomain = Object.fromEntries(leadSources);

  const notes = await latestNotes(visible);
  const wikiSources = getWikiSources();
  const sourceByTitle = new Map(wikiSources.map((s) => [s.title, s]));

  const plan = latest
    ? planIssuePlates({
        latest,
        counts,
        visible,
        articlesByDomain,
        sourceByTitle,
      })
    : {
        featured: DOMAIN_ORDER.filter(
          (domain) => counts[domain] >= MIN_PLATE_COUNT
        ),
        tail: DOMAIN_ORDER.filter(
          (domain) => counts[domain] > 0 && counts[domain] < MIN_PLATE_COUNT
        ),
        issueSources: {} as Partial<Record<ArticleDomain, IssueSource>>,
        activity: {} as Record<string, NoteActivity>,
      };
  const { featured, tail, issueSources, activity } = plan;

  const notesFor = (domain: ArticleDomain) => {
    const articles = articlesByDomain[domain] ?? [];
    return latest
      ? sortByActivity(articles, (entity) =>
          latestActivityMs(entity.meta.date, getNoteHistory(entity.slug))
        )
      : articles;
  };

  const isVisible = (slug: string) => visible.entities[slug] !== undefined;
  const recent = latest
    ? recentSources(
        recentIssues.map(({ entry }) => entry),
        isVisible,
        DESK_RECENT_LIMIT
      ).map(({ title, no, touched }) => ({
        no,
        touched,
        source: sourceByTitle.get(title) ?? { title, kind: "Source" },
      }))
    : undefined;

  return (
    <PlatePage bleed header="none" plate="home" width="wide">
      <HomeCover issue={latest?.entry} />
      <LatestNotes notes={notes} />
      <JsonLd
        data={buildWebSite({
          siteName: SITE_NAME,
          siteUrl: env.NEXT_PUBLIC_DOMAIN_NAME,
        })}
      />
      {recentIssues.length > 0 && (
        <div className="border-border border-b">
          {recentIssues.map((release) => (
            <details
              className="group/issue border-border border-t"
              key={release.entry.no}
            >
              <summary className="px-gutter hover:bg-card flex cursor-pointer list-none items-center gap-4 py-5 transition-colors [&::-webkit-details-marker]:hidden">
                <span className="flex flex-1 flex-wrap items-baseline gap-x-5 gap-y-2">
                  <span className="font-display text-xl font-medium">
                    Issue {release.entry.no}
                  </span>
                  <time
                    className="text-muted-foreground font-mono text-xs"
                    dateTime={release.entry.date}
                  >
                    {formatDateShort(release.entry.date)}
                  </time>
                  <span className="text-muted-foreground text-base sm:ml-auto">
                    {release.newSlugs.length} new ·{" "}
                    {release.revisedSlugs.length} revised ·{" "}
                    {pluralize(release.entry.resolved.length, "question")}{" "}
                    answered
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="text-brand text-2xl leading-none group-open/issue:rotate-45"
                >
                  +
                </span>
              </summary>
              <ThisIssue
                entities={visible.entities}
                previous={release !== latest}
                release={release}
                sources={sourceByTitle}
              />
            </details>
          ))}
        </div>
      )}
      {featured.map((domain, index) => (
        <DomainPlate
          activity={activity}
          articles={notesFor(domain)}
          bars={sparklines[domain]}
          count={counts[domain]}
          domain={domain}
          index={index}
          issueSource={issueSources[domain]}
          key={domain}
          leadSource={leadSourceByDomain[domain]}
        />
      ))}

      {tail.length > 0 && (
        <DomainTail
          counts={counts}
          domains={tail}
          heading={latest ? "Quiet this issue" : "Also in the wiki"}
        />
      )}

      <Desk
        recent={recent}
        recentSpan={RECENT_RELEASE_COUNT}
        sources={wikiSources}
      />
    </PlatePage>
  );
}

/** Compact row for small domains that don't warrant a full plate. */
function DomainTail({
  domains,
  counts,
  heading,
}: {
  counts: Record<ArticleDomain, number>;
  domains: ArticleDomain[];
  heading: string;
}) {
  return (
    <section className="border-border px-gutter border-b py-9">
      <div className="text-foreground-subtle font-mono text-[10.5px] font-medium tracking-[0.22em] uppercase">
        {heading}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {domains.map((domain) => (
          <li key={domain}>
            <a
              className="font-display text-foreground hover:text-brand inline-flex items-baseline text-[20px] no-underline transition-colors"
              href={`/articles/domain/${domain}`}
            >
              <DomainDot domain={domain} size={7} />
              {DOMAIN_META[domain].label}
              <span className="text-foreground-subtle ml-2 font-mono text-[11px] tracking-[0.12em]">
                {counts[domain]}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
