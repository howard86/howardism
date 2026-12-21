import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import * as manifests from "@howardism/article-contract/manifests";
import * as articles from "@/app/(blog)/articles/service";
import { GET } from "@/app/api/search/paths.json/route";
import journalData from "@/data/journal.json";
import searchIndex from "@/data/search-index.json";

const title = { en: "Reading path", "zh-TW": "閱讀路徑" };
const note = { en: "Read this section first", "zh-TW": "先讀本節" };
const { parseJournal } = manifests;

function stepsFromIndex() {
  return searchIndex.entries.slice(0, 2).map(({ slug }) => ({
    slug,
    sectionId: "intro",
    note,
  }));
}

afterEach(() => {
  mock.restore();
});

describe("Search paths feed", () => {
  it("accepts the empty manifest", async () => {
    spyOn(manifests, "parseJournal").mockReturnValueOnce(
      parseJournal({ featuredEssays: [], paths: [] })
    );

    const response = GET();
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual([]);
  });

  it("serves only paths from the prepared manifest, with one note per step", async () => {
    const [first, second] = stepsFromIndex();
    const secondNote = { en: "Read this section next", "zh-TW": "接著讀本節" };
    spyOn(articles, "isHiddenArticleSlug").mockReturnValue(false);
    const parse = spyOn(manifests, "parseJournal").mockReturnValueOnce(
      parseJournal({
        featuredEssays: [],
        paths: [
          {
            id: "prepared-path",
            title,
            steps: [first, { ...second, note: secondNote }],
          },
        ],
      })
    );

    const response = GET();
    expect(response.ok).toBe(true);
    expect(parse).toHaveBeenCalledWith(journalData);
    expect(await response.json()).toEqual([
      { id: "prepared-path", title, notes: [note, secondNote] },
    ]);
  });

  it("exposes only search text for paths whose steps are visible and indexed", async () => {
    const steps = stepsFromIndex();
    spyOn(articles, "isHiddenArticleSlug").mockReturnValue(false);
    spyOn(manifests, "parseJournal").mockReturnValueOnce(
      parseJournal({
        featuredEssays: ["missing-essay"],
        paths: [
          { id: "public-path", title, steps },
          {
            id: "missing-path",
            title,
            steps: [steps[0], { ...steps[1], slug: "missing-essay" }],
          },
        ],
      })
    );

    expect(await GET().json()).toEqual([
      { id: "public-path", title, notes: [note, note] },
    ]);
  });

  it("excludes a path with an unlisted step even if the step is indexed", async () => {
    const steps = stepsFromIndex();
    const hiddenSlug = steps[1]?.slug;
    spyOn(articles, "isHiddenArticleSlug").mockImplementation(
      (slug, publicOnly) => publicOnly === true && slug === hiddenSlug
    );
    spyOn(manifests, "parseJournal").mockReturnValueOnce(
      parseJournal({
        featuredEssays: [],
        paths: [{ id: "unlisted-path", title, steps }],
      })
    );

    expect(await GET().json()).toEqual([]);
  });
});
