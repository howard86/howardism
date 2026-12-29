import Image from "next/image";
import type { ReactNode } from "react";

import { InternalLink } from "@/components/internal-link";

export function BrowseInvitation({ children }: { children: ReactNode }) {
  return (
    <div className="border-border grid items-center gap-x-8 gap-y-5 border-y py-7 sm:grid-cols-[1fr_36%] sm:py-10">
      <div>
        <p className="font-body text-muted-foreground max-w-[42ch] text-lg leading-normal">
          {children}
        </p>
        <InternalLink
          className="font-interface bg-foreground text-background hover:bg-brand mt-5 inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold no-underline transition-colors"
          href="/articles"
        >
          Browse all articles →
        </InternalLink>
      </div>
      <Image
        alt=""
        className="mx-auto h-auto w-full max-w-60 mix-blend-multiply sm:max-w-80 [html.dark_&]:mix-blend-screen [html.dark_&]:hue-rotate-180 [html.dark_&]:invert"
        height={720}
        src="/field-notes.webp"
        unoptimized
        width={1080}
      />
    </div>
  );
}
