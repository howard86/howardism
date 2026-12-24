import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

import { OlderIssue } from "./older-issue";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

function goTo(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new Event("hashchange"));
  });
}

function renderIssues() {
  const { container, getByRole } = render(
    <>
      <a href="#issue-3">Volume 3</a>
      <ul>
        <li id="issue-3">
          <OlderIssue id="issue-3" summary="Issue 3">
            <p>Third</p>
          </OlderIssue>
        </li>
        <li id="issue-2">
          <OlderIssue id="issue-2" summary="Issue 2">
            <p>Second</p>
          </OlderIssue>
        </li>
      </ul>
    </>
  );
  const details = (id: string) => {
    const element = container.querySelector(`#${id} > details`);
    if (!(element instanceof HTMLDetailsElement)) {
      throw new Error(`no disclosure for ${id}`);
    }
    return element;
  };
  /** What the browser does when the reader folds or unfolds the row. */
  const toggleByHand = (id: string, open: boolean) => {
    const element = details(id);
    act(() => {
      element.open = open;
      element.dispatchEvent(new Event("toggle"));
    });
  };
  return {
    isOpen: (id: string) => details(id).open,
    toggleByHand,
    volume: getByRole("link", { name: "Volume 3" }),
  };
}

describe("OlderIssue", () => {
  test("stays folded when the URL names no issue", () => {
    const { isOpen } = renderIssues();
    expect(isOpen("issue-3")).toBe(false);
    expect(isOpen("issue-2")).toBe(false);
  });

  test("opens the issue the URL fragment names, and only that one", () => {
    window.location.hash = "#issue-2";
    const { isOpen } = renderIssues();
    expect(isOpen("issue-2")).toBe(true);
    expect(isOpen("issue-3")).toBe(false);
  });

  test("opens the next issue asked for without folding the previous one", () => {
    const { isOpen } = renderIssues();
    goTo("#issue-3");
    expect(isOpen("issue-3")).toBe(true);
    expect(isOpen("issue-2")).toBe(false);
    goTo("#issue-2");
    expect(isOpen("issue-2")).toBe(true);
    expect(isOpen("issue-3")).toBe(true);
  });

  test("keeps an issue folded by hand folded when the fragment moves on", () => {
    const { isOpen, toggleByHand } = renderIssues();
    goTo("#issue-3");
    toggleByHand("issue-3", false);
    goTo("#issue-2");
    expect(isOpen("issue-3")).toBe(false);
  });

  test("reopens an issue folded by hand when its link is followed again", () => {
    const { isOpen, toggleByHand, volume } = renderIssues();
    goTo("#issue-3");
    toggleByHand("issue-3", false);
    expect(isOpen("issue-3")).toBe(false);
    // The URL already names the issue, so the browser reports no change.
    fireEvent.click(volume);
    expect(isOpen("issue-3")).toBe(true);
    expect(isOpen("issue-2")).toBe(false);
  });

  test("stays folded when its link is opened in another tab", () => {
    const { isOpen, volume } = renderIssues();
    fireEvent.click(volume, { metaKey: true });
    fireEvent.click(volume, { ctrlKey: true });
    fireEvent.click(volume, { shiftKey: true });
    fireEvent.click(volume, { altKey: true });
    fireEvent.click(volume, { button: 1 });
    expect(isOpen("issue-3")).toBe(false);
    fireEvent.click(volume);
    expect(isOpen("issue-3")).toBe(true);
  });

  test("forgets earlier requests once the archive has left the screen", () => {
    const first = renderIssues();
    goTo("#issue-3");
    expect(first.isOpen("issue-3")).toBe(true);
    cleanup();
    window.location.hash = "";
    const second = renderIssues();
    expect(second.isOpen("issue-3")).toBe(false);
  });
});
