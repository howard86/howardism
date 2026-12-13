import { expect, mock, test } from "bun:test";
import { articleSlug, offlineRequest, respondOffline } from "./offline-worker";

const origin = "https://www.example.test";
const shell = new Set([
  "/index.html",
  "/shelf/index.html",
  "/shelf/index.txt",
  "/shelf/manifest.json",
  "/_next/static/chunks/site.js",
]);

function navigate(path: string): Request {
  return Object.defineProperty(new Request(`${origin}${path}`), "mode", {
    value: "navigate",
  });
}

function sources() {
  return {
    network: mock((_request: Request) => Promise.resolve(new Response("live"))),
    shell: mock(
      (_path: string): Promise<Response | undefined> =>
        Promise.resolve(undefined)
    ),
    signed: mock(
      (_path: string): Promise<Response | undefined> =>
        Promise.resolve(undefined)
    ),
  };
}

test.each([
  ["/articles/example", "/articles/example/index.html", true],
  ["/zh-TW/articles/example/", "/zh-TW/articles/example/index.html", true],
  ["/articles/example/index.html", "/articles/example/index.html", true],
  [
    "/articles/domain/agent-systems/",
    "/articles/domain/agent-systems/index.html",
    true,
  ],
  [
    "/articles/domain/agent-systems.txt?_rsc=one",
    "/articles/domain/agent-systems/index.txt",
    true,
  ],
  [
    "/articles/domain/agent-systems/__next._full.txt",
    "/articles/domain/agent-systems/__next._full.txt",
    true,
  ],
  ["/articles/example.txt?_rsc=one", "/articles/example/index.txt", true],
  [
    "/zh-TW/articles/example/index.txt?_rsc=two",
    "/zh-TW/articles/example/index.txt",
    true,
  ],
  [
    "/zh-TW/articles/example/__next.!KGJsb2cp.__PAGE__.txt?_rsc=three",
    "/zh-TW/articles/example/__next.!KGJsb2cp.__PAGE__.txt",
    true,
  ],
  ["/assets/hero.webp", "/assets/hero.webp", true],
  ["/_next/static/media/hero.webp", "/_next/static/media/hero.webp", true],
  ["/shelf/?tab=saved", "/shelf/index.html", false],
  ["/shelf.txt?_rsc=one", "/shelf/index.txt", false],
  ["/shelf/index.txt?_rsc=two", "/shelf/index.txt", false],
])("normalizes %s to its export file", (url, path, signed) => {
  const route = offlineRequest(new Request(`${origin}${url}`), origin, shell);
  expect(route).toMatchObject({ path, signed });
});

test.each([
  "/.well-known/security.txt",
  "/.well-known/acme-challenge/token",
  "/api/status",
  "/offline",
  "/offline/site.howardism",
  "/rss",
  "/robots.txt",
  "/other.txt/",
  "/sw.js",
])("leaves navigation to %s alone", (path) => {
  expect(offlineRequest(navigate(path), origin, shell)).toBeUndefined();
});

test("passes through cross-origin, Range, POST and unrelated HEAD requests", () => {
  for (const request of [
    new Request("https://other.example.test/assets/hero.webp"),
    new Request(`${origin}/assets/hero.webp`, {
      headers: { Range: "bytes=0-64" },
    }),
    new Request(`${origin}/articles/example/`, { method: "POST" }),
    new Request(`${origin}/unrelated/`, { method: "HEAD" }),
  ]) {
    expect(offlineRequest(request, origin, shell)).toBeUndefined();
  }
});

test.each([
  "/articles/example/index.html?offline-sha256=fresh",
  "/_next/static/chunks/site.js?offline-sha256=fresh",
  "/assets/hero.webp?offline-sha256",
])("bypasses all caches for versioned downloads like %s", (path) => {
  expect(
    offlineRequest(new Request(`${origin}${path}`), origin, shell)
  ).toBeUndefined();
});

