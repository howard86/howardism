import type { Metadata } from "next";

import { SaveOfflineButton } from "@/components/offline-actions";
import { env } from "@/config/env";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "../_shell/plate-page";
import { IndexRow } from "../articles/index-row";
import { RECENT_RELEASE_COUNT } from "../articles/release-view";
import type { ArticleEntity } from "../articles/service";
import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";
import { ArchiveDownload } from "./archives-links";
import { EditionStatus } from "./edition-status";
import type { ArchiveRelease } from "./release-archive";

const ARCHIVE_URL = `${env.NEXT_PUBLIC_DOMAIN_NAME}/archive`;
const DESCRIPTION = "Browse the articles published or revised in each release.";

export const archiveIndexMetadata: Metadata = {
  title: "Release archive",
  description: DESCRIPTION,
  alternates: { canonical: ARCHIVE_URL, types: feedAlternates },
  openGraph: { ...baseOpenGraph, url: ARCHIVE_URL },
  twitter: baseTwitter,
};

type ArticleEntities = Record<string, ArticleEntity | undefined>;

function ReleaseArticles({
  entities,
  revisedDate,
  slugs,
  title,
}: {
  entities: ArticleEntities;
  revisedDate?: string;
  slugs: string[];
  title: string;
}) {
  const articles = slugs
    .map((slug) => entities[slug])
    .filter((article) => article !== undefined);
  if (articles.length === 0) {
    return null;
  }
  return (
    <div className="mt-5">
      <h3 className="font-display text-foreground mb-3 text-xl font-medium">
        {title}
      </h3>
      <ul>
        {articles.map((article, index) => (
          <IndexRow
            accent="var(--brand)"
            article={article}
            density="compact"
            key={article.slug}
            ordinal={index + 1}
            revisedDate={revisedDate}
            showChips={false}
          />
        ))}
      </ul>
    </div>
  );
}

function ReleaseSummary({
  release,
  latest = false,
}: {
  release: ArchiveRelease;
  latest?: boolean;
}) {
  return (
    <span className="text-foreground-subtle flex flex-wrap items-center gap-2 font-mono text-xs">
      <time dateTime={release.date}>{formatDateShort(release.date)}</time> ·{" "}
      {release.added.length} new · {release.revised.length} revised
      <ArchiveDownload local={latest} no={release.no} />
    </span>
  );
}

function FullRelease({
  entities,
  latest,
  release,
}: {
  entities: ArticleEntities;
  latest: boolean;
  release: ArchiveRelease;
}) {
  const { added, date, no, revised } = release;
  const slugs = [...added, ...revised];
  return (
    <section
      className="border-border mt-9 border-t pt-5"
      data-release-number={no}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="font-display text-foreground text-2xl font-medium">
          Issue {no}
        </h2>
        <ReleaseSummary latest={latest} release={release} />
      </div>
      <EditionStatus no={no} slugs={slugs} />
      {slugs.length > 0 && (
        <div className="mt-3">
          <SaveOfflineButton slugs={slugs} />
        </div>
      )}
      <ReleaseArticles entities={entities} slugs={added} title="New articles" />
      <ReleaseArticles
        entities={entities}
        revisedDate={date}
        slugs={revised}
        title="Revised articles"
      />
    </section>
  );
}

export function ArchiveIndex({
  entities,
  releases,
}: {
  entities: ArticleEntities;
  releases: ArchiveRelease[];
}) {
  const recent = releases.slice(0, RECENT_RELEASE_COUNT);
  const older = releases.slice(RECENT_RELEASE_COUNT);
  return (
    <PlatePage
      eyebrowEnd="Plate IV · Archive"
      headerChildren={
        <>
          <p className="font-body text-muted-foreground mt-6 text-base">
            {DESCRIPTION}
          </p>
          <div className="mt-4">
            {recent[0] ? (
              <ArchiveDownload full local no={recent[0].no} />
            ) : null}
          </div>
        </>
      }
      plate="shelf"
      title="Release archive"
      width="index"
    >
      {releases.length === 0 && (
        <p className="text-muted-foreground mt-9">
          No releases are available yet.
        </p>
      )}
      {recent.map((release) => (
        <FullRelease
          entities={entities}
          key={release.no}
          latest={release === recent[0]}
          release={release}
        />
      ))}
      {older.length > 0 && (
        <section className="mt-9">
          <h2 className="font-display text-foreground mb-3 text-2xl font-medium">
            Older releases
          </h2>
          <ul className="border-border border-b">
            {older.map((release) => (
              <li
                className="border-border flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-t py-4"
                data-release-number={release.no}
                key={release.no}
              >
                <span className="font-display text-foreground text-xl">
                  Issue {release.no}
                </span>
                <ReleaseSummary release={release} />
                <EditionStatus
                  no={release.no}
                  slugs={[...release.added, ...release.revised]}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </PlatePage>
  );
}
