import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { QuestionsBacklog } from "@/app/(blog)/questions/questions-backlog";

const realFetch = globalThis.fetch;
const originalUrl = window.location.href;
const setURL = (url: string) =>
  (
    window as unknown as { happyDOM: { setURL: (next: string) => void } }
  ).happyDOM.setURL(url);
const concepts = [
  {
    domain: "agent-systems",
    slug: "agent-loop-pattern",
    title: "Agent Loop Pattern",
    questions: [{ kind: "now", text: "Does the loop terminate?" }],
    resolved: [],
  },
];

function stubFetch(
  implementation: (...args: Parameters<typeof realFetch>) => Promise<Response>
) {
  const fetch = mock(implementation);
  globalThis.fetch = Object.assign(fetch, { preconnect: realFetch.preconnect });
  return fetch;
}

beforeEach(() => setURL("http://localhost/questions/"));

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  setURL(originalUrl);
});

describe("QuestionsBacklog", () => {
  it("prerenders the loading shell without fetching the backlog", () => {
    const fetch = spyOn(globalThis, "fetch");
    try {
      expect(renderToString(<QuestionsBacklog />)).toContain(
        "Loading the worklist…"
      );
      expect(fetch).toHaveBeenCalledTimes(0);
    } finally {
      fetch.mockRestore();
    }
  });

  it("shows a loading note, then the worklist over the fetched backlog", async () => {
    setURL("http://localhost/base/questions/?q=loop#worklist");
    const fetch = stubFetch(() => Promise.resolve(Response.json(concepts)));
    render(<QuestionsBacklog />);
    expect(screen.getByRole("status").textContent).toBe(
      "Loading the worklist…"
    );

    const search = await screen.findByLabelText<HTMLInputElement>(
      "Search open questions"
    );
    expect(search.value).toBe("loop");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe("/base/questions/backlog.json");
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelectorAll("li li").length).toBeGreaterThan(0);
  });

  it("reports a failed fetch and retries from the error state", async () => {
    const fetch = stubFetch(() =>
      Promise.resolve(Response.json(concepts))
    ).mockImplementationOnce(() =>
      Promise.resolve(new Response(null, { status: 503 }))
    );
    render(<QuestionsBacklog />);
    const retry = await screen.findByRole("button", { name: "Retry worklist" });
    expect(screen.getByRole("status").textContent).toBe(
      "The worklist failed to load."
    );

    fireEvent.click(retry);
    expect(screen.getByRole("status").textContent).toBe(
      "Loading the worklist…"
    );
    expect(await screen.findByText("Does the loop terminate?")).toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("aborts a pending fetch when the backlog unmounts", () => {
    const fetch = stubFetch(() => Promise.withResolvers<Response>().promise);
    const { unmount } = render(<QuestionsBacklog />);
    const signal = fetch.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
