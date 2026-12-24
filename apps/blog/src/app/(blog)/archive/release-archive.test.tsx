import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import type { ReleaseEntry } from "@howardism/article-contract/manifests/release-history";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { monthlyArchiveRedirects, redirects } from "@/config/redirects";
import { offlineKeys } from "@/lib/offline-keys";
import * as offlineStore from "@/lib/offline-store";
import { OFFLINE_WORKER_PATH } from "@/lib/offline-worker";
import type { ArticleEntity } from "../articles/service";
import { getReleaseHistory } from "../articles/service";
import { ArchiveIndex } from "./archive-index";
import { buildReleaseArchive } from "./release-archive";

const TRAILING_SLASH = /\/$/u;
const MDX_SCOPE = /contains the full public MDX collection/u;
const KEPT_RULES =
  /Shelf marks removed articles as archived once it has a newer site catalog that omits them/u;
const SAVED_REVISION = /regardless of the saved revision/u;
const originalKeys = { ...offlineKeys };
const originalWorker = Object.getOwnPropertyDescriptor(
  navigator,
  "serviceWorker"
);

const history: ReleaseEntry[] = [
  { date: "2026-01-10", new: ["older"], no: 1, revised: [] },
  {
    date: "2026-02-01",
    new: [],
    no: 2,
    resolved: [
      { slug: "older", text: "A public resolved question" },
      { slug: "hidden", text: "A private resolved question" },
    ],
    revised: [],
  },
  { date: "2026-03-01", new: ["revised"], no: 3, revised: [] },
  {
    date: "2026-03-15",
    new: ["new", "hidden", "new"],
    no: 4,
    revised: ["revised", "removed", "new", "revised"],
  },
].map(({ resolved = [], ...release }) => ({
  ...release,
  resolved,
  sourcesGained: {},
}));

function article(slug: string, title = slug): ArticleEntity {
  return {
    dateMs: Date.parse("2026-01-10"),
    meta: {
      date: "2026-01-10",
      description: `About ${slug}`,
      imageAlt: "",
      readingTime: 1,
      tag: "Concept",
      title,
    },
    position: 0,
    slug,
    sourceHash: "",
  };
}

const entities = {
  new: article("new"),
  older: article("older", "An Older Article"),
  revised: article("revised"),
};
const archiveReleases = buildReleaseArchive(
  history,
  new Set(Object.keys(entities))
);

beforeEach(() => {
  for (const key of Object.keys(offlineKeys)) {
    Reflect.deleteProperty(offlineKeys, key);
  }
});

