import Link from "next/link";

import { SaveOfflineButton } from "@/components/offline-actions";
import { offlineKeys } from "@/lib/offline-keys";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "../_shell/plate-page";
import { IndexRow } from "../articles/index-row";
import { RECENT_RELEASE_COUNT } from "../articles/release-view";
import type { ArticleEntity } from "../articles/service";
import { BrowseInvitation } from "../browse-invitation";
import { buildPageMetadata } from "../shared-metadata";
import { ArchiveDownload, ArchiveDownloadStatus } from "./archives-links";
import { EditionStatus } from "./edition-status";
import { IssueVolumes } from "./issue-volumes";
import { OlderIssue } from "./older-issue";
import type { ArchiveRelease } from "./release-archive";

const DESCRIPTION = "Browse the articles published or revised in each release.";

export const archiveIndexMetadata = buildPageMetadata({
  path: "/archive",
  title: "Wiki Release Archive",
  description:
    "See which wiki articles each issue added or revised, and browse offline editions.",
});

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
      <ul className="[&_.index-title:hover]:text-foreground [&_.index-meta]:text-xs [&_.index-title:hover]:underline">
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
      {slugs.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          <SaveOfflineButton label={`Save Issue ${no} offline`} slugs={slugs} />
          <EditionStatus no={no} slugs={slugs} titles={titles} />
        </div>
      ) : (
        <p className="font-body text-muted-foreground mt-3 text-sm">
          No new or revised public articles in this issue.
          {resolvedCount > 0 &&
            ` This issue recorded ${resolvedCount} resolved ${resolvedCount === 1 ? "question" : "questions"}.`}
        </p>
      )}
      <ArchiveDownload local={latest} no={no} showImport={!latest} />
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

function ArchiveInstructions({ no }: { no: number }) {
  return (
    <section
      className="border-border mt-3 flex scroll-mt-20 flex-wrap items-baseline gap-x-6 border-t pt-3"
      id="downloads"
    >
      <h2 className="font-display text-foreground text-2xl font-medium max-lg:sr-only">
        Read offline
      </h2>
      <ArchiveDownloadStatus />
      <div className="flex flex-wrap items-start gap-x-6 gap-y-1">
        <ArchiveDownload full local no={no} />
        <Link
          className="text-foreground inline-flex min-h-11 items-center py-2 text-sm font-medium underline-offset-4 hover:decoration-2"
          href="/shelf#offline-reading"
        >
          <span className="underline">Import on Shelf</span>
          <span aria-hidden="true" className="ml-2">
            →
          </span>
        </Link>
      </div>
      <details className="text-muted-foreground max-w-[65ch] text-base leading-relaxed">
        <summary className="hover:text-foreground min-h-11 cursor-pointer py-2 font-medium">
          Which format should I choose?
        </summary>
        <p>
          Download the full archive, then import the .howardism file on your
          shelf.
        </p>
        <p className="mt-2">
          Save an issue directly in this browser, or download its new and
          revised articles as a .howardism file for another device.
        </p>
        <p className="mt-2">
          After importing an older issue, check the Offline reading list on
          Shelf for its articles. Newer saved copies are kept. Shelf marks
          removed articles as archived once it has a newer site catalog that
          omits them.
        </p>
        <p className="mt-2">
          Each Markdown ZIP contains the full public MDX collection and its
          referenced images. Unzip it separately. Shelf only imports .howardism
          files.
        </p>
        <p className="mt-2">
          Saved counts cover currently public articles, regardless of the saved
          revision.
        </p>
      </details>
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
  const signed = Object.keys(offlineKeys).length > 0;
  return (
    <PlatePage
      header="collection"
      headerChildren={
        <>
          <p className="font-body text-muted-foreground mt-3 hidden text-lg leading-normal sm:block">
            {DESCRIPTION}
          </p>
          {recent[0] !== undefined &&
            (signed ? (
              <ArchiveInstructions no={recent[0].no} />
            ) : (
              <ArchiveDownloadStatus />
            ))}
        </>
      }
      plate="shelf"
      title="Release archive"
      width="index"
    >
      <IssueVolumes entities={entities} releases={releases} />
      {releases.length === 0 && (
        <BrowseInvitation>
          No releases are available yet. You can browse individual notes by
          topic or reading time.
        </BrowseInvitation>
      )}
      {recent.map((release) => (
        <section
          className="border-border target:bg-secondary mt-9 scroll-mt-20 border-t pt-5 first-of-type:mt-0"
          data-release-number={release.no}
          id={`issue-${release.no}`}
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
                className="border-border target:bg-secondary scroll-mt-20 border-t py-4"
                data-release-number={release.no}
                id={`issue-${release.no}`}
                key={release.no}
              >
                <OlderIssue
                  id={`issue-${release.no}`}
                  summary={
                    <>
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
                    </>
                  }
                >
                  <ReleaseContents entities={entities} release={release} />
                </OlderIssue>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PlatePage>
  );
}
