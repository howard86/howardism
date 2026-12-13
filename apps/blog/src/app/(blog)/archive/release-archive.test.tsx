import { describe, expect, it } from "bun:test";
import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";
import { renderToStaticMarkup } from "react-dom/server";
import { monthlyArchiveRedirects, redirects } from "@/config/redirects";
import type { ArticleEntity } from "../articles/service";
import { getReleaseHistory } from "../articles/service";
import { ArchiveIndex } from "./archive-index";
import { buildReleaseArchive } from "./release-archive";

const TRAILING_SLASH = /\/$/u;

const history: ReleaseEntry[] = [
  { date: "2026-01-10", new: ["older"], no: 1, revised: [] },
  { date: "2026-02-01", new: ["hidden"], no: 2, revised: [] },
  { date: "2026-03-01", new: ["revised"], no: 3, revised: [] },
  {
    date: "2026-03-15",
    new: ["new", "hidden", "new"],
    no: 4,
    revised: ["revised", "removed", "new", "revised"],
  },
].map((release) => ({ ...release, resolved: [], sourcesGained: {} }));

function article(slug: string): ArticleEntity {
  return {
    dateMs: Date.parse("2026-01-10"),
    meta: {
      date: "2026-01-10",
      description: `About ${slug}`,
      imageAlt: "",
      readingTime: 1,
      tag: "Concept",
      title: slug,
    },
    position: 0,
    slug,
    sourceHash: "",
  };
}

describe("release archive", () => {
  it("shows every issue newest first with full lists for the newest two", () => {
    const entities = {
      new: article("new"),
      older: article("older"),
      revised: article("revised"),
    };
    const releases = buildReleaseArchive(
      history,
      new Set(Object.keys(entities))
    );
    expect(releases[0]).toEqual({
      added: ["new"],
      date: "2026-03-15",
      no: 4,
      revised: ["revised"],
    });

    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(
      ArchiveIndex({ entities, releases }).props.children
    );
    const issues = [...markup.querySelectorAll("[data-release-number]")];
    expect(
      issues.map((issue) => issue.getAttribute("data-release-number"))
    ).toEqual(["4", "3", "2", "1"]);
    expect(issues.map((issue) => issue.tagName)).toEqual([
      "SECTION",
      "SECTION",
      "LI",
      "LI",
    ]);
    expect(issues[0]?.textContent).toContain("1 new · 1 revised");
    expect(
      [...(issues[0]?.querySelectorAll("a") ?? [])].map((link) =>
        link.getAttribute("href")?.replace(TRAILING_SLASH, "")
      )
    ).toEqual(["/articles/new", "/articles/revised"]);
    expect(issues[1]?.querySelectorAll("a")).toHaveLength(1);
    expect(issues[2]?.textContent).toContain("0 new · 0 revised");
    expect(issues[3]?.textContent).toContain("1 new · 0 revised");
    expect(markup.querySelectorAll("li[data-release-number] a")).toHaveLength(
      0
    );
  });

  it("renders an empty state without issues", () => {
    const html = renderToStaticMarkup(
      ArchiveIndex({ entities: {}, releases: [] }).props.children
    );
    expect(html).toContain("No releases are available yet.");
    expect(html).not.toContain("data-release-number");
  });

  it("generates one permanent redirect per history month", async () => {
    const expected = [
      "/archive/2026-01",
      "/archive/2026-02",
      "/archive/2026-03",
    ];
    expect(monthlyArchiveRedirects(history)).toEqual(
      expected.map((source) => ({
        destination: "/archive",
        permanent: true,
        source,
      }))
    );
    const { releases } = await getReleaseHistory();
    expect(
      redirects.filter(({ source }) => source.startsWith("/archive/"))
    ).toEqual(monthlyArchiveRedirects(releases));
  });
});
