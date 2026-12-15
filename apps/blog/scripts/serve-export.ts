import { join } from "node:path";

const extension = /\.[^/]+$/u;

/**
 * Serves the static export the way GitHub Pages does: `/path/` maps to
 * `/path/index.html` and nothing is rewritten or redirected. Generic static
 * servers (`bunx serve`) rewrite `index.html` URLs, which breaks the offline
 * reader's signed file paths, so use this to look at a build in a browser.
 */
export function serveExport(
  out: string,
  {
    override,
    port = 0,
  }: {
    override?: (pathname: string) => Response | undefined;
    port?: number;
  } = {}
) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const replaced = override?.(pathname);
      if (replaced) {
        return replaced;
      }
      if (pathname.includes("..")) {
        return new Response(null, { status: 400 });
      }
      const file = Bun.file(
        join(out, pathname, extension.test(pathname) ? "" : "index.html")
      );
      return (await file.exists())
        ? new Response(file)
        : new Response(null, { status: 404 });
    },
  });
}

if (import.meta.main) {
  const server = serveExport(join(import.meta.dir, "../out"), {
    port: Number(process.env.PORT ?? 4173),
  });
  console.log(`Serving apps/blog/out at ${server.url.href}`);
}
