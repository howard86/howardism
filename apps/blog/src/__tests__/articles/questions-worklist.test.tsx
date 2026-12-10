import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import type { OpenQuestionConcept } from "@/app/(blog)/articles/service";
import { QuestionsWorklist } from "@/app/(blog)/questions/questions-worklist";

const concepts: OpenQuestionConcept[] = [
  {
    domain: "agent-systems",
    slug: "agent-loop-pattern",
    title: "Agent Loop Pattern",
    questions: [
      {
        kind: "now",
        text: "Does the loop terminate on a partial tool result?",
      },
      { kind: "source", text: "Who first published the harness benchmark?" },
    ],
    resolved: ["Retries are capped at three."],
  },
  {
    domain: "evals-and-benchmarks",
    slug: "eval-drift",
    title: "Eval Drift",
    questions: [{ kind: "wait", text: "Will the benchmark be rerun in 2027?" }],
    resolved: [],
  },
];

const FOUR_LINES = /4 lines/u;
const TWO_OF_FOUR = /2 of 4/u;
const NO_MATCH = /Nothing in the backlog matches/u;
const CLEAR = /Clear filters/u;
const agent = createAgent();

const searchBox = () =>
  screen.getByLabelText<HTMLInputElement>("Search open questions");
const originalUrl = window.location.href;
const questionsUrl = "http://localhost/questions/";
const setURL = (url: string) =>
  (
    window as unknown as { happyDOM: { setURL: (next: string) => void } }
  ).happyDOM.setURL(url);

/**
 * Line text, read off the rendered rows. Search wraps every match in a `mark`,
 * so a question's text is split across elements and only reads back whole here.
 */
const lines = (): string =>
  [...document.querySelectorAll("li li")]
    .map((node) => node.textContent ?? "")
    .join("\n");

/** Stanza order, read off the concept headings' hrefs. */
const stanzaOrder = (): string[] =>
  [...document.querySelectorAll('a[href$="#open-questions"]')].map(
    (node) => node.getAttribute("href") ?? ""
  );

beforeEach(() => setURL(questionsUrl));

afterEach(() => {
  cleanup();
  setURL(originalUrl);
});

