import { join } from "node:path";
import { articleVisibility, WIKI_DOMAINS } from "@howardism/article-contract";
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
import type { ContentPaths } from "../content/paths";

const ARTICLE_ROUTE = /^(?:zh-TW\/)?articles\/[^/]+\/index\.html$/u;
const MOC_SLUG_BY_DOMAIN_PAGE = new Map(
  WIKI_DOMAINS.filter((domain) => domain !== "syntheses").map((domain) => [
    `articles/domain/${domain}/index.html`,
    `moc-${domain}`,
  ])
);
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
  const mocSlug = MOC_SLUG_BY_DOMAIN_PAGE.get(path);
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
    return mocSlug ? `articles/${mocSlug}/index.html` : path;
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
  articles: readonly { slug: string }[],
  renderedArticles: ReadonlySet<string>,
  editionCount: number,
  failures: string[]
): void {
  const prefix = locale === "en" ? "articles/" : "zh-TW/articles/";
  const expected = new Set(
    articles.map(({ slug }) => `${prefix}${slug}/index.html`)
  );
  const rendered = new Set(
    [...renderedArticles].filter((path) => path.startsWith(prefix))
  );
  if (expected.size !== articles.length) {
    failures.push(`${ARTICLE_INDEXES[locale]} contains duplicate slugs`);
  }
  if (editionCount !== rendered.size) {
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
  archiveHtml: string,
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
    new Set([...expected].map(String)),
    archiveNumbers,
    failures
  );
}

export async function verifyEdition(
  outDir: string,
  content: ContentPaths,
  renderedArticles: ReadonlySet<string>
): Promise<string[]> {
  const edition = await readManifest(join(outDir, "edition.json"), (data) =>
    EditionManifestSchema.parse(data)
  );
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
  if (edition.current.releaseSha256 !== marker.releaseSha256) {
    failures.push(
      "edition.json releaseSha256 differs from /.well-known/howardism-content.json"
    );
  }
  checkArticles(
    "en",
    english.articles,
    renderedArticles,
    edition.current.counts.en,
    failures
  );
  checkArticles(
    "zh-TW",
    chinese.articles,
    renderedArticles,
    edition.current.counts["zh-TW"],
    failures
  );
  const publicSlugs = new Set(
    english.articles
      .filter(
        ({ meta }) => !meta.archived && articleVisibility(meta) === "public"
      )
      .map(({ slug }) => slug)
  );
  checkReleases(edition, history, publicSlugs, archiveHtml, failures);
  return failures;
}
