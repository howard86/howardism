import { describe, expect, it } from "bun:test";

import { headingResolver, indexHeadings } from "../import-wiki/headings.ts";
import type { RawDoc } from "../import-wiki/parse.ts";
import {
  buildSourcesSection,
  computeReadingTime,
  detectEntityPrefix,
  escapeMdxBody,
  firstHeading,
  firstParagraph,
  redactLocalPaths,
  rewriteWikilinks,
  stripAuthoringTags,
  stripDuplicateLeadingHeading,
  stripHtmlComments,
} from "../import-wiki/transform.ts";

describe("stripAuthoringTags", () => {
  it("drops trailing #oq/* triage tags from question bullets", () => {
    const body = [
      "## Open Questions",
      "",
      "- Does the bottleneck hold at scale? #oq/source",
      "- Who owns the budget? #oq/now",
    ].join("\n");

    expect(stripAuthoringTags(body)).toBe(
      [
        "## Open Questions",
        "",
        "- Does the bottleneck hold at scale?",
        "- Who owns the budget?",
      ].join("\n")
    );
  });

  it("keeps backticked mentions of the taxonomy itself", () => {
    const heading = "## Predictions — `#oq/wait` (79)";

    expect(stripAuthoringTags(heading)).toBe(heading);
  });
});

