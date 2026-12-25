import { HERO_VARIANT_WIDTHS } from "@howardism/article-contract/hero";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";

import { DomainLabel } from "@/components/howardism/domain-label";
import { InternalLink } from "@/components/internal-link";
import { SaveButton } from "@/components/save-button";

import { importHeroVariant } from "./articles/hero-variant";
import { importArticleModule } from "./articles/render-article";
import type { ArticleEntity, Normalise } from "./articles/service";
import { isHiddenArticle } from "./articles/service";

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
      className="px-gutter pt-5 pb-10 md:pt-7 md:pb-12"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-2">
        <h2
          className="font-display text-foreground text-[clamp(1.6rem,7.6vw,2.5rem)] leading-tight font-normal tracking-[-0.035em]"
          id="latest-notes"
        >
          Latest notes
        </h2>
        <InternalLink
          aria-label="Release archive →"
          className="text-brand hover:text-foreground inline-flex min-h-11 items-center gap-2 text-base font-medium no-underline transition-colors"
          href="/archive"
        >
          Release archive{" "}
          <HugeiconsIcon
            aria-hidden="true"
            className="size-5"
            icon={ArrowRight02Icon}
          />
        </InternalLink>
      </div>
      <ul className="m-0 grid list-none gap-5 p-0 md:grid-cols-3 md:gap-7">
        {notes.map(({ article: { slug, meta }, image }) => (
          <li className="relative min-w-0" key={slug}>
            <article>
              <InternalLink
                className="group text-foreground hover:text-brand grid grid-cols-[minmax(0,1fr)_30%] content-start items-start gap-x-4 gap-y-2 rounded-lg no-underline transition-colors md:block"
                href={`/articles/${slug}`}
              >
                <div className="bg-card col-start-2 row-span-2 overflow-hidden rounded-lg md:mb-3.5">
                  <Image
                    alt=""
                    className="aspect-square w-full object-cover motion-safe:transition-transform motion-safe:duration-300 group-hover:motion-safe:scale-[1.035] md:aspect-[2.15/1]"
                    height={450}
                    src={image}
                    unoptimized
                    width={800}
                  />
                </div>
                <h3 className="font-display col-start-1 row-start-1 text-[clamp(1.2rem,2vw,1.55rem)] leading-[1.2] font-medium tracking-[-0.02em] wrap-anywhere group-focus-visible:underline">
                  {meta.title}
                </h3>
                <div className="text-muted-foreground col-start-1 row-start-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono text-xs md:mt-3">
                  <span>
                    {meta.domain ? (
                      <DomainLabel domain={meta.domain} size={7} />
                    ) : (
                      meta.tag
                    )}
                  </span>
                  {meta.readingTime > 0 && (
                    <span>{meta.readingTime} min read</span>
                  )}
                </div>
              </InternalLink>
              <SaveButton
                className="bg-background absolute top-2 right-2 size-9"
                slug={slug}
              />
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
