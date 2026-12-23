import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleLayout } from "@/app/(blog)/articles/[slug]/article-layout";
import {
  BacklinksDisclosureView,
  formatBacklinkLabel,
} from "@/app/(blog)/articles/[slug]/backlinks-disclosure";
import type { ArticleMeta } from "@/app/(blog)/articles/service";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";
import { env } from "@/config/env";

// Value copy of the real backlinks-disclosure exports, taken before the stub
// below replaces the module. mock.module is process-wide, so the stub leaks
// into other suites; preserving BacklinksDisclosureView and formatBacklinkLabel
// (the latter used by the real ArticleRail) keeps them intact for those suites,
// while only the async <BacklinksDisclosure> wrapper is neutralised here.
const realBacklinksDisclosure = {
  BacklinksDisclosureView,
  formatBacklinkLabel,
};

const RenderNothing = () => null;

// `<BacklinksDisclosure>` and `<ArticleRail>` are async server components;
// happy-dom + RTL's sync render tree can't await them. Both have their own
// dedicated tests — neutralise them here so layout-only assertions can run.
mock.module("@/app/(blog)/articles/[slug]/backlinks-disclosure", () => ({
  ...realBacklinksDisclosure,
  BacklinksDisclosure: RenderNothing,
}));
mock.module("@/app/(blog)/articles/[slug]/article-rail", () => ({
  ArticleRail: RenderNothing,
}));

afterEach(() => {
  cleanup();
});

function Providers({ children }: { children: ReactNode }) {
  return <TweaksProvider>{children}</TweaksProvider>;
}

const SAVE_FOR_LATER = /save for later/iu;

const BASE_META: ArticleMeta = {
  date: "2024-01-01",
  description: "A description",
  imageAlt: "alt",
  readingTime: 3,
  tag: "Essay",
  title: "Test Article",
};

function hasDropCap(meta: ArticleMeta): boolean {
  const { container } = render(
    <ArticleLayout meta={meta} slug="test-article">
      <p>Article content</p>
    </ArticleLayout>,
    { wrapper: Providers }
  );
  return Boolean(
    container.querySelector(".prose")?.classList.contains("prose-drop-cap")
  );
}

describe("ArticleLayout drop-cap", () => {
  it("applies prose-drop-cap for Essay articles", () => {
    expect(hasDropCap({ ...BASE_META, tag: "Essay" })).toBe(true);
  });

  it("does not apply prose-drop-cap for Concept articles", () => {
    expect(hasDropCap({ ...BASE_META, tag: "Concept" })).toBe(false);
  });

  it("does not apply prose-drop-cap for Entity articles", () => {
    expect(hasDropCap({ ...BASE_META, tag: "Entity" })).toBe(false);
  });

  it("ignores the legacy meta.dropCap flag (kind decides)", () => {
    expect(hasDropCap({ ...BASE_META, tag: "Concept", dropCap: true })).toBe(
      false
    );
  });
});

describe("ArticleLayout hero", () => {
  const hero = { src: "/media/a.webp", width: 1600, height: 900 };

  function renderHero(heroVariants?: (typeof hero)[]) {
    const { container } = render(
      <ArticleLayout
        heroImage={hero}
        heroVariants={heroVariants}
        meta={BASE_META}
        slug="a"
      />,
      { wrapper: Providers }
    );
    const img = container.querySelector("img");
    if (img === null) {
      throw new Error("hero <img> not rendered");
    }
    return img;
  }

  it("offers the variants and the original in srcset, smallest first", () => {
    const img = renderHero([
      { src: "/media/a-800.webp", width: 800, height: 450 },
      { src: "/media/a-1200.webp", width: 1200, height: 675 },
    ]);
    expect(img.getAttribute("srcset")).toBe(
      "/media/a-800.webp 800w, /media/a-1200.webp 1200w, /media/a.webp 1600w"
    );
    expect(img.getAttribute("sizes")).not.toBeNull();
    expect(img.getAttribute("src")).toBe("/media/a.webp");
  });

  it("renders the original alone when a release has no variants", () => {
    const img = renderHero();
    expect(img.getAttribute("srcset")).toBeNull();
    expect(img.getAttribute("sizes")).toBeNull();
    expect(img.getAttribute("src")).toBe("/media/a.webp");
  });
});

