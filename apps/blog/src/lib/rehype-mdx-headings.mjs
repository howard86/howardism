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
  visit(tree, "element", (node) => {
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
  let sectionId;
  visit(tree, "element", (paragraph) => {
    if (isSourcesDisclosure(paragraph)) {
      return SKIP;
    }
    if (paragraph.tagName === "h2") {
      sectionId = paragraph.properties.id;
    }
    if (paragraph.tagName !== "p" || !sectionId) {
      return;
    }
    visit(paragraph, "element", (link) => {
      const href = link.properties?.href;
      const title = sources.get(href);
      if (link.tagName !== "a" || !title) {
        return;
      }
      references.push({ href, title, id: sectionId });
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
