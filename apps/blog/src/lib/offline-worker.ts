import { MOC_BY_DOMAIN_PAGE } from "@howardism/article-contract";

const ARTICLE_ROUTE =
  /^(?<base>(?:\/zh-TW)?\/articles\/(?<slug>[a-z0-9][a-z0-9-]*))(?<suffix>.*)$/u;
const ARTICLE_DOCUMENT = /^(?:\/(?:index\.html)?)?$/u;
const FLIGHT_FILE = /^(?:index|__next\.[^/]+)\.txt$/u;
const DOMAIN_ROUTE = /^(?<base>\/articles\/domain\/[a-z0-9-]+)(?<suffix>.*)$/u;
const DOCUMENT_PATH = /\/[^/.]+\/?$/u;
const PASSTHROUGH_PATH =
  /^\/(?:\.|api(?:\/|$)|rss(?:\/|$)|offline(?:\/|$)|_next(?:\/|$)|assets(?:\/|$))/u;

export const OFFLINE_EVENT = "howardism:offline";
export const OFFLINE_PROGRESS = "howardism:offline-progress";
export const OFFLINE_WORKER_PATH = "/sw.js";

export interface OfflineWorkerMessage {
  afterCurrent?: true;
  type: "refresh";
}

export function requestKeepAllSync(): void {
  navigator.serviceWorker?.controller?.postMessage({
    type: "refresh",
    afterCurrent: true,
  } satisfies OfflineWorkerMessage);
}

export interface OfflineWorkerUpdate {
  paused?: boolean;
  type: typeof OFFLINE_EVENT;
  updated: number;
}

export interface OfflineWorkerProgress {
  done: number;
  total: number;
  type: typeof OFFLINE_PROGRESS;
}

interface OfflineRequest {
  document: boolean;
  flight: boolean;
  path: string;
  shell: boolean;
  signed: boolean;
}

interface OfflineSources {
  network: (request: Request) => Promise<Response>;
  shell: (path: string) => Promise<Response | undefined>;
  signed: (path: string) => Promise<Response | undefined>;
}

export function articleSlug(pathname: string): string | undefined {
  const article = articleRoute(pathname);
  if (article && ARTICLE_DOCUMENT.test(article.suffix)) {
    return article.slug;
  }
}

function articleRoute(
  pathname: string
): { base: string; slug: string; suffix: string } | undefined {
  const domain = DOMAIN_ROUTE.exec(pathname)?.groups;
  const slug = domain && MOC_BY_DOMAIN_PAGE.get(domain.base);
  if (domain && slug) {
    return { base: domain.base, slug, suffix: domain.suffix };
  }
  const article = ARTICLE_ROUTE.exec(pathname)?.groups;
  if (article) {
    return { base: article.base, slug: article.slug, suffix: article.suffix };
  }
}

function articleFile(pathname: string): string | undefined {
  const article = articleRoute(pathname);
  if (!article) {
    return;
  }

  const { base, suffix } = article;
  if (ARTICLE_DOCUMENT.test(suffix)) {
    return `${base}/index.html`;
  }
  if (suffix === ".txt") {
    return `${base}/index.txt`;
  }
  if (suffix.startsWith("/") && FLIGHT_FILE.test(suffix.slice(1))) {
    return pathname;
  }
}

function shellFile(pathname: string): string {
  switch (pathname) {
    case "/":
      return "/index.html";
    case "/shelf":
    case "/shelf/":
      return "/shelf/index.html";
    case "/shelf.txt":
      return "/shelf/index.txt";
    default:
      return pathname;
  }
}

export function offlineRequest(
  request: Request,
  origin: string,
  shellPaths: ReadonlySet<string>
): OfflineRequest | undefined {
  if (
    (request.method !== "GET" && request.method !== "HEAD") ||
    request.headers.has("range")
  ) {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== origin || url.searchParams.has("offline-sha256")) {
    return;
  }

  const { pathname } = url;
  const article = articleFile(pathname);
  const path = article ?? shellFile(pathname);
  const shell = shellPaths.has(path);
  const signed =
    article !== undefined ||
    path.startsWith("/_next/static/") ||
    path.startsWith("/assets/");
  const document =
    request.mode === "navigate" &&
    !PASSTHROUGH_PATH.test(pathname) &&
    (path.endsWith("/index.html") || DOCUMENT_PATH.test(pathname));

  if (request.method === "HEAD" && !(shell || article)) {
    return;
  }
  if (document || shell || signed) {
    return { document, flight: path.endsWith(".txt"), path, shell, signed };
  }
}

function offlinePage(): Response {
  return new Response(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page unavailable offline | Howardism</title>
<h1>This page is unavailable offline</h1>
<p>Reconnect to open this page, or find saved articles on <a href="/shelf/">your shelf</a>.</p>
<p><a href="/">Home</a></p>
</html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 503 }
  );
}

function cachedResponse(
  request: Request,
  route: OfflineRequest,
  response: Response
): Response {
  if (request.method === "HEAD") {
    return new Response(null, response);
  }
  if (route.document || route.flight) {
    return new Response(response.body, response);
  }
  return response;
}

export async function respondOffline(
  request: Request,
  route: OfflineRequest,
  sources: OfflineSources
): Promise<Response> {
  const networkFirst =
    route.document || route.flight || route.path === "/shelf/manifest.json";
  const readShell = () =>
    route.shell ? sources.shell(route.path).catch(() => undefined) : undefined;
  if (route.signed) {
    const response = await sources.signed(route.path).catch(() => undefined);
    if (response) {
      return cachedResponse(request, route, response);
    }
  }
  if (!networkFirst) {
    const response = await readShell();
    if (response) {
      return cachedResponse(request, route, response);
    }
  }

  try {
    return await sources.network(request);
  } catch (error) {
    if (request.signal.aborted) {
      throw error;
    }
    if (networkFirst) {
      const response = await readShell();
      if (response) {
        return cachedResponse(request, route, response);
      }
    }
    if (route.document) {
      return offlinePage();
    }
    if (route.flight) {
      return new Response(null, { status: 503 });
    }
    throw error;
  }
}
