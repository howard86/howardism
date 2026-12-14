import type { Metadata } from "next";
import Link from "next/link";

import { SaveOfflineButton } from "@/components/offline-actions";
import { env } from "@/config/env";
import { offlineKeys } from "@/lib/offline-keys";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "../_shell/plate-page";
import { IndexRow } from "../articles/index-row";
import { RECENT_RELEASE_COUNT } from "../articles/release-view";
import type { ArticleEntity } from "../articles/service";
import { baseOpenGraph, baseTwitter, feedAlternates } from "../shared-metadata";
import { ArchiveDownload, ArchiveDownloadStatus } from "./archives-links";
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

function ReleaseSummary({ release }: { release: ArchiveRelease }) {
  return (
    <span className="text-foreground-subtle flex flex-wrap items-center gap-2 font-mono text-xs">
      <time dateTime={release.date}>{formatDateShort(release.date)}</time> ·{" "}
      {release.added.length} new · {release.revised.length} revised
    </span>
  );
}

function ReleaseContents({
  entities,
  latest = false,
  release,
}: {
  entities: ArticleEntities;
  latest?: boolean;
  release: ArchiveRelease;
}) {
  const { added, date, no, resolvedCount, revised } = release;
  const slugs = [...added, ...revised];
  const titles = Object.fromEntries(
    slugs.map((slug) => [slug, entities[slug]?.meta.title ?? slug])
  );
  return (
    <>
      <div className="mt-3 space-y-2">
        <ArchiveDownload local={latest} no={no} />
        <EditionStatus no={no} slugs={slugs} titles={titles} />
      </div>
      {slugs.length > 0 ? (
        <div className="mt-3">
          <SaveOfflineButton label={`Save Issue ${no} offline`} slugs={slugs} />
        </div>
      ) : (
        <p className="font-body text-muted-foreground mt-3 text-sm">
          No new or revised public articles in this issue.
          {resolvedCount > 0 &&
            ` This issue recorded ${resolvedCount} resolved ${resolvedCount === 1 ? "question" : "questions"}.`}
        </p>
      )}
      <ReleaseArticles entities={entities} slugs={added} title="New articles" />
      <ReleaseArticles
        entities={entities}
        revisedDate={date}
        slugs={revised}
        title="Revised articles"
      />
    </>
  );
}

function ArchiveInstructions() {
  return (
    <div className="font-body text-muted-foreground mt-3 space-y-2 text-sm">
      <p>
        Issue bundles contain only the new and revised public articles for that
        issue. Each Markdown ZIP contains the full public MDX collection and its
        referenced images as of that issue. The full archive is the latest
        reader snapshot of all public articles available for offline reading.
      </p>
      <p>
        Open{" "}
        <Link
          className="hover:text-brand underline underline-offset-2 transition-colors"
          href="/shelf#offline-reading"
        >
          Shelf
        </Link>{" "}
        and choose <strong>Import .howardism</strong> to add an issue bundle or
        full reader snapshot. Saved counts show which articles are available on
        this device, regardless of the saved revision.
      </p>
    </div>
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
  const signed = Object.keys(offlineKeys).length > 0;
  return (
    <PlatePage
      eyebrowEnd="Plate IV · Archive"
      headerChildren={
        <>
          <p className="font-body text-muted-foreground mt-6 text-base">
            {DESCRIPTION}
          </p>
          {recent[0] ? (
            <>
              {signed && <ArchiveInstructions />}
              <div className="mt-4">
                <ArchiveDownloadStatus />
                <ArchiveDownload full local no={recent[0].no} />
              </div>
            </>
          ) : null}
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
        <section
          className="border-border mt-9 border-t pt-5"
          data-release-number={release.no}
          key={release.no}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <h2 className="font-display text-foreground text-2xl font-medium">
              Issue {release.no}
            </h2>
            <ReleaseSummary release={release} />
          </div>
          <ReleaseContents
            entities={entities}
            latest={release === recent[0]}
            release={release}
          />
        </section>
      ))}
      {older.length > 0 && (
        <section className="mt-9">
          <h2 className="font-display text-foreground mb-3 text-2xl font-medium">
            Older releases
          </h2>
          <ul className="border-border border-b">
            {older.map((release) => (
              <li
                className="border-border border-t py-4"
                data-release-number={release.no}
                key={release.no}
              >
                <details className="group">
                  <summary className="hover:text-brand flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-2 transition-colors [&::-webkit-details-marker]:hidden">
                    <span className="font-display text-xl">
                      <span
                        aria-hidden="true"
                        className="mr-2 inline-block group-open:rotate-90"
                      >
                        ▸
                      </span>
                      Issue {release.no}
                    </span>
                    <ReleaseSummary release={release} />
                  </summary>
                  <ReleaseContents entities={entities} release={release} />
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PlatePage>
  );
}