describe("rewriteWikilinks", () => {
  it("renders vault index-page links as plain text without reporting them", () => {
    const { body, unresolved, hasInternalLink } = rewriteWikilinks(
      "See [[wiki/sources]], [[sources-table|the table]] and [[log]].",
      new Map()
    );
    expect(body).toBe("See Sources, the table and Log.");
    expect(unresolved).toEqual([]);
    expect(hasInternalLink).toBe(false);
  });

  it("resolves a bare link naming a raw doc like [[raw/<slug>]]", () => {
    const rawIndex = new Map<string, RawDoc>([
      [
        "darwinx-evolving-agent-harnesses",
        {
          slug: "darwinx-evolving-agent-harnesses",
          title: "DarwinX",
          url: "https://example.com/darwinx",
        },
      ],
    ]);
    const bare = rewriteWikilinks(
      "See [[darwinx-evolving-agent-harnesses|the paper]].",
      new Map(),
      rawIndex
    );
    const explicit = rewriteWikilinks(
      "See [[raw/darwinx-evolving-agent-harnesses|the paper]].",
      new Map(),
      rawIndex
    );
    expect(bare.body).toBe("See [the paper](https://example.com/darwinx).");
    expect(bare.body).toBe(explicit.body);
    expect(bare.unresolved).toEqual([]);
  });

  it("still reports genuinely unknown links", () => {
    const { unresolved } = rewriteWikilinks(
      "[[nope]] and [[sources]].",
      new Map()
    );
    expect(unresolved).toEqual(["nope"]);
  });

  it("rewrites in-set slug to a markdown link with frontmatter title", () => {
    const map = new Map([["claude-code", "Claude Code"]]);
    const { body, hasInternalLink } = rewriteWikilinks(
      "See [[claude-code]] for details.",
      map
    );
    expect(body).toBe("See [Claude Code](/articles/claude-code) for details.");
    expect(hasInternalLink).toBe(true);
  });

  it("preserves an explicit |label| when present", () => {
    const map = new Map([["claude-code", "Claude Code"]]);
    const { body } = rewriteWikilinks("Try [[claude-code|Claude]] today.", map);
    expect(body).toBe("Try [Claude](/articles/claude-code) today.");
  });

  it("renders raw/<name> as plain humanised text and flags nothing", () => {
    const map = new Map<string, string>();
    const { body, hasInternalLink, unresolved } = rewriteWikilinks(
      "Source: [[raw/Best Practices for Claude Code]].",
      map
    );
    expect(body).toBe("Source: Best Practices for Claude Code.");
    expect(hasInternalLink).toBe(false);
    expect(unresolved).toEqual([]);
  });

  it("records unresolved slugs and renders them as title-cased plain text", () => {
    const map = new Map<string, string>();
    const { body, unresolved, hasInternalLink } = rewriteWikilinks(
      "See [[missing-page]].",
      map
    );
    expect(body).toBe("See Missing Page.");
    expect(hasInternalLink).toBe(false);
    expect(unresolved).toEqual(["missing-page"]);
  });

  it("links a same-page anchor to the heading's rehype-slug id", () => {
    const map = new Map<string, string>();
    const { body, unresolved, hasInternalLink } = rewriteWikilinks(
      "Defined under [[#AlphaProof (the tool)|AlphaProof]] above.",
      map
    );
    expect(body).toBe(
      "Defined under [AlphaProof](#alphaproof-the-tool) above."
    );
    expect(unresolved).toEqual([]);
    expect(hasInternalLink).toBe(false);
  });

  it("labels an unlabelled same-page anchor with the heading text", () => {
    const { body } = rewriteWikilinks("See [[#Key Ideas]].", new Map());
    expect(body).toBe("See [Key Ideas](#key-ideas).");
  });

  it("resolves repeated child headings in the destination article's TOC order", () => {
    const map = new Map([["agents", "Agents"]]);
    const source = [
      "## Setup",
      "### Tool Use",
      "## Design",
      "~~~",
      "### Tool Use",
      "~~~",
      "### **Tool** Use ###",
      "",
      "See [[#Design#Tool Use|local tools]] and [[agents#Design#Tool Use|tools]].",
      "See [[agents#Unknown#Tool Use|unknown]].",
    ].join("\n");
    const resolve = headingResolver(
      new Map([["agents", indexHeadings(source)]])
    );
    const { body } = rewriteWikilinks(source, map, undefined, {
      resolve,
      sourceSlug: "agents",
    });
    expect(body).toContain(
      "See [local tools](#tool-use-1) and [tools](/articles/agents#tool-use-1)."
    );
    expect(body).toContain("See [unknown](/articles/agents).");
    expect(resolve("agents", "Setup#Tool Use")).toBe("tool-use");
  });

  it("preserves slashes in heading targets, including folder-qualified links", () => {
    const map = new Map([["agents", "Agents"]]);
    const resolve = headingResolver(
      new Map([["agents", indexHeadings("## Input/Output")]])
    );
    const { body, unresolved } = rewriteWikilinks(
      "See [[#Input/Output|I/O]] and [[wiki/concepts/agents#Input/Output|details]].",
      map,
      undefined,
      { resolve, sourceSlug: "agents" }
    );
    expect(body).toBe(
      "See [I/O](#inputoutput) and [details](/articles/agents#inputoutput)."
    );
    expect(unresolved).toEqual([]);
  });

  it("does not turn a block ID into a heading fragment", () => {
    const { body, unresolved } = rewriteWikilinks(
      "See [[#^example|the block]] and [[agents#^example|the note]].",
      new Map([["agents", "Agents"]])
    );
    expect(body).toBe("See the block and [the note](/articles/agents).");
    expect(unresolved).toEqual([]);
  });

  it("keeps non-ASCII heading ids and percent-encodes them in the href", () => {
    const { body } = rewriteWikilinks("見 [[#設計 原則|原則]]。", new Map());
    expect(body).toBe(`見 [原則](#${encodeURIComponent("設計-原則")})。`);
  });

  it("resolves [[home]] to the blog root instead of flagging it", () => {
    const map = new Map<string, string>();
    const { body, unresolved, hasInternalLink } = rewriteWikilinks(
      "See [[home]] for all domains.",
      map
    );
    expect(body).toBe("See [Home](/) for all domains.");
    expect(unresolved).toEqual([]);
    expect(hasInternalLink).toBe(true);
  });

  it("accepts the escaped pipe `\\|` from markdown-table wikilinks", () => {
    const map = new Map([
      ["codex-app-server-protocol", "Codex App Server Protocol"],
    ]);
    const { body, hasInternalLink } = rewriteWikilinks(
      "Run [[codex-app-server-protocol\\|Codex App Server]] for stdio.",
      map
    );
    expect(body).toBe(
      "Run [Codex App Server](/articles/codex-app-server-protocol) for stdio."
    );
    expect(hasInternalLink).toBe(true);
  });

  it("slugs the anchor suffix the way rehype-slug ids the heading", () => {
    const map = new Map([
      ["claude-code-best-practices", "Claude Code Best Practices"],
    ]);
    const { body } = rewriteWikilinks(
      "See [[claude-code-best-practices#Scaling Patterns]].",
      map
    );
    expect(body).toBe(
      "See [Claude Code Best Practices](/articles/claude-code-best-practices#scaling-patterns)."
    );
  });

  it("resolves a capitalised wikilink to the lowercase slug", () => {
    const map = new Map([["anthropic", "Anthropic"]]);
    const { body } = rewriteWikilinks("Made by [[Anthropic]].", map);
    expect(body).toBe("Made by [Anthropic](/articles/anthropic).");
  });

  it("strips the wiki/<folder>/ prefix when resolving", () => {
    const map = new Map([["what-are-ai-tools", "What Are AI Tools?"]]);
    const { body, hasInternalLink } = rewriteWikilinks(
      "Refer to [[wiki/derived/what-are-ai-tools]].",
      map
    );
    expect(body).toBe(
      "Refer to [What Are AI Tools?](/articles/what-are-ai-tools)."
    );
    expect(hasInternalLink).toBe(true);
  });

  it("upgrades [[raw/...]] to a clickable link when the raw doc has a URL", () => {
    const slugTitleMap = new Map<string, string>();
    const rawIndex = new Map<string, RawDoc>([
      [
        "boris",
        {
          slug: "boris",
          title: "Boris Cherny: Why Coding Is Solved",
          url: "https://www.youtube.com/watch?v=SlGRN8jh2RI",
        },
      ],
    ]);
    const { body } = rewriteWikilinks(
      "Source: [[raw/boris]].",
      slugTitleMap,
      rawIndex
    );
    expect(body).toBe(
      "Source: [Boris Cherny: Why Coding Is Solved](https://www.youtube.com/watch?v=SlGRN8jh2RI)."
    );
  });

  it("falls back to plain raw-doc title when no URL is known", () => {
    const slugTitleMap = new Map<string, string>();
    const rawIndex = new Map<string, RawDoc>([
      ["clip", { slug: "clip", title: "Plain Clipping" }],
    ]);
    const { body } = rewriteWikilinks(
      "Source: [[raw/clip]].",
      slugTitleMap,
      rawIndex
    );
    expect(body).toBe("Source: Plain Clipping.");
  });

  it("preserves humanised behaviour for [[raw/...]] without a rawIndex", () => {
    const slugTitleMap = new Map<string, string>();
    const { body } = rewriteWikilinks(
      "Source: [[raw/Best Practices for Claude Code]].",
      slugTitleMap
    );
    expect(body).toBe("Source: Best Practices for Claude Code.");
  });
});

