import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import ReadingListPage from "@/app/(blog)/(journal)/reading-list/page";
import { SITE_NAME } from "@/app/constants";
import { essays } from "@/lib/editorial/essays";
import { sources } from "@/lib/editorial/sources";
import {
  essayReadingKey,
  getHistory,
  getSaved,
  perSlugKey,
  resetReadingStoreCache,
  toggleSave,
} from "@/lib/reading-store";
import { resetShelfManifestCache } from "@/lib/shelf-manifest";
import { CitationTools } from "./citation-tools";
import { EssayActions } from "./essay-actions";

const [essay] = essays;
const [intro, section] = essay.sections;
const [paragraph] = intro.paragraphs;
const readingKey = essayReadingKey(essay.id);
const essayHref = `/essays/${essay.id}`;
const initialUrl = window.location.href;

function setUrl(url: string) {
  const browser = window as unknown as {
    happyDOM: { setURL: (next: string) => void };
  };
  browser.happyDOM.setURL(url);
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetReadingStoreCache();
  resetShelfManifestCache();
  setUrl(initialUrl);
  mock.restore();
});

function ActionsArticle() {
  return (
    <main>
      <div className="er-reader">
        <header>
          <EssayActions slug={essay.id} />
        </header>
        <article className="er-article">
          {essay.sections.map(({ id, title }) => (
            <section id={id} key={id}>
              <h2>{title.en}</h2>
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}

test("the essay toggle and reading list share Shelf saves with articles", async () => {
  const articleHref = `/articles/${essay.id}`;
  spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json([
      { href: essayHref, slug: readingKey, title: essay.title.en },
      {
        href: articleHref,
        slug: essay.id,
        title: "Article with the same slug",
      },
    ])
  );
  toggleSave(essay.id);
  const first = render(<ActionsArticle />);
  fireEvent.click(screen.getByRole("button", { name: "Save essay" }));
  expect(
    screen
      .getByRole("button", { name: "Save essay" })
      .getAttribute("aria-pressed")
  ).toBe("true");
  expect(getSaved().map(({ slug }) => slug)).toEqual([readingKey, essay.id]);
  first.unmount();
  resetReadingStoreCache();

  render(
    <>
      <ActionsArticle />
      <ReadingListPage />
    </>
  );
  const essayLink = await screen.findByRole("link", { name: essay.title.en });
  expect(essayLink.getAttribute("href")).toBe(essayHref);
  expect(essayLink.getAttribute("data-prefetch")).toBe("false");
  const articleLink = screen.getByRole("link", {
    name: "Article with the same slug",
  });
  expect(articleLink.getAttribute("href")).toBe(articleHref);
  expect(articleLink.getAttribute("data-prefetch")).toBe("false");
  const [source] = sources;
  expect(
    document.getElementById(source.id)?.querySelector("a")?.getAttribute("href")
  ).toBe(source.url);
  fireEvent.click(
    screen.getByRole("button", { name: `Remove ${essay.title.en}` })
  );
  expect(screen.queryByRole("link", { name: essay.title.en })).toBeNull();
  expect(getSaved().map(({ slug }) => slug)).toEqual([essay.id]);
  expect(
    screen
      .getByRole("button", { name: "Save essay" })
      .getAttribute("aria-pressed")
  ).toBe("false");
});

test("essay progress updates Shelf and reopens at the saved section", async () => {
  const scrollIntoView = spyOn(HTMLElement.prototype, "scrollIntoView");
  const first = render(<ActionsArticle />);
  const articlePosition = spyOn(
    screen.getByRole("article"),
    "getBoundingClientRect"
  ).mockReturnValue(new DOMRect(0, -100, 500, window.innerHeight + 1000));
  for (const [index, element] of Array.from(
    first.container.querySelectorAll("section")
  ).entries()) {
    spyOn(element, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, (index - 1) * 300, 200, 300)
    );
  }
  localStorage.setItem(
    "howardism:reading-history",
    JSON.stringify([{ slug: essay.id, pct: 0.6, lastReadAt: 100 }])
  );
  fireEvent.scroll(window);
  expect(localStorage.getItem(perSlugKey(readingKey))).toBeNull();
  articlePosition.mockReturnValue(
    new DOMRect(0, -400, 500, window.innerHeight + 1000)
  );
  fireEvent.scroll(window);
  fireEvent(window, new Event("pagehide"));
  expect(localStorage.getItem(perSlugKey(readingKey))).toBe(
    JSON.stringify({ headingId: section.id, pct: 0.4 })
  );
  expect(getHistory()).toEqual([
    {
      firstReadAt: expect.any(Number),
      lastReadAt: expect.any(Number),
      pct: 0.4,
      slug: readingKey,
    },
    { firstReadAt: 100, lastReadAt: 100, pct: 0.6, slug: essay.id },
  ]);
  expect(localStorage.getItem(perSlugKey(essay.id))).toBeNull();
  first.unmount();

  render(<ActionsArticle />);
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
  const [restored] = scrollIntoView.mock.contexts;
  expect(restored).toBe(document.getElementById(section.id));
});

test("an explicit paragraph hash takes precedence over saved section memory", async () => {
  localStorage.setItem(
    perSlugKey(readingKey),
    JSON.stringify({ headingId: section.id, pct: 0.4 })
  );
  setUrl(`http://localhost/essays/${essay.id}#${paragraph.id}`);
  const scrollIntoView = spyOn(HTMLElement.prototype, "scrollIntoView");
  render(<ActionsArticle />);
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  expect(scrollIntoView).not.toHaveBeenCalled();
});

test("restoring a section preserves Shelf progress until the reader scrolls", async () => {
  setUrl(`http://localhost${essayHref}`);
  const saved = { headingId: section.id, pct: 0.7 };
  const history = [{ slug: readingKey, pct: saved.pct, lastReadAt: 100 }];
  localStorage.setItem(perSlugKey(readingKey), JSON.stringify(saved));
  localStorage.setItem("howardism:reading-history", JSON.stringify(history));

  let scrollY = 0;
  const original = Object.getOwnPropertyDescriptor(window, "scrollY");
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    get: () => scrollY,
  });
  const restore = spyOn(
    HTMLElement.prototype,
    "scrollIntoView"
  ).mockImplementation(() => {
    scrollY = 400;
  });
  try {
    render(<ActionsArticle />);
    spyOn(
      screen.getByRole("article"),
      "getBoundingClientRect"
    ).mockImplementation(
      () => new DOMRect(0, -scrollY, 500, window.innerHeight + 1000)
    );
    await waitFor(() => expect(restore).toHaveBeenCalledTimes(1));

    fireEvent.scroll(window);
    fireEvent(window, new Event("pagehide"));
    expect(localStorage.getItem(perSlugKey(readingKey))).toBe(
      JSON.stringify(saved)
    );
    expect(localStorage.getItem("howardism:reading-history")).toBe(
      JSON.stringify(history)
    );

    scrollY = 500;
    fireEvent.scroll(window);
    expect(getHistory()[0]?.pct).toBe(0.5);
  } finally {
    if (original) {
      Object.defineProperty(window, "scrollY", original);
    } else {
      Reflect.deleteProperty(window, "scrollY");
    }
  }
});

