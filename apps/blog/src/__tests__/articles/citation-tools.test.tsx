import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { CitationTools } from "@/app/(blog)/articles/[slug]/citation-tools";

const article = {
  date: "2026-01-15",
  locale: "en" as const,
  slug: "wiki-article",
  title: "Signals {A&B} 80% #1_$ ^~\\",
  url: "https://example.com/articles/wiki-article",
};

afterEach(() => {
  cleanup();
  mock.restore();
});

test("copies escaped BibTeX for the article and distinguishes the localized record", async () => {
  const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
    undefined
  );
  const { rerender } = render(<CitationTools {...article} key="en" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy BibTeX" }));
  await screen.findByText("Citation copied.");
  expect(write).toHaveBeenCalledWith(
    [
      "@misc{wiki-article,",
      "  author = {Howard Tai},",
      "  title = {{Signals \\{A\\&B\\} 80\\% \\#1\\_\\$ \\textasciicircum{}\\textasciitilde{}\\textbackslash{}}},",
      "  year = {2026},",
      "  howpublished = {Howardism},",
      `  url = {${article.url}}`,
      "}",
    ].join("\n")
  );

  const url = "https://example.com/zh-TW/articles/wiki-article";
  rerender(
    <CitationTools
      {...article}
      key="zh-TW"
      locale="zh-TW"
      title="訊號"
      url={url}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "複製 BibTeX" }));
  await screen.findByText("已複製引用資料。");
  const localized = write.mock.calls[1]?.[0];
  expect(localized).toContain("@misc{wiki-article:zh-TW,");
  expect(localized).toContain("title = {{訊號}}");
  expect(localized).toContain(`url = {${url}}`);
});

test("keeps the failed clipboard payload available for manual selection", async () => {
  const write = spyOn(navigator.clipboard, "writeText").mockRejectedValue(
    new Error("Denied")
  );
  render(<CitationTools {...article} />);
  fireEvent.click(screen.getByRole("button", { name: "Copy BibTeX" }));

  const field = await screen.findByRole<HTMLTextAreaElement>("textbox", {
    name: "Citation text",
  });
  expect(field.readOnly).toBe(true);
  expect(field.value).toBe(write.mock.calls[0]?.[0]);
  const select = spyOn(field, "select");
  fireEvent.focus(field);
  expect(select).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("status").textContent).toContain("Copy failed.");
});

test("offers manual copy where the Clipboard API is absent", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: undefined,
  });
  try {
    render(<CitationTools {...article} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy citation" }));
    const field = await screen.findByRole<HTMLTextAreaElement>("textbox", {
      name: "Citation text",
    });
    expect(field.value).toBe(
      `Howard Tai. (${article.date}). ${article.title}. Howardism. ${article.url}`
    );
  } finally {
    if (descriptor) {
      Object.defineProperty(navigator, "clipboard", descriptor);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  }
});

test("a late failure cannot replace feedback from a newer copy", async () => {
  const first = Promise.withResolvers<void>();
  spyOn(navigator.clipboard, "writeText")
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(undefined);
  render(<CitationTools {...article} />);
  fireEvent.click(screen.getByRole("button", { name: "Copy BibTeX" }));
  fireEvent.click(screen.getByRole("button", { name: "Copy citation" }));
  await screen.findByText("Citation copied.");
  await act(() => first.reject(new Error("Denied")));
  expect(screen.getByRole("status").textContent).toBe("Citation copied.");
  expect(screen.queryByRole("textbox")).toBeNull();
});
