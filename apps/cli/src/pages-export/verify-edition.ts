import { join } from "node:path";
import {
  articleVisibility,
  MOC_BY_DOMAIN_PAGE,
} from "@howardism/article-contract";
import {
  parseArticlesMeta,
  parseLocalizedArticlesMeta,
} from "@howardism/article-contract/manifests/articles-meta";
import { ContentBuildMarkerSchema } from "@howardism/article-contract/manifests/content-release";
import type { EditionManifest } from "@howardism/article-contract/manifests/edition";
import { EditionManifestSchema } from "@howardism/article-contract/manifests/edition";
import type { ReleaseHistoryManifest } from "@howardism/article-contract/manifests/release-history";
import {
  parseReleaseHistory,
  RELEASE_HISTORY_MANIFEST,
} from "@howardism/article-contract/manifests/release-history";
import { pagesArticleRoute } from "../../../blog/src/config/article-redirects";
import type { ContentPaths } from "../content/paths";
import {
  editionArticlePaths,
  editionEnglishArticlePaths,
} from "./edition-articles";

const ARTICLE_ROUTE = /^(?:zh-TW\/)?articles\/[^/]+\/index\.html$/u;
const ARCHIVE_ROUTE = "archive/index.html";
const RELEASE_ATTRIBUTE = "data-release-number";
const ARTICLE_INDEXES = {
  en: "articles-meta.json",
  "zh-TW": "articles-meta.zh-TW.json",
} as const;
const SAMPLE_CAP = 20;
const { HTMLRewriter: BunHTMLRewriter } = globalThis as typeof globalThis & {
  HTMLRewriter: new () => HTMLRewriter;
};

export function renderedEditionArticlePath(
  path: string,
  html: string
): string | undefined {
  const mocSlug = path.endsWith("/index.html")
    ? MOC_BY_DOMAIN_PAGE.get(`/${path.slice(0, -"/index.html".length)}`)
    : undefined;
  if (!(mocSlug || ARTICLE_ROUTE.test(path))) {
    return;
  }
  const articleSelector = mocSlug
    ? `[data-edition-article="${mocSlug}"]`
    : "[data-article-body]";
  let article = false;
  let redirect = false;
  new BunHTMLRewriter()
    .on(articleSelector, {
      element() {
        article = true;
      },
    })
    .on("meta[http-equiv]", {
      element(element) {
        redirect ||=
          element.getAttribute("http-equiv")?.toLowerCase() === "refresh";
      },
    })
    .transform(html);
  if (article && !redirect) {
    return path;
  }
}

