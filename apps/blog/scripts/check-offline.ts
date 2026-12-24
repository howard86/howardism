import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseReleaseHistory } from "@howardism/article-contract/manifests/release-history";
import type { Locator, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { OFFLINE_EVENT } from "../src/lib/offline-worker";
import { buildWorker } from "./build-worker";
import { serveExport } from "./serve-export";

const out = join(import.meta.dir, "../out");
const articleHref = /href="(?<article>\/articles\/[^"?#/]+)\/?"/gu;
const trailingSlash = /\/$/u;
const issueBundle = /^issue-[1-9]\d*\.howardism$/u;
const importStatus = /^\d+ offline articles? updated\./u;
const savedStatus = /^Article saved offline\./u;
const history = parseReleaseHistory(
  await Bun.file(
    join(import.meta.dir, "../src/data/release-history.json")
  ).json()
);
const zeroUpdated = /^0 offline articles updated\./u;
const fileInput = 'input[type="file"]';

async function chooseBundle(scope: Page | Locator, file: string) {
  await scope.locator(fileInput).setInputFiles(file);
  await scope
    .getByRole("group", { name: "Import preview" })
    .waitFor({ timeout: 240_000 });
  await scope.getByRole("button", { name: "Import", exact: true }).click();
}

async function mergeIssue(page: Page) {
  const directory = join(out, "offline");
  const issues = readdirSync(directory).filter((name) =>
    issueBundle.test(name)
  );
  const latest = history.releases.at(-1);
  assert.deepEqual(issues, latest ? [`issue-${latest.no}.howardism`] : []);
  const [issue] = issues;
  if (!issue) {
    return;
  }
  await chooseBundle(page, join(directory, issue));
  await page.getByText(importStatus).first().waitFor({ timeout: 120_000 });
  await chooseBundle(page, join(directory, issue));
  await page.getByText(zeroUpdated).waitFor({ timeout: 120_000 });
}

async function publishedCatalog() {
  const entries: { archived: boolean; slug: string }[] = await Bun.file(
    join(out, "shelf/manifest.json")
  ).json();
  return entries.filter((entry) => !entry.archived);
}

async function waitForShelfCount(page: Page, expected: number) {
  await page.waitForFunction(
    (count) => {
      const links = document.querySelectorAll<HTMLAnchorElement>(
        'section[aria-label="Offline reading"] li a[href^="/articles/"]'
      );
      return new Set(Array.from(links, (link) => link.href)).size === count;
    },
    expected,
    { timeout: 240_000 }
  );
}

async function importSite(page: Page) {
  const count = (await publishedCatalog()).length;
  const region = page.getByRole("region", { name: "Offline reading" });
  await chooseBundle(region, join(out, "offline/howardism-full.howardism"));
  await region
    .getByText(new RegExp(`^${count} offline articles updated\\.`, "u"))
    .waitFor({ timeout: 240_000 });
  await waitForShelfCount(page, count);
  console.log(`Verified ${count} offline Shelf entries after site import`);
}

async function linkedArticles() {
  const entries: { archived: boolean; href: string }[] = await Bun.file(
    join(out, "shelf/manifest.json")
  ).json();
  const published = new Set(
    entries.filter((entry) => !entry.archived).map((entry) => entry.href)
  );
  for (const path of published) {
    const html = readFileSync(join(out, path, "index.html"), "utf8");
    for (const [, href] of html.matchAll(articleHref)) {
      if (href && href !== path && published.has(href)) {
        return { path, href };
      }
    }
  }
  throw new Error("The export needs two linked public articles");
}

async function follow(page: Page, target: string) {
  const link = page
    .locator(`a[href="${target}"], a[href="${target}/"]`)
    .first();
  await link.evaluate((element) => (element as HTMLAnchorElement).click());
  await page.waitForURL(
    (url) => url.pathname.replace(trailingSlash, "") === target
  );
  await page.locator("article h1, main h1").first().waitFor();
}

async function saveAndSync(page: Page, url: URL, count: number) {
  await page.goto(url.href);
  await page.evaluate((eventName) => {
    window.addEventListener(eventName, (event) => {
      const { detail } = event as CustomEvent<{ updated: number } | undefined>;
      if (detail && detail.updated > 0) {
        document.documentElement.dataset.offlineUpdated = String(
          detail.updated
        );
      }
    });
  }, OFFLINE_EVENT);
  await page
    .getByRole("button", { name: "Save offline", exact: true })
    .first()
    .click();
  await page.getByText(savedStatus).first().waitFor();
  await page.waitForFunction(
    (updated) => document.documentElement.dataset.offlineUpdated === updated,
    String(count - 1),
    { timeout: 240_000 }
  );
}

const { path, href } = await linkedArticles();
let retiredWorker: Blob | undefined;
const server = serveExport(out, {
  override: (pathname) =>
    pathname === "/sw.js" && retiredWorker
      ? new Response(retiredWorker, {
          headers: { "Content-Type": "text/javascript" },
        })
      : undefined,
});

try {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const requests = new Set<string>();
    page.on("pageerror", (error) => console.error(error.message));
    await page.goto(server.url.href);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const marker = await page.evaluate(async () => {
      const response = await fetch("/.well-known/howardism-content.json");
      return response.json();
    });
    assert.deepEqual(
      marker,
      await Bun.file(join(out, ".well-known/howardism-content.json")).json()
    );
    await page.goto(new URL(href, server.url).href);
    await page.goto(new URL("/shelf/", server.url).href);
    await page
      .getByText(
        "No articles saved offline yet. Save an article or a whole issue offline to keep a copy in this browser.",
        { exact: true }
      )
      .waitFor();
    const total = (await publishedCatalog()).length;
    await saveAndSync(page, new URL(href, server.url), total);
    await page.goto(new URL(path, server.url).href);
    page.on("request", (request) => {
      const route = new URL(request.url()).pathname;
      if (route.startsWith(`${href}/`)) {
        requests.add(route);
      }
    });
    await follow(page, href);
    const title = await page.title();
    await context.setOffline(true);
    const response = await page.goto(new URL(path, server.url).href);
    assert.ok(response?.fromServiceWorker() && response.ok());
    const reload = await page.reload();
    assert.ok(reload?.fromServiceWorker() && reload.ok());
    await follow(page, href);
    await page.waitForFunction(
      (expected) => document.title === expected,
      title
    );
    const shelf = await page.goto(new URL("/shelf/", server.url).href);
    assert.ok(shelf?.fromServiceWorker() && shelf.ok());
    const published = new Set(
      (await publishedCatalog()).map(({ slug }) => slug)
    );
    const issue = history.releases.find(({ new: added, revised }) =>
      [...added, ...revised].some((slug) => published.has(slug))
    )?.no;
    if (issue !== undefined) {
      await page
        .getByRole("button", { name: `Remove Issue ${issue}`, exact: true })
        .waitFor();
    }
    await waitForShelfCount(page, total);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export shelf" }).click(),
    ]);
    const bundle = await download.path();
    const destination = await browser.newContext();
    const reader = await destination.newPage();
    await reader.goto(new URL("/shelf/", server.url).href);
    await reader.waitForFunction(() => !!navigator.serviceWorker.controller);
    await destination.setOffline(true);
    await chooseBundle(reader, bundle);
    await reader
      .getByText(new RegExp(`^${total} offline articles updated\\.`, "u"))
      .waitFor();
    const imported = await reader.goto(new URL(href, server.url).href);
    assert.ok(imported?.fromServiceWorker() && imported.ok());
    assert.equal(await reader.title(), title);
    await reader.goto(new URL("/shelf/", server.url).href);
    await mergeIssue(reader);
    await destination.close();

    const fresh = await browser.newContext();
    const importer = await fresh.newPage();
    await importer.goto(new URL("/shelf/", server.url).href);
    await importer.waitForFunction(() => !!navigator.serviceWorker.controller);
    await fresh.setOffline(true);
    await importSite(importer);
    await fresh.close();

    const { enabled, worker } = await buildWorker("{}");
    assert.equal(enabled, false);
    retiredWorker = worker;
    await context.setOffline(false);
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) {
        throw new Error("Offline reader was not active before retirement");
      }
      await registration.update();
      const deadline = Date.now() + 30_000;
      const waitForRetirement = async (): Promise<void> => {
        if (!(await navigator.serviceWorker.getRegistration())) {
          return;
        }
        if (Date.now() >= deadline) {
          throw new Error(
            "Timed out waiting for the offline reader registration to retire"
          );
        }
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 100);
        });
        await waitForRetirement();
      };
      await waitForRetirement();
    });
    await page.close();
    const freshPage = await context.newPage();
    const retired = await freshPage.goto(new URL(href, server.url).href);
    assert.ok(retired?.ok() && !retired.fromServiceWorker());
    await context.close();
    console.log({ path, href, title, requests: [...requests] });
  } finally {
    await browser.close();
  }
} finally {
  await server.stop(true);
}
