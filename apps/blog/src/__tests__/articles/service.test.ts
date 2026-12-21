import { describe, expect, it } from "bun:test";
import { parseArticleGraph } from "@howardism/article-contract/manifests/graph";
import type { ArticleMeta, ArticleTag } from "@/app/(blog)/articles/service";
import {
  countOpenQuestionsFor,
  getArticleConnections,
  getArticlesByTag,
  getOpenQuestions,
  getSlicedArticles,
  getTagCounts,
  getVisibleArticles,
} from "@/app/(blog)/articles/service";
import rawGraphData from "@/data/article-graph.json";

// Compile-time contract for ArticleMeta, enforced by `bun run type-check`:
// each @ts-expect-error fails the build if the field stops being required or
// the tag union widens.
// @ts-expect-error tag is required
const _missingTag: ArticleMeta = {
  date: "2024-01-01",
  description: "A description",
  imageAlt: "alt text",
  readingTime: 3,
  title: "A title",
};
// @ts-expect-error readingTime is required
const _missingReadingTime: ArticleMeta = {
  date: "2024-01-01",
  description: "A description",
  imageAlt: "alt text",
  tag: "Essay",
  title: "A title",
};
const _outsideTagUnion: ArticleMeta = {
  date: "2024-01-01",
  description: "A description",
  imageAlt: "alt text",
  readingTime: 3,
  // @ts-expect-error "Engineering" is not in ArticleTag
  tag: "Engineering",
  title: "A title",
};

// A slug that the cli-engineer's graph generator is known to produce both
// inbound and outbound edges for, and that is not archived.
const graphData = parseArticleGraph(rawGraphData);
const KNOWN_SLUG =
  Object.entries(graphData.backlinks).find(
    ([, edges]) => edges.length > 0
  )?.[0] ?? Object.keys(graphData.backlinks)[0];

const WIKI_TAGS = ["Concept", "Entity", "Essay", "Index"] as const;

const tagsSet: ReadonlySet<string> = new Set(WIKI_TAGS);

describe("graph-backed service helpers", () => {
  it("getArticleConnections returns backlinks in the graph's recorded order, visible only", async () => {
    const visible = await getVisibleArticles();
    const visibleSlugs = new Set(visible.ids);

    const graphSlugs = (graphData.backlinks[KNOWN_SLUG] ?? []).map(
      (edge) => edge.slug
    );
    const expectedVisible = graphSlugs.filter((slug) => visibleSlugs.has(slug));

    const { backlinks } = await getArticleConnections(KNOWN_SLUG);

    expect(backlinks.length).toBe(expectedVisible.length);
    expect(backlinks.map((link) => link.slug)).toEqual(expectedVisible);
    for (const link of backlinks) {
      expect(visibleSlugs.has(link.slug)).toBe(true);
      const entity = visible.entities[link.slug];
      expect(entity).toBeDefined();
      expect(link.meta).toEqual(entity?.meta as typeof link.meta);
    }
  });

  it("getArticleConnections returns at most five visible related links", async () => {
    const { related } = await getArticleConnections(KNOWN_SLUG);
    expect(related.length).toBeLessThanOrEqual(5);

    const visible = await getVisibleArticles();
    const visibleSlugs = new Set(visible.ids);
    for (const link of related) {
      expect(visibleSlugs.has(link.slug)).toBe(true);
      expect(link.slug).not.toBe(KNOWN_SLUG);
    }
  });

  it("getArticleConnections returns empty arrays for an unknown slug", async () => {
    const unknown = "definitely-not-a-real-slug-xyz";
    const { backlinks, related } = await getArticleConnections(unknown);
    expect(backlinks).toEqual([]);
    expect(related).toEqual([]);
  });
});

describe("countOpenQuestionsFor", () => {
  it("sums questions for matching slugs and ignores duplicates and unknown slugs", () => {
    const concepts = getOpenQuestions();
    const first = concepts.find(({ questions }) => questions.length > 1);
    const second = concepts.find(({ slug }) => slug !== first?.slug);
    if (!(first && second)) {
      throw new Error(
        "Expected at least two concepts, one with multiple questions"
      );
    }

    const slugs = [first.slug, second.slug, first.slug, "unknown-article-slug"];
    expect(countOpenQuestionsFor(slugs.values())).toBe(
      first.questions.length + second.questions.length
    );
    expect(countOpenQuestionsFor([])).toBe(0);
  });
});

describe("tag-aware service helpers", () => {
  it("getArticlesByTag('Entity') returns only Entity-tagged visible articles", async () => {
    const entities = await getArticlesByTag("Entity");

    expect(entities.length).toBeGreaterThan(0);
    for (const entity of entities) {
      expect(entity.meta.tag).toBe("Entity");
      expect(entity.meta.archived).not.toBe(true);
    }
  });

  it("getArticlesByTag returns ArticleEntity items sorted by date desc (inherited from getArticles)", async () => {
    const entries = await getArticlesByTag("Concept");
    for (let i = 1; i < entries.length; i += 1) {
      const previous = new Date(entries[i - 1]?.meta.date ?? "").valueOf();
      const current = new Date(entries[i]?.meta.date ?? "").valueOf();
      expect(previous).toBeGreaterThanOrEqual(current);
    }
  });

  it("getVisibleArticles keeps ids and entities in sync (no archived leak)", async () => {
    const visible = await getVisibleArticles();

    expect(Object.keys(visible.entities).length).toBe(visible.ids.length);
    for (const id of visible.ids) {
      expect(visible.entities[id]).toBeDefined();
    }
    for (const key of Object.keys(visible.entities)) {
      expect(visible.ids).toContain(key);
      expect(visible.entities[key]?.meta.archived).not.toBe(true);
    }
  });

  it("getSlicedArticles keeps ids and entities in sync", async () => {
    const sliced = await getSlicedArticles(3);
    expect(sliced.ids.length).toBe(3);
    expect(Object.keys(sliced.entities).length).toBe(3);
    for (const id of sliced.ids) {
      expect(sliced.entities[id]).toBeDefined();
    }
    for (const key of Object.keys(sliced.entities)) {
      expect(sliced.ids).toContain(key);
    }
  });

  it("getTagCounts sums to the count of visible articles tagged with a wiki tag", async () => {
    const visible = await getVisibleArticles();
    const counts = await getTagCounts();

    let expectedWikiTagged = 0;
    for (const id of visible.ids) {
      const entity = visible.entities[id];
      if (entity && tagsSet.has(entity.meta.tag)) {
        expectedWikiTagged += 1;
      }
    }

    const total = WIKI_TAGS.reduce<number>((acc, tag) => acc + counts[tag], 0);
    expect(total).toBe(expectedWikiTagged);

    for (const tag of WIKI_TAGS) {
      const tagged: ArticleTag = tag;
      const articles = await getArticlesByTag(tagged);
      expect(counts[tagged]).toBe(articles.length);
    }
  });
});
