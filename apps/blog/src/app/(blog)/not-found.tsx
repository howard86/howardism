import { BlogShell } from "@/app/(blog)/(layout)/blog-shell";
import { Container } from "@/app/(common)/container";
import { InternalLink } from "@/components/internal-link";

export default function NotFound() {
  return (
    <BlogShell>
      <Container className="mt-16 flex flex-col items-center text-center sm:mt-32">
        <h1
          className="font-display text-foreground text-5xl font-semibold tracking-tight sm:text-6xl"
          data-blog-not-found=""
        >
          404
        </h1>
        <p className="font-body text-muted-foreground mt-4 max-w-prose">
          This page does not exist. It may have been renamed or moved.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium">
          <InternalLink
            className="text-primary underline-offset-4 hover:underline"
            href="/articles"
          >
            Browse all articles
          </InternalLink>
          <InternalLink
            className="text-primary underline-offset-4 hover:underline"
            href="/"
          >
            Go to the homepage
          </InternalLink>
        </div>
      </Container>
    </BlogShell>
  );
}
