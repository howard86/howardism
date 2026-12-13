import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  ARTICLE_VISIBILITIES,
  articleVisibility,
} from "@howardism/article-contract";
import {
  HERO_VARIANT_WIDTHS,
  heroVariantFilename,
} from "@howardism/article-contract/hero";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { runWithConcurrency } from "../concurrency";
import { BLOG_ROOT } from "../content/paths";
import { extractHeroImage } from "../content-check";

const ARTICLE = /^[a-z0-9][a-z0-9-]*\.mdx$/u;
const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n(?<meta>[\s\S]*?)^---[ \t]*\r?$/mu;
const IMAGE_REFERENCE =
  /(?:^|[\s"'(<])(?<prefix>\.\.\/assets\/|\/assets\/)(?<name>(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:apng|avif|bmp|gif|ico|jpe?g|jxl|png|svg|tiff?|webp))(?=$|[\s"')<>?#,])/giu;
const visibilitySchema = z.object({
  archived: z.boolean().optional(),
  visibility: z.enum(ARTICLE_VISIBILITIES).optional(),
});
const IO_CONCURRENCY = 8;

async function isRegularFile(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isFile() && (await realpath(path)) === path;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

function isPublicArticle(raw: string, path: string): boolean {
  const frontmatter = FRONTMATTER.exec(raw);
  if (frontmatter?.index !== 0) {
    throw new Error(`Missing YAML frontmatter in ${path}`);
  }
  const meta = visibilitySchema.parse(
    parseYaml(frontmatter.groups?.meta ?? "")
  );
  return meta.archived !== true && articleVisibility(meta) === "public";
}

function collectImages(raw: string, images: Map<string, string>) {
  for (const match of raw.matchAll(IMAGE_REFERENCE)) {
    const { name, prefix } = match.groups ?? {};
    if (prefix === "../assets/") {
      images.set(`content/assets/${name}`, `src/content/assets/${name}`);
    } else {
      images.set(`public/assets/${name}`, `public/assets/${name}`);
    }
  }
  const hero = extractHeroImage(raw);
  if (hero && images.has(`content/assets/${hero}`)) {
    for (const width of HERO_VARIANT_WIDTHS) {
      const variant = heroVariantFilename(hero, width);
      if (variant) {
        images.set(
          `content/assets/${variant}`,
          `src/content/assets/${variant}`
        );
      }
    }
  }
}

async function stageArticle(
  blog: string,
  tree: string,
  path: string,
  images: Map<string, string>
): Promise<boolean> {
  const source = join(blog, "src", path);
  if (!(await isRegularFile(source))) {
    return false;
  }
  const raw = await readFile(source, "utf8");
  if (!isPublicArticle(raw, path)) {
    return false;
  }
  collectImages(raw, images);
  const target = join(tree, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, raw);
  return true;
}

export async function writeMarkdownZip(
  destination: string,
  blogDir = BLOG_ROOT
): Promise<void> {
  const blog = await realpath(blogDir);
  const output = resolve(destination);
  await mkdir(dirname(output), { recursive: true });
  const staging = await mkdtemp(join(dirname(output), ".markdown-"));
  const tree = join(staging, "tree");
  const archive = join(staging, "archive.zip");
  try {
    const images = new Map<string, string>();
    const names = await readdir(join(blog, "src/content/articles"));
    const articles = await runWithConcurrency(
      names.filter((name) => ARTICLE.test(name)),
      IO_CONCURRENCY,
      async (name) => {
        const english = `content/articles/${name}`;
        const translated = `content/articles-zh-TW/${name}`;
        if (!(await stageArticle(blog, tree, english, images))) {
          return [];
        }
        return (await stageArticle(blog, tree, translated, images))
          ? [english, translated]
          : [english];
      }
    );
    const articlePaths = articles.flat();
    if (articlePaths.length === 0) {
      throw new Error("Markdown archive requires a public article");
    }
    const assets = await runWithConcurrency(
      [...images],
      IO_CONCURRENCY,
      async ([path, relative]) => {
        const source = join(blog, relative);
        if (!(await isRegularFile(source))) {
          return [];
        }
        const target = join(tree, path);
        await mkdir(dirname(target), { recursive: true });
        await copyFile(source, target);
        return [path];
      }
    );
    const files = [...articlePaths, ...assets.flat()].sort();
    const zip = Bun.spawn(["zip", "-q", "-X", "-MM", "-nw", archive, "-@"], {
      cwd: tree,
      env: { ...process.env, ZIP: "", ZIPOPT: "" },
      stdin: "pipe",
      stdout: "inherit",
      stderr: "pipe",
    });
    const errorOutput = new Response(zip.stderr).text();
    zip.stdin.write(`${files.join("\n")}\n`);
    const [code, message] = await Promise.all([
      zip.exited,
      errorOutput,
      zip.stdin.end(),
    ]);
    if (code !== 0) {
      throw new Error(`Markdown zip failed (${code}): ${message.trim()}`);
    }
    await rename(archive, output);
  } finally {
    await rm(staging, { force: true, recursive: true });
  }
}
