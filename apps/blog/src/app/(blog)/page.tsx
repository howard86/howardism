import { SITE_NAME } from "@/app/constants";
import { DomainDot } from "@/components/howardism/domain-dot";
import { InternalLink } from "@/components/internal-link";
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

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const sourceCount = getWikiSources().length;
  const newestDate = visible.entities[visible.ids[0]]?.meta.date;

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

  const introLinks = (
    <div className="text-foreground mt-4 flex flex-wrap gap-x-6 text-sm font-medium underline-offset-4">
      <InternalLink className="py-3 underline" href="/showreel">
        Watch the 30-second showreel →
      </InternalLink>
      <InternalLink className="py-3 underline" href="/archive">
        Release archive →
      </InternalLink>
    </div>
  );

  const intro = latest ? (
    <>
      <p className="font-body text-muted-foreground mt-6 max-w-[760px] text-[clamp(16px,2.2vw,18.5px)] leading-[1.55]">
        Working notes on interaction-era AI, kept publicly. A release lands when
        a batch of sources is finished. Most of the work is revision: each
        source adds about one note and rewrites a dozen that it touches.
      </p>
      {introLinks}
    </>
  ) : (
    <>
      <p className="font-body text-muted-foreground mt-6 max-w-[760px] text-[clamp(16px,2.2vw,18.5px)] leading-[1.55]">
        Working notes on interaction-era AI, kept publicly. Each plate is a
        domain; each domain carries its brightest notes and the source I&apos;m
        currently digesting. {total} notes across {sourceCount} sources
        {newestDate ? `, last filed ${formatDateShort(newestDate)}` : ""}.
        Updated whenever a batch finishes — not on a schedule.
      </p>
      {introLinks}
    </>
  );

  const figures = latest ? (
    <div className="mt-6 flex flex-wrap items-baseline gap-x-8 gap-y-2">
      {(
        [
          [latest.newSlugs.length, "new"],
          [latest.revisedSlugs.length, "revised"],
        ] as const
      ).map(([n, label]) => (
        <span
          className="font-display text-brand text-[clamp(44px,7vw,64px)] leading-none font-light tracking-[-0.03em]"
          key={label}
        >
          {n}
          <small className="text-foreground-subtle ml-2 font-mono text-[11px] font-medium tracking-[0.18em] uppercase">
            {label}
          </small>
        </span>
      ))}
      <span className="text-foreground-subtle font-mono text-[11px] tracking-[0.14em] uppercase">
        Released {formatDateShort(latest.entry.date)}
        {latest.prevDate ? ` · since ${formatDateShort(latest.prevDate)}` : ""}
      </span>
    </div>
  ) : undefined;

  const headerData: [string, string][] = latest
    ? [
        [
          "Answered",
          `${pluralize(latest.entry.resolved.length, "question")} this issue`,
        ],
        ["Curator", "Howard Tai"],
        ["Cadence", "Batched, not scheduled"],
        ["Based", "Taiwan, 23°N"],
      ]
    : [
        ["Curator", "Howard Tai"],
        ["Issue", `Vol. 03 · no. ${total}`],
        ["Cadence", "Batched, not scheduled"],
        ["Based", "Taiwan, 23°N"],
        ["Contact", "howard@howardism.dev"],
      ];

  return (
    <PlatePage
      bleed
      eyebrowEnd={
        latest ? `Release · ${formatDateShort(latest.entry.date)}` : undefined
      }
      figures={figures}
      headerChildren={intro}
      headerData={headerData}
      plate="home"
      title="A wiki, set"
      titleAccent="in plates."
      width="wide"
    >
      <JsonLd
        data={buildWebSite({
          siteName: SITE_NAME,
          siteUrl: env.NEXT_PUBLIC_DOMAIN_NAME,
        })}
      />
      {recentIssues.map((release) => (
        <ThisIssue
          entities={visible.entities}
          key={release.entry.no}
          previous={release !== latest}
          release={release}
          sources={sourceByTitle}
        />
      ))}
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
