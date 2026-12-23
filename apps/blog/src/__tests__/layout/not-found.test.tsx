import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import BlogNotFound from "@/app/(blog)/not-found";
import AppNotFound from "@/app/not-found";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";

afterEach(cleanup);

/** Mounts the app-level 404 and checks the copy and both escape links. */
describe("not-found pages", () => {
  it("describes the missing page and links back to the wiki", () => {
    render(
      <TweaksProvider>
        <AppNotFound />
      </TweaksProvider>
    );
    expect(
      screen.getByText("This page does not exist.", { exact: false })
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Browse all articles" })
        .getAttribute("href")
    ).toBe("/articles");
    expect(
      screen
        .getByRole("link", { name: "Go to the homepage" })
        .getAttribute("href")
    ).toBe("/");
  });

  it("describes the missing page and links back to the wiki", () => {
    render(
      <TweaksProvider>
        <BlogNotFound />
      </TweaksProvider>
    );
    expect(
      screen.getByText("This page does not exist.", { exact: false })
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Browse all articles" })
        .getAttribute("href")
    ).toBe("/articles");
    expect(
      screen
        .getByRole("link", { name: "Go to the homepage" })
        .getAttribute("href")
    ).toBe("/");
  });
});
