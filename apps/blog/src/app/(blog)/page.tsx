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
import { SectionHeading } from "./section-heading";
import { ContinueReading } from "./shelf/continue-reading";
import { ThisIssue } from "./this-issue";

/** Minimum number of notes for a roundup when release history is unavailable. */
const MIN_PLATE_COUNT = 6;
/** With a release history, at most this many touched domains get a plate. */
const MAX_ISSUE_PLATES = 6;
const INITIAL_ROUNDUPS = 2;
const DESK_RECENT_LIMIT = 24;

const pluralize = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

interface IssuePlan {
  activity: Record<string, NoteActivity>;
  featured: ArticleDomain[];
  issueSources: Partial<Record<ArticleDomain, IssueSource>>;
}

/**
 * Rank topics touched in the latest issue by notes changed, then by total count.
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
  return { featured, issueSources, activity };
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
        issueSources: {} as Partial<Record<ArticleDomain, IssueSource>>,
        activity: {} as Record<string, NoteActivity>,
      };
  const { featured, issueSources, activity } = plan;

  const notesFor = (domain: ArticleDomain) => {
    const articles = articlesByDomain[domain] ?? [];
    return latest
      ? sortByActivity(articles, (entity) =>
          latestActivityMs(entity.meta.date, getNoteHistory(entity.slug))
        )
      : articles;
  };

  const roundups = featured.map((domain, index) => (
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
  ));
  const moreRoundups = roundups.slice(INITIAL_ROUNDUPS);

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
    <PlatePage
      bleed
      cover={<HomeCover issue={latest?.entry} />}
      header="none"
      plate="home"
      width="wide"
    >
      <ContinueReading compact />
      <LatestNotes notes={notes} />
      <TopicDirectory counts={counts} />
      <JsonLd
        data={buildWebSite({
          siteName: SITE_NAME,
          siteUrl: env.NEXT_PUBLIC_DOMAIN_NAME,
        })}
      />
      {recentIssues.length > 0 && (
        <section
          aria-labelledby="recent-issues"
          className="border-border px-gutter border-b py-6"
        >
          <SectionHeading
            action="Release archive"
            href="/archive"
            id="recent-issues"
            title="Recent issues"
          />
          {recentIssues.map((release) => (
            <details
              className="group/issue border-border border-t"
              key={release.entry.no}
            >
              <summary className="hover:bg-card flex cursor-pointer list-none items-center gap-4 py-5 transition-colors [&::-webkit-details-marker]:hidden">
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
        </section>
      )}
      {roundups.slice(0, INITIAL_ROUNDUPS)}
      {moreRoundups.length > 0 && (
        <details className="group/roundups border-border border-b">
          <summary className="px-gutter font-interface text-brand hover:text-foreground flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            {moreRoundups.length} more topic{" "}
            {moreRoundups.length === 1 ? "roundup" : "roundups"}
            <span
              aria-hidden="true"
              className="text-2xl group-open/roundups:rotate-45"
            >
              +
            </span>
          </summary>
          {moreRoundups}
        </details>
      )}

      <Desk
        recent={recent}
        recentSpan={RECENT_RELEASE_COUNT}
        sources={wikiSources}
      />
    </PlatePage>
  );
}

function TopicDirectory({ counts }: { counts: Record<ArticleDomain, number> }) {
  const domains = DOMAIN_ORDER.filter((domain) => counts[domain] > 0);
  if (domains.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="topics"
      className="border-border px-gutter border-y py-8"
    >
      <SectionHeading
        action="Open questions"
        href="/questions"
        id="topics"
        title="Explore by topic"
      />
      <ul className="grid list-none gap-x-9 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {domains.map((domain) => (
          <li key={domain}>
            <a
              className="font-body text-foreground border-border hover:text-brand flex min-h-12 items-center border-t py-2 text-lg no-underline transition-colors"
              href={`/articles/domain/${domain}`}
            >
              <DomainDot domain={domain} size={7} />
              {DOMAIN_META[domain].label}
              <span className="text-foreground-subtle ml-auto pl-3 font-mono text-xs">
                {counts[domain]}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