afterEach(() => {
  cleanup();
  mock.restore();
  Reflect.deleteProperty(offlineKeys, "archive-test");
  Object.assign(offlineKeys, originalKeys);
  if (originalWorker) {
    Object.defineProperty(navigator, "serviceWorker", originalWorker);
  } else {
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
});

describe("release archive", () => {
  function archive() {
    return ArchiveIndex({ entities, releases: archiveReleases }).props;
  }

  it("shows immediate recent lists and collapses older issues newest first", () => {
    expect(archiveReleases[0]).toEqual({
      added: ["new"],
      date: "2026-03-15",
      no: 4,
      resolvedCount: 0,
      revised: ["revised"],
    });

    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(archive().children);
    const issues = [...markup.querySelectorAll("[data-release-number]")];
    expect(
      issues.map((issue) => issue.getAttribute("data-release-number"))
    ).toEqual(["4", "3", "2", "1"]);
    expect(issues[0]?.textContent).toContain("1 new · 1 revised");
    expect(
      [...(issues[0]?.querySelectorAll("a") ?? [])].map((link) =>
        link.getAttribute("href")?.replace(TRAILING_SLASH, "")
      )
    ).toEqual(["/articles/new", "/articles/revised"]);
    expect(issues[1]?.querySelectorAll("a")).toHaveLength(1);
    expect(issues[2]?.textContent).toContain("0 new · 0 revised");
    expect(issues[2]?.textContent).toContain(
      "No new or revised public articles in this issue. This issue recorded 1 resolved question."
    );
    expect(issues[3]?.textContent).toContain("1 new · 0 revised");
    expect(
      markup.querySelectorAll("section[data-release-number] details")
    ).toHaveLength(0);
    expect(
      markup.querySelectorAll("li[data-release-number] > details:not([open])")
    ).toHaveLength(2);
    expect(issues[3]?.querySelector("details a")?.textContent).toBe(
      "An Older Article"
    );
  });

  it("opens older issues with a titled article list and an issue-specific bulk save", async () => {
    offlineKeys["archive-test"] = "test-key";
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        controller: { scriptURL: `${location.origin}${OFFLINE_WORKER_PATH}` },
      }),
    });
    const save = spyOn(offlineStore, "saveOfflineMany").mockResolvedValue({});
    spyOn(offlineStore, "listOffline").mockResolvedValue([]);
    const { container } = render(archive().children);
    const older = container.querySelector<HTMLElement>(
      'li[data-release-number="1"]'
    );
    const details = older?.querySelector("details");
    if (!(older && details)) {
      throw new Error("Expected an older issue disclosure");
    }
    expect(details.open).toBe(false);
    fireEvent.click(within(details).getByText("Issue 1"));
    expect(details.open).toBe(true);
    expect(
      within(older).getByRole("link", { name: "An Older Article" })
    ).toBeTruthy();
    fireEvent.click(
      within(older).getByRole("button", { name: "Save Issue 1 offline" })
    );
    expect(
      await within(older).findByText("This release is saved offline.")
    ).toBeTruthy();
    expect(save).toHaveBeenCalledWith(["older"]);
    expect(
      screen.queryByRole("button", { name: "Save Issue 2 offline" })
    ).toBeNull();
  });

  it("links signed readers to Shelf import and explains the download formats and saved counts", () => {
    offlineKeys["archive-test"] = "test-key";
    render(archive().headerChildren);

    expect(
      screen.getByRole("link", { name: "Import on Shelf" }).getAttribute("href")
    ).toBe("/shelf#offline-reading");
    expect(
      screen.getByRole("heading", { name: "Read offline" }).parentElement?.id
    ).toBe("downloads");
    expect(screen.getByText("Which format should I choose?")).toBeTruthy();
    expect(screen.getByText(MDX_SCOPE)).toBeTruthy();
    expect(screen.getByText(SAVED_REVISION)).toBeTruthy();
    expect(screen.getByText(KEPT_RULES)).toBeTruthy();
  });

  it("omits older-issue import links until their downloads are available", () => {
    offlineKeys["archive-test"] = "test-key";
    const html = renderToStaticMarkup(archive().children);
    expect(html).not.toContain('href="/shelf#offline-reading"');
  });

  it("anchors every release at an id for the shelf to link to", () => {
    const { container } = render(archive().children);
    for (const { no } of archiveReleases) {
      expect(container.querySelector(`#issue-${no}`)).not.toBeNull();
    }
  });

  it("opens the older issue the URL fragment names, and no other", () => {
    window.location.hash = "#issue-1";
    try {
      const { container } = render(archive().children);
      const open = [
        ...container.querySelectorAll(
          "li[data-release-number] > details[open]"
        ),
      ].map((details) => details.parentElement?.id);
      expect(open).toEqual(["issue-1"]);
    } finally {
      window.location.hash = "";
    }
  });

  it("explains unsigned availability without instructions or a Shelf import link", () => {
    render(archive().headerChildren);

    expect(
      screen.getByText(
        "Downloads and offline saving are unavailable on this version of the site."
      )
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText("Read offline")).toBeNull();
    expect(screen.queryByText(MDX_SCOPE)).toBeNull();
    expect(screen.queryByText(SAVED_REVISION)).toBeNull();
    expect(screen.queryByText(KEPT_RULES)).toBeNull();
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
