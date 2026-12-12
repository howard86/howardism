import { headingRank } from "hast-util-heading-rank";
import { toString as hastToString } from "hast-util-to-string";
import rehypeSlug from "rehype-slug";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { visit } from "unist-util-visit";

const markdownParser = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkGfm)
  .use(remarkMdx);

const parser = markdownParser().use(remarkRehype).use(rehypeSlug);

export const SECTION_ID_PREFIX = "/* journal-section-id:";
export const SECTION_ID_MARKER =
  / \{\/\* journal-section-id:[\w.%!~*'()-]* \*\/\}/u;
const SECTION_ID_VALUE =
  /^\/\* journal-section-id:(?<id>[\w.%!~*'()-]*) \*\/$/u;

interface Section {
  end: number;
  id?: string;
  start: number;
  title: string;
}

interface Heading {
  id: string;
  path: string[];
  rank: number;
}

export type ResolveHeading = (
  slug: string,
  anchor: string
) => string | undefined;

const normalize = (heading: string): string => heading.trim().toLowerCase();

export function journalSections(markdown: string): Section[] {
  const sections: Section[] = [];
  const markerOffsets = new Set<number>();
  const ids = new Set<string>();
  const tree = markdownParser.parse(markdown);
  visit(tree, "heading", (heading) => {
    if (heading.depth !== 2) {
      return;
    }
    const last = heading.children.at(-1);
    const start = heading.position?.start.offset;
    const end = last?.position?.end.offset ?? heading.position?.end.offset;
    if (start === undefined || end === undefined) {
      throw new Error("Missing source position for Journal H2");
    }
    const encoded =
      last?.type === "mdxTextExpression"
        ? last.value.match(SECTION_ID_VALUE)?.groups?.id
        : undefined;
    const markerStart = last?.position?.start.offset;
    if (encoded === undefined || markerStart === undefined) {
      sections.push({ start, end, title: markdown.slice(start, end) });
      return;
    }
    if (markdown[markerStart - 1] !== " ") {
      throw new Error(
        "Journal section ID must follow a space at the end of its H2"
      );
    }
    const id = decodeURIComponent(encoded);
    if (encodeURIComponent(id) !== encoded || ids.has(id)) {
      throw new Error(
        `Invalid or duplicate Journal section ID ${JSON.stringify(id)}`
      );
    }
    ids.add(id);
    markerOffsets.add(markerStart);
    sections.push({
      start,
      end,
      id,
      title: markdown.slice(start, markerStart - 1),
    });
  });
  visit(tree, (node) => {
    if (
      (node.type === "mdxTextExpression" ||
        node.type === "mdxFlowExpression" ||
        node.type === "text") &&
      node.value.includes(SECTION_ID_PREFIX) &&
      !markerOffsets.has(node.position?.start.offset ?? -1)
    ) {
      throw new Error("Unexpected Journal section ID outside the end of an H2");
    }
  });
  return sections;
}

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
  const ids = indexHeadings(markdown)
    .filter(({ rank }) => rank === 2)
    .map(({ id }) => id);
  return writeJournalSectionIds(markdown, sections, ids);
}

/** Collect the IDs assigned by the same rehype plugin the blog uses. */
export function indexHeadings(markdown: string): Heading[] {
  const sections = markdown.includes(SECTION_ID_PREFIX)
    ? journalSections(markdown)
    : [];
  const idsByOffset = new Map(sections.map(({ start, id }) => [start, id]));
  let clean = markdown;
  for (const section of sections.toReversed()) {
    if (section.id !== undefined) {
      const marker = ` {${SECTION_ID_PREFIX}${encodeURIComponent(section.id)} */}`;
      const start = section.end - marker.length;
      clean =
        clean.slice(0, start) +
        " ".repeat(marker.length) +
        clean.slice(section.end);
    }
  }
  const tree = parser.runSync(parser.parse(clean));
  const headings: Heading[] = [];
  const ancestors: { rank: number; text: string }[] = [];
  visit(tree, "element", (node) => {
    const rank = headingRank(node);
    const start = node.position?.start.offset;
    const id = idsByOffset.get(start ?? -1) ?? node.properties.id;
    if (rank === undefined || typeof id !== "string") {
      return;
    }
    while ((ancestors.at(-1)?.rank ?? 0) >= rank) {
      ancestors.pop();
    }
    ancestors.push({ rank, text: normalize(hastToString(node)) });
    headings.push({ id, rank, path: ancestors.map(({ text }) => text) });
  });
  return headings;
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
