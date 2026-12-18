import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { DEFAULT_OG_IMAGE, SITE_NAME, TWITTER_USERNAME } from "@/app/constants";

import { getArticlesByTag } from "../articles/service";
import ConceptDomainPage, {
  generateMetadata,
  generateStaticParams,
} from "./concepts/domain/[domain]/page";
import ConceptsPage, { metadata as conceptsMetadata } from "./concepts/page";
import EssaysPage, { metadata as essaysMetadata } from "./essays/page";
import JournalLayout, { metadata as journalMetadata } from "./layout";
import { metadata as pathsMetadata } from "./paths/page";
import ReadingListPage, { metadata as listMetadata } from "./reading-list/page";

afterEach(cleanup);

test("the essays entry point reads the Journal manifest and links every visible wiki essay once", async () => {
  const [page, essays] = await Promise.all([
    EssaysPage(),
    getArticlesByTag("Essay"),
  ]);
  render(<JournalLayout>{page}</JournalLayout>);
  const links = within(screen.getByRole("main"))
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"))
    .filter((href) => href?.startsWith("/articles/"));
  expect(links.sort()).toEqual(
    essays.map(({ slug }) => `/articles/${slug}`).sort()
  );
});

test("the journal and its visible concept domains expose the static route entry points", async () => {
  const params = await generateStaticParams();
  expect(params.length).toBeGreaterThan(0);
  const { rerender } = render(
    <JournalLayout>{await ConceptsPage()}</JournalLayout>
  );
  const domains = within(
    screen.getByRole("navigation", { name: "Concept domains" })
  );
  expect(
    domains.getAllByRole("link").map((link) => link.getAttribute("href"))
  ).toEqual(params.map(({ domain }) => `/concepts/domain/${domain}`));
  const nav = within(
    screen.getByRole("navigation", { name: "Journal navigation" })
  );
  expect(
    nav.getByRole("link", { name: "Open Questions" }).getAttribute("href")
  ).toBe("/questions");
  expect(
    nav.getByRole("link", { name: "Reading Paths" }).getAttribute("href")
  ).toBe("/paths");

  const route = { params: Promise.resolve(params[0]) };
  rerender(<JournalLayout>{await ConceptDomainPage(route)}</JournalLayout>);
  expect(screen.getByRole("searchbox")).toBeTruthy();
  expect(await generateMetadata(route)).toMatchObject({
    alternates: {
      canonical: expect.stringContaining(
        `/concepts/domain/${params[0].domain}`
      ),
    },
  });
  await expect(
    ConceptDomainPage({ params: Promise.resolve({ domain: "invalid-domain" }) })
  ).rejects.toThrow();

  rerender(<JournalLayout>{await ReadingListPage()}</JournalLayout>);
  expect(
    screen.getByRole("link", { name: "Your Shelf" }).getAttribute("href")
  ).toBe("/shelf");
});

test("hub metadata carries each canonical, social description and both site feeds under noindex", () => {
  expect(journalMetadata.robots).toEqual({ index: false, follow: true });
  for (const [path, metadata] of [
    ["/essays", essaysMetadata],
    ["/concepts", conceptsMetadata],
    ["/paths", pathsMetadata],
    ["/reading-list", listMetadata],
  ] as const) {
    const canonical = metadata.alternates?.canonical;
    expect(new URL(String(canonical)).pathname).toBe(path);
    expect(metadata.robots).toBeUndefined();
    expect(metadata.openGraph).toMatchObject({
      title: metadata.title,
      description: metadata.description,
      url: canonical,
      siteName: SITE_NAME,
      locale: "en_GB",
      images: [DEFAULT_OG_IMAGE],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      site: TWITTER_USERNAME,
      creator: TWITTER_USERNAME,
      images: [{ url: DEFAULT_OG_IMAGE.url, alt: DEFAULT_OG_IMAGE.alt }],
    });
    expect(metadata.alternates?.types).toEqual({
      "application/rss+xml": "/rss/feed.xml",
      "application/feed+json": "/rss/feed.json",
    });
  }
});