describe("buildSourcesSection", () => {
  it("renders a bullet list, alphabetical by title, with links when URL is set", () => {
    const out = buildSourcesSection([
      {
        title: "Introducing Claude Opus 4.7",
        url: "https://www.anthropic.com/news/claude-opus-4-7",
      },
      { title: "Model Spec Midtraining" },
      {
        title: "Boris Cherny: Why Coding Is Solved",
        url: "https://www.youtube.com/watch?v=SlGRN8jh2RI",
      },
    ]);
    expect(out).toBe(
      [
        "## Sources",
        "",
        "- [Boris Cherny: Why Coding Is Solved](https://www.youtube.com/watch?v=SlGRN8jh2RI)",
        "- [Introducing Claude Opus 4.7](https://www.anthropic.com/news/claude-opus-4-7)",
        "- Model Spec Midtraining",
        "",
        "",
      ].join("\n")
    );
  });

  it("sorts case-insensitively", () => {
    const out = buildSourcesSection([
      { title: "boris", url: "https://example.com/" },
      { title: "Anthropic" },
    ]);
    expect(out).toContain("- Anthropic\n- [boris]");
  });

  it("returns an empty string when there are no sources", () => {
    expect(buildSourcesSection([])).toBe("");
  });
});

describe("escapeMdxBody", () => {
  it("escapes braces and lone < outside code blocks", () => {
    const input = "Use {props} when x < 5.";
    expect(escapeMdxBody(input)).toBe("Use \\{props\\} when x &lt; 5.");
  });

  it("preserves content inside fenced code blocks verbatim", () => {
    const input = [
      "before {x}",
      "```ts",
      "if (x < 5) { return; }",
      "```",
      "after {y}",
    ].join("\n");
    const out = escapeMdxBody(input);
    const lines = out.split("\n");
    expect(lines[0]).toBe("before \\{x\\}");
    expect(lines[1]).toBe("```ts");
    expect(lines[2]).toBe("if (x < 5) { return; }");
    expect(lines[3]).toBe("```");
    expect(lines[4]).toBe("after \\{y\\}");
  });

  it("escapes < before a letter so generic types in prose don't break MDX", () => {
    const input =
      "Returns a Promise<T> that resolves to a Map<string, number>.";
    expect(escapeMdxBody(input)).toBe(
      "Returns a Promise&lt;T> that resolves to a Map&lt;string, number>."
    );
  });

  it("escapes < in raw JSX/HTML prose so it renders as literal text", () => {
    const input = '<Image alt="x" />';
    expect(escapeMdxBody(input)).toBe('&lt;Image alt="x" />');
  });

  it("preserves inline code spans", () => {
    const input = "Set the `{x}` placeholder and check `a < b`.";
    expect(escapeMdxBody(input)).toBe(input);
  });

  it("preserves content in double-backtick inline code spans", () => {
    const input = "Render ``{children}`` to project the slot.";
    expect(escapeMdxBody(input)).toBe(input);
  });

  it("escapes a stray backtick that has no matching closer", () => {
    const input = "Trailing ` is just prose with {braces}.";
    expect(escapeMdxBody(input)).toBe(
      "Trailing ` is just prose with \\{braces\\}."
    );
  });

  it("does not double-escape braces already escaped in the source (LaTeX)", () => {
    const input = "high-dim GHZ-state existence for $N=d\\in\\{4,6,10\\}$.";
    expect(escapeMdxBody(input)).toBe(input);
  });
});

