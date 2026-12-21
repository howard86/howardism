import { describe, expect, it } from "bun:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { WikiDomain } from "@howardism/article-contract";
import { headingResolver, indexHeadings } from "../import-wiki/headings.ts";
import {
  buildManifests,
  writeManifests,
} from "../import-wiki/pages/manifests.ts";
import type { ParsedWikiFile } from "../import-wiki/parse.ts";

const EMPTY_MEMBERSHIP: ReadonlyMap<string, WikiDomain> = new Map();
const EMPTY_TITLES: ReadonlyMap<string, string> = new Map();

function makeParsed(
  slug: string,
  body: string,
  overrides: Partial<ParsedWikiFile> = {}
): ParsedWikiFile {
  return {
    source: { slug, folder: "concepts", absolutePath: `/tmp/${slug}.md` },
    frontmatter: {},
    body,
    mtime: new Date("2026-01-01"),
    isGenerated: false,
    ...overrides,
  };
}

function buildArgs(parsed: ParsedWikiFile[], rawRoot: string) {
  return {
    parsed,
    rawRoot,
    generatedOn: "2026-05-14",
    membership: EMPTY_MEMBERSHIP,
    slugTitleMap: EMPTY_TITLES,
  };
}

describe("buildManifests", () => {
  it("is deterministic: same inputs produce identical JSON", async () => {
    const dir = await mkdtemp(join(tmpdir(), "manifests-det-"));
    const args = buildArgs(
      [makeParsed("a", "[[b]]"), makeParsed("b", "[[a]]")],
      dir
    );

    const a = await buildManifests(args);
    const b = await buildManifests(args);

    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("threads generatedOn to all manifests", async () => {
    const dir = await mkdtemp(join(tmpdir(), "manifests-gen-"));
    const set = await buildManifests(buildArgs([makeParsed("x", "")], dir));

    expect(set.graph.generatedOn).toBe("2026-05-14");
    expect(set.sources.generatedOn).toBe("2026-05-14");
    expect(set.openQuestions.generatedOn).toBe("2026-05-14");
  });

  it("harvests each concept page's own Open Questions section", async () => {
    const dir = await mkdtemp(join(tmpdir(), "manifests-oq-"));
    const concept = makeParsed(
      "agent-loop-pattern",
      "## Open Questions\n\n- Who owns the budget?\n- Still need a backlog?\n\n## Sources\n\n- not a question\n"
    );
    const set = await buildManifests(buildArgs([concept], dir));

    expect(set.openQuestions.byConcept).toHaveLength(1);
    expect(set.openQuestions.byConcept[0]).toMatchObject({
      slug: "agent-loop-pattern",
      domain: "syntheses",
      questions: [
        { kind: null, text: "Who owns the budget?" },
        { kind: null, text: "Still need a backlog?" },
      ],
    });
  });

  it("points a same-note heading link in an excerpt to the original article", async () => {
    const concept = makeParsed(
      "agents",
      [
        "## Setup",
        "### Tools",
        "## Design",
        "### Tools",
        "## Open Questions",
        "- What changes in [[#Design#Tools|this section]]?",
      ].join("\n")
    );
    const set = await buildManifests({
      ...buildArgs([concept], "/unused"),
      slugTitleMap: new Map([["agents", "Agents"]]),
      resolveHeading: headingResolver(
        new Map([["agents", indexHeadings(concept.body)]])
      ),
    });
    expect(set.openQuestions.byConcept[0].questions[0].text).toBe(
      "What changes in [this section](/articles/agents#tools-1)?"
    );
  });

  it("excludes archived articles from graph and sources", async () => {
    const dir = await mkdtemp(join(tmpdir(), "manifests-arch-"));
    for (const slug of ["shared", "dead-only"]) {
      await writeFile(
        join(dir, `${slug}.md`),
        `---\ntitle: ${slug}\nsource: https://example.com/${slug}\n---\n\nBody.\n`,
        "utf8"
      );
    }
    const set = await buildManifests(
      buildArgs(
        [
          makeParsed("live", "", {
            frontmatter: { sources: ["[[raw/shared]]"] },
          }),
          makeParsed("dead", "", {
            frontmatter: {
              archived: true,
              sources: ["[[raw/shared]]", "[[raw/dead-only]]"],
            },
          }),
        ],
        dir
      )
    );

    expect(Object.keys(set.graph.backlinks)).toEqual(["live"]);
    // Positive control: the live article's citation is still reported.
    expect(set.sources.sources.map((s) => s.title)).toEqual(["shared"]);
    expect(set.sources.sources[0]?.citedBy).toEqual(["live"]);
  });
});

describe("writeManifests", () => {
  it("writes all files and returns graphPath", async () => {
    const dir = await mkdtemp(join(tmpdir(), "manifests-write-"));
    const graphPath = join(dir, "graph.json");
    const sourcesPath = join(dir, "sources.json");
    const openQuestionsPath = join(dir, "open-questions.json");

    const set = await buildManifests(
      buildArgs([makeParsed("a", "[[b]]"), makeParsed("b", "")], dir)
    );

    const result = await writeManifests({
      set,
      graphOutputPath: graphPath,
      sourcesOutputPath: sourcesPath,
      openQuestionsOutputPath: openQuestionsPath,
      dryRun: false,
    });

    expect(result.graphPath).toBe(graphPath);
    const graphData = JSON.parse(await readFile(graphPath, "utf8"));
    expect(graphData).toEqual(set.graph);
    const sourcesData = JSON.parse(await readFile(sourcesPath, "utf8"));
    expect(sourcesData).toEqual(set.sources);
    const oqData = JSON.parse(await readFile(openQuestionsPath, "utf8"));
    expect(oqData).toEqual(set.openQuestions);
  });

  it("dry-run writes no files but returns graphPath", async () => {
    const dir = await mkdtemp(join(tmpdir(), "manifests-dry-"));
    const graphPath = join(dir, "graph.json");
    const sourcesPath = join(dir, "sources.json");
    const openQuestionsPath = join(dir, "open-questions.json");

    const set = await buildManifests(buildArgs([makeParsed("a", "")], dir));

    const result = await writeManifests({
      set,
      graphOutputPath: graphPath,
      sourcesOutputPath: sourcesPath,
      openQuestionsOutputPath: openQuestionsPath,
      dryRun: true,
    });

    expect(result.graphPath).toBe(graphPath);
    await expect(stat(graphPath)).rejects.toThrow();
    await expect(stat(sourcesPath)).rejects.toThrow();
    await expect(stat(openQuestionsPath)).rejects.toThrow();
  });
});
