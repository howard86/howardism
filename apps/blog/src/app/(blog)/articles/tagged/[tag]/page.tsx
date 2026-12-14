import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { env } from "@/config/env";
import { humanizeTag } from "@/utils/humanize-tag";
import { taggedHref } from "@/utils/tagged-href";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "../../../_shell/plate-page";
import {
  baseOpenGraph,
  baseTwitter,
  feedAlternates,
} from "../../../shared-metadata";
import { ArticlesTable } from "../../articles-table";
import {
  countOpenQuestionsFor,
  getNavigableTagSet,
  getNavigableTags,
  getTaggedArticles,
} from "../../service";

interface TaggedPageParams {
  tag: string;
}

interface TaggedPageProps {
  params: Promise<TaggedPageParams>;
}

export const dynamic = "error";
export const dynamicParams = false;

export async function generateStaticParams(): Promise<TaggedPageParams[]> {
  const tags = await getNavigableTags();
  return tags.map((tag) => ({ tag }));
}

export async function generateMetadata({
  params,
}: TaggedPageProps): Promise<Metadata> {
  const { tag } = await params;
  const navigable = await getNavigableTagSet();
  if (!navigable.has(tag)) {
    return { title: "Not found" };
  }
  const label = humanizeTag(tag);
  const url = `${env.NEXT_PUBLIC_DOMAIN_NAME}${taggedHref(tag)}`;
  return {
    title: label,
    description: `Articles tagged ${label} from the Howardism wiki.`,
    alternates: { canonical: url, types: feedAlternates },
    openGraph: { ...baseOpenGraph, url },
    twitter: baseTwitter,
  };
}

export default async function TaggedPage({ params }: TaggedPageProps) {
  const { tag } = await params;
  const navigable = await getNavigableTagSet();
  if (!navigable.has(tag)) {
    notFound();
  }

  const label = humanizeTag(tag);
  const articles = await getTaggedArticles(tag);
  const domains = new Set(
    articles.map(({ meta }) => meta.domain).filter(Boolean)
  );
  const openCount = countOpenQuestionsFor(articles.map(({ slug }) => slug));
  const newestDate = articles.at(0)?.meta.date;

  return (
    <PlatePage
      headerData={[
        ["Notes", String(articles.length)],
        ["Tag", label],
        ["Domains", String(domains.size)],
        ["Open Qs", String(openCount)],
        ["Newest", newestDate ? formatDateShort(newestDate) : "—"],
      ]}
      plate="articles"
      title={`${label},`}
      titleAccent="tagged."
      width="wide"
    >
      <p className="font-body text-muted-foreground mt-10 mb-12 max-w-[60ch] text-[15px] leading-[1.6]">
        Every article tagged <em>{label.toLowerCase()}</em>, newest first.
      </p>

      <ArticlesTable
        articles={articles}
        navigable={navigable}
        srCaption={`Articles tagged ${label}, sorted by date, newest first.`}
      />
    </PlatePage>
  );
}
