import { describe, expect, it } from "bun:test";

import type {
  ArticleEntity,
  ArticleMeta,
  Normalise,
} from "@/app/(blog)/articles/service";
import { buildManifestEntries } from "@/app/shelf/manifest.json/route";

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

  it("marks retired Pages articles as archived while keeping canonical maps available", () => {
    const map = "moc-agent-systems";
    const retired = "wiki-changelog";
    const articles: Normalise<ArticleEntity> = {
      ids: [retired, map],
      entities: { [retired]: entity({}, retired), [map]: entity({}, map) },
    };

    expect(
      buildManifestEntries(articles, true).map(({ archived }) => archived)
    ).toEqual([true, false]);
    expect(
      buildManifestEntries(articles, false).map(({ archived }) => archived)
    ).toEqual([false, false]);
  });

  it("keeps issue membership for archived and retired articles", () => {
    const articles: Normalise<ArticleEntity> = {
      ids: ["alpha", "wiki-changelog", "unlisted", "stray"],
      entities: {
        alpha: entity({ archived: true }, "alpha"),
        "wiki-changelog": entity({}, "wiki-changelog"),
        unlisted: entity({ visibility: "unlisted" }, "unlisted"),
        stray: entity({}, "stray"),
      },
    };
    const entries = buildManifestEntries(articles, true, [
      { no: 1, new: ["alpha", "unlisted"], revised: [] },
      {
        no: 2,
        new: ["wiki-changelog"],
        revised: ["alpha", "wiki-changelog"],
      },
    ]);
    expect(
      entries.map(({ archived, issues }) => ({ archived, issues }))
    ).toEqual([
      { archived: true, issues: [1, 2] },
      { archived: true, issues: [2] },
      { archived: true, issues: undefined },
      { archived: false, issues: undefined },
    ]);
  });
});
