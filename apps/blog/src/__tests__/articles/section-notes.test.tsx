import { afterEach, beforeEach, expect, it, mock, spyOn } from "bun:test";
import { parseJournal } from "@howardism/article-contract/manifests";
import { cleanup, render, screen } from "@testing-library/react";

import { SectionNotes } from "@/app/(blog)/articles/section-notes";
import type { ArticleHeading, Locale } from "@/app/(blog)/articles/service";
import * as articles from "@/app/(blog)/articles/service";

const currentHeading: ArticleHeading = {
  depth: 2,
  id: "première-étape",
  text: "First section",
};
const nextHeading: ArticleHeading = {
  depth: 2,
  id: "second-section",
  text: "Second section",
};
const { paths } = parseJournal({
  featuredEssays: [],
  paths: [
    {
      id: "read-in-order",
      title: { en: "Reading in order", "zh-TW": "依序閱讀" },
      steps: [
        {
          slug: "first-article",
          sectionId: currentHeading.id,
          note: { en: "Read the definition.", "zh-TW": "先閱讀定義。" },
        },
        {
          slug: "second-article",
          sectionId: nextHeading.id,
          note: { en: "Compare the examples.", "zh-TW": "比較這些範例。" },
        },
      ],
    },
  ],
});

const article = {
  headings: [nextHeading],
  meta: { title: "Second article" },
};
const translatedArticle = {
  headings: [{ ...nextHeading, text: "第二節" }],
  meta: { title: "第二篇文章" },
};

function fixture() {
  const loadArticle = mock(async (_slug: string, locale: Locale) =>
    locale === "en" ? article : translatedArticle
  );
  return {
    headings: [currentHeading],
    loadArticle,
    locale: "en" as const,
    paths,
    slug: "first-article",
  };
}

beforeEach(() => {
  spyOn(articles, "isHiddenArticleSlug").mockReturnValue(false);
  spyOn(articles, "hasTranslation").mockReturnValue(false);
  spyOn(articles, "isTranslationStale").mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  mock.restore();
});

it("renders curated notes next to an H2 link and previews the immediate next section", async () => {
  const props = fixture();
  render(await SectionNotes(props));

  expect(
    screen.getByRole("complementary", { name: "Reading path notes" })
  ).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "First section" }).getAttribute("href")
  ).toBe("#premi%C3%A8re-%C3%A9tape");
  expect(screen.getByText("Reading in order")).toBeTruthy();
  expect(screen.getByText("Read the definition.")).toBeTruthy();
  expect(screen.getByText("Compare the examples.")).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "Second article · Second section" })
      .getAttribute("href")
  ).toBe("/articles/second-article#second-section");
  expect(props.loadArticle).toHaveBeenCalledWith("second-article", "en");
});

it("shows a localized note and links to a verified H2 in the translated article", async () => {
  spyOn(articles, "hasTranslation").mockReturnValue(true);
  const props = fixture();
  render(
    await SectionNotes({
      ...props,
      headings: [{ ...currentHeading, text: "第一節" }],
      locale: "zh-TW",
    })
  );

  expect(screen.getByText("依序閱讀")).toBeTruthy();
  expect(screen.getByText("先閱讀定義。")).toBeTruthy();
  expect(screen.getByText("比較這些範例。")).toBeTruthy();
  expect(screen.getByRole("link", { name: "第一節" })).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "第二篇文章 · 第二節" })
      .getAttribute("href")
  ).toBe("/zh-TW/articles/second-article#second-section");
  expect(props.loadArticle).toHaveBeenCalledTimes(1);
  expect(props.loadArticle).toHaveBeenCalledWith("second-article", "zh-TW");
});

it.each(["missing translation", "stale translation", "missing translated H2"])(
  "links to English when there is a %s",
  async (reason) => {
    const props = fixture();
    spyOn(articles, "hasTranslation").mockReturnValue(
      reason !== "missing translation"
    );
    spyOn(articles, "isTranslationStale").mockReturnValue(
      reason === "stale translation"
    );
    if (reason === "missing translated H2") {
      props.loadArticle.mockResolvedValueOnce({
        ...translatedArticle,
        headings: [{ ...nextHeading, depth: 3 }],
      });
    }

    render(await SectionNotes({ ...props, locale: "zh-TW" }));
    const link = screen.getByRole("link", {
      name: "Second article · Second section",
    });
    expect(link.getAttribute("href")).toBe(
      "/articles/second-article#second-section"
    );
    expect(link.getAttribute("hreflang")).toBe("en");
    expect(screen.getByText("比較這些範例。")).toBeTruthy();
  }
);

it.each(["first-article", "second-article"])(
  "hides the whole path when %s is unlisted",
  async (hiddenSlug) => {
    const props = fixture();
    const hidden = spyOn(articles, "isHiddenArticleSlug").mockImplementation(
      (slug, publicOnly) => slug === hiddenSlug && publicOnly === true
    );
    expect(await SectionNotes(props)).toBeNull();
    expect(hidden).toHaveBeenCalledWith(hiddenSlug, true);
    expect(props.loadArticle).not.toHaveBeenCalled();
  }
);

it("renders nothing for empty paths, unmatched articles or an H3 with the same ID", async () => {
  const props = fixture();
  expect(await SectionNotes({ ...props, paths: [] })).toBeNull();
  expect(await SectionNotes({ ...props, slug: "unknown-article" })).toBeNull();
  expect(
    await SectionNotes({
      ...props,
      headings: [{ ...currentHeading, depth: 3 }],
    })
  ).toBeNull();
  expect(props.loadArticle).not.toHaveBeenCalled();
});

it("surfaces article loading failures and omits previews without the H2", async () => {
  const props = fixture();
  props.loadArticle
    .mockRejectedValueOnce(new Error("Missing article"))
    .mockResolvedValueOnce({ ...article, headings: [] });

  await expect(SectionNotes(props)).rejects.toThrow("Missing article");
  render(await SectionNotes(props));
  expect(screen.getByText("Read the definition.")).toBeTruthy();
  expect(screen.queryByText("Next step")).toBeNull();
  expect(screen.queryByText("Compare the examples.")).toBeNull();
});

it("renders the last step without a next-step preview", async () => {
  const props = fixture();
  render(
    await SectionNotes({
      ...props,
      headings: [nextHeading],
      slug: "second-article",
    })
  );
  expect(screen.getByText("Compare the examples.")).toBeTruthy();
  expect(screen.queryByText("Next step")).toBeNull();
  expect(props.loadArticle).not.toHaveBeenCalled();
});
