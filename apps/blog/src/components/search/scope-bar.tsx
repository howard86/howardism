import { Toggle } from "@ui-sdk/react/toggle";
import { useCallback } from "react";

import {
  DOMAIN_META,
  DOMAIN_ORDER,
  resolveDomain,
} from "@/app/(blog)/articles/domain-meta";
import { DomainDot } from "@/components/howardism/domain-dot";

import type { SearchEntry } from "./search-data";

/** Which index field a scope narrows on. `tag` is the article kind. */
export type ScopeField = "domain" | "tag";

export interface Scope {
  field: ScopeField;
  value: string;
}

export interface Facet extends Scope {
  count: number;
  label: string;
}

/** Article kinds, in the order the home page files them. */
const KIND_ORDER = ["Concept", "Entity", "Essay", "Index"];

const labelFor = (field: ScopeField, value: string): string => {
  if (field !== "domain") {
    return value;
  }
  const resolved = resolveDomain(value);
  return resolved ? DOMAIN_META[resolved].label : value;
};

/**
 * Count how many of `entries` sit in each domain and each kind, ordered by the
 * site's own taxonomy order rather than by count — the palette's chip row
 * should read the same way every time, not reshuffle as the query changes.
 *
 * Free-form `tags` are deliberately not faceted: 325 distinct values across 275
 * articles, 176 of them used exactly once, is a list nobody can scan. Tags
 * surface per-row instead (see `ResultRow`).
 */
export function buildFacets(entries: SearchEntry[]): Facet[] {
  const domains = new Map<string, number>();
  const kinds = new Map<string, number>();
  for (const entry of entries) {
    if (entry.domain) {
      domains.set(entry.domain, (domains.get(entry.domain) ?? 0) + 1);
    }
    kinds.set(entry.tag, (kinds.get(entry.tag) ?? 0) + 1);
  }

  const ordered = (
    field: ScopeField,
    counts: Map<string, number>,
    order: readonly string[]
  ): Facet[] =>
    order
      .filter((value) => counts.has(value))
      .map((value) => ({
        field,
        value,
        count: counts.get(value) ?? 0,
        label: labelFor(field, value),
      }));

  return [
    ...ordered("domain", domains, DOMAIN_ORDER),
    ...ordered("tag", kinds, KIND_ORDER),
  ];
}

const isActive = (facet: Facet, scope: Scope | null): boolean =>
  scope !== null && scope.field === facet.field && scope.value === facet.value;

/**
 * One facet chip. A component rather than an inline `() => onSelect(...)` so
 * each chip's click handler is stable across the row's re-renders.
 */
function FacetChip({
  active,
  facet,
  onSelect,
}: {
  active: boolean;
  facet: Facet;
  onSelect: (next: Scope | null) => void;
}) {
  const handlePressedChange = useCallback(
    (pressed: boolean) => onSelect(pressed ? facet : null),
    [facet, onSelect]
  );
  return (
    <Toggle
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] tracking-[0.1em] uppercase transition-colors ${
        active
          ? "bg-brand text-background"
          : "bg-muted text-foreground-subtle hover:text-foreground"
      }`}
      data-appearance="editorial"
      onPressedChange={handlePressedChange}
      pressed={active}
    >
      {facet.field === "domain" && !active ? (
        <DomainDot
          domain={resolveDomain(facet.value) ?? "syntheses"}
          size={5}
        />
      ) : null}
      {facet.label}
      <span className={active ? "opacity-70" : "opacity-50"}>
        {facet.count}
      </span>
    </Toggle>
  );
}

/**
 * The chip row above the results. Clicking a chip narrows to that domain or
 * kind; clicking the active one clears it. With no query typed this is the
 * whole palette — picking a chip browses that slice, which is the answer to an
 * empty search box being a dead end.
 */
export function ScopeBar({
  articleActive = false,
  articleCount = 0,
  articleLabel,
  hasArticle = false,
  onArticleSelect,
  facets,
  onSelect,
  scope,
}: {
  articleActive?: boolean;
  articleCount?: number;
  articleLabel: string;
  hasArticle?: boolean;
  onArticleSelect?: (pressed: boolean) => void;
  facets: Facet[];
  onSelect: (next: Scope | null) => void;
  scope: Scope | null;
}) {
  if (facets.length === 0 && !hasArticle) {
    return null;
  }

  return (
    <div className="border-border flex flex-wrap gap-1.5 border-b px-3 py-2.5">
      {hasArticle ? (
        <Toggle
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] tracking-[0.1em] uppercase transition-colors ${articleActive ? "bg-brand text-background" : "bg-muted text-foreground-subtle hover:text-foreground"}`}
          data-appearance="editorial"
          onPressedChange={onArticleSelect}
          pressed={articleActive}
        >
          {articleLabel}
          <span aria-live="polite" className="opacity-70">
            {articleCount}
          </span>
        </Toggle>
      ) : null}
      {facets.map((facet) => (
        <FacetChip
          active={isActive(facet, scope)}
          facet={facet}
          key={`${facet.field}:${facet.value}`}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
