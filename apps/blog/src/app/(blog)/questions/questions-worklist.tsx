"use client";

import type { WikiDomain } from "@howardism/article-contract";
import { cn } from "@howardism/ui/lib/utils";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import type { CSSProperties } from "react";
import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";

import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut";

import { DOMAIN_META, DOMAIN_ORDER } from "../articles/domain-meta";
import { ConceptStanza } from "../articles/open-questions-section";
import type { OpenQuestionConcept } from "../articles/service";
import type { TriageBucket } from "../articles/triage-meta";
import { TRIAGE_META, TRIAGE_ORDER } from "../articles/triage-meta";
import { applyBucket, buildStanzas, filterStanzas } from "./questions-filter";

type Sort = "concept" | "weight";

const CHIP_CLASS =
  "flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-left font-interface text-sm leading-tight transition-colors pointer-coarse:min-h-11";
const META_CLASS =
  "font-interface text-[13px] text-muted-foreground tabular-nums";

const SORTS: [Sort, string][] = [
  ["concept", "Filed"],
  ["weight", "Most open"],
];

const WHITESPACE = /\s+/u;
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/gu;
const QUESTIONS_HISTORY_CHANGE = "questions:history-change";

const getSearch = () => window.location.search;
const getServerSearch = () => "";

function readFilters(search: string) {
  const params = new URLSearchParams(search);
  const sort: Sort = params.get("sort") === "weight" ? "weight" : "concept";
  return {
    query: params.get("q") ?? "",
    bucket: TRIAGE_ORDER.find((key) => key === params.get("kind")) ?? null,
    domain: DOMAIN_ORDER.find((key) => key === params.get("domain")) ?? null,
    sort,
  };
}

function updateFilters(
  changes: Partial<Record<"q" | "kind" | "domain" | "sort", string | null>>,
  replace = false
) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value) {
      url.searchParams.set(name, value);
    } else {
      url.searchParams.delete(name);
    }
  }
  if (url.href !== window.location.href) {
    if (replace) {
      window.history.replaceState(null, "", url);
    } else {
      window.history.pushState(null, "", url);
    }
    window.dispatchEvent(new Event(QUESTIONS_HISTORY_CHANGE));
    return url.href;
  }
}

function clearAll() {
  updateFilters({ q: null, kind: null, domain: null });
}

function handleBucketChange([next]: TriageBucket[]) {
  updateFilters({ kind: next ?? null });
}

function handleDomainChange([next]: (WikiDomain | "all")[]) {
  updateFilters({ domain: next === "all" ? null : (next ?? null) });
}

function handleSortChange(value: Sort | null) {
  if (value !== null) {
    updateFilters({ sort: value === "concept" ? null : value });
  }
}

function handleQueryKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Escape") {
    updateFilters({ q: null });
  }
}

/** A line matches only when its concept title or its text holds every token. */
const tokenize = (query: string): string[] =>
  query.toLowerCase().split(WHITESPACE).filter(Boolean);

const escapeToken = (token: string): string =>
  token.replace(REGEX_SPECIALS, "\\$&");

/** One triage bucket in the tally band, with its share-of-peak bar. */
function TriageTallyButton({
  bucketKey,
  count,
  dimmed,
  peak,
}: {
  bucketKey: TriageBucket;
  count: number;
  dimmed: boolean;
  peak: number;
}) {
  const meta = TRIAGE_META[bucketKey];
  return (
    <Toggle
      className={cn(
        "group min-h-11 min-w-0 text-left",
        dimmed && "[&>span:last-child]:opacity-40"
      )}
      data-appearance="editorial"
      value={bucketKey}
    >
      <span className="text-muted-foreground group-hover:text-foreground group-data-pressed:text-foreground font-interface flex items-baseline justify-between gap-2 text-sm leading-tight tabular-nums transition-colors group-data-pressed:font-semibold">
        <span>{meta.label}</span>
        <span className="font-mono text-xs">{count}</span>
      </span>
      <span
        aria-hidden="true"
        className="bg-border mt-1.5 block h-[3px] w-full"
      >
        <span
          className="block h-full bg-[var(--tone)] transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={
            {
              "--tone": meta.tone,
              width: `${(count / peak) * 100}%`,
            } as CSSProperties
          }
        />
      </span>
    </Toggle>
  );
}

function DomainChip({
  count,
  domainKey,
}: {
  count: number | undefined;
  domainKey: WikiDomain;
}) {
  return (
    <Toggle
      className={cn(
        CHIP_CLASS,
        "border-border text-muted-foreground hover:text-foreground data-pressed:bg-card data-pressed:text-foreground data-pressed:border-[var(--dc)]"
      )}
      data-appearance="editorial"
      style={{ "--dc": DOMAIN_META[domainKey].color } as CSSProperties}
      value={domainKey}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-[var(--dc)]" />
      {DOMAIN_META[domainKey].label}
      <span className="text-muted-foreground font-mono text-xs">{count}</span>
    </Toggle>
  );
}

