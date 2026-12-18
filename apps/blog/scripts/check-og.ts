import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { DEFAULT_OG_IMAGE, OG_IMAGE_SIZE } from "../src/app/constants";
import { serveExport } from "./serve-export";

declare const HTMLRewriter: new () => HTMLRewriter;

const out = join(import.meta.dir, "../out");
const server = serveExport(out);

async function checkCard(path: string, expected: string) {
  const page = await fetch(new URL(path, server.url));
  assert(page.ok, `${path} returned ${page.status}`);
  const graph: string[] = [];
  const twitter: string[] = [];
  new HTMLRewriter()
    .on('meta[property="og:image"]', {
      element(tag) {
        graph.push(tag.getAttribute("content") ?? "");
      },
    })
    .on('meta[name="twitter:image"]', {
      element(tag) {
        twitter.push(tag.getAttribute("content") ?? "");
      },
    })
    .transform(await page.text());
  assert.equal(graph.length, 1, `${path} must have one og:image`);
  assert.deepEqual(twitter, graph, `${path} Twitter image differs`);
  const image = new URL(graph[0]);
  assert.equal(image.pathname, expected, path);
  const response = await fetch(new URL(image.pathname, server.url));
  assert(response.ok, `${expected} returned ${response.status}`);
  assert.equal(response.headers.get("content-type"), "image/png", expected);
  const png = Buffer.from(await response.arrayBuffer());
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a", expected);
  assert.equal(png.readUInt32BE(16), OG_IMAGE_SIZE.width, expected);
  assert.equal(png.readUInt32BE(20), OG_IMAGE_SIZE.height, expected);
}

async function checkGroup(group: string) {
  const pages = new Bun.Glob(`articles/${group}/*/index.html`);
  const files = Array.from(pages.scanSync(out));
  assert(files.length > 0, `No ${group} pages in the export`);
  await Promise.all(
    files.map((file) => {
      const path = `/${dirname(file)}/`;
      return checkCard(path, `${path}share.png`);
    })
  );
  console.log(`Verified ${files.length} ${group} share images`);
}

try {
  await Promise.all([
    checkCard("/", DEFAULT_OG_IMAGE.url),
    checkCard("/articles/", DEFAULT_OG_IMAGE.url),
    checkCard("/essays/", DEFAULT_OG_IMAGE.url),
    checkGroup("tag"),
    checkGroup("domain"),
  ]);
} finally {
  await server.stop(true);
}
