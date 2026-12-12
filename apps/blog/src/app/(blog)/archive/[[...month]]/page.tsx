import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { InternalLink } from "@/components/internal-link";
import { SaveOfflineButton } from "@/components/offline-actions";
import { env } from "@/config/env";

import { PlatePage } from "../../_shell/plate-page";
import { IndexRow } from "../../articles/index-row";
import type { ArticleEntity } from "../../articles/service";
import {
  baseOpenGraph,
  baseTwitter,
  feedAlternates,
} from "../../shared-metadata";
import { getMonthlyArchive } from "../archive-data";
import { ArchiveIndex, archiveIndexMetadata } from "../archive-index";
import { ArchiveDownload } from "../archives-links";
import { formatArchiveMonth } from "../monthly-archive";

interface ArchiveParams {
  month?: string[];
}

interface ArchivePageProps {
  params: Promise<ArchiveParams>;
}

export const dynamic = "error";
export const dynamicParams = false;

export async function generateStaticParams(): Promise<ArchiveParams[]> {
  const { months } = await getMonthlyArchive();
  return [{ month: [] }, ...months.map(({ month }) => ({ month: [month] }))];
}

export async function generateMetadata({
  params,
}: ArchivePageProps): Promise<Metadata> {
  const { month: segments = [] } = await params;
  const [month] = segments;
  if (segments.length === 0) {
    return archiveIndexMetadata;
  }
  if (segments.length !== 1) {
    return {};
  }
  const { months } = await getMonthlyArchive();
  if (!months.some((entry) => entry.month === month)) {
    return {};
  }
  const title = `${formatArchiveMonth(month)} archive`;
  const url = `${env.NEXT_PUBLIC_DOMAIN_NAME}/archive/${month}`;
  return {
    title,
    alternates: { canonical: url, types: feedAlternates },
    openGraph: { ...baseOpenGraph, title, url },
    twitter: baseTwitter,
  };
}

function MonthArticles({
  title,
  articles,
}: {
  title: string;
  articles: ArticleEntity[];
}) {
  if (articles.length === 0) {
    return null;
  }
  return (
    <section className="mt-9">
      <h2 className="font-display text-foreground mb-3 text-2xl font-medium">
        {title}
      </h2>
      <ul>
        {articles.map((article, index) => (
          <IndexRow
            accent="var(--brand)"
            article={article}
            density="compact"
            key={article.slug}
            ordinal={index + 1}
            showChips={false}
          />
        ))}
      </ul>
    </section>
  );
}

export default async function ArchivePage({ params }: ArchivePageProps) {
  const { month: segments = [] } = await params;
  const [month] = segments;
  if (segments.length === 0) {
    return ArchiveIndex();
  }
  if (segments.length !== 1) {
    notFound();
  }
  const { entities, months } = await getMonthlyArchive();
  const entry = months.find((item) => item.month === month);
  if (!entry) {
    notFound();
  }
  const articlesFor = (slugs: string[]) =>
    slugs
      .map((slug) => entities[slug])
      .filter((article): article is ArticleEntity => article !== undefined);

  return (
    <PlatePage
      eyebrowEnd="Plate IV · Archive"
      headerChildren={
        <>
          <InternalLink
            className="text-brand hover:text-foreground mt-6 inline-block font-mono text-[11px] tracking-[0.16em] uppercase transition-colors"
            href="/archive"
          >
            ← All months
          </InternalLink>
          <div className="mt-4 flex flex-wrap items-start gap-3">
            <SaveOfflineButton slugs={[...entry.added, ...entry.revised]} />
            <ArchiveDownload month={month} />
          </div>
        </>
      }
      plate="shelf"
      title={formatArchiveMonth(month)}
      width="index"
    >
      <MonthArticles articles={articlesFor(entry.added)} title="New articles" />
      <MonthArticles
        articles={articlesFor(entry.revised)}
        title="Revised articles"
      />
    </PlatePage>
  );
}
