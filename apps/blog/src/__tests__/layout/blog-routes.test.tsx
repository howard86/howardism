import { describe, expect, it } from "bun:test";
import type { ComponentProps, ReactNode } from "react";
import { Children, isValidElement } from "react";
import { PlatePage } from "@/app/(blog)/_shell/plate-page";
import { BlogShell } from "@/app/(blog)/(layout)/blog-shell";
import ZhArticle, {
  generateStaticParams as translatedParams,
} from "@/app/(blog)/[locale]/articles/[slug]/page";
import ZhArticlesIndex from "@/app/(blog)/[locale]/articles/page";
import LocaleLayout from "@/app/(blog)/[locale]/layout";
import Archive, {
  generateMetadata as archiveMetadata,
  generateStaticParams as archiveParams,
} from "@/app/(blog)/archive/[[...month]]/page";
import { getMonthlyArchive } from "@/app/(blog)/archive/archive-data";
import Article from "@/app/(blog)/articles/[slug]/page";
import DomainIndex, {
  generateStaticParams as domainParams,
} from "@/app/(blog)/articles/domain/[domain]/page";
import ArticlesIndex from "@/app/(blog)/articles/page";
import { getReleaseHistory } from "@/app/(blog)/articles/service";
import KindIndex, {
  generateStaticParams as kindParams,
} from "@/app/(blog)/articles/tag/[tag]/page";
import TagIndex, {
  generateStaticParams as tagParams,
} from "@/app/(blog)/articles/tagged/[tag]/page";
import CompareLayout from "@/app/(blog)/compare/layout";
import Compare from "@/app/(blog)/compare/page";
import RouteError from "@/app/(blog)/error";
import NotFound from "@/app/(blog)/not-found";
import Home from "@/app/(blog)/page";
import Questions from "@/app/(blog)/questions/page";
import Shelf from "@/app/(blog)/shelf/page";
import { ThisIssue } from "@/app/(blog)/this-issue";
import AppRouteError from "@/app/error";
import AppNotFound from "@/app/not-found";

function getShellProps(page: ReactNode) {
  if (!isValidElement<ComponentProps<typeof BlogShell>>(page)) {
    throw new Error("Expected a route shell element");
  }
  expect(page.type).toBe(BlogShell);
  return page.props;
}

function getPlateShellProps(page: ReactNode) {
  if (!isValidElement<ComponentProps<typeof PlatePage>>(page)) {
    throw new Error("Expected a plate page element");
  }
  expect(page.type).toBe(PlatePage);
  return getShellProps(PlatePage(page.props));
}

function firstParams<Params extends object>(params: Params[]): Params {
  const [first] = params;
  if (!first) {
    throw new Error("Expected a prerendered route in the prepared content");
  }
  return first;
}

describe("blog route shells", () => {
  it.each([
    ["/", Home],
    ["/articles", ArticlesIndex],
    [
      "/articles/domain/[domain]",
      () =>
        DomainIndex({ params: Promise.resolve(firstParams(domainParams())) }),
    ],
    [
      "/articles/tag/[tag]",
      () => KindIndex({ params: Promise.resolve(firstParams(kindParams())) }),
    ],
    [
      "/articles/tagged/[tag]",
      async () =>
        TagIndex({ params: Promise.resolve(firstParams(await tagParams())) }),
    ],
    ["/questions", Questions],
    ["/shelf", Shelf],
    ["/archive", () => Archive({ params: Promise.resolve({}) })],
  ] as const)("provides the shared shell for %s", async (_path, page) => {
    const shell = getPlateShellProps(await page());
    expect(shell.lang).toBeUndefined();
    expect(shell.articleNav).toBeUndefined();
  });

  it("generates the archive index and only the months present in the release history", async () => {
    const { months } = await getMonthlyArchive();
    const [index, ...monthsParams] = await archiveParams();
    expect(index).toEqual({ month: [] });
    expect(monthsParams).toEqual(
      months.map(({ month }) => ({ month: [month] }))
    );
    const params = Promise.resolve(index);
    const archive = await Archive({ params });
    const shell = getPlateShellProps(archive);
    expect(shell.lang).toBeUndefined();
    expect((await archiveMetadata({ params })).title).toBe("Monthly archive");
    const [firstMonth] = monthsParams;
    if (firstMonth) {
      const monthShell = getPlateShellProps(
        await Archive({ params: Promise.resolve(firstMonth) })
      );
      expect(monthShell.articleNav).toBeUndefined();
    } else {
      expect(archive.props.children).toMatchObject({
        props: { children: "No monthly releases are available yet." },
      });
    }
  });

  it("rejects unknown archive months and paths with extra segments", async () => {
    for (const month of [["unavailable"], ["2026-01", "extra"]]) {
      await expect(
        Archive({ params: Promise.resolve({ month }) })
      ).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("shows the newest two issues on the homepage in release order", async () => {
    const { releases } = await getReleaseHistory();
    const home = await Home();
    const issues = Children.toArray(home.props.children).flatMap((child) =>
      isValidElement<ComponentProps<typeof ThisIssue>>(child) &&
      child.type === ThisIssue
        ? [child.props.release.entry.no]
        : []
    );
    expect(issues).toEqual(
      releases
        .slice(-2)
        .reverse()
        .map(({ no }) => no)
    );
  });

  it("provides the shared shell outside the compare body", () => {
    const body = <Compare />;
    const shell = getShellProps(CompareLayout({ children: body }));
    expect(shell.children).toBe(body);
    expect(shell.articleNav).toBeUndefined();
  });

  it("keeps the shared shell around the not-found and error boundaries", () => {
    for (const page of [
      NotFound(),
      RouteError({ error: new Error("boom"), reset: () => undefined }),
    ]) {
      const shell = getShellProps(page);
      expect(shell.lang).toBeUndefined();
      expect(shell.articleNav).toBeUndefined();
    }
  });

  it("keeps app-level boundaries free of the shell above the root layout", () => {
    // The shell's header needs TweaksProvider from the (blog) root layout,
    // which does not wrap the app-level boundaries or the /_not-found page.
    for (const page of [
      AppNotFound(),
      AppRouteError({ error: new Error("boom"), reset: () => undefined }),
    ]) {
      expect(isValidElement(page) && page.type === BlogShell).toBe(false);
    }
  });

  it("marks only the translated index content as zh-TW", async () => {
    const page = await LocaleLayout({
      children: await ZhArticlesIndex(),
      params: Promise.resolve({ locale: "zh-TW" }),
    });
    const shell = getPlateShellProps(page);
    expect(shell.lang).toBe("zh-TW");
    expect(shell.articleNav).toBeUndefined();
  });

  it("renders the English and translated articles with reciprocal language links", async () => {
    const params = firstParams(translatedParams());
    const { slug } = params;
    const english = getShellProps(
      await Article({ params: Promise.resolve({ slug }) })
    );
    const translated = getShellProps(
      await LocaleLayout({
        children: await ZhArticle({ params: Promise.resolve(params) }),
        params: Promise.resolve(params),
      })
    );

    expect(english.lang).toBeUndefined();
    expect(translated.lang).toBe("zh-TW");
    expect(english.articleNav).toMatchObject({
      slug,
      translationHref: `/zh-TW/articles/${slug}`,
    });
    expect(translated.articleNav).toMatchObject({
      slug,
      translationHref: `/articles/${slug}`,
    });
  });
});