test("a completed essay starts from the beginning", async () => {
  localStorage.setItem(
    perSlugKey(readingKey),
    JSON.stringify({ headingId: section.id, pct: 1 })
  );
  const scrollIntoView = spyOn(HTMLElement.prototype, "scrollIntoView");
  render(<ActionsArticle />);
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  expect(scrollIntoView).not.toHaveBeenCalled();
});

test("the essay print action opens the browser print dialog", () => {
  const print = mock();
  const original = Object.getOwnPropertyDescriptor(window, "print");
  Object.defineProperty(window, "print", { configurable: true, value: print });
  try {
    render(<ActionsArticle />);
    fireEvent.click(screen.getByRole("button", { name: "Print essay" }));
    expect(print).toHaveBeenCalledTimes(1);
  } finally {
    if (original) {
      Object.defineProperty(window, "print", original);
    } else {
      Reflect.deleteProperty(window, "print");
    }
  }
});

function EssayCitationTools() {
  return (
    <CitationTools
      revision={essay.revision}
      slug={essay.id}
      title={essay.title}
    />
  );
}

test("both citation formats copy the canonical essay and announce success", async () => {
  const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
    undefined
  );
  const { container } = render(<EssayCitationTools />);
  const citation = within(container);

  fireEvent.click(citation.getByRole("button", { name: "Copy BibTeX" }));
  await citation.findByText("Citation copied.");
  const [[bibtex]] = write.mock.calls;
  expect(bibtex).toContain(`@misc{${essay.id},`);
  expect(bibtex).toContain(`author = {{${SITE_NAME}}}`);
  expect(bibtex).toContain(`/essays/${essay.id}`);

  fireEvent.click(citation.getByRole("button", { name: "Copy citation" }));
  await citation.findByText("Citation copied.");
  const [, [plain]] = write.mock.calls;
  expect(plain).toStartWith(`${SITE_NAME}.`);
  expect(plain).toContain(essay.title.en);
  expect(plain).toContain(essay.revision.date);
});

test("clipboard rejection leaves a selectable citation", async () => {
  spyOn(navigator.clipboard, "writeText").mockRejectedValue(
    new Error("Denied")
  );
  render(<output>Another status</output>);
  const { container } = render(<EssayCitationTools />);
  const citation = within(container);
  fireEvent.click(citation.getByRole("button", { name: "Copy citation" }));

  const field = await citation.findByRole<HTMLTextAreaElement>("textbox", {
    name: "Citation text",
  });
  expect(field.value).toContain(essay.title.en);
  expect(citation.getByRole("status").textContent).toContain("Copy failed.");
});
