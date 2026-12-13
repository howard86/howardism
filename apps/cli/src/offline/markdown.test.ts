import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { writeMarkdownZip } from "./markdown";

test("archives only public MDX and referenced local regular images", async () => {
  const root = await mkdtemp(join(tmpdir(), "offline-markdown-test-"));
  const blog = join(root, "blog");
  const archive = join(root, "releases/content.zip");
  const put = async (relative: string, content: string) => {
    const path = join(blog, relative);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  };
  const article = (slug: string, flags = "", body = "") =>
    `---\ntitle: ${slug}\n${flags}---\nexport { default as heroImage } from "../assets/${slug}.webp";\n${body}`;
  const publicBody = [
    "![Diagram](../assets/diagram.png?version=2)",
    '<img src="/assets/icons/icon.svg" />',
    "![External](https://example.test/assets/unrelated.png)",
    "![Traversal](../assets/../../../../secret.png)",
    "![Alias](../assets/alias.png)",
    "![Linked directory](../assets/linked/secret.png)",
    "![Unsupported](../assets/data.json)",
  ].join("\n");
  const english = article("published", "visibility: public\n", publicBody);
  try {
    await Promise.all([
      put("src/content/articles/published.mdx", english),
      put("src/content/articles/legacy.mdx", article("legacy")),
      put(
        "src/content/articles/local.mdx",
        article("local", "visibility: local\n")
      ),
      put(
        "src/content/articles/unlisted.mdx",
        article("unlisted", "visibility: unlisted\n")
      ),
      put(
        "src/content/articles/archived.mdx",
        article("archived", "archived: true\n")
      ),
      put("src/content/articles-zh-TW/published.mdx", article("localized")),
      put("src/content/articles-zh-TW/local.mdx", article("local-translation")),
      put("src/content/articles-zh-TW/orphan.mdx", article("orphan")),
      put(
        "src/content/articles-zh-TW/legacy.mdx",
        article("legacy-translation", "visibility: local\n")
      ),
      put("public/assets/icons/icon.svg", "<svg/>"),
      put("public/assets/unrelated.png", "PRIVATE"),
      put("src/data/articles-meta.json", "PRIVATE"),
      put("src/content/assets/data.json", "PRIVATE"),
      ...[
        "published.webp",
        "published-800.webp",
        "legacy.webp",
        "localized.webp",
        "local.webp",
        "unlisted.webp",
        "archived.webp",
        "diagram.png",
        "unused.png",
        "orphan.webp",
      ].map((image) => put(`src/content/assets/${image}`, image)),
    ]);
    await writeFile(join(root, "secret.png"), "PRIVATE");
    await symlink(
      join(root, "secret.png"),
      join(blog, "src/content/assets/alias.png")
    );
    await symlink(root, join(blog, "src/content/assets/linked"));
    await symlink(
      join(blog, "src/content/articles/local.mdx"),
      join(blog, "src/content/articles/alias.mdx")
    );

    await writeMarkdownZip(archive, blog);
    expect(
      execFileSync("unzip", ["-Z", "-1", archive], { encoding: "utf8" })
        .trim()
        .split("\n")
    ).toEqual([
      "content/articles-zh-TW/published.mdx",
      "content/articles/legacy.mdx",
      "content/articles/published.mdx",
      "content/assets/diagram.png",
      "content/assets/legacy.webp",
      "content/assets/localized.webp",
      "content/assets/published-800.webp",
      "content/assets/published.webp",
      "public/assets/icons/icon.svg",
    ]);
    expect(
      execFileSync("unzip", ["-p", archive, "content/articles/published.mdx"], {
        encoding: "utf8",
      })
    ).toBe(english);
    expect(await readdir(dirname(archive))).toEqual(["content.zip"]);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
