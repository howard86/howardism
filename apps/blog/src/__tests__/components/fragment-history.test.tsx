import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { FragmentHistory } from "@/components/fragment-history";

const ROUTER_STATE = { __NA: true, tree: ["", { children: ["archive", {}] }] };

const setURL = (url: string) =>
  (
    window as unknown as { happyDOM: { setURL: (next: string) => void } }
  ).happyDOM.setURL(url);

let startUrl = "";

beforeEach(() => {
  startUrl = window.location.href;
  // Paths only apply to a real origin, not to the default blank page.
  setURL("http://localhost/archive/");
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "");
  setURL(startUrl);
});

/** What a browser leaves behind a fragment link: a new entry with no state. */
function followFragment(hash: string) {
  window.history.pushState(null, "", hash);
  window.dispatchEvent(new Event("hashchange"));
}

describe("FragmentHistory", () => {
  test("gives a jump's entry the state the router wrote for the page", () => {
    window.history.replaceState(ROUTER_STATE, "");
    render(<FragmentHistory />);

    followFragment("#issue-4");

    expect(window.history.state).toEqual(ROUTER_STATE);
    expect(window.location.hash).toBe("#issue-4");
  });

  test("passes no URL with that state, so no navigation is started", () => {
    window.history.replaceState(ROUTER_STATE, "");
    render(<FragmentHistory />);
    const replaceState = spyOn(window.history, "replaceState");
    try {
      followFragment("#issue-4");
      expect(replaceState.mock.calls).toEqual([[ROUTER_STATE, ""]]);
    } finally {
      replaceState.mockRestore();
    }
  });

  test("uses the state as it is when the link is clicked", () => {
    render(<FragmentHistory />);
    // The router writes its state after the page is on screen.
    window.history.replaceState(ROUTER_STATE, "");

    fireEvent.click(document.body);
    followFragment("#issue-4");

    expect(window.history.state).toEqual(ROUTER_STATE);
  });

  test("uses the state of an entry the reader came back to", () => {
    render(<FragmentHistory />);
    window.history.replaceState(ROUTER_STATE, "");
    window.dispatchEvent(new PopStateEvent("popstate"));

    followFragment("#issue-4");

    expect(window.history.state).toEqual(ROUTER_STATE);
  });

  test("reads the state even when the clicked element keeps its click", () => {
    render(<FragmentHistory />);
    window.history.replaceState(ROUTER_STATE, "");
    const button = document.createElement("button");
    button.addEventListener("click", (event) => event.stopPropagation());
    document.body.append(button);
    try {
      fireEvent.click(button);
      followFragment("#issue-4");
      expect(window.history.state).toEqual(ROUTER_STATE);
    } finally {
      button.remove();
    }
  });

  test("asks the router to record the entry when it has no state to give", () => {
    render(<FragmentHistory />);
    const replaceState = spyOn(window.history, "replaceState");
    try {
      followFragment("#issue-4");
      expect(replaceState.mock.calls).toEqual([
        [null, "", window.location.href],
      ]);
    } finally {
      replaceState.mockRestore();
    }
  });

  test("does not give one page's state to another page", () => {
    window.history.replaceState(ROUTER_STATE, "");
    render(<FragmentHistory />);
    window.history.pushState(null, "", "/shelf/");

    followFragment("#shelf-export");

    expect(window.location.pathname).toBe("/shelf/");
    expect(window.history.state).not.toEqual(ROUTER_STATE);
  });

  test("does not give one search's state to another search", () => {
    window.history.replaceState(ROUTER_STATE, "", "/questions/?q=agent");
    render(<FragmentHistory />);
    window.history.pushState(null, "", "/questions/?q=evals");

    followFragment("#main-content");

    expect(window.location.search).toBe("?q=evals");
    expect(window.history.state).not.toEqual(ROUTER_STATE);
  });

  test("leaves an entry alone that already has its state", () => {
    const entry = { __NA: true, tree: ["", { children: ["shelf", {}] }] };
    window.history.replaceState(ROUTER_STATE, "");
    render(<FragmentHistory />);
    window.history.pushState(entry, "", "#issue-4");

    window.dispatchEvent(new Event("hashchange"));

    expect(window.history.state).toEqual(entry);
  });

  test("leaves history alone once it is off the page", () => {
    window.history.replaceState(ROUTER_STATE, "");
    render(<FragmentHistory />);
    cleanup();
    const replaceState = spyOn(window.history, "replaceState");
    try {
      followFragment("#issue-4");
      expect(replaceState.mock.calls).toEqual([]);
    } finally {
      replaceState.mockRestore();
    }
  });
});
