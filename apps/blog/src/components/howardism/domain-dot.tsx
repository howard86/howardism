import type { ArticleDomain } from "@/app/(blog)/articles/service";

interface DomainDotProps {
  domain: ArticleDomain;
  size?: number;
}

/** Small color-coded dot marking an article's knowledge domain. */
export function DomainDot({ domain, size = 7 }: DomainDotProps) {
  return (
    <span
      aria-hidden="true"
      className="domain-dot"
      style={{
        background: `var(--domain-${domain})`,
        height: size,
        width: size,
      }}
    />
  );
}
