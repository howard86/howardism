import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { SITE_NAME } from "@/app/constants";
import { essays } from "@/lib/editorial/dataset";
import { CitationTools } from "./citation-tools";
import { EssayActions } from "./essay-actions";
import { readSection, writeSection } from "./reader-storage";
import { ReadingList } from "./reading-list";

const [essay] = essays;
const [intro, section] = essay.sections;
const [paragraph] = intro.paragraphs;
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
  setUrl(initialUrl);
  mock.restore();
});

function ActionsArticle() {
  return (
    <main>
      <header>
        <EssayActions slug={essay.id} />
      </header>
      <article>
        {essay.sections.map(({ id, title }) => (
          <section id={id} key={id}>
            <h2>{title.en}</h2>
          </section>
        ))}
      </article>
    </main>
  );
}

test("saving persists across mounts and removing updates the list and toggle", () => {
  const first = render(<ActionsArticle />);
  fireEvent.click(screen.getByRole("button", { name: "Save essay" }));
  expect(
    screen
      .getByRole("button", { name: "Save essay" })
      .getAttribute("aria-pressed")
  ).toBe("true");
  first.unmount();

  render(
    <>
      <ActionsArticle />
      <ReadingList />
    </>
  );
  expect(
    screen.getByRole("link", { name: essay.title.en }).getAttribute("href")
  ).toBe(`/essays/${essay.id}`);
  fireEvent.click(
    screen.getByRole("button", { name: `Remove ${essay.title.en}` })
  );
  expect(screen.getByText("No saved essays yet.")).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "Save essay" })
      .getAttribute("aria-pressed")
  ).toBe("false");
});

test("scrolling records the current section and remount restores it", async () => {
  const scrollIntoView = spyOn(HTMLElement.prototype, "scrollIntoView");
  const first = render(<ActionsArticle />);
  for (const [index, element] of Array.from(
    first.container.querySelectorAll("section")
  ).entries()) {
    spyOn(element, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, (index - 1) * 300, 200, 300)
    );
  }
  fireEvent.scroll(window);
  fireEvent(window, new Event("pagehide"));
  expect(readSection(essay.id)).toBe(section.id);
  expect(readSection(`${essay.id}-other`)).toBeNull();
  first.unmount();

  render(<ActionsArticle />);
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
  const [restored] = scrollIntoView.mock.contexts;
  expect(restored).toBe(document.getElementById(section.id));
});

test("an explicit paragraph hash takes precedence over saved section memory", async () => {
  writeSection(essay.id, section.id);
  setUrl(`http://localhost/essays/${essay.id}#${paragraph.id}`);
  const scrollIntoView = spyOn(HTMLElement.prototype, "scrollIntoView");
  render(<ActionsArticle />);
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  expect(scrollIntoView).not.toHaveBeenCalled();
});

test("both citation formats copy the canonical essay and announce success", async () => {
  const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
    undefined
  );
  const { container } = render(<CitationTools slug={essay.id} />);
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
  const { container } = render(<CitationTools slug={essay.id} />);
  const citation = within(container);
  fireEvent.click(citation.getByRole("button", { name: "Copy citation" }));

  const field = await citation.findByRole<HTMLTextAreaElement>("textbox", {
    name: "Citation text",
  });
  expect(field.value).toContain(essay.title.en);
  expect(citation.getByRole("status").textContent).toContain("Copy failed.");
});
