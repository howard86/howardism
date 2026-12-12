import { expect, test } from "bun:test";
import type {
  ArticleEntity,
  ArticleHeading,
  ArticleMeta,
  Normalise,
} from "@/app/(blog)/articles/service";
import type { PathHeadings } from "./model";
import {
  buildConceptGroups,
  buildEssays,
  buildJournalArticles,
  buildPaths,
  buildSources,
} from "./model";

function visibleArticle(
  slug: string,
  tag: ArticleMeta["tag"],
  domain?: ArticleMeta["domain"]
): ArticleEntity {
  return {
    dateMs: 0,
    meta: {
      date: "2026-01-01",
      description: "*Readable* description.",
      domain,
      imageAlt: "",
      readingTime: 5,
      tag,
      title: slug,
    },
    position: 0,
    slug,
    sourceHash: "",
  };
}

const entries = [
  visibleArticle("recent-essay", "Essay"),
  visibleArticle("systems", "Concept", "agent-systems"),
  visibleArticle("featured-essay", "Essay", "agent-systems"),
  visibleArticle("alignment", "Concept", "alignment-and-safety"),
  visibleArticle("third-essay", "Essay"),
  visibleArticle("isolated-concept", "Concept"),
];
const visible: Normalise<ArticleEntity> = {
  ids: entries.map(({ slug }) => slug),
  entities: Object.fromEntries(
    entries
      .concat(visibleArticle("hidden", "Concept", "agent-systems"))
      .map((entry) => [entry.slug, entry])
  ),
};
const articles = buildJournalArticles(visible, [
  {
    date: "2026-01-01",
    description: "繁體中文摘要",
    slug: "featured-essay",
    title: "精選文章的譯文",
  },
  {
    date: "2026-01-01",
    description: "Hidden",
    slug: "hidden",
    title: "Hidden translation",
  },
]);

test("resolves featured essays in order and leaves other visible essays in reader order", () => {
  const { featured, remaining } = buildEssays(articles, [
    "missing",
    "third-essay",
    "systems",
    "featured-essay",
    "hidden",
    "third-essay",
  ]);
  expect(featured.map(({ slug }) => slug)).toEqual([
    "third-essay",
    "featured-essay",
  ]);
  expect(remaining.map(({ slug }) => slug)).toEqual(["recent-essay"]);
  expect(featured[1]).toMatchObject({
    description: "Readable description.",
    translatedTitle: "精選文章的譯文",
  });
  expect(articles.has("hidden")).toBe(false);
});

test("keeps every visible concept, cross-domain direction, and only visible concept questions", () => {
  const groups = buildConceptGroups(
    articles,
    {
      alignment: [
        { slug: "systems", count: 2 },
        { slug: "featured-essay", count: 1 },
        { slug: "hidden", count: 1 },
      ],
      hidden: [{ slug: "systems", count: 1 }],
      systems: [{ slug: "alignment", count: 1 }],
    },
    ["systems", "hidden"].map((slug) => ({
      domain: "agent-systems",
      questions: [{ kind: "now", text: "How?" }],
      resolved: ["Resolved"],
      slug,
      title: slug,
    }))
  );
  expect(groups.map(({ domain }) => domain)).toEqual([
    "agent-systems",
    "alignment-and-safety",
    "uncategorized",
  ]);
  expect(groups[0].questionCount).toBe(1);
  expect(groups[0].concepts[0].incoming.map(({ slug }) => slug)).toEqual([
    "alignment",
  ]);
  expect(groups[0].concepts[0].outgoing.map(({ slug }) => slug)).toEqual([
    "alignment",
  ]);
  expect(groups[1].concepts[0].incoming.map(({ slug }) => slug)).toEqual([
    "systems",
  ]);
  expect(groups[2].concepts[0]).toMatchObject({
    incoming: [],
    outgoing: [],
    slug: "isolated-concept",
  });
});

test("drops sources without a visible citation and counts each visible citing article once", () => {
  expect(
    buildSources(articles, [
      { citedBy: ["hidden"], kind: "Note", title: "Private source" },
      {
        citedBy: ["hidden", "systems", "systems", "featured-essay"],
        kind: "Paper",
        title: "Visible source",
      },
    ]).map(({ articles: citations, title }) => [
      title,
      citations.map(({ slug }) => slug),
    ])
  ).toEqual([["Visible source", ["systems", "featured-essay"]]]);
});

const note = { en: "Read this first.", "zh-TW": "先讀這一段。" };
const original: ArticleHeading[] = [
  { depth: 2, id: "intro", text: "Introduction" },
  { depth: 3, id: "example", text: "Example" },
];
const translated: ArticleHeading[] = [
  { depth: 2, id: "介紹", text: "介紹" },
  { depth: 3, id: "範例", text: "範例" },
];
const path = {
  id: "curated-path",
  title: { en: "Curated path", "zh-TW": "精選閱讀路徑" },
  steps: [
    { note, sectionId: "intro", slug: "featured-essay" },
    { note, sectionId: "intro", slug: "recent-essay" },
  ],
};

test("resolves complete paths and drops paths with hidden or missing steps", () => {
  const headings = new Map<string, PathHeadings>([
    ["featured-essay", { en: original, translated }],
    ["recent-essay", { en: original, translated }],
    ["hidden", { en: original }],
  ]);
  const paths = buildPaths(
    articles,
    [
      path,
      ...[
        { note, sectionId: "intro", slug: "hidden" },
        { note, sectionId: "absent", slug: "featured-essay" },
        { note, sectionId: "example", slug: "featured-essay" },
      ].map((step) => ({ ...path, steps: [step, path.steps[1]] })),
    ],
    headings
  );
  expect(paths).toHaveLength(1);
  expect(paths[0].steps.map(({ article }) => article.slug)).toEqual([
    "featured-essay",
    "recent-essay",
  ]);
  expect(paths[0].steps[0]).toMatchObject({
    note,
    section: { id: "intro", title: "Introduction" },
  });
  expect(paths[0].steps[1].translatedSection).toBeUndefined();
});

test.each([{ translated }, { translated: translated.slice(0, 1) }])(
  "falls back when the localized outline cannot resolve the section",
  (heading) => {
    const [resolved] = buildPaths(
      articles,
      [path],
      new Map([
        ["featured-essay", { en: original, ...heading }],
        ["recent-essay", { en: original }],
      ])
    );
    expect(resolved.steps[0].section.id).toBe("intro");
    expect(resolved.steps[0].translatedSection).toBeUndefined();
  }
);

test("recognizes a shared section ID even if the translation outline has drifted", () => {
  const [resolved] = buildPaths(
    articles,
    [path],
    new Map([
      [
        "featured-essay",
        {
          en: original,
          translated: [{ depth: 2, id: "intro", text: "介紹" }],
        },
      ],
      ["recent-essay", { en: original }],
    ])
  );
  expect(resolved.steps[0].translatedSection).toEqual({
    id: "intro",
    title: "介紹",
  });
});
