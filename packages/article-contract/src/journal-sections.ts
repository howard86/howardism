import { headingRank } from "hast-util-heading-rank";
import rehypeSlug from "rehype-slug";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";

const commonMarkdownParser = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkGfm);

export const articleMarkdownParser = commonMarkdownParser().use(remarkMdx);

export const SECTION_ID_PREFIX = "/* journal-section-id:";
export const SECTION_ID_MARKER =
  / \{\/\* journal-section-id:[\w.%!~*'()-]* \*\/\}/u;
const SECTION_ID_VALUE =
  /^\/\* journal-section-id:(?<id>[\w.%!~*'()-]*) \*\/$/u;

interface Section {
  end: number;
  id?: string;
  markerStart?: number;
  start: number;
  title: string;
}

function encodedSectionId(
  node: { type: string; value?: unknown } | undefined
): string | undefined {
  if (node?.type === "mdxTextExpression" && typeof node.value === "string") {
    return node.value.match(SECTION_ID_VALUE)?.groups?.id;
  }
}

function decodeSectionId(encoded: string): string | undefined {
  try {
    const id = decodeURIComponent(encoded);
    return encodeURIComponent(id) === encoded ? id : undefined;
  } catch {
    return undefined;
  }
}

const LEADING_INDENT = /^[ \t]*/u;
const TRAILING_INDENT = /[ \t]*$/u;

/**
 * MDX disables indented code. Check lines with potential code indentation
 * against CommonMark, which accounts for indentation used by list items.
 */
function hasPossibleCodeIndent(markdown: string, start: number): boolean {
  const lineStart = markdown.lastIndexOf("\n", start - 1) + 1;
  const indent =
    (markdown.slice(lineStart, start).match(TRAILING_INDENT)?.[0] ?? "") +
    (markdown.slice(start).match(LEADING_INDENT)?.[0] ?? "");
  return indent.includes("\t") || indent.length >= 4;
}

function commonMarkdownHeadingStarts(markdown: string): Set<number> {
  const starts = new Set<number>();
  visit(commonMarkdownParser.parse(markdown), "heading", (heading) => {
    const start = heading.position?.start.offset;
    if (heading.depth === 2 && start !== undefined) {
      starts.add(start);
    }
  });
  return starts;
}

function journalH2Range(
  markdown: string,
  commonHeadingStarts: () => Set<number>,
  start: number | undefined,
  end: number | undefined
): { start: number; end: number } | undefined {
  if (start === undefined || end === undefined) {
    throw new Error("Missing source position for Journal H2");
  }
  if (
    hasPossibleCodeIndent(markdown, start) &&
    !commonHeadingStarts().has(start)
  ) {
    return;
  }
  return { start, end };
}

export function journalSections(markdown: string, strict = true): Section[] {
  const sections: Section[] = [];
  const markerOffsets = new Set<number>();
  const ids = new Set<string>();
  const tree = articleMarkdownParser.parse(markdown);
  let commonHeadingStarts: Set<number> | undefined;
  const commonStarts = () => {
    commonHeadingStarts ??= commonMarkdownHeadingStarts(markdown);
    return commonHeadingStarts;
  };
  visit(tree, "heading", (heading) => {
    if (heading.depth !== 2) {
      return;
    }
    const last = heading.children.at(-1);
    const range = journalH2Range(
      markdown,
      commonStarts,
      heading.position?.start.offset,
      last?.position?.end.offset ?? heading.position?.end.offset
    );
    if (range === undefined) {
      return;
    }
    const { start, end } = range;
    const encoded = encodedSectionId(last);
    const markerStart = last?.position?.start.offset;
    if (encoded === undefined || markerStart === undefined) {
      sections.push({ start, end, title: markdown.slice(start, end) });
      return;
    }
    const id =
      markdown[markerStart - 1] === " " ? decodeSectionId(encoded) : undefined;
    if (id === undefined || ids.has(id)) {
      if (strict) {
        throw new Error(
          `Invalid or duplicate Journal section ID ${JSON.stringify(encoded)}`
        );
      }
      if (id === undefined) {
        return;
      }
    }
    ids.add(id);
    markerOffsets.add(markerStart);
    sections.push({
      start,
      end,
      id,
      markerStart: markerStart - 1,
      title: markdown.slice(start, markerStart - 1),
    });
  });
  if (!strict) {
    return sections;
  }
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

/** Remove only source H2 markers, keeping the rest of the MDX byte-identical. */
export function stripJournalSectionIds(markdown: string): string {
  if (!markdown.includes(SECTION_ID_PREFIX)) {
    return markdown;
  }
  let sections: Section[];
  try {
    sections = journalSections(markdown, false);
  } catch {
    // Legacy text can be invalid MDX. Keep its original digest input.
    return markdown;
  }
  let result = "";
  let offset = 0;
  for (const { markerStart, end } of sections) {
    if (markerStart !== undefined) {
      result += markdown.slice(offset, markerStart);
      offset = end;
    }
  }
  return result + markdown.slice(offset);
}

type Tree = Parameters<ReturnType<typeof rehypeSlug>>[0];
type Element = Extract<Tree["children"][number], { type: "element" }>;

function takeExplicitId(node: Element): string | undefined {
  const encoded =
    node.tagName === "h2" ? encodedSectionId(node.children.at(-1)) : undefined;
  if (encoded === undefined) {
    return undefined;
  }
  const id = decodeSectionId(encoded);
  if (id === undefined) {
    throw new Error(`Invalid Journal section ID ${JSON.stringify(encoded)}`);
  }
  node.children.pop();
  const separator = node.children.at(-1);
  if (separator?.type === "text" && separator.value.endsWith(" ")) {
    separator.value = separator.value.slice(0, -1);
  }
  return id;
}

function assignHeadingIds(
  headings: ReadonlyMap<Element, string | undefined>,
  reserved: ReadonlySet<string>,
  occupied: Set<string>
): void {
  const fallbackIds = [...headings.keys()]
    .map((node) => node.properties.id)
    .filter((id): id is string => typeof id === "string");
  const taken = new Set([...reserved, ...occupied, ...fallbackIds]);
  const aliases = new Map<Element, string>();
  for (const [node, explicitId] of headings) {
    const legacyId = node.properties.id;
    if (explicitId !== undefined) {
      node.properties.id = explicitId;
      if (typeof legacyId === "string" && legacyId && legacyId !== explicitId) {
        aliases.set(node, legacyId);
      }
    } else if (typeof legacyId === "string" && reserved.has(legacyId)) {
      let suffix = 1;
      while (taken.has(`${legacyId}-${suffix}`)) {
        suffix += 1;
      }
      const id = `${legacyId}-${suffix}`;
      node.properties.id = id;
      taken.add(id);
    }
    if (typeof node.properties.id === "string") {
      occupied.add(node.properties.id);
    }
  }
  for (const [node, legacyId] of aliases) {
    if (!occupied.has(legacyId)) {
      node.children.unshift({
        type: "element",
        tagName: "span",
        properties: { id: legacyId, ariaHidden: true },
        children: [],
      });
      occupied.add(legacyId);
    }
  }
}

export function rehypeJournalSectionIds() {
  const slugHeadings = rehypeSlug();
  return (tree: Tree) => {
    const headings = new Map<Element, string | undefined>();
    const reserved = new Set<string>();
    const occupied = new Set<string>();
    visit(tree, "element", (node) => {
      if (!headingRank(node)) {
        if (typeof node.properties.id === "string") {
          occupied.add(node.properties.id);
        }
        return;
      }
      const id = takeExplicitId(node);
      if (id !== undefined) {
        if (reserved.has(id)) {
          throw new Error(`Duplicate Journal section ID ${JSON.stringify(id)}`);
        }
        reserved.add(id);
      }
      headings.set(node, id);
    });
    slugHeadings(tree);
    assignHeadingIds(headings, reserved, occupied);
  };
}
