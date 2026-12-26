import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Locator, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { serveExport } from "./serve-export";

interface Journey {
  path: string;
  run: (
    page: Page,
    snap: (label: string) => Promise<void>
  ) => Promise<Record<string, unknown>>;
  width?: number;
  writesState?: true;
}

const out = join(import.meta.dir, "../out");
const analytics = /google-analytics\.com|googletagmanager\.com/u;
const localHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const han = /\p{Script=Han}/gu;
const trailingCount = /\d+$/u;
const thisArticle = /^This article \d+$/u;
const articleWord = /\b[a-z]{4,}\b/gu;
const firstMatch = /^1 of \d+$/u;
const secondMatch = /^2 of \d+$/u;
const chineseOnly = /^\p{Script=Han}+$/u;
const noQuestions = /^0 of \d+·0 concepts$/u;
const tallyText = /^(?:\d+ lines|\d+ of \d+)·\d+ concepts$/u;

const textOf = async (locator: Locator) =>
  (await locator.textContent())?.trim() ?? "";

const mainRows = (page: Page) => page.getByRole("main").getByRole("listitem");

async function openArticle(page: Page, link: Locator) {
  const title = await textOf(link);
  await link.click();
  await page
    .getByRole("heading", { level: 1, name: title, exact: true })
    .waitFor();
  return title;
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Display and language" }).click();
  const dialog = page.getByRole("dialog", { name: "Display and language" });
  await dialog.waitFor();
  return dialog;
}

const proseStyle = (page: Page) =>
  page
    .locator("article p")
    .first()
    .evaluate((paragraph) => {
      const style = getComputedStyle(paragraph);
      const fontSize = Number.parseFloat(style.fontSize);
      return {
        background: getComputedStyle(document.body).backgroundColor,
        fontSize,
        lineHeightEm: Number.parseFloat(style.lineHeight) / fontSize,
        widthEm: paragraph.getBoundingClientRect().width / fontSize,
      };
    });

const hanShare = async (page: Page) => {
  const text = await textOf(page.getByRole("article").first());
  return (text.match(han)?.length ?? 0) / text.length;
};