function DomainFilter({
  domain,
  domainCounts,
}: {
  domain: WikiDomain | null;
  domainCounts: ReadonlyMap<WikiDomain, number>;
}) {
  return (
    <details className="group/domains border-border border-t">
      <summary className="font-interface text-foreground hover:text-brand flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {domain ? `Domain · ${DOMAIN_META[domain].label}` : "Filter by domain"}
        <span
          aria-hidden="true"
          className="text-2xl leading-none group-open/domains:rotate-45"
        >
          +
        </span>
      </summary>
      <ToggleGroup<WikiDomain | "all">
        aria-label="Filter by domain"
        className="flex min-w-0 flex-wrap gap-2 pb-3"
        data-appearance="editorial"
        onValueChange={handleDomainChange}
        value={[domain ?? "all"]}
      >
        <Toggle
          className={cn(
            CHIP_CLASS,
            "border-border text-muted-foreground hover:text-foreground data-pressed:border-foreground-subtle data-pressed:text-foreground"
          )}
          data-appearance="editorial"
          value="all"
        >
          All domains
        </Toggle>
        {DOMAIN_ORDER.filter((key) => (domainCounts.get(key) ?? 0) > 0).map(
          (key) => (
            <DomainChip
              count={domainCounts.get(key)}
              domainKey={key}
              key={key}
            />
          )
        )}
      </ToggleGroup>
    </details>
  );
}