describe("stripDuplicateLeadingHeading", () => {
  it("removes a leading H1 that matches the title", () => {
    const body = "# Claude Code\n\nBody starts here.";
    expect(stripDuplicateLeadingHeading(body, "Claude Code")).toBe(
      "Body starts here."
    );
  });

  it("leaves the H1 alone when it does not match", () => {
    const body = "# Different Title\n\nBody.";
    expect(stripDuplicateLeadingHeading(body, "Claude Code")).toBe(
      "# Different Title\n\nBody."
    );
  });

  it("leaves bodies without a leading H1 alone", () => {
    const body = "Body starts here.";
    expect(stripDuplicateLeadingHeading(body, "Claude Code")).toBe(
      "Body starts here."
    );
  });
});

describe("firstHeading", () => {
  it("returns the leading H1 text", () => {
    expect(firstHeading("# Formal Mathematics\n\nBody.")).toBe(
      "Formal Mathematics"
    );
  });

  it("ignores leading blank lines before the H1", () => {
    expect(firstHeading("\n\n# Entities — People\n\nBody.")).toBe(
      "Entities — People"
    );
  });

  it("returns an empty string when the body opens with no H1", () => {
    expect(firstHeading("> A blockquote, not a heading.")).toBe("");
  });
});

describe("stripHtmlComments", () => {
  it("blanks a single-line comment, keeping block separation", () => {
    const body = "> Map of Content.\n<!-- BEGIN GENERATED: moc -->\n- [[a]]";
    expect(stripHtmlComments(body)).toBe("> Map of Content.\n\n- [[a]]");
  });

  it("drops a multi-line comment block", () => {
    const body = "Intro.\n<!-- TODO: author\nthis later. -->\nOutro.";
    expect(stripHtmlComments(body)).toBe("Intro.\n\nOutro.");
  });

  it("leaves prose without comments untouched", () => {
    const body = "No comments here.\n\nJust prose.";
    expect(stripHtmlComments(body)).toBe(body);
  });
});