test("recognizes article reads in both locales without matching route data", () => {
  expect(articleSlug("/articles/example/")).toBe("example");
  expect(articleSlug("/zh-TW/articles/example")).toBe("example");
  expect(articleSlug("/articles/example.txt")).toBeUndefined();
  expect(articleSlug("/articles/example/__next._tree.txt")).toBeUndefined();
  expect(articleSlug("/articles/tag/example/")).toBeUndefined();
  expect(articleSlug("/articles/domain/agent-systems/")).toBe(
    "moc-agent-systems"
  );
  expect(articleSlug("/articles/domain/syntheses/")).toBeUndefined();
});

test("serves signed RSC data before consulting the network", async () => {
  const request = new Request(
    `${origin}/zh-TW/articles/example/index.txt?_rsc=cache-buster`
  );
  const route = offlineRequest(request, origin, shell);
  expect(route).toBeDefined();
  if (!route) {
    return;
  }
  const dependencies = sources();
  dependencies.signed.mockResolvedValue(
    new Response("flight", { headers: { "Content-Type": "text/plain" } })
  );
  const response = await respondOffline(request, route, dependencies);
  expect(response.headers.get("Content-Type")).toBe("text/plain");
  expect(await response.text()).toBe("flight");
  expect(dependencies.signed).toHaveBeenCalledWith(
    "/zh-TW/articles/example/index.txt"
  );
  expect(dependencies.network).not.toHaveBeenCalled();
});

test("answers the Next.js HEAD probe for a saved article without a body", async () => {
  const request = new Request(`${origin}/articles/example/`, {
    method: "HEAD",
  });
  const route = offlineRequest(request, origin, shell);
  expect(route).toBeDefined();
  if (!route) {
    return;
  }
  const dependencies = sources();
  dependencies.signed.mockResolvedValue(new Response("saved document"));
  const response = await respondOffline(request, route, dependencies);
  expect(response.status).toBe(200);
  expect(response.body).toBeNull();
  expect(dependencies.network).not.toHaveBeenCalled();
});

test("keeps the shell document network-first and falls back to its precache", async () => {
  const request = navigate("/shelf/?tab=saved");
  const route = offlineRequest(request, origin, shell);
  expect(route).toBeDefined();
  if (!route) {
    return;
  }
  const dependencies = sources();
  dependencies.shell.mockResolvedValue(new Response("saved shelf"));

  const live = await respondOffline(request, route, dependencies);
  expect(await live.text()).toBe("live");
  expect(dependencies.shell).not.toHaveBeenCalled();

  dependencies.network.mockRejectedValue(new Error("offline"));
  const cached = await respondOffline(request, route, dependencies);
  expect(await cached.text()).toBe("saved shelf");
  expect(dependencies.shell).toHaveBeenCalledWith("/shelf/index.html");
});

test("shows a shelf link for offline document misses and keeps online 404s", async () => {
  const request = navigate("/articles/unsaved/");
  const route = offlineRequest(request, origin, shell);
  expect(route).toBeDefined();
  if (!route) {
    return;
  }
  const dependencies = sources();
  const notFound = new Response("not found", { status: 404 });
  dependencies.network.mockResolvedValue(notFound);
  expect(await respondOffline(request, route, dependencies)).toBe(notFound);

  dependencies.network.mockRejectedValue(new Error("offline"));
  const fallback = await respondOffline(request, route, dependencies);
  expect(fallback.status).toBe(503);
  expect(await fallback.text()).toContain('href="/shelf/"');
});

test("keeps the offline document fallback out of missing RSC responses", async () => {
  const request = new Request(`${origin}/articles/unsaved/index.txt`);
  const route = offlineRequest(request, origin, shell);
  expect(route).toBeDefined();
  if (!route) {
    return;
  }
  const dependencies = sources();
  dependencies.network.mockRejectedValue(new Error("offline"));
  const response = await respondOffline(request, route, dependencies);
  expect(response.status).toBe(503);
  expect(response.body).toBeNull();
});