async function readManifest<T>(
  path: string,
  parse: (data: unknown) => T
): Promise<T> {
  try {
    return parse(await Bun.file(path).json());
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Cannot verify ${path}: ${reason}`, { cause });
  }
}

function compareIdentities<T extends string | number>(
  label: string,
  expected: ReadonlySet<T>,
  actual: ReadonlySet<T>,
  failures: string[]
): void {
  const missing = [...expected].filter((identity) => !actual.has(identity));
  const unexpected = [...actual].filter((identity) => !expected.has(identity));
  for (const [kind, identities] of [
    ["missing", missing],
    ["unexpected", unexpected],
  ] as const) {
    if (identities.length > 0) {
      failures.push(
        `${label}: ${identities.length} ${kind}: ${identities.sort().slice(0, SAMPLE_CAP).join(", ")}`
      );
    }
  }
}

function checkArticles(
  locale: keyof typeof ARTICLE_INDEXES,
  expectedPaths: readonly string[],
  renderedArticles: ReadonlySet<string>,
  editionCount: number | undefined,
  failures: string[]
): void {
  const prefix = locale === "en" ? "articles/" : "zh-TW/articles/";
  const expected = new Set(expectedPaths);
  const rendered = new Set(
    [...renderedArticles].filter((path) => path.startsWith(prefix))
  );
  if (expected.size !== expectedPaths.length) {
    failures.push(`${ARTICLE_INDEXES[locale]} contains duplicate slugs`);
  }
  if (editionCount !== undefined && editionCount !== rendered.size) {
    failures.push(
      `edition.json ${locale} article count is ${editionCount}; rendered ${rendered.size}`
    );
  }
  compareIdentities(
    `${locale} rendered articles`,
    expected,
    rendered,
    failures
  );
}

function sameSlugs(left: string[], right: string[]): boolean {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
}

function checkReleases(
  edition: EditionManifest,
  history: ReleaseHistoryManifest,
  publicSlugs: ReadonlySet<string>,
  failures: string[]
): void {
  const byNumber = new Map(
    edition.releases.map((release) => [release.no, release])
  );
  const expected = new Set(history.releases.map(({ no }) => no));
  if (expected.size !== history.releases.length) {
    failures.push("release-history.json contains duplicate release numbers");
  }
  if (byNumber.size !== edition.releases.length) {
    failures.push("edition.json contains duplicate release numbers");
  }
  const latest = history.releases.at(-1)?.no;
  if (edition.current.no !== latest) {
    failures.push(
      `edition.json current release is ${edition.current.no}; release-history.json ends at ${latest ?? "no release"}`
    );
  }
  compareIdentities(
    "edition.json releases",
    expected,
    new Set(byNumber.keys()),
    failures
  );
  const isPublic = (slug: string): boolean => publicSlugs.has(slug);
  for (const source of history.releases) {
    const entry = byNumber.get(source.no);
    if (
      entry &&
      (entry.date !== source.date ||
        !sameSlugs(entry.new, source.new.filter(isPublic)) ||
        !sameSlugs(entry.revised, source.revised.filter(isPublic)))
    ) {
      failures.push(
        `edition.json release ${source.no} differs from release-history.json (date, new or revised)`
      );
    }
  }
}

function checkArchive(
  history: ReleaseHistoryManifest,
  archiveHtml: string,
  failures: string[]
): void {
  const archiveNumbers = new Set<string>();
  new BunHTMLRewriter()
    .on(`[${RELEASE_ATTRIBUTE}]`, {
      element(element) {
        const number = element.getAttribute(RELEASE_ATTRIBUTE) ?? "";
        if (archiveNumbers.has(number)) {
          failures.push(
            `/${ARCHIVE_ROUTE} repeats ${RELEASE_ATTRIBUTE}="${number}"`
          );
        }
        archiveNumbers.add(number);
      },
    })
    .transform(archiveHtml);
  compareIdentities(
    `/${ARCHIVE_ROUTE} ${RELEASE_ATTRIBUTE}`,
    new Set(history.releases.map(({ no }) => String(no))),
    archiveNumbers,
    failures
  );
}

export async function verifyEdition(
  outDir: string,
  content: ContentPaths,
  renderedArticles: ReadonlySet<string>
): Promise<string[]> {
  const [english, chinese, history, marker, archiveHtml] = await Promise.all([
    readManifest(content.manifest(ARTICLE_INDEXES.en), parseArticlesMeta),
    readManifest(
      content.manifest(ARTICLE_INDEXES["zh-TW"]),
      parseLocalizedArticlesMeta
    ),
    readManifest(
      content.manifest(RELEASE_HISTORY_MANIFEST),
      parseReleaseHistory
    ),
    readManifest(join(outDir, ".well-known/howardism-content.json"), (data) =>
      ContentBuildMarkerSchema.parse(data)
    ),
    Bun.file(join(outDir, ARCHIVE_ROUTE)).text(),
  ]);
  const failures: string[] = [];
  const editionPath = join(outDir, "edition.json");
  const edition = history.releases.length
    ? await readManifest(editionPath, (data) =>
        EditionManifestSchema.parse(data)
      )
    : undefined;
  if (!edition && (await Bun.file(editionPath).exists())) {
    failures.push("edition.json exists without release history");
  }
  if (edition && edition.current.releaseSha256 !== marker.releaseSha256) {
    failures.push(
      "edition.json releaseSha256 differs from /.well-known/howardism-content.json"
    );
  }
  checkArticles(
    "en",
    editionEnglishArticlePaths(english.articles),
    renderedArticles,
    edition?.current.counts.en,
    failures
  );
  checkArticles(
    "zh-TW",
    editionArticlePaths("zh-TW", chinese.articles),
    renderedArticles,
    edition?.current.counts["zh-TW"],
    failures
  );
  const publicSlugs = new Set(
    english.articles
      .filter(
        ({ meta, slug }) =>
          pagesArticleRoute(slug, "en") &&
          !meta.archived &&
          articleVisibility(meta) === "public"
      )
      .map(({ slug }) => slug)
  );
  if (edition) {
    checkReleases(edition, history, publicSlugs, failures);
  }
  checkArchive(history, archiveHtml, failures);
  return failures;
}