describe("computeReadingTime", () => {
  it("returns 1 for very short bodies", () => {
    expect(computeReadingTime("hello world")).toBe(1);
  });

  it("rounds up to the next minute at 200 wpm", () => {
    const words = Array.from({ length: 250 }, () => "word").join(" ");
    expect(computeReadingTime(words)).toBe(2);
  });

  it("handles empty input", () => {
    expect(computeReadingTime("")).toBe(1);
  });
});

describe("redactLocalPaths", () => {
  it("strips the obsidian-vault root, with or without backticks", () => {
    expect(
      redactLocalPaths("Regenerated from `obsidian-vault/Howardism/wiki/`.")
    ).toBe("Regenerated.");
    expect(
      redactLocalPaths("See obsidian-vault/Howardism/wiki/ for details.")
    ).toBe("See for details.");
  });

  it("drops `raw/assets/<file>` references and cleans the surrounding prose", () => {
    expect(
      redactLocalPaths(
        "Local PDF saved at `raw/assets/model-spec.pdf` for appendix lookups."
      )
    ).toBe("Local PDF saved for appendix lookups.");
  });

  it("rewrites well-known vault directories and files to neutral nouns", () => {
    expect(redactLocalPaths("Filed in `wiki/derived/`.")).toBe(
      "Filed in derived."
    );
    expect(redactLocalPaths("See `wiki/index.md` for the catalog.")).toBe(
      "See the index for the catalog."
    );
    expect(
      redactLocalPaths("Bumped wiki/index.md and added wiki/log.md entries.")
    ).toBe("Bumped the index and added the log entries.");
  });

  it("leaves prose without vault paths unchanged", () => {
    const input = "Plain prose with no vault references at all.";
    expect(redactLocalPaths(input)).toBe(input);
  });
});

describe("detectEntityPrefix", () => {
  it("strips a leading underscore-style `_Entity._` marker and flags it", () => {
    const result = detectEntityPrefix(
      "_Entity._ Anthropic's agentic coding product."
    );
    expect(result.isEntity).toBe(true);
    expect(result.description).toBe("Anthropic's agentic coding product.");
  });

  it("strips a leading asterisk-style `*Entity.*` marker and flags it", () => {
    const result = detectEntityPrefix(
      "*Entity.* Anthropic's agentic coding product."
    );
    expect(result.isEntity).toBe(true);
    expect(result.description).toBe("Anthropic's agentic coding product.");
  });

  it("collapses any trailing whitespace after the marker", () => {
    const result = detectEntityPrefix("_Entity._   spaced out description.");
    expect(result.isEntity).toBe(true);
    expect(result.description).toBe("spaced out description.");
  });

  it("returns the input unchanged when no marker is present", () => {
    const input = "A regular concept description.";
    const result = detectEntityPrefix(input);
    expect(result.isEntity).toBe(false);
    expect(result.description).toBe(input);
  });

  it("only treats the marker as a prefix, not mid-string occurrences", () => {
    const input = "An aside _Entity._ in the middle.";
    const result = detectEntityPrefix(input);
    expect(result.isEntity).toBe(false);
    expect(result.description).toBe(input);
  });

  it("does not mistake non-Entity emphasis for the marker", () => {
    const result = detectEntityPrefix("_Concept._ A regular concept.");
    expect(result.isEntity).toBe(false);
    expect(result.description).toBe("_Concept._ A regular concept.");
  });
});

describe("firstParagraph", () => {
  it("skips headings and yields the first prose paragraph", () => {
    const body =
      "## Summary\n\nClaude Code is a coding agent. It runs in your terminal.\n\nMore content here.";
    expect(firstParagraph(body)).toBe(
      "Claude Code is a coding agent. It runs in your terminal."
    );
  });

  it("skips fenced code blocks at the top", () => {
    const body = "```ts\ncode\n```\n\nThe real first paragraph.";
    expect(firstParagraph(body)).toBe("The real first paragraph.");
  });

  it("truncates at a word boundary when too long", () => {
    const longWord = "characters ".repeat(40);
    const result = firstParagraph(longWord);
    expect(result.endsWith("…")).toBe(true);
    expect(result.length).toBeLessThanOrEqual(201);
  });
});
