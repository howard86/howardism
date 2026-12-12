import { describe, expect, it } from "bun:test";

import type {
  ArticleEntity,
  ArticleMeta,
  Normalise,
} from "@/app/(blog)/articles/service";
import { buildManifestEntries } from "@/app/shelf/manifest.json/route";
import { essays } from "@/lib/editorial/essays";
import { essayReadingKey } from "@/lib/reading-store";

// Cast rather than satisfy ArticleEntity's full shape — this branch must not
// rely on `heroImage`, which a sibling branch removes from the type.
function entity(meta: Partial<ArticleMeta>, slug: string): ArticleEntity {
  return {
    position: 0,
    slug,
    meta: {
      title: "Title",
      description: "d",
      date: "2026-01-01",
      readingTime: 5,
      tag: "Concept",
      ...meta,
    },
  } as ArticleEntity;
}

describe("buildManifestEntries", () => {
  it("includes an archived article, not just visible ones", () => {
    const articles: Normalise<ArticleEntity> = {
      ids: ["alpha", "archived-one"],
      entities: {
        alpha: entity({}, "alpha"),
        "archived-one": entity(
          { title: "Archived One", archived: true },
          "archived-one"
        ),
      },
    };

    const manifest = buildManifestEntries(articles);

    const archived = manifest.find((e) => e.slug === "archived-one");
    expect(archived).toBeDefined();
    expect(archived?.archived).toBe(true);
  });

  it("provides lightweight essay metadata alongside an article with the same slug", () => {
    const [essay] = essays;
    const manifest = buildManifestEntries({
      ids: [essay.id],
      entities: { [essay.id]: entity({ title: "Article" }, essay.id) },
    });

    expect(manifest.find(({ slug }) => slug === essay.id)?.href).toBe(
      `/articles/${essay.id}`
    );
    const key = essayReadingKey(essay.id);
    expect(manifest.find(({ slug }) => slug === key)).toEqual({
      archived: false,
      href: `/essays/${essay.id}`,
      kindPrefix: "S",
      label: "Essay",
      localizedTitle: essay.title,
      readingTime: essay.readingTimeMinutes.en,
      slug: key,
      tags: [],
      title: essay.title.en,
    });
  });
});
