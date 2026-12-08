import { HugeiconsIcon } from "@hugeicons/react";

import ExternalLink from "@/app/(common)/external-link";

import { SOCIAL_LINKS } from "../social-links";
import { FEED_LINKS, isFileHref, MACHINE_LINKS } from "./constants";

const assetGroups = [
  { id: "subscribe", heading: "Subscribe", links: FEED_LINKS },
  { id: "machines", heading: "For machines", links: MACHINE_LINKS },
] as const;

/** Site assets live here; page navigation stays in the header. */
export function Footer() {
  return (
    <footer className="mt-auto pt-8 pb-8">
      <div className="max-w-wide px-gutter mx-auto w-full">
        <div className="border-border grid gap-6 border-t border-dashed pt-6 md:grid-cols-3">
          {assetGroups.map(({ id, heading, links }) => (
            <section aria-labelledby={`footer-${id}`} key={id}>
              <h2
                className="text-muted-foreground mb-3 font-mono text-[11px] tracking-[0.14em] uppercase"
                id={`footer-${id}`}
              >
                {heading}
              </h2>
              <ul className="flex list-none flex-wrap gap-x-4 gap-y-2 p-0">
                {links.map(({ label, href }) => {
                  const Anchor = isFileHref(href) ? "a" : ExternalLink;
                  return (
                    <li key={href}>
                      <Anchor
                        className="font-body text-foreground-subtle hover:text-brand text-[13px] no-underline transition-colors"
                        href={href}
                      >
                        {label}
                      </Anchor>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <section aria-labelledby="footer-elsewhere">
            <h2
              className="text-muted-foreground mb-3 font-mono text-[11px] tracking-[0.14em] uppercase"
              id="footer-elsewhere"
            >
              Elsewhere
            </h2>
            <ul className="flex list-none flex-wrap gap-x-4 gap-y-2 p-0">
              {SOCIAL_LINKS.map((link) => (
                <li key={link.href}>
                  <ExternalLink
                    className="font-body text-foreground-subtle hover:text-brand inline-flex items-center gap-1.5 text-[13px] no-underline transition-colors"
                    href={link.href}
                  >
                    <HugeiconsIcon className="size-4" icon={link.icon} />
                    <span>{link.label}</span>
                  </ExternalLink>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="border-border text-foreground-subtle mt-6 flex flex-col gap-2 border-t pt-4 font-mono text-xs tracking-[0.02em] sm:flex-row sm:items-center sm:justify-between">
          <span>
            &copy; {new Date().getFullYear()} Howardism &middot; Taiwan /
            anywhere
          </span>
          <span>The text is the work; the design is the chrome.</span>
        </div>
      </div>
    </footer>
  );
}
