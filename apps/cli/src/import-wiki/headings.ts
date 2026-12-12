import {
  articleMarkdownParser,
  journalSections,
  rehypeJournalSectionIds,
  SECTION_ID_PREFIX,
} from "@howardism/article-contract/journal-sections";
import { headingRank } from "hast-util-heading-rank";
import { toString as hastToString } from "hast-util-to-string";
import remarkRehype from "remark-rehype";
import { visit } from "unist-util-visit";

export {
  journalSections,
  SECTION_ID_MARKER,
  SECTION_ID_PREFIX,
} from "@howardism/article-contract/journal-sections";

const parser = articleMarkdownParser()
  .use(remarkRehype, {
    passThrough: [
      "mdxFlowExpression",
      "mdxJsxFlowElement",
      "mdxJsxTextElement",
      "mdxTextExpression",
      "mdxjsEsm",
    ],
  })
  .use(rehypeJournalSectionIds);

type Section = ReturnType<typeof journalSections>[number];

interface Heading {
  id: string;
  path: string[];
  rank: number;
  start?: number;
}

export type ResolveHeading = (
  slug: string,
  anchor: string
) => string | undefined;

const normalize = (heading: string): string => heading.trim().toLowerCase();

export function writeJournalSectionIds(
  markdown: string,
  sections: readonly Section[],
  ids: readonly string[]
): string {
  if (sections.length !== ids.length) {
    throw new Error(
      `Journal H2 count differs (${sections.length} vs ${ids.length})`
    );
  }
  let result = markdown;
  for (let index = sections.length - 1; index >= 0; index -= 1) {
    const section = sections[index];
    const id = ids[index];
    if (section.id === undefined) {
      const marker = ` {${SECTION_ID_PREFIX}${encodeURIComponent(id)} */}`;
      result =
        result.slice(0, section.end) + marker + result.slice(section.end);
    } else if (section.id !== id) {
      throw new Error(
        `Journal H2 ${index + 1} has ID ${JSON.stringify(section.id)}, expected ${JSON.stringify(id)}`
      );
    }
  }
  const rewritten = journalSections(result);
  if (
    rewritten.length !== ids.length ||
    rewritten.some(({ id }, index) => id !== ids[index])
  ) {
    throw new Error("Journal H2 markers failed to round-trip");
  }
  return result;
}

export function addEnglishJournalSectionIds(markdown: string): string {
  const sections = journalSections(markdown);
  if (sections.length === 0) {
    return markdown;
  }
  const idsByOffset = new Map(
    indexHeadings(markdown).map(({ start, id }) => [start, id])
  );
  const ids = sections.map(({ start }) => {
    const id = idsByOffset.get(start);
    if (id === undefined) {
      throw new Error("Missing rendered ID for source H2");
    }
    return id;
  });
  return writeJournalSectionIds(markdown, sections, ids);
}

/** Custom H2 markers are accepted only on source Markdown headings. */
export function indexHeadings(markdown: string): Heading[] {
  if (markdown.includes(SECTION_ID_PREFIX)) {
    journalSections(markdown);
  }
  const tree = parser.runSync(parser.parse(markdown));
  const headings: Heading[] = [];
  const ancestors: { rank: number; text: string }[] = [];
  visit(tree, "element", (node) => {
    const rank = headingRank(node);
    const start = node.position?.start.offset;
    const { id } = node.properties;
    if (rank === undefined || typeof id !== "string") {
      return;
    }
    while ((ancestors.at(-1)?.rank ?? 0) >= rank) {
      ancestors.pop();
    }
    ancestors.push({ rank, text: normalize(hastToString(node)) });
    headings.push({ id, rank, start, path: ancestors.map(({ text }) => text) });
  });
  return headings;
}

export function journalHeadingIds(markdown: string): Set<string> {
  const starts = new Set(journalSections(markdown).map(({ start }) => start));
  return new Set(
    indexHeadings(markdown)
      .filter(({ rank, start }) => rank === 2 && starts.has(start ?? -1))
      .map(({ id }) => id)
  );
}

export function headingResolver(
  index: ReadonlyMap<string, readonly Heading[]>
): ResolveHeading {
  return (slug, anchor) => {
    const path = anchor.split("#").map(normalize);
    const headings = index.get(slug);
    const match = headings?.find((heading) => {
      const offset = heading.path.length - path.length;
      return (
        offset >= 0 &&
        path.every((part, i) => part === heading.path[offset + i])
      );
    });
    if (match || path.length !== 1) {
      return match?.id;
    }
    return headings?.find(({ id }) => id === path[0])?.id;
  };
}