const journeys: Record<string, Journey> = {
  "article-list": {
    path: "/articles/",
    width: 390,
    async run(page, snap) {
      await mainRows(page).first().scrollIntoViewIfNeeded();
      await snap("rows");
      const wrapped = await mainRows(page).evaluateAll((rows) =>
        rows.flatMap((row) => {
          const link = row.querySelector("a");
          if (!link) {
            return [];
          }
          const { height, width } = link.getBoundingClientRect();
          const lineHeight = Number.parseFloat(
            getComputedStyle(link).lineHeight
          );
          return height > lineHeight * 1.5
            ? [
                {
                  title: link.textContent,
                  rowShare: width / row.getBoundingClientRect().width,
                },
              ]
            : [];
        })
      );
      const squeezed = wrapped.filter(({ rowShare }) => rowShare < 0.5);
      assert.equal(
        squeezed.length,
        0,
        `Titles wrap in under half of the row: ${JSON.stringify(squeezed)}`
      );
      const opened = await openArticle(
        page,
        mainRows(page).getByRole("link").first()
      );
      return { wrapped, opened };
    },
  },
  preferences: {
    path: "/articles/",
    writesState: true,
    async run(page, snap) {
      await openArticle(page, mainRows(page).getByRole("link").first());
      const before = await proseStyle(page);
      const settings = await openSettings(page);
      await settings.getByRole("radio", { name: "Dark", exact: true }).click();
      await settings.getByRole("radio", { name: "S", exact: true }).click();
      await settings
        .getByRole("combobox", { name: "Line spacing" })
        .selectOption({ label: "relaxed" });
      await settings
        .getByRole("combobox", { name: "Line width" })
        .selectOption({ label: "62 ch" });
      await snap("settings");
      await settings.getByRole("switch", { name: "Hide the site bar" }).click();
      const exit = page.getByRole("button", { name: "Exit focus mode" });
      await exit.waitFor();
      await snap("focus");
      await exit.click();
      await exit.waitFor({ state: "detached" });
      await page.reload({ waitUntil: "networkidle" });
      const after = await proseStyle(page);
      assert.notEqual(after.background, before.background, "theme");
      assert.ok(after.fontSize < before.fontSize, "text size");
      assert.ok(after.lineHeightEm > before.lineHeightEm, "line spacing");
      assert.ok(after.widthEm < before.widthEm, "line width");
      return { before, after };
    },
  },
  search: {
    path: "/articles/",
    async run(page, snap) {
      const link = mainRows(page).getByRole("link").first();
      const title = await textOf(link);
      const palette = page.getByRole("dialog", { name: "Search site" });
      const query = palette.getByRole("combobox", { name: "Search site" });
      await page.keyboard.press("ControlOrMeta+k");
      await query.fill("zzzqqq");
      await palette.getByText("No results found.", { exact: true }).waitFor();
      await snap("empty");
      await page.keyboard.press("Escape");
      await palette.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "Search site" }).click();
      await query.fill(title);
      const result = palette
        .getByRole("option")
        .filter({ has: page.getByText(title, { exact: true }) });
      await result.waitFor();
      await snap("results");
      await result.click();
      await page
        .getByRole("heading", { level: 1, name: title, exact: true })
        .waitFor();
      return { query: title };
    },
  },
  find: {
    path: "/articles/",
    async run(page, snap) {
      await openArticle(page, mainRows(page).getByRole("link").first());
      // The first article changes with each issue. Pick a term with a next match.
      const text = await page
        .locator("[data-article-body] p:visible")
        .allTextContents();
      const words = text.join(" ").toLowerCase().match(articleWord);
      const query = words?.find((word, index) => words.indexOf(word) !== index);
      assert(query, "the article needs a repeated word to exercise Next match");
      await page.getByRole("button", { name: "Search site" }).click();
      const palette = page.getByRole("dialog", { name: "Search site" });
      await palette
        .getByRole("combobox", { name: "Search or find in this article" })
        .fill(query);
      await palette.getByRole("button", { name: thisArticle }).click();
      await palette.getByRole("option", { name: "Go to first match" }).click();
      const bar = page.getByRole("search", { name: "Find in article" });
      await bar.getByText(firstMatch).waitFor();
      await bar.getByRole("button", { name: "Next match" }).click();
      const second = bar.getByText(secondMatch);
      await second.waitFor();
      const status = await textOf(second);
      await page.waitForFunction(() => {
        const [match] = CSS.highlights.get("article-find-active") ?? [];
        const box = (match as Range | undefined)?.getBoundingClientRect();
        return box && box.top >= 0 && box.bottom <= window.innerHeight;
      });
      await snap("match");
      await bar.getByRole("button", { name: "Close find" }).click();
      await bar.waitFor({ state: "detached" });
      return { status };
    },
  },
  language: {
    path: "/articles/",
    async run(page, snap) {
      const settings = await openSettings(page);
      await settings.getByRole("link", { name: "繁體中文文章 →" }).click();
      await page.waitForURL("**/zh-TW/articles/");
      await mainRows(page).getByRole("link").first().click();
      await page.getByRole("link", { name: "English →" }).waitFor();
      const chinese = { url: page.url(), hanShare: await hanShare(page) };
      await snap("chinese");
      await page.getByRole("link", { name: "English →" }).click();
      await page.getByRole("link", { name: "繁體中文 →" }).waitFor();
      const english = { url: page.url(), hanShare: await hanShare(page) };
      assert.equal(english.url, chinese.url.replace("/zh-TW/", "/"));
      assert.ok(chinese.hanShare > 0.3, "the translation is not in Chinese");
      assert.ok(english.hanShare < 0.05, "the original is not in English");
      return { chinese, english };
    },
  },
  "journal-language": {
    path: "/essays/",
    writesState: true,
    async run(page) {
      const heading = page.getByRole("heading", { level: 1 });
      const english = await textOf(heading);
      await page.getByRole("button", { name: "繁體中文" }).click();
      await page
        .getByRole("button", { name: "繁體中文", pressed: true })
        .waitFor();
      await page.reload({ waitUntil: "networkidle" });
      const chinese = await textOf(heading);
      assert.match(chinese, chineseOnly);
      assert.notEqual(chinese, english);
      return { english, chinese };
    },
  },
  shelf: {
    path: "/articles/",
    writesState: true,
    async run(page, snap) {
      const row = mainRows(page).first();
      const title = await textOf(row.getByRole("link").first());
      await row.getByRole("button", { name: "Save for later" }).click();
      await page
        .getByRole("navigation", { name: "Primary" })
        .getByRole("link", { name: "Shelf" })
        .click();
      await page.waitForURL("**/shelf/");
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Saved 1" }).click();
      const panel = page.getByRole("tabpanel", { name: "Saved 1" });
      await panel.getByRole("link", { name: title, exact: true }).waitFor();
      await snap("saved");
      await panel
        .getByRole("button", { name: "Saved for later — remove" })
        .click();
      await panel.waitFor({ state: "hidden" });
      return { saved: title };
    },
  },
  questions: {
    path: "/questions/",
    async run(page, snap) {
      const main = page.getByRole("main");
      const tally = main.getByText(tallyText);
      const all = await textOf(tally);
      const triage = main
        .getByRole("group", { name: "Filter by triage" })
        .getByRole("button")
        .first();
      const triageLabel = await textOf(triage);
      const count = trailingCount.exec(triageLabel)?.[0];
      await triage.click();
      await main.getByText(new RegExp(`^${count} of \\d+·`, "u")).waitFor();
      const triaged = await textOf(tally);
      await main.locator("summary", { hasText: "Filter by domain" }).click();
      await main
        .getByRole("group", { name: "Filter by domain" })
        .getByRole("button")
        .nth(1)
        .click();
      await main
        .getByText(triaged, { exact: true })
        .waitFor({ state: "detached" });
      const filtered = await textOf(tally);
      await snap("filtered");
      await page.keyboard.press("/");
      await page.keyboard.type("zzzqqq");
      await main.getByText(noQuestions).waitFor();
      await main.getByRole("button", { name: "Clear filters →" }).click();
      await main.getByText(all, { exact: true }).waitFor();
      const concept = mainRows(page).getByRole("link").first();
      const query = await textOf(concept);
      await main
        .getByRole("searchbox", { name: "Search open questions" })
        .fill(query);
      await page.waitForURL((url) => url.searchParams.get("q") === query);
      await page.reload({ waitUntil: "networkidle" });
      const searched = await textOf(tally);
      assert.notEqual(searched, all);
      await snap("query");
      await openArticle(page, concept);
      return { all, triageLabel, triaged, filtered, query, searched };
    },
  },
  archive: {
    path: "/shelf/",
    async run(page, snap) {
      await page.getByRole("link", { name: "Release archive →" }).click();
      await page
        .getByRole("heading", { level: 1, name: "Release archive" })
        .waitFor();
      assert.equal(
        await page.getByText("No releases are available yet.").count(),
        0,
        "this build has no releases"
      );
      const oldest = page.locator("[data-release-number]").last();
      const summary = oldest.locator("summary").first();
      await summary.click();
      const issue = await textOf(summary);
      await oldest.getByRole("heading", { name: "New articles" }).waitFor();
      await snap("issue");
      const opened = await openArticle(
        page,
        oldest.getByRole("listitem").getByRole("link").first()
      );
      return { issue, opened };
    },
  },
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { evidence: { type: "string" }, url: { type: "string" } },
});
const [name = ""] = positionals;
const journey = journeys[name];
if (!(journey && values.evidence)) {
  throw new Error(
    `Usage: drive <${Object.keys(journeys).join("|")}> --evidence <dir> [--url <origin>]`
  );
}
const evidence = resolve(values.evidence);
const target = values.url ? new URL(values.url) : undefined;
if (target && journey.writesState && !localHosts.has(target.hostname)) {
  throw new Error(`${name} writes saved state, so --url must be local`);
}
if (!(target || existsSync(join(out, "index.html")))) {
  throw new Error(
    "No export in apps/blog/out. Run: DEPLOY_TARGET=pages bun run build"
  );
}

