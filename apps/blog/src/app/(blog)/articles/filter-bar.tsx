import { DomainDot } from "@/components/howardism/domain-dot";

import { DOMAIN_META, DOMAIN_ORDER } from "./domain-meta";
import type { ArticleDomain } from "./service";

interface FilterBarProps {
  domains?: ReadonlySet<ArticleDomain>;
  sectionSlugs: { slug: string; title: string }[];
}

export function FilterBar({ domains, sectionSlugs }: FilterBarProps) {
  const topics = DOMAIN_ORDER.filter(
    (domain) => !domains || domains.has(domain)
  );
  return (
    <nav
      aria-label="Browse articles"
      className="border-border font-interface px-gutter border-b pb-1 text-sm"
    >
      <details className="group">
        <summary className="text-brand hover:text-foreground flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
          Jump to a section or domain
          <span
            aria-hidden="true"
            className="text-2xl leading-none group-open:rotate-45"
          >
            +
          </span>
        </summary>
        <div className="border-border grid grid-cols-2 gap-x-4 border-t py-2 sm:flex sm:flex-wrap sm:gap-x-8">
          {sectionSlugs.map(({ slug, title }) => (
            <a
              className="hover:text-brand inline-flex min-h-11 items-center font-semibold no-underline hover:underline hover:underline-offset-4"
              href={`#${slug}`}
              key={slug}
            >
              {title}
            </a>
          ))}
        </div>
        {topics.length > 0 && (
          <div className="border-border grid gap-x-6 border-t py-3 sm:grid-cols-2 lg:grid-cols-3">
            {topics.map((domain) => (
              <a
                className="hover:text-brand flex min-h-11 items-center no-underline hover:underline hover:underline-offset-4"
                href={`/articles/domain/${domain}`}
                key={domain}
              >
                <DomainDot domain={domain} size={7} />
                {DOMAIN_META[domain].label}
              </a>
            ))}
          </div>
        )}
      </details>
    </nav>
  );
}
