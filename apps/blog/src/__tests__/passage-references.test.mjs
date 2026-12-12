import { expect, test } from "bun:test";
import { passageReferences } from "../lib/rehype-mdx-headings.mjs";

function element(tagName, children, properties = {}) {
  return { type: "element", tagName, children, properties };
}

const href = "https://example.org/research";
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
    children: [sourceList, unrelated, paragraph, duplicate],
  };
  const references = passageReferences(tree);
  expect(references).toEqual([
    { href, id: paragraph.properties.id, title: "Research" },
  ]);
  expect(paragraph.properties.id).toStartWith("passage-");
  expect(duplicate.properties.id).toBeUndefined();
  expect(unrelated.properties.id).toBeUndefined();
  expect(
    passageReferences({
      type: "root",
      children: [sourceList, element("p", [citation])],
    })
  ).toEqual(references);
});

test("honors authored IDs and leaves unlisted links alone", () => {
  const paragraph = element("p", [citation], { id: "evidence" });
  expect(passageReferences({ type: "root", children: [paragraph] })).toEqual(
    []
  );
  expect(
    passageReferences({ type: "root", children: [sourceList, paragraph] })[0].id
  ).toBe("evidence");
});
