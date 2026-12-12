import { createHash } from "node:crypto";
import { valueToEstree } from "estree-util-value-to-estree";
import { headingRank } from "hast-util-heading-rank";
import { toString as hastToString } from "hast-util-to-string";
import { define } from "unist-util-mdx-define";
import { SKIP, visit } from "unist-util-visit";

const webSource = /^https?:\/\//iu;

function isSourcesDisclosure(node) {
  return (
    node.tagName === "details" &&
    node.properties?.className?.includes("sources-disclosure")
  );
}

export function passageReferences(tree) {
  const sources = new Map();
  const ids = new Set();
  visit(tree, "element", (node) => {
    if (node.properties?.id) {
      ids.add(node.properties.id);
    }
    if (isSourcesDisclosure(node)) {
      visit(node, "element", (link) => {
        const href = link.properties?.href;
        const title = hastToString(link).trim();
        if (
          link.tagName === "a" &&
          typeof href === "string" &&
          webSource.test(href) &&
          title
        ) {
          sources.set(href, title);
        }
      });
    }
  });
  const references = [];
  if (!sources.size) {
    return references;
  }
  visit(tree, "element", (paragraph) => {
    if (isSourcesDisclosure(paragraph)) {
      return SKIP;
    }
    if (paragraph.tagName !== "p") {
      return;
    }
    visit(paragraph, "element", (link) => {
      const href = link.properties?.href;
      const title = sources.get(href);
      if (link.tagName !== "a" || !title) {
        return;
      }
      if (!paragraph.properties.id) {
        // Each source selects its first cited passage. Keep the fragment
        // stable when that passage or its link label is copyedited.
        const digest = createHash("sha256")
          .update(href)
          .digest("hex")
          .slice(0, 12);
        let id = `passage-${digest}`;
        let suffix = 1;
        while (ids.has(id)) {
          id = `passage-${digest}-${suffix}`;
          suffix += 1;
        }
        paragraph.properties.id = id;
        ids.add(id);
      }
      references.push({ href, title, id: paragraph.properties.id });
      sources.delete(href);
    });
  });
  return references;
}

/** @returns {(tree: any, file: any) => void} */
export default function rehypeMdxHeadings() {
  return (tree, file) => {
    /** @type {Array<{depth: 2 | 3, id: string, text: string}>} */
    const headings = [];
    visit(tree, "element", (node) => {
      const rank = headingRank(node);
      if (rank !== 2 && rank !== 3) {
        return;
      }
      const id = node.properties?.id;
      if (typeof id !== "string") {
        return;
      }
      headings.push({
        depth: rank,
        id,
        text: hastToString(node).trim(),
      });
    });
    define(tree, file, {
      headings: valueToEstree(headings),
      references: valueToEstree(passageReferences(tree)),
    });
  };
}
