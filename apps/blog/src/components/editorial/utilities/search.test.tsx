import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react";
import { concepts, essays, openQuestions } from "@/lib/editorial/dataset";
import { Search } from "./search";

const [essay] = essays;
let initialUrl: string;

function setUrl(url: string) {
  const browser = window as unknown as {
    happyDOM: { setURL: (next: string) => void };
  };
  browser.happyDOM.setURL(url);
}

beforeEach(() => {
  initialUrl = window.location.href;
});

afterEach(() => {
  cleanup();
  setUrl(initialUrl);
});

test("slash requires focus on Search and modified shortcuts work globally", async () => {
  const { container } = render(
    <>
      <input aria-label="Other input" />
      <Search />
    </>
  );
  const ui = within(container);
  const input = ui.getByRole("textbox", { name: "Other input" });
  input.focus();
  fireEvent.keyDown(input, { key: "/" });
  expect(ui.queryByRole("dialog")).toBeNull();

  input.blur();
  fireEvent.keyDown(window, { key: "/" });
  expect(ui.queryByRole("dialog")).toBeNull();

  const trigger = ui.getByRole("button", { name: "Search" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "/" });
  const field = ui.getByRole("searchbox");
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: essay.title.en } });
  await ui.findByRole("link", { name: `${essay.title.en} Essay` });
  fireEvent.keyDown(field, { key: "Escape" });
  expect(ui.queryByRole("dialog")).toBeNull();

  for (const chord of [{ ctrlKey: true }, { metaKey: true }]) {
    input.focus();
    fireEvent.keyDown(input, { key: "k", ...chord });
    expect(ui.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(ui.getByRole("searchbox"), { key: "Escape" });
    expect(ui.queryByRole("dialog")).toBeNull();
  }
});

test("search links cover all result types and Enter activates the first same-page hash link", async () => {
  const [concept] = concepts;
  const [question] = openQuestions;
  setUrl("http://localhost/open-questions");
  const { container } = render(
    <>
      <Search />
      <section id={question.id}>{question.prompt.en}</section>
    </>
  );
  const ui = within(container);
  const opener = ui.getByRole("button", { name: "Search" });
  fireEvent.click(opener);
  const dialog = within(ui.getByRole("dialog"));
  const field = dialog.getByRole("searchbox");

  for (const [query, href] of [
    [essay.title.en, `/essays/${essay.id}`],
    ["Decision-making", "/concepts#decision-making"],
    [concept.title.en, `/concepts/${concept.id}`],
    [question.prompt.en, `/open-questions#${question.id}`],
  ]) {
    fireEvent.change(field, { target: { value: query } });
    await waitFor(() => {
      const [firstResult] = dialog.getAllByRole("link");
      expect(firstResult.getAttribute("href")).toBe(href);
    });
  }

  const [firstResult] = dialog.getAllByRole("link");
  const clicked = mock();
  firstResult.addEventListener("click", clicked);
  fireEvent.keyDown(field, { key: "Enter" });
  expect(clicked).toHaveBeenCalledTimes(1);
  expect(ui.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(window.location.hash).toBe(`#${question.id}`));

  const target = ui.getByText(question.prompt.en, { selector: "section" });
  const scroll = mock();
  target.scrollIntoView = scroll;
  fireEvent.click(opener);
  fireEvent.keyDown(field, { key: "Enter" });
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(ui.queryByRole("dialog")).toBeNull();
});

test("modified result clicks keep search open", async () => {
  const { container } = render(<Search />);
  const ui = within(container);
  fireEvent.click(ui.getByRole("button", { name: "Search" }));
  const dialog = ui.getByRole("dialog");
  fireEvent.change(within(dialog).getByRole("searchbox"), {
    target: { value: essay.title.en },
  });
  const result = await within(dialog).findByRole("link", {
    name: `${essay.title.en} Essay`,
  });
  result.addEventListener("click", (event) => event.preventDefault());
  for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
    fireEvent.click(result, modifier);
    expect(ui.getByRole("dialog")).toBe(dialog);
  }
});
