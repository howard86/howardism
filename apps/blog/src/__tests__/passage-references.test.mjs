import { expect, test } from "bun:test";
import rehypeCollapseSources from "../lib/rehype-collapse-sources.mjs";
import { passageReferences } from "../lib/rehype-mdx-headings.mjs";

function element(tagName, children, properties = {}) {
  return { type: "element", tagName, children, properties };
}

const href = "https://example.org/research";
const section = element("h2", [], { id: "evidence" });
const citation = element("a", [{ type: "text", value: "Research" }], { href });
const sourceList = element("details", [citation], {
  className: ["sources-disclosure"],
});

test("only explicit citations of listed sources produce stable passage links", () => {
  const paragraph = element("p", [citation]);
  const duplicate = element("p", [citation]);
  const unrelated = element("p", [
    element("a", citation.children, { href: "https://example.org/other" }),
  ]);
  const tree = {
    type: "root",
    children: [sourceList, section, unrelated, paragraph, duplicate],
  };
  const references = passageReferences(tree);
  expect(references).toEqual([{ href, id: "evidence", title: "Research" }]);
  expect(paragraph.properties.id).toBeUndefined();
  expect(duplicate.properties.id).toBeUndefined();
  expect(unrelated.properties.id).toBeUndefined();
  expect(
    passageReferences({
      type: "root",
      children: [sourceList, section, element("p", [citation])],
    })
  ).toEqual(references);
});

test("links to the section even when the paragraph has an authored ID", () => {
  const paragraph = element("p", [citation], { id: "detail" });
  expect(passageReferences({ type: "root", children: [paragraph] })).toEqual(
    []
  );
  expect(
    passageReferences({
      type: "root",
      children: [sourceList, section, paragraph],
    })[0].id
  ).toBe("evidence");
});

test("skips unanchored introductions and finds nested prose under a section", () => {
  const nestedHref = "https://example.org/nested";
  const uncitedHref = "https://example.org/uncited";
  const nestedLink = element("a", citation.children, { href: nestedHref });
  const uncitedLink = element("a", citation.children, { href: uncitedHref });
  const bibliography = element(
    "ul",
    [citation, nestedLink, uncitedLink].map((link) =>
      element("li", [element("p", [link])])
    )
  );
  const opening = element("p", [citation]);
  const nested = element("p", [nestedLink]);
  const tree = {
    type: "root",
    children: [
      element("h2", [{ type: "text", value: "Sources" }]),
      { type: "text", value: "\n" },
      bibliography,
      { type: "text", value: "\n" },
      opening,
      section,
      element("blockquote", [nested]),
    ],
  };

  rehypeCollapseSources()(tree);
  expect(tree.children).toContain(opening);
  expect(passageReferences(tree)).toEqual([
    { href: nestedHref, title: "Research", id: "evidence" },
  ]);
});