describe("ArticleLayout metadata", () => {
  it("preserves the entire long introduction in a native disclosure", () => {
    const description = `A \`signal\` ${"with context ".repeat(26)}ends here.`;
    const { container } = render(
      <ArticleLayout meta={{ ...BASE_META, description }} slug="example">
        <h2 id="original">Body</h2>
      </ArticleLayout>,
      { wrapper: Providers }
    );
    const summary = container.querySelector("details summary");
    expect(summary?.textContent).toContain("A signal with context");
    expect(summary?.textContent).toContain("ends here.");
    expect(
      container.querySelector(".reader-main [data-article-body] #original")
    ).toBeTruthy();
    expect(container.querySelectorAll("details")).toHaveLength(2);
  });

  it("opens the server-rendered metadata without hydration", () => {
    const markup = document.createElement("div");
    markup.innerHTML = renderToStaticMarkup(
      <Providers>
        <ArticleLayout meta={BASE_META} slug="test-article" />
      </Providers>
    );
    const details = markup.querySelector("details");
    const summary = details?.querySelector<HTMLElement>("summary:first-child");
    expect(
      summary?.querySelector(".article-meta-toggle__label--full")?.textContent
    ).toBe("Cite & details");
    expect(
      summary?.querySelector(".article-meta-toggle__label--compact")
        ?.textContent
    ).toBe("Details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain("Publication details");
    expect(details?.textContent).toContain("About this piece");

    summary?.click();

    expect(details?.open).toBe(true);
  });

  it("keeps citation controls after the metadata trigger in DOM order", () => {
    const { container } = render(
      <ArticleLayout meta={BASE_META} slug="test-article">
        <p>Article content</p>
      </ArticleLayout>,
      { wrapper: Providers }
    );
    const summary = container.querySelector(".article-meta summary");
    const details = summary?.closest("details");
    const copy = screen.getByRole("button", { name: "Copy citation" });
    expect(
      screen.getAllByRole("button", { name: "Copy citation" })
    ).toHaveLength(1);
    expect(details?.contains(copy)).toBe(true);
    expect(summary?.compareDocumentPosition(copy)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });
});

it.each([
  [
    "en",
    "Test Article",
    "Copy citation",
    "Citation copied.",
    "/articles/example",
  ],
  [
    "zh-TW",
    "測試文章",
    "複製引用",
    "已複製引用資料。",
    "/zh-TW/articles/example",
  ],
] as const)(
  "cites the %s MDX reader at its canonical URL",
  async (locale, title, label, success, pathname) => {
    const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
      undefined
    );
    try {
      const { container } = render(
        <ArticleLayout
          locale={locale}
          meta={{ ...BASE_META, title }}
          slug="example"
        >
          <h2 id="original">Body</h2>
        </ArticleLayout>,
        { wrapper: Providers }
      );
      const button = screen.getByRole("button", { name: label });
      expect(
        button.closest(".article-print [data-reader-utility]")
      ).toBeTruthy();
      expect(
        container.querySelector(".article-print [data-article-body] #original")
      ).toBeTruthy();
      fireEvent.click(button);
      await screen.findByText(success);
      expect(write).toHaveBeenCalledWith(
        `Howard Tai. (${BASE_META.date}). ${title}. Howardism. ${new URL(pathname, env.NEXT_PUBLIC_DOMAIN_NAME).href}`
      );
    } finally {
      write.mockRestore();
    }
  }
);

describe("ArticleLayout end of article", () => {
  function renderEnd(props: { locale?: "en" | "zh-TW"; meta: ArticleMeta }) {
    const { container } = render(
      <ArticleLayout slug="test-article" {...props}>
        <p>Article content</p>
      </ArticleLayout>,
      { wrapper: Providers }
    );
    const end = container.querySelector("article > [data-reader-utility]");
    if (!(end instanceof HTMLElement)) {
      throw new Error("no end-of-article actions");
    }
    return within(end);
  }

  it("offers saving, more from the domain and the shelf", () => {
    const end = renderEnd({
      meta: { ...BASE_META, domain: "agent-systems" },
    });
    expect(end.getByRole("button", { name: SAVE_FOR_LATER })).toBeDefined();
    expect(
      end
        .getByRole("link", { name: "More in Agent Systems →" })
        .getAttribute("href")
    ).toBe("/articles/domain/agent-systems");
    expect(
      end.getByRole("link", { name: "Your shelf →" }).getAttribute("href")
    ).toBe("/shelf");
  });

  it("leaves out the domain link for an article without a domain", () => {
    const end = renderEnd({ meta: BASE_META });
    expect(end.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Your shelf →",
    ]);
  });

  it("ends a translated article with the save button alone", () => {
    const end = renderEnd({
      locale: "zh-TW",
      meta: { ...BASE_META, domain: "agent-systems" },
    });
    expect(end.getByRole("button", { name: SAVE_FOR_LATER })).toBeDefined();
    expect(end.queryAllByRole("link")).toEqual([]);
  });
});
