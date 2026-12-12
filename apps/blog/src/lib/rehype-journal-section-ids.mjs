import { headingRank } from "hast-util-heading-rank";
import rehypeSlug from "rehype-slug";
import { visit } from "unist-util-visit";

const SECTION_ID_VALUE =
  /^\/\* journal-section-id:(?<id>[\w.%!~*'()-]*) \*\/$/u;

export default function rehypeJournalSectionIds() {
  const slugHeadings = rehypeSlug();
  return (tree) => {
    const headings = [];
    const explicitIds = new Map();
    const reserved = new Set();
    visit(tree, "element", (node) => {
      const rank = headingRank(node);
      if (!rank) {
        return;
      }
      headings.push(node);
      const marker = node.children.at(-1);
      const match =
        rank === 2 &&
        marker?.type === "mdxTextExpression" &&
        marker.value.match(SECTION_ID_VALUE);
      if (!match) {
        return;
      }
      const id = decodeURIComponent(match.groups.id);
      if (reserved.has(id)) {
        throw new Error(`Duplicate Journal section ID ${JSON.stringify(id)}`);
      }
      reserved.add(id);
      explicitIds.set(node, id);
      node.children.pop();
      const separator = node.children.at(-1);
      if (separator?.type === "text" && separator.value.endsWith(" ")) {
        separator.value = separator.value.slice(0, -1);
      }
    });

    slugHeadings(tree);
    const taken = new Set([
      ...reserved,
      ...headings.map((node) => node.properties.id),
    ]);
    for (const node of headings) {
      if (explicitIds.has(node)) {
        node.properties.id = explicitIds.get(node);
      } else if (reserved.has(node.properties.id)) {
        const base = node.properties.id;
        let suffix = 1;
        while (taken.has(`${base}-${suffix}`)) {
          suffix += 1;
        }
        node.properties.id = `${base}-${suffix}`;
        taken.add(node.properties.id);
      }
    }
  };
}