export function QuestionsWorklist({
  concepts,
}: {
  concepts: OpenQuestionConcept[];
}) {
  // The first edit makes the previous view reachable via Back. Subsequent
  // edits replace that entry until focus leaves or the current URL changes.
  const lastQueryEdit = useRef<string | undefined>(undefined);
  const endQueryEdit = useCallback(() => {
    lastQueryEdit.current = undefined;
  }, []);
  const subscribeToSearch = useCallback(
    (onChange: () => void) => {
      const restore = () => {
        endQueryEdit();
        onChange();
      };
      window.addEventListener("popstate", restore);
      window.addEventListener(QUESTIONS_HISTORY_CHANGE, onChange);
      return () => {
        window.removeEventListener("popstate", restore);
        window.removeEventListener(QUESTIONS_HISTORY_CHANGE, onChange);
      };
    },
    [endQueryEdit]
  );
  const search = useSyncExternalStore(
    subscribeToSearch,
    getSearch,
    getServerSearch
  );
  const { query, bucket, domain, sort } = readFilters(search);
  const inputRef = useRef<HTMLInputElement>(null);
  const handleQueryChange = useCallback((value: string) => {
    const replace = lastQueryEdit.current === window.location.href;
    const updated = updateFilters({ q: value }, replace);
    if (updated) {
      lastQueryEdit.current = updated;
    }
  }, []);

  const stanzas = useMemo(() => buildStanzas(concepts), [concepts]);

  const focusSearch = useCallback(() => inputRef.current?.focus(), []);
  const searchShortcutRef = useKeyboardShortcut<HTMLDivElement>(
    "/",
    focusSearch
  );

  // Filtering and highlighting walk every line in the backlog, so let the
  // input paint the typed character first and narrow against the settled
  // query — the same trade the search palette makes.
  const deferredQuery = useDeferredValue(query);
  const tokens = useMemo(() => tokenize(deferredQuery), [deferredQuery]);
  const pattern = useMemo(
    () =>
      tokens.length === 0
        ? null
        : new RegExp(`(${tokens.map(escapeToken).join("|")})`, "giu"),
    [tokens]
  );

  // Text and domain narrow the corpus; the bucket filter is applied after, so
  // the tally can keep showing what the other buckets hold under this search.
  const scoped = useMemo(
    () => filterStanzas(stanzas, tokens, domain),
    [stanzas, domain, tokens]
  );

  const counts = useMemo(() => {
    const tally = new Map<TriageBucket, number>();
    for (const stanza of scoped) {
      for (const line of stanza.lines) {
        tally.set(line.bucket, (tally.get(line.bucket) ?? 0) + 1);
      }
    }
    return tally;
  }, [scoped]);

  const domainCounts = useMemo(() => {
    const tally = new Map<WikiDomain, number>();
    for (const stanza of stanzas) {
      const open = stanza.lines.filter(
        (line) => line.bucket !== "resolved"
      ).length;
      tally.set(stanza.domain, (tally.get(stanza.domain) ?? 0) + open);
    }
    return tally;
  }, [stanzas]);

  const results = useMemo(() => {
    const filtered = applyBucket(scoped, bucket);
    if (sort !== "weight") {
      return filtered;
    }
    // `applyBucket` hands back the memoised `scoped` array itself for the null
    // bucket, so the sort has to take a copy — sorting in place would reorder
    // the memo and leave "Filed" showing weight order ever after.
    return [...filtered].sort(
      (a, b) =>
        b.lines.length - a.lines.length || a.title.localeCompare(b.title)
    );
  }, [scoped, bucket, sort]);

  const shownLines = results.reduce(
    (sum, stanza) => sum + stanza.lines.length,
    0
  );
  const totalLines = stanzas.reduce(
    (sum, stanza) => sum + stanza.lines.length,
    0
  );
  const filtered = Boolean(query || bucket || domain);

  const activeBuckets = TRIAGE_ORDER.filter(
    (key) => (counts.get(key) ?? 0) > 0 || key === bucket
  );
  // With a single bucket in play there is no distribution to read, so the tally
  // band would be a decorative full-width bar. It appears once the vault's
  // triage tags actually split the backlog.
  const showTally =
    TRIAGE_ORDER.filter((key) => (counts.get(key) ?? 0) > 0).length > 1;
  const peak = Math.max(1, ...activeBuckets.map((key) => counts.get(key) ?? 0));

  return (
    <>
      <div
        className="border-border bg-background top-12 z-30 -mx-3 border-y px-3 min-[960px]:[@media(min-height:780px)]:sticky"
        ref={searchShortcutRef}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-3 pb-1">
          <div className="border-foreground-subtle/80 bg-card focus-within:border-ring focus-within:ring-ring flex min-h-11 min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3 py-1.5 focus-within:ring-2">
            <HugeiconsIcon
              aria-hidden="true"
              className="text-muted-foreground shrink-0"
              icon={Search01Icon}
              size={20}
            />
            <Input
              aria-label="Search open questions"
              className="font-interface text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none"
              data-appearance="editorial"
              onBlur={endQueryEdit}
              onKeyDown={handleQueryKeyDown}
              onValueChange={handleQueryChange}
              placeholder="Search questions or concepts"
              ref={inputRef}
              type="search"
              value={query}
            />
            {query.length === 0 && (
              <kbd
                className="border-border text-foreground-subtle hidden rounded border px-1.5 py-0.5 font-mono text-xs sm:block"
                title="Press / to search"
              >
                /
              </kbd>
            )}
          </div>
          <span className={META_CLASS}>
            {filtered
              ? `${shownLines} of ${totalLines}`
              : `${totalLines} lines`}
            <span className="mx-1.5 opacity-50">·</span>
            {results.length} concepts
          </span>
          <SegmentedControl
            aria-label="Sort concepts"
            className="border-border bg-card flex overflow-hidden rounded-lg border"
            data-appearance="editorial"
            onValueChange={handleSortChange}
            value={sort}
          >
            {SORTS.map(([key, label]) => (
              <SegmentedControlItem
                className="border-border text-muted-foreground hover:bg-secondary hover:text-foreground data-checked:bg-foreground data-checked:text-background font-interface min-h-10 border-r px-3 py-1.5 text-sm font-medium transition-colors last-of-type:border-r-0 pointer-coarse:min-h-11"
                data-appearance="editorial"
                key={key}
                value={key}
              >
                {label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </div>

        {showTally && (
          <ToggleGroup<TriageBucket>
            aria-label="Filter by triage"
            className="grid min-w-0 grid-cols-2 items-end gap-x-5 pb-2 sm:grid-cols-3 md:flex md:gap-x-6 md:[&>button]:flex-1"
            data-appearance="editorial"
            onValueChange={handleBucketChange}
            value={bucket ? [bucket] : []}
          >
            {activeBuckets.map((key) => (
              <TriageTallyButton
                bucketKey={key}
                count={counts.get(key) ?? 0}
                dimmed={bucket !== null && bucket !== key}
                key={key}
                peak={peak}
              />
            ))}
          </ToggleGroup>
        )}

        <DomainFilter domain={domain} domainCounts={domainCounts} />
      </div>

      {results.length > 0 ? (
        <ul className="m-0 mt-8 flex list-none flex-col gap-7 p-0">
          {results.map((stanza) => (
            <ConceptStanza
              color={DOMAIN_META[stanza.domain].color}
              key={stanza.slug}
              lines={stanza.lines}
              pattern={pattern}
              slug={stanza.slug}
              title={stanza.title}
            />
          ))}
        </ul>
      ) : (
        <div className="mt-10">
          <p className="font-body text-muted-foreground m-0 max-w-[56ch] text-[15px] leading-[1.6]">
            Nothing in the backlog matches{" "}
            {query ? (
              <b className="text-foreground font-medium">“{query}”</b>
            ) : null}
            {query && (bucket || domain) ? " under " : null}
            {bucket ? (
              <b className="text-foreground font-medium">
                {TRIAGE_META[bucket].label}
              </b>
            ) : null}
            {bucket && domain ? " in " : null}
            {domain ? (
              <b className="text-foreground font-medium">
                {DOMAIN_META[domain].label}
              </b>
            ) : null}
            . Widen it, or clear the filters and read the whole worklist.
          </p>
          <Button
            className="text-brand hover:text-foreground mt-5 inline-block font-mono text-[11px] tracking-[0.16em] uppercase transition-colors"
            data-appearance="editorial"
            onClick={clearAll}
          >
            Clear filters →
          </Button>
        </div>
      )}
    </>
  );
}
