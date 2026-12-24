import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";

import { watchPlaces } from "@/components/fragment-place";

const ORIGIN = "http://localhost";
const ARTICLE = `${ORIGIN}/articles/some-note/`;

class FakeNavigation extends EventTarget {
  currentEntry: { key: string; url: string } | null = null;
}

const setURL = (url: string) =>
  (
    window as unknown as { happyDOM: { setURL: (next: string) => void } }
  ).happyDOM.setURL(url);

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

describe("watchPlaces", () => {
  const startUrl = window.location.href;
  const scrollYBefore = Object.getOwnPropertyDescriptor(window, "scrollY");
  let navigation = new FakeNavigation();
  let scrollY = 0;
  let pageHeight = 6000;
  let scrollTo = spyOn(window, "scrollTo");
  let unwatch: () => void = () => undefined;

  /** The history entry changes the way the Navigation API reports it. */
  function move(type: string, key: string, url: string) {
    const from = navigation.currentEntry;
    navigation.currentEntry = { key, url };
    setURL(url);
    navigation.dispatchEvent(
      Object.assign(new Event("currententrychange"), {
        from,
        navigationType: type,
      })
    );
  }

  /** The reader scrolls, or the browser does it for them. */
  function scrollPageTo(top: number) {
    scrollY = top;
    window.dispatchEvent(new Event("scroll"));
  }

  /** On `url`, scrolled to `top`, then off to another page. */
  function readThenLeave(key: string, url: string, top: number) {
    move("push", key, url);
    scrollPageTo(top);
    move("push", `${key}-next`, ARTICLE);
    scrollPageTo(0);
  }

  /** Back to the entry; the browser has started for the fragment. */
  async function comeBackTo(key: string, url: string) {
    move("traverse", key, url);
    await nextFrame();
  }

  beforeEach(() => {
    navigation = new FakeNavigation();
    scrollY = 0;
    pageHeight = 6000;
    setURL(`${ORIGIN}/`);
    Object.defineProperty(window, "navigation", {
      configurable: true,
      get: () => navigation,
    });
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      get: () => scrollY,
    });
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      get: () => pageHeight,
    });
    scrollTo = spyOn(window, "scrollTo").mockImplementation(((
      options: ScrollToOptions
    ) => {
      scrollY = options.top ?? scrollY;
    }) as typeof window.scrollTo);
    unwatch = watchPlaces();
  });

  afterEach(() => {
    // Ends a hold that is still running.
    window.dispatchEvent(new Event("wheel"));
    unwatch();
    scrollTo.mockRestore();
    Reflect.deleteProperty(window, "navigation");
    Reflect.deleteProperty(document.documentElement, "scrollHeight");
    if (scrollYBefore) {
      Object.defineProperty(window, "scrollY", scrollYBefore);
    } else {
      Reflect.deleteProperty(window, "scrollY");
    }
    setURL(startUrl);
  });

  test("comes back to the place the reader had scrolled on to", async () => {
    readThenLeave("came-back", `${ORIGIN}/archive/#issue-5`, 1200);

    await comeBackTo("came-back", `${ORIGIN}/archive/#issue-5`);

    expect(scrollY).toBe(1200);
    // The site scrolls smoothly; a place being restored must not glide.
    expect(scrollTo).toHaveBeenLastCalledWith({
      behavior: "instant",
      top: 1200,
    });
  });

  test("comes back to the last place, not an earlier one", async () => {
    move("push", "last-place", `${ORIGIN}/archive/#issue-5`);
    scrollPageTo(400);
    scrollPageTo(2600);
    move("push", "last-place-next", ARTICLE);
    scrollPageTo(0);

    await comeBackTo("last-place", `${ORIGIN}/archive/#issue-5`);

    expect(scrollY).toBe(2600);
  });

  test("stays there while the browser scrolls to the fragment", async () => {
    readThenLeave("held", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("held", `${ORIGIN}/archive/#issue-5`);

    scrollPageTo(640);

    expect(scrollY).toBe(1200);
  });

  test("stays there when the router rewrites the entry it came back to", async () => {
    readThenLeave("rewritten", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("rewritten", `${ORIGIN}/archive/#issue-5`);

    move("replace", "rewritten", `${ORIGIN}/archive/#issue-5`);
    scrollPageTo(640);

    expect(scrollY).toBe(1200);
  });

  test.each(["wheel", "touchstart", "keydown", "pointerdown", "click"])(
    "lets go when the reader takes over with %s",
    async (takeover) => {
      readThenLeave(`released-${takeover}`, `${ORIGIN}/archive/#issue-5`, 1200);
      await comeBackTo(`released-${takeover}`, `${ORIGIN}/archive/#issue-5`);

      window.dispatchEvent(new Event(takeover));
      scrollPageTo(640);

      expect(scrollY).toBe(640);
    }
  );

  test("lets go when the reader moves on to another page", async () => {
    readThenLeave("moved-on", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("moved-on", `${ORIGIN}/archive/#issue-5`);

    move("push", "moved-on-further", ARTICLE);
    scrollPageTo(0);

    expect(scrollY).toBe(0);
  });

  test("lets go by itself after a second", async () => {
    readThenLeave("timed-out", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("timed-out", `${ORIGIN}/archive/#issue-5`);

    await new Promise((resolve) => setTimeout(resolve, 1050));
    scrollPageTo(640);

    expect(scrollY).toBe(640);
  });

  test("leaves a click on the fragment already in the URL to the browser", async () => {
    move("push", "same-fragment", `${ORIGIN}/archive/#issue-5`);
    scrollPageTo(1200);

    move("replace", "same-fragment", `${ORIGIN}/archive/#issue-5`);
    await nextFrame();
    scrollPageTo(40);

    expect(scrollY).toBe(40);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("leaves Back between two entries of one page to the browser", async () => {
    move("push", "entry-a", `${ORIGIN}/archive/#issue-5`);
    scrollPageTo(1200);
    move("push", "entry-b", `${ORIGIN}/archive/#issue-9`);
    scrollPageTo(3000);

    await comeBackTo("entry-a", `${ORIGIN}/archive/#issue-5`);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("comes back from the same path with another search", async () => {
    move("push", "search-a", `${ORIGIN}/questions/?q=agent#main-content`);
    scrollPageTo(1200);
    move("push", "search-b", `${ORIGIN}/questions/?q=evals`);
    scrollPageTo(0);

    await comeBackTo("search-a", `${ORIGIN}/questions/?q=agent#main-content`);

    expect(scrollY).toBe(1200);
  });

  test("notes no place while it is stopped", async () => {
    move("push", "paused", `${ORIGIN}/archive/#issue-5`);
    scrollPageTo(1200);
    unwatch();
    scrollPageTo(2000);
    unwatch = watchPlaces();
    move("push", "paused-next", ARTICLE);
    scrollPageTo(0);

    await comeBackTo("paused", `${ORIGIN}/archive/#issue-5`);

    expect(scrollY).toBe(1200);
  });

  test("leaves an entry without a fragment to the browser", async () => {
    readThenLeave("no-fragment", `${ORIGIN}/archive/`, 1200);

    await comeBackTo("no-fragment", `${ORIGIN}/archive/`);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("leaves the page alone when it comes back shorter", async () => {
    readThenLeave("shorter", `${ORIGIN}/archive/#issue-5`, 1200);
    // An issue that was open then is folded now.
    pageHeight = 4800;

    await comeBackTo("shorter", `${ORIGIN}/archive/#issue-5`);
    scrollPageTo(640);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("leaves the page alone when it comes back taller", async () => {
    readThenLeave("taller", `${ORIGIN}/archive/#issue-5`, 1200);
    pageHeight = 7200;

    await comeBackTo("taller", `${ORIGIN}/archive/#issue-5`);
    // Back to the old height, but the place was already given up.
    pageHeight = 6000;
    scrollPageTo(640);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("takes a difference just past the site bar's height for another layout", async () => {
    readThenLeave("just-past", `${ORIGIN}/archive/#issue-5`, 1200);
    pageHeight = 6100;

    await comeBackTo("just-past", `${ORIGIN}/archive/#issue-5`);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("comes back once a page that fills in late has its height", async () => {
    readThenLeave("late", `${ORIGIN}/questions/?q=agent#main-content`, 1200);
    // The list is not there yet.
    pageHeight = 800;
    await comeBackTo("late", `${ORIGIN}/questions/?q=agent#main-content`);
    expect(scrollTo).not.toHaveBeenCalled();

    pageHeight = 6000;
    await nextFrame();
    await nextFrame();

    expect(scrollY).toBe(1200);
  });

  test("stops waiting for a late page when the reader takes over", async () => {
    readThenLeave(
      "late-taken",
      `${ORIGIN}/questions/?q=agent#main-content`,
      1200
    );
    pageHeight = 800;
    await comeBackTo("late-taken", `${ORIGIN}/questions/?q=agent#main-content`);

    window.dispatchEvent(new Event("wheel"));
    pageHeight = 6000;
    await nextFrame();
    await nextFrame();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("still comes back when the site bar's height has come back", async () => {
    readThenLeave("bar-shown", `${ORIGIN}/archive/#issue-5`, 1200);
    pageHeight = 5964;

    await comeBackTo("bar-shown", `${ORIGIN}/archive/#issue-5`);

    expect(scrollY).toBe(1200);
  });

  test("does not pull the reader back when the second is over", async () => {
    readThenLeave("left-alone", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("left-alone", `${ORIGIN}/archive/#issue-5`);

    window.dispatchEvent(new Event("wheel"));
    scrollY = 640;
    await new Promise((resolve) => setTimeout(resolve, 1050));

    expect(scrollY).toBe(640);
  });

  test("gives the place up when the layout changes while it is held", async () => {
    readThenLeave("changed", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("changed", `${ORIGIN}/archive/#issue-5`);

    pageHeight = 7200;
    scrollPageTo(640);

    expect(scrollY).toBe(640);
  });

  test("puts the page right once more when the second is over", async () => {
    readThenLeave("last-word", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("last-word", `${ORIGIN}/archive/#issue-5`);

    // Moved without a scroll event to answer.
    scrollY = 640;
    await new Promise((resolve) => setTimeout(resolve, 1050));

    expect(scrollY).toBe(1200);
  });

  test("lets go even when the reader's action is kept from spreading", async () => {
    readThenLeave("kept", `${ORIGIN}/archive/#issue-5`, 1200);
    await comeBackTo("kept", `${ORIGIN}/archive/#issue-5`);
    const button = document.createElement("button");
    button.addEventListener("pointerdown", (event) => event.stopPropagation());
    document.body.append(button);
    try {
      button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      scrollPageTo(640);
      expect(scrollY).toBe(640);
    } finally {
      button.remove();
    }
  });

  test("still comes back when only the site bar's height has gone", async () => {
    readThenLeave("bar-hidden", `${ORIGIN}/archive/#issue-5`, 1200);
    pageHeight = 6036;

    await comeBackTo("bar-hidden", `${ORIGIN}/archive/#issue-5`);

    expect(scrollY).toBe(1200);
  });

  test("does nothing once it has been stopped", async () => {
    readThenLeave("stopped", `${ORIGIN}/archive/#issue-5`, 1200);
    unwatch();

    await comeBackTo("stopped", `${ORIGIN}/archive/#issue-5`);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  test("does nothing in a browser without the Navigation API", () => {
    unwatch();
    Reflect.deleteProperty(window, "navigation");

    const stop = watchPlaces();
    scrollPageTo(1200);
    stop();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
