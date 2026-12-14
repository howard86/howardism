import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";

import { Footer } from "@/app/(blog)/(layout)/footer";
import SocialLinks from "@/app/(blog)/social-links";

afterEach(() => {
  cleanup();
});

describe("footer assets", () => {
  it("renders the three labelled asset groups and their links", () => {
    render(<Footer />);

    for (const heading of ["Subscribe", "For machines", "Elsewhere"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeDefined();
      expect(screen.getByRole("region", { name: heading })).toBeDefined();
    }

    const expectedLinks = [
      ["RSS", "/rss/feed.xml"],
      ["JSON feed", "/rss/feed.json"],
      ["llms.txt", "/llms.txt"],
      ["sitemap.xml", "/sitemap.xml"],
    ];

    for (const [label, href] of expectedLinks) {
      expect(
        screen.getByRole("link", { name: label }).getAttribute("href")
      ).toBe(href);
    }
  });

  it("shares decorative sprite icons across both sets of social links", () => {
    render(<Footer />);
    render(<SocialLinks />);

    const socials = [
      ["github", "GitHub", "Follow on GitHub", "https://github.com/Howard86/"],
      [
        "linkedin",
        "LinkedIn",
        "Follow on LinkedIn",
        "https://www.linkedin.com/in/howard-tai-4b52b086/",
      ],
      ["x", "X", "Follow on Twitter", "https://twitter.com/howard86_"],
      [
        "email",
        "Email",
        "Contact Howard via email",
        "mailto:howard@howardism.dev",
      ],
    ];

    for (const [icon, label, ariaLabel, href] of socials) {
      for (const name of [label, ariaLabel]) {
        const link = screen.getByRole("link", { name });
        expect(link.getAttribute("href")).toBe(href);
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.getAttribute("rel")).toBe("noreferrer");
        const svg = link.querySelector(
          'svg[aria-hidden="true"][focusable="false"]'
        );
        expect(svg?.querySelector("use")?.getAttribute("href")).toBe(
          `/assets/social.svg#${icon}`
        );
      }
    }
  });

  it("keeps navigation out and renders file routes as plain anchors", () => {
    const { container } = render(<Footer />);

    for (const href of ["/", "/articles", "/questions", "/shelf"]) {
      expect(container.querySelector(`a[href="${href}"]`)).toBeNull();
    }

    expect(container.querySelectorAll('a[href="/rss/feed.xml"]').length).toBe(
      1
    );
    for (const href of [
      "/rss/feed.xml",
      "/rss/feed.json",
      "/llms.txt",
      "/sitemap.xml",
    ]) {
      const link = container.querySelector(`a[href="${href}"]`);
      expect(link?.tagName).toBe("A");
      expect(link?.hasAttribute("target")).toBe(false);
    }
  });
});
