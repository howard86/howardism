import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { settle } from "@ui-sdk/core/testing";
import type { ArticlePreview } from "@/components/internal-link";
import {
  InternalLink,
  InternalLinkPreviewBody,
} from "@/components/internal-link";
import { createNextNavigationMock } from "@/test-support/next-navigation-mock";

afterEach(() => {
  cleanup();
});

const PREVIEW_META: ArticlePreview = {
  description:
    "Anthropic's agentic coding product; created by Boris Cherny late 2024; TypeScript/React; CLI/desktop/web/mobile/IDE surfaces; central tool across all 2026 sources.",
  tag: "Entity",
  title: "Claude Code",
};

describe("InternalLink — fallback paths", () => {
  it("renders a plain anchor (no popover) for external hrefs", () => {
    const { container } = render(
      <InternalLink href="https://example.com">External</InternalLink>
    );

    const anchors = container.querySelectorAll("a");
    expect(anchors).toHaveLength(1);
    expect(anchors[0].getAttribute("href")).toBe("https://example.com");
    expect(anchors[0].hasAttribute("aria-describedby")).toBe(false);
  });

  it("renders a plain anchor for /articles/* hrefs when previewMeta is omitted", () => {
    const { container } = render(
      <InternalLink href="/articles/claude-code">Claude Code</InternalLink>
    );

    const anchors = container.querySelectorAll("a");
    expect(anchors).toHaveLength(1);
    expect(anchors[0].getAttribute("href")).toBe("/articles/claude-code");
    expect(anchors[0].hasAttribute("aria-describedby")).toBe(false);
  });

  it("renders a plain anchor when the href matches the current page", async () => {
    mock.module("next/navigation", () =>
      createNextNavigationMock({ usePathname: () => "/articles/claude-code" })
    );

    // Re-import after the mock takes effect so the component picks it up.
    const { InternalLink: ScopedInternalLink } = await import(
      "@/components/internal-link"
    );

    const { container } = render(
      <ScopedInternalLink
        href="/articles/claude-code"
        previewMeta={PREVIEW_META}
      >
        Self link
      </ScopedInternalLink>
    );

    const anchors = container.querySelectorAll("a");
    expect(anchors).toHaveLength(1);
    expect(anchors[0].hasAttribute("aria-describedby")).toBe(false);

    // Restore the default mock for subsequent tests.
    mock.module("next/navigation", () =>
      createNextNavigationMock({ usePathname: () => "/" })
    );
  });
});

describe("InternalLink — popover path", () => {
  it("gives repeated previews of the same article distinct description IDs", () => {
    render(
      <>
        <InternalLink href="/articles/claude-code" previewMeta={PREVIEW_META}>
          Claude Code
        </InternalLink>
        <InternalLink href="/articles/claude-code" previewMeta={PREVIEW_META}>
          Claude Code
        </InternalLink>
      </>
    );

    const ids = screen
      .getAllByRole("link", { name: "Claude Code" })
      .map((link) => link.getAttribute("aria-describedby"));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
  });

  it("treats a trailing slash current article path as the same article", async () => {
    mock.module("next/navigation", () =>
      createNextNavigationMock({ usePathname: () => "/articles/claude-code/" })
    );
    const { InternalLink: ScopedInternalLink } = await import(
      "@/components/internal-link"
    );
    const { container } = render(
      <ScopedInternalLink
        href="/articles/claude-code"
        previewMeta={PREVIEW_META}
      >
        Self link
      </ScopedInternalLink>
    );
    expect(container.querySelector("a")?.hasAttribute("aria-describedby")).toBe(
      false
    );
    mock.module("next/navigation", () =>
      createNextNavigationMock({ usePathname: () => "/" })
    );
  });

  it("opens the popover on focus and exposes the preview content", async () => {
    render(
      <InternalLink href="/articles/claude-code" previewMeta={PREVIEW_META}>
        Claude Code
      </InternalLink>
    );

    await act(settle);
    const trigger = screen.getByRole("link", { name: "Claude Code" });
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => trigger.focus());

    await screen.findByText("Read →");
    const preview = document.getElementById(
      trigger.getAttribute("aria-describedby") ?? ""
    );
    expect(preview).toBeTruthy();
    expect(preview?.textContent).toContain("Claude Code");
    expect(preview?.textContent).toContain("Entity");
  });
});

describe("InternalLinkPreviewBody", () => {
  it("renders tag, title, description and the Read affordance", () => {
    const { container } = render(
      <InternalLinkPreviewBody meta={PREVIEW_META} />
    );

    expect(container.textContent).toContain("Entity");
    expect(container.textContent).toContain("Claude Code");
    expect(container.textContent).toContain("Anthropic's agentic coding");
    expect(container.textContent).toContain("Read →");
  });

  it("renders the description verbatim — truncation is the caller's job", () => {
    // Callers (index-row.tsx, article-link-row.tsx) truncate to
    // PREVIEW_DESCRIPTION_MAX before building the preview; the body just
    // renders what it's given.
    const longDescription = `${"a".repeat(200)}.`;
    const { container } = render(
      <InternalLinkPreviewBody
        meta={{ ...PREVIEW_META, description: longDescription }}
      />
    );

    const paragraph = container.querySelector("p");
    expect(paragraph?.textContent).toBe(longDescription);
  });
});
