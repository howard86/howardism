"use client";

import { Button } from "@ui-sdk/react/button";

import { BlogShell } from "@/app/(blog)/(layout)/blog-shell";
import { Container } from "@/app/(common)/container";
import { InternalLink } from "@/components/internal-link";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: ErrorProps) {
  return (
    <BlogShell>
      <Container className="mt-16 flex flex-col items-center text-center sm:mt-32">
        <h1 className="font-display text-foreground text-4xl font-semibold tracking-tight sm:text-5xl">
          Something went wrong
        </h1>
        <p className="font-body text-muted-foreground mt-4 max-w-prose">
          An unexpected error occurred while rendering this page.
          {error.digest ? ` (id: ${error.digest})` : ""}
        </p>
        <div className="mt-8 flex gap-4">
          <Button
            className="text-primary text-sm font-medium underline-offset-4 hover:underline"
            data-appearance="editorial"
            onClick={reset}
          >
            Try again
          </Button>
          <InternalLink
            className="text-muted-foreground text-sm font-medium underline-offset-4 hover:underline"
            href="/"
          >
            Go home
          </InternalLink>
        </div>
      </Container>
    </BlogShell>
  );
}
