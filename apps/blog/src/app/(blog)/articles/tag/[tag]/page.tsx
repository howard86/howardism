import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { OG_IMAGE_SIZE } from "@/app/constants";
import { formatDateShort } from "@/utils/time";

import { PlatePage } from "../../../_shell/plate-page";
import { buildPageMetadata } from "../../../shared-metadata";
import { ArticlesTable } from "../../articles-table";
import { describeEntityGroup, groupEntityArticles } from "../../entity-groups";
import { countOpenQuestionsFor, getNavigableTagSet } from "../../service";
import {
  getSectionArticles,
  resolveTagSection,
  TAG_SECTIONS,
} from "../../tag-sections";

interface TagPageParams {
  tag: string;
}

interface TagPageProps {
  params: Promise<TagPageParams>;
}

export const dynamic = "error";
export const dynamicParams = false;

export function generateStaticParams(): TagPageParams[] {
  return TAG_SECTIONS.map((section) => ({ tag: section.slug }));
}

export async function generateMetadata({
  params,
}: TagPageProps): Promise<Metadata> {
  const { tag } = await params;
  const section = resolveTagSection(tag);
  if (!section) {
    return { title: "Not found" };
  }
  const path = `/articles/tag/${section.slug}`;
  const title = section.metaTitle;
  return buildPageMetadata({
    path,
    title,
    description: section.metaDescription,
    image: { ...OG_IMAGE_SIZE, url: `${path}/share.png`, alt: title },
  });
}

export default async function TagPage({ params }: TagPageProps) {
  const { tag } = await params;
  const section = resolveTagSection(tag);
  if (!section) {
    notFound();
  }

  const [articles, navigable] = await Promise.all([
    getSectionArticles(section),
    getNavigableTagSet(),
  ]);
  const domains = new Set(
    articles.map(({ meta }) => meta.domain).filter(Boolean)
  );
  const openCount = countOpenQuestionsFor(articles.map(({ slug }) => slug));
  const newestDate = articles.at(0)?.meta.date;

  return (
    <PlatePage
      headerData={[
        ["Pieces", String(articles.length)],
        ["Section", section.title],
        ["Domains", String(domains.size)],
        ["Open Qs", String(openCount)],
        ["Newest", newestDate ? formatDateShort(newestDate) : "—"],
      ]}
      plate="articles"
      title={`${section.title},`}
      titleAccent="filed."
      width="wide"
    >
      <p className="font-body text-muted-foreground mt-10 mb-12 max-w-[60ch] text-[15px] leading-[1.6]">
        {section.intro}
      </p>

      {section.slug === "entity" ? (
        <div className="flex flex-col gap-12">
          {groupEntityArticles(articles).map((group) => (
            <ArticlesTable
              articles={group.articles}
              key={group.label ?? "ungrouped"}
              navigable={navigable}
              srCaption={describeEntityGroup(group)}
              title={group.label}
            />
          ))}
        </div>
      ) : (
        <ArticlesTable
          articles={articles}
          navigable={navigable}
          srCaption={`${section.title} articles, sorted by date, newest first.`}
        />
      )}
    </PlatePage>
  );
}
