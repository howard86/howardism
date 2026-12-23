import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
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

type ArchiveEntry = [path: string, data: string | Bun.BunFile];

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
  // Not Bun.YAML: it keeps the last of two duplicate keys instead of throwing,
  // so a second `visibility` line could publish a private article.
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

/** The MDX of a public article, or undefined when it must not be archived. */
async function readPublicArticle(
  blog: string,
  path: string,
  images: Map<string, string>
): Promise<string | undefined> {
  const source = join(blog, "src", path);
  if (!(await isRegularFile(source))) {
    return;
  }
  const raw = await readFile(source, "utf8");
  if (!isPublicArticle(raw, path)) {
    return;
  }
  collectImages(raw, images);
  return raw;
}

export async function writeMarkdownZip(
  destination: string,
  blogDir = BLOG_ROOT
): Promise<void> {
  const blog = await realpath(blogDir);
  const output = resolve(destination);
  await mkdir(dirname(output), { recursive: true });
  const staging = await mkdtemp(join(dirname(output), ".markdown-"));
  const archive = join(staging, "archive.zip");
  try {
    const images = new Map<string, string>();
    const names = await readdir(join(blog, "src/content/articles"));
    const articles = await runWithConcurrency(
      names.filter((name) => ARTICLE.test(name)),
      IO_CONCURRENCY,
      async (name): Promise<ArchiveEntry[]> => {
        const english = `content/articles/${name}`;
        const translated = `content/articles-zh-TW/${name}`;
        const source = await readPublicArticle(blog, english, images);
        if (source === undefined) {
          return [];
        }
        const translation = await readPublicArticle(blog, translated, images);
        return translation === undefined
          ? [[english, source]]
          : [
              [english, source],
              [translated, translation],
            ];
      }
    );
    const articleEntries = articles.flat();
    if (articleEntries.length === 0) {
      throw new Error("Markdown archive requires a public article");
    }
    const assets = await runWithConcurrency(
      [...images],
      IO_CONCURRENCY,
      async ([path, relative]): Promise<ArchiveEntry[]> => {
        const source = join(blog, relative);
        return (await isRegularFile(source)) ? [[path, Bun.file(source)]] : [];
      }
    );
    const entries = [...articleEntries, ...assets.flat()].sort(([a], [b]) =>
      a < b ? -1 : 1
    );
    await Bun.write(
      archive,
      new Bun.Archive(Object.fromEntries(entries), { format: "zip" })
    );
    await rename(archive, output);
  } finally {
    await rm(staging, { force: true, recursive: true });
  }
}
