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

const parser = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ["yaml"])
  .use(remarkGfm)
  .use(remarkMdx)
  .use(remarkRehype)
  .use(rehypeSlug);

interface Heading {
  id: string;
  path: string[];
}

export type ResolveHeading = (
  slug: string,
  anchor: string
) => string | undefined;

const normalize = (heading: string): string => heading.trim().toLowerCase();

/** Collect the IDs assigned by the same rehype plugin the blog uses. */
export function indexHeadings(markdown: string): Heading[] {
  const tree = parser.runSync(parser.parse(markdown));
  const headings: Heading[] = [];
  const ancestors: { rank: number; text: string }[] = [];
  visit(tree, "element", (node) => {
    const rank = headingRank(node);
    const { id } = node.properties;
    if (rank === undefined || typeof id !== "string") {
      return;
    }
    while ((ancestors.at(-1)?.rank ?? 0) >= rank) {
      ancestors.pop();
    }
    ancestors.push({ rank, text: normalize(hastToString(node)) });
    headings.push({ id, path: ancestors.map(({ text }) => text) });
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