describe("QuestionsWorklist", () => {
  it("restores a direct link without writing history and preserves other parameters", () => {
    const url = `${questionsUrl}?q=loop&kind=now&domain=agent-systems&sort=weight&extra=keep#backlog`;
    setURL(url);
    const push = spyOn(window.history, "pushState");
    const replace = spyOn(window.history, "replaceState");

    try {
      render(<QuestionsWorklist concepts={concepts} />);
      expect(push).toHaveBeenCalledTimes(0);
      expect(replace).toHaveBeenCalledTimes(0);
      expect(window.location.href).toBe(url);
      expect(searchBox().value).toBe("loop");
      expect(document.querySelectorAll("li li")).toHaveLength(1);
      expect(lines()).toContain(
        "Does the loop terminate on a partial tool result?"
      );
      expect(
        screen.getByRole("radio", { name: "Most open", checked: true })
      ).toBeDefined();

      fireEvent.input(searchBox(), { target: { value: "partial" } });
      expect(window.location.search).toBe(
        "?q=partial&kind=now&domain=agent-systems&sort=weight&extra=keep"
      );
      expect(window.location.hash).toBe("#backlog");
      expect(push).toHaveBeenCalledTimes(1);
      expect(replace).toHaveBeenCalledTimes(0);
    } finally {
      push.mockRestore();
      replace.mockRestore();
    }
  });

  it("restores the input and filters through Back and Forward", async () => {
    window.history.pushState(null, "", "/questions/?q=benchmark");
    render(<QuestionsWorklist concepts={concepts} />);

    fireEvent.click(screen.getByText("Evals & Benchmarks"));
    expect(window.location.search).toBe(
      "?q=benchmark&domain=evals-and-benchmarks"
    );
    expect(lines()).not.toContain("Who first published");
    fireEvent.input(searchBox(), { target: { value: "d" } });
    fireEvent.input(searchBox(), { target: { value: "dri" } });
    fireEvent.input(searchBox(), { target: { value: "drift" } });
    expect(searchBox().value).toBe("drift");

    const traverse = async (move: () => void, search: string) => {
      await act(async () => {
        move();
        await waitFor(() => expect(window.location.search).toBe(search));
      });
    };

    await traverse(
      () => window.history.back(),
      "?q=benchmark&domain=evals-and-benchmarks"
    );
    expect(searchBox().value).toBe("benchmark");
    expect(lines()).not.toContain("Who first published");
    await traverse(() => window.history.back(), "?q=benchmark");
    expect(lines()).toContain("Who first published");
    await traverse(
      () => window.history.forward(),
      "?q=benchmark&domain=evals-and-benchmarks"
    );
    expect(lines()).not.toContain("Who first published");
    await traverse(
      () => window.history.forward(),
      "?q=drift&domain=evals-and-benchmarks"
    );
    expect(searchBox().value).toBe("drift");
    fireEvent.input(searchBox(), { target: { value: "rerun" } });
    await traverse(
      () => window.history.back(),
      "?q=drift&domain=evals-and-benchmarks"
    );
    expect(searchBox().value).toBe("drift");
  });

  it("focuses the search with slash only while mounted", () => {
    const { unmount } = render(<QuestionsWorklist concepts={concepts} />);
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(searchBox());
    unmount();
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(true);
  });

  it("renders every line and tallies each triage bucket", () => {
    render(<QuestionsWorklist concepts={concepts} />);
    expect(lines()).toContain("Does the loop terminate");
    expect(lines()).toContain("Will the benchmark be rerun");
    expect(lines()).toContain("Retries are capped at three.");
    // Four lines across two concepts.
    expect(screen.getByText(FOUR_LINES)).toBeDefined();
    expect(screen.getByText("Answerable now")).toBeDefined();
    expect(screen.getByLabelText("Filter by triage")).toBeDefined();
  });

  it("narrows to the lines matching every search token", () => {
    render(<QuestionsWorklist concepts={concepts} />);
    fireEvent.input(searchBox(), { target: { value: "benchmark" } });
    expect(lines()).toContain("Who first published");
    expect(lines()).toContain("Will the benchmark be rerun");
    expect(lines()).not.toContain("Does the loop terminate");
    expect(screen.getByText(TWO_OF_FOUR)).toBeDefined();
    expect(document.querySelectorAll("mark").length).toBe(2);
  });

  it("matches a line through its concept title", () => {
    render(<QuestionsWorklist concepts={concepts} />);
    fireEvent.input(searchBox(), { target: { value: "eval drift" } });
    expect(lines()).toContain("Will the benchmark be rerun");
    expect(lines()).not.toContain("Who first published");
  });

  it("restores the filed order after sorting by weight", () => {
    // Reversed, so the order the manifest supplies is NOT the weight order.
    render(<QuestionsWorklist concepts={[...concepts].reverse()} />);
    const filed = [
      "/articles/eval-drift#open-questions",
      "/articles/agent-loop-pattern#open-questions",
    ];
    expect(stanzaOrder()).toEqual(filed);

    fireEvent.click(screen.getByText("Most open"));
    expect(stanzaOrder()).toEqual([...filed].reverse());

    // Sorting must not have reordered the memoised scope behind the filter.
    fireEvent.click(screen.getByText("Filed"));
    expect(stanzaOrder()).toEqual(filed);
  });

  it("filters to one triage bucket and back", () => {
    render(<QuestionsWorklist concepts={concepts} />);
    const now = screen.getByText("Answerable now");
    fireEvent.click(now);
    expect(lines()).toContain("Does the loop terminate");
    expect(lines()).not.toContain("Who first published");
    expect(lines()).not.toContain("Retries are capped at three.");
    fireEvent.click(now);
    expect(lines()).toContain("Who first published");
  });

  it("filters by domain and offers a way out of an empty result", () => {
    render(<QuestionsWorklist concepts={concepts} />);
    fireEvent.click(screen.getByText("Evals & Benchmarks"));
    expect(lines()).not.toContain("Does the loop terminate");
    fireEvent.input(searchBox(), { target: { value: "zzzz" } });
    expect(screen.getByText(NO_MATCH)).toBeDefined();
    fireEvent.click(screen.getByText(CLEAR));
    expect(lines()).toContain("Does the loop terminate");
  });

  it("lets an SDK agent search and sort the worklist", async () => {
    render(<QuestionsWorklist concepts={[...concepts].reverse()} />);

    const controls = agent.snapshot().filter((entry) => !entry.offPage);
    const labels = controls.map((entry) => entry.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        "Search open questions",
        "Sort concepts",
        "Filter by triage",
        "Filter by domain",
      ])
    );
    const sort = controls.find((entry) => entry.label === "Sort concepts");
    const weight = sort?.items?.find((item) => item.label === "Most open");
    expect(weight?.value).toBe("weight");

    const [, sorted] = await Promise.all([
      screen.findByRole("radio", { name: "Most open", checked: true }),
      agent.act({
        steps: [
          { ref: "Sort concepts", action: "setValue", args: [weight?.value] },
        ],
      }),
    ]);
    expect(sorted.ok, sorted.error?.message).toBe(true);
    expect(stanzaOrder()[0]).toBe(
      "/articles/agent-loop-pattern#open-questions"
    );

    const [, searched] = await Promise.all([
      screen.findByText(TWO_OF_FOUR),
      agent.act({
        steps: [
          {
            ref: "Search open questions",
            action: "setValue",
            args: ["benchmark"],
          },
        ],
      }),
    ]);
    expect(searched.ok, searched.error?.message).toBe(true);
    expect(lines()).toContain("Who first published");
    expect(lines()).not.toContain("Does the loop terminate");
  });

  it("renders the vault's inline markup as elements, not as characters", () => {
    const marked: OpenQuestionConcept[] = [
      {
        domain: "agent-systems",
        slug: "agent-loop-pattern",
        title: "Agent Loop Pattern",
        questions: [
          {
            kind: null,
            text: "Do gains hold when **normalized for size**, or is `churn` the *real* signal? See [the paper](/articles/eval-drift).",
          },
        ],
        resolved: [],
      },
    ];
    render(<QuestionsWorklist concepts={marked} />);

    expect(document.querySelector("li li strong")?.textContent).toBe(
      "normalized for size"
    );
    expect(document.querySelector("li li em")?.textContent).toBe("real");
    expect(document.querySelector("li li code")?.textContent).toBe("churn");
    const link = document.querySelector<HTMLAnchorElement>(
      'li li a[href="/articles/eval-drift"]'
    );
    expect(link?.textContent).toBe("the paper");
    // The markers themselves must not survive into the rendered prose.
    expect(lines()).not.toContain("**");
    expect(lines()).not.toContain("`");
  });

  it("searches the prose, not the markup around it", () => {
    const marked: OpenQuestionConcept[] = [
      {
        domain: "agent-systems",
        slug: "agent-loop-pattern",
        title: "Agent Loop Pattern",
        questions: [{ kind: null, text: "Does **normalization** hold?" }],
        resolved: [],
      },
    ];
    render(<QuestionsWorklist concepts={marked} />);
    fireEvent.input(searchBox(), { target: { value: "normalization" } });
    expect(lines()).toContain("Does normalization hold?");
    expect(document.querySelector("strong mark")?.textContent).toBe(
      "normalization"
    );
  });

  it("keeps working when the manifest carries no triage tags", () => {
    const untagged: OpenQuestionConcept[] = [
      {
        domain: "agent-systems",
        slug: "agent-loop-pattern",
        title: "Agent Loop Pattern",
        questions: [{ kind: null, text: "An untagged bullet." }],
        resolved: [],
      },
    ];
    render(<QuestionsWorklist concepts={untagged} />);
    expect(screen.getByText("An untagged bullet.")).toBeDefined();
    // A single bucket carries no distribution, so the tally band stays hidden.
    expect(screen.queryByLabelText("Filter by triage")).toBeNull();
  });
});