const server = target ? undefined : serveExport(out);
const { origin } = target ?? new URL(server?.url ?? "");
const browser = await chromium.launch({ channel: "chrome" });
const started = performance.now();
const screenshots: string[] = [];
const pageErrors: string[] = [];
let failure: string | undefined;
let observed: Record<string, unknown> | undefined;
let build: unknown;
let finalUrl = "";
let durationMs = 0;
try {
  const context = await browser.newContext({
    viewport: { width: journey.width ?? 1280, height: 900 },
  });
  await context.route(analytics, (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const snap = async (label: string) => {
    const path = join(evidence, `${name}-${label}.png`);
    await page.screenshot({ animations: "disabled", path });
    screenshots.push(path);
  };
  try {
    await page.goto(new URL(journey.path, origin).href, {
      waitUntil: "networkidle",
    });
    build = await page.evaluate(async () => {
      const response = await fetch("/.well-known/howardism-content.json");
      return response.json();
    });
    await snap("before");
    observed = await journey.run(page, snap);
    assert.deepEqual(pageErrors, [], "uncaught page errors");
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }
  await snap("after");
  finalUrl = page.url();
  durationMs = Math.round(performance.now() - started);
} finally {
  await browser.close();
  await server?.stop(true);
}

const report = JSON.stringify(
  {
    journey: name,
    passed: failure === undefined,
    failure,
    observed,
    pageErrors,
    build,
    origin,
    url: finalUrl,
    durationMs,
    screenshots,
  },
  null,
  2
);
await Bun.write(join(evidence, `${name}.json`), `${report}\n`);
console.log(report);
if (failure !== undefined) {
  process.exitCode = 1;
}
