import { HERO_VARIANT_WIDTHS } from "@howardism/article-contract/hero";
import Image from "next/image";

import { DomainLabel } from "@/components/howardism/domain-label";
import { InternalLink } from "@/components/internal-link";
import { SaveButton } from "@/components/save-button";

import { importHeroVariant } from "./articles/hero-variant";
import { importArticleModule } from "./articles/render-article";
import type { ArticleEntity, Normalise } from "./articles/service";
import { isHiddenArticle } from "./articles/service";
import { SectionHeading } from "./section-heading";

const NOTE_COUNT = 3;

async function loadNote(article: ArticleEntity) {
  const { slug } = article;
  const image = await importHeroVariant(slug, HERO_VARIANT_WIDTHS[0]);
  return {
    article,
    image: image ?? (await importArticleModule(slug, "en")).heroImage,
  };
}

export function selectLatestNotes(visible: Normalise<ArticleEntity>) {
  const notes: ArticleEntity[] = [];
  for (const slug of visible.ids) {
    const article = visible.entities[slug];
    if (
      article &&
      article.meta.tag !== "Index" &&
      !isHiddenArticle(article.meta, true)
    ) {
      notes.push(article);
    }
    if (notes.length === NOTE_COUNT) {
      break;
    }
  }
  return notes;
}

export function latestNotes(visible: Normalise<ArticleEntity>) {
  return Promise.all(selectLatestNotes(visible).map(loadNote));
}

export function LatestNotes({
  notes,
}: {
  notes: Awaited<ReturnType<typeof latestNotes>>;
}) {
  if (!notes.length) {
    return null;
  }
  return (
    <section
      aria-labelledby="latest-notes"
      className="px-gutter pt-5 pb-8 md:pt-7 md:pb-12"
    >
      <SectionHeading
        action="All articles"
        href="/articles"
        id="latest-notes"
        title="Latest notes"
      />
      <ul className="m-0 grid list-none gap-5 p-0 md:grid-cols-3 md:gap-6 lg:gap-7 [&>li:first-child]:[--paper:#f8dabe] [&>li:nth-child(2)]:[--paper:#d1e6ed] [&>li:nth-child(3)]:[--paper:#dbe5cb]">
        {notes.map(({ article: { slug, meta }, image }) => (
          <li
            className="border-border min-w-0 border-b pb-5 last:border-0 last:pb-0 md:border-0 md:pb-0"
            key={slug}
          >
            <article className="relative grid grid-cols-[minmax(0,1fr)_30%] grid-rows-[auto_1fr] gap-x-4 md:block">
              <InternalLink
                className="group text-foreground hover:text-brand col-start-1 col-end-3 row-start-1 row-end-3 grid grid-cols-subgrid grid-rows-subgrid items-start rounded-lg no-underline transition-colors md:block"
                href={`/articles/${slug}`}
              >
                <div className="col-start-2 row-span-2 row-start-1 overflow-hidden rounded-lg bg-(--paper) md:mb-3.5">
                  <Image
                    alt=""
                    className="aspect-square w-full object-cover mix-blend-multiply motion-safe:transition-transform motion-safe:duration-300 group-hover:motion-safe:scale-[1.035] md:aspect-[2.15/1]"
                    height={450}
                    src={image}
                    unoptimized
                    width={800}
                  />
                </div>
                <h3 className="font-display col-start-1 row-start-1 text-[clamp(1.2rem,2vw,1.55rem)] leading-[1.2] font-medium tracking-[-0.02em] wrap-anywhere group-focus-visible:underline">
                  {meta.title}
                </h3>
              </InternalLink>
              <div className="font-interface text-muted-foreground relative col-start-1 row-start-2 mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 self-start text-[13px] font-medium">
                {meta.domain ? (
                  <InternalLink
                    className="hover:text-brand relative inline-flex items-center py-1 no-underline hover:underline hover:underline-offset-4"
                    href={`/articles/domain/${meta.domain}`}
                  >
                    <DomainLabel domain={meta.domain} size={7} />
                  </InternalLink>
                ) : (
                  <span>{meta.tag}</span>
                )}
                {meta.readingTime > 0 && (
                  <span className="text-foreground-subtle">
                    {meta.readingTime} min read
                  </span>
                )}
              </div>
              <SaveButton
                className="bg-background text-foreground hover:text-brand absolute top-1.5 right-1.5 size-9 shadow-sm sm:top-3 sm:right-3"
                slug={slug}
              />
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
