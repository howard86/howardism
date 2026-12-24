import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import { FragmentHistory } from "@/components/fragment-history";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

function followFragment(hash: string) {
  window.location.hash = hash;
  window.dispatchEvent(new Event("hashchange"));
}

describe("FragmentHistory", () => {
  test("records the entry a fragment jump added, so the router knows it", () => {
    const replaceState = spyOn(window.history, "replaceState");
    try {
      render(<FragmentHistory />);
      followFragment("#issue-4");
      expect(replaceState).toHaveBeenCalledTimes(1);
      expect(replaceState).toHaveBeenCalledWith(null, "", window.location.href);
      expect(window.location.hash).toBe("#issue-4");
    } finally {
      replaceState.mockRestore();
    }
  });

  test("leaves history alone once it is off the page", () => {
    const replaceState = spyOn(window.history, "replaceState");
    try {
      render(<FragmentHistory />);
      cleanup();
      followFragment("#issue-4");
      expect(replaceState).not.toHaveBeenCalled();
    } finally {
      replaceState.mockRestore();
    }
  });
});
