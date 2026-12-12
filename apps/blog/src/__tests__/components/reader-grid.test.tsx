import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { ReaderGrid } from "@/components/reader-grid";

afterEach(cleanup);

function body() {
  return (
    <article data-article-body="">
      <p>First</p>
      <h2>Heading</h2>
      <p>Second</p>
    </article>
  );
}

test("changing the measure preserves the visible passage offset", async () => {
  const { container } = render(<ReaderGrid>{body()}</ReaderGrid>);
  const [first, second] = container.querySelectorAll("p");
  first.getBoundingClientRect = () => new DOMRect(0, -100, 300, 100);
  let top = 70;
  second.getBoundingClientRect = () => new DOMRect(0, top, 300, 150);
  const scroll = spyOn(window, "scrollBy").mockImplementation(() => undefined);
  try {
    document.dispatchEvent(new Event("howardism:before-reflow"));
    top = 180;
    await waitFor(() =>
      expect(scroll).toHaveBeenCalledWith({ top: 110, behavior: "instant" })
    );
  } finally {
    scroll.mockRestore();
  }
});

test("switching article language preserves paragraph position across different heading counts", async () => {
  const target = "/zh-TW/articles/example";
  const browser = window as unknown as {
    happyDOM: { setURL: (url: string) => void };
  };
  const original = window.location.href;
  browser.happyDOM.setURL("http://localhost/articles/example/");
  const english = render(
    <ReaderGrid translationHref={target}>
      <a href={target} onClick={(event) => event.preventDefault()}>
        Translate
      </a>
      {body()}
    </ReaderGrid>
  );
  const [first, second] = english.container.querySelectorAll("p");
  first.getBoundingClientRect = () => new DOMRect(0, -100, 300, 100);
  second.getBoundingClientRect = () => new DOMRect(0, 96, 300, 100);
  const scroll = spyOn(window, "scrollBy").mockImplementation(() => undefined);
  try {
    fireEvent.click(english.getByText("Translate"));
    english.unmount();
    browser.happyDOM.setURL(`http://localhost${target}/`);
    const translated = render(
      <StrictMode>
        <ReaderGrid>
          <article data-article-body="">
            <p>第一段</p>
            <p>第二段</p>
          </article>
        </ReaderGrid>
      </StrictMode>
    );
    translated.getByText("第二段").getBoundingClientRect = () =>
      new DOMRect(0, 196, 300, 100);
    await waitFor(() =>
      expect(scroll).toHaveBeenCalledWith({ top: 100, behavior: "instant" })
    );
    expect(scroll).toHaveBeenCalledTimes(1);
  } finally {
    browser.happyDOM.setURL(original);
    scroll.mockRestore();
  }
});
