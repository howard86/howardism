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
          That article does not exist. It may have been renamed or moved.
        </p>
        <InternalLink
          className="text-primary mt-8 text-sm font-medium underline-offset-4 hover:underline"
          href="/articles"
        >
          Back to the index
        </InternalLink>
      </Container>
    </BlogShell>
  );
}
