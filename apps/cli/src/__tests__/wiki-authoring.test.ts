import { afterEach, beforeEach, expect, it } from "bun:test";
import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  parseArticlesMeta,
  parseLocalizedArticlesMeta,
} from "@howardism/article-contract/manifests/articles-meta";
import { REPO_ROOT } from "../content/paths";
import { createTestContent } from "./content-test-fixture";

const CLI_ROOT = resolve(REPO_ROOT, "apps/cli");
let tempRoot: string;

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), "wiki-authoring-"));
});

afterEach(async () => {
  await rm(tempRoot, { force: true, recursive: true });
});

function runCli(args: string[], env: Record<string, string>) {
  const processResult = Bun.spawnSync(
    [process.execPath, "--no-env-file", ...args],
    {
      cwd: CLI_ROOT,
      env: { PATH: process.env.PATH, ...env },
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  return {
    exitCode: processResult.exitCode,
    stderr: processResult.stderr.toString(),
  };
}

async function createWiki(): Promise<string> {
  const wiki = join(tempRoot, "wiki");
  await Promise.all([
    mkdir(join(wiki, "derived"), { recursive: true }),
    mkdir(join(tempRoot, "raw"), { recursive: true }),
    Bun.write(
      join(wiki, "concepts/alpha.md"),
      "---\ntitle: Alpha\ndate: 2026-01-01\nsummary: Test note\n---\nTest body.\n"
    ),
  ]);
  await Bun.write(
    join(tempRoot, "_system/catalog.tsv"),
    "path\ttype\tdomain\ttitle\tsummary\nconcepts/alpha.md\tconcept\tagent-systems\tAlpha\tTest note\n"
  );
  return wiki;
}

it("imports one note using only external article and asset destinations", async () => {
  const articles = join(tempRoot, "articles");
  const result = runCli(["src/import-wiki/index.ts", "--only", "alpha"], {
    WIKI_PATH: await createWiki(),
    BLOG_ARTICLES_PATH: articles,
    BLOG_ASSETS_PATH: join(tempRoot, "assets"),
    SKIP_IMAGES: "1",
  });
  expect(result.stderr).not.toContain("outside the application repository");
  expect(result.exitCode).toBe(0);
  expect(await Bun.file(join(articles, "alpha.mdx")).text()).toContain(
    "title: Alpha"
  );
});

it("builds both metadata manifests after importing into an untranslated root", async () => {
  const contentRoot = join(tempRoot, "authoring");
  const imported = runCli(["src/import-wiki/index.ts"], {
    WIKI_PATH: await createWiki(),
    CONTENT_ROOT: contentRoot,
    SKIP_IMAGES: "1",
  });
  expect(imported.exitCode).toBe(0);
  const built = runCli(["src/articles-meta.ts"], { CONTENT_ROOT: contentRoot });
  expect(built.exitCode).toBe(0);
  const manifest = (name: string) => Bun.file(join(contentRoot, "data", name));
  const english = parseArticlesMeta(
    await manifest("articles-meta.json").json()
  );
  const localized = parseLocalizedArticlesMeta(
    await manifest("articles-meta.zh-TW.json").json()
  );
  expect(english.articles.map(({ slug }) => slug)).toEqual(["alpha"]);
  expect(localized.locale).toBe("zh-TW");
  expect(localized.articles).toEqual([]);
});

it("rejects a dry-run refresh or image batch without overwriting metadata", async () => {
  const contentRoot = join(tempRoot, "authoring");
  await createTestContent(contentRoot);
  const manifest = Bun.file(join(contentRoot, "data/articles-meta.json"));
  const before = await manifest.text();
  const env = {
    CONTENT_ROOT: contentRoot,
    WIKI_PATH: await createWiki(),
    DRY_RUN: "1",
  };
  for (const command of ["wiki:refresh", "wiki:images"]) {
    const result = runCli(["run", command], env);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(
      `${command} requires write access and does not support DRY_RUN=1`
    );
  }
  expect(await manifest.text()).toBe(before);
});

it("finishes metadata and image steps before checking translation drift", async () => {
  const bin = join(tempRoot, "bin");
  const calls = join(tempRoot, "calls");
  await mkdir(bin);
  await Bun.write(
    join(bin, "bun"),
    '#!/bin/bash\nprintf "%s\\n" "$*" >> "$CALLS"\ncase "$*" in\n  "run translate:check") exit 3 ;;\n  run\\ *) exit 0 ;;\n  *) exit 4 ;;\nesac\n'
  );
  await chmod(join(bin, "bun"), 0o755);
  const result = Bun.spawnSync(["/bin/bash", "scripts/refresh-wiki.sh"], {
    cwd: CLI_ROOT,
    env: {
      CALLS: calls,
      CONTENT_ROOT: join(tempRoot, "authoring"),
      PATH: bin,
      WIKI_PATH: join(tempRoot, "wiki"),
    },
  });
  expect(result.exitCode).toBe(3);
  expect((await Bun.file(calls).text()).trim().split("\n")).toEqual([
    "run import:wiki",
    "run build:articles-meta",
    "run wiki:images",
    "run content:check",
    "run translate:check",
  ]);
});
