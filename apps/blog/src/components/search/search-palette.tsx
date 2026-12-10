"use client";

import { createFuse, searchEntries } from "@howardism/article-contract/search";
import {
  Command,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@howardism/ui/components/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@howardism/ui/components/dialog";
import type { CommandOptions } from "@ui-sdk/react/command";
import { CommandStatus, createCommandController } from "@ui-sdk/react/command";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from "react";

import { DOMAIN_META, resolveDomain } from "@/app/(blog)/articles/domain-meta";
import { useArticleNav } from "@/components/article-nav-context";

import { ArticleFindBar } from "../find/article-find";
import { useFindHighlights } from "../find/use-find-highlights";
import { ResultRow } from "./result-row";
import type { Scope } from "./scope-bar";
import { buildFacets, ScopeBar } from "./scope-bar";
import type { SearchEntry } from "./search-data";
import { loadSearchIndex } from "./search-data";

interface SearchPaletteProps {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

/**
 * How many results the list shows, and how deep ranking goes behind it. Ranking
 * to 50 (the shared search module's ceiling) rather than to 12 is what lets the
 * scope chips carry honest counts and narrow without re-ranking.
 */
const SHOWN_LIMIT = 12;
const RANK_LIMIT = 50;
const FIND_MATCH_VALUE = "go-to-first-match";

function emptyLabel(
  status: "error" | "idle" | "loading",
  query: string,
  scoped: boolean
): string {
  if (status === "error") {
    return "Couldn't load search. Close and try again.";
  }
  if (status === "loading") {
    return "Loading articles…";
  }
  if (query.trim().length > 0) {
    return scoped ? "No articles in this filter." : "No articles found.";
  }
  return "Type to search, or pick a filter above.";
}

/** Group heading for a result, falling back for articles without a domain. */
function domainLabel(entry: SearchEntry): string {
  const resolved = entry.domain ? resolveDomain(entry.domain) : null;
  return resolved ? DOMAIN_META[resolved].label : "Other";
}

export function SearchPalette({ open, onOpenChange }: SearchPaletteProps) {
  const router = useRouter();
  const nav = useArticleNav();
  const [command] = useState(createCommandController);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope | null>(null);
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [indexStatus, setIndexStatus] = useState<"error" | "idle" | "loading">(
    "loading"
  );
  const [articleScope, setArticleScope] = useState(false);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const findBarRequested = useRef(false);
  const find = useFindHighlights(
    query,
    open && articleScope && !findBarOpen,
    nav?.slug ?? null
  );

  const loadIndexOnOpen = useCallback(
    (node: HTMLSpanElement | null) => {
      if (!(node && open && entries === null)) {
        return;
      }
      let active = true;
      setIndexStatus("loading");
      loadSearchIndex()
        .then((loaded) => {
          if (active) {
            setEntries(loaded);
            setIndexStatus("idle");
          }
        })
        .catch(() => {
          // `entries` stays null so reopening retries (loadSearchIndex cleared
          // its cached rejection); surface a message instead of hanging.
          if (active) {
            setIndexStatus("error");
          }
        });
      return () => {
        active = false;
      };
    },
    [open, entries]
  );

  const fuse = useMemo(() => (entries ? createFuse(entries) : null), [entries]);
  // Ranking is synchronous and the corpus is large enough to be felt (tens of
  // ms per keystroke), so let the input paint the typed character first and
  // rank against the settled query.
  const deferredQuery = useDeferredValue(query);
  const lowerQuery = deferredQuery.trim().toLowerCase();

  // With no query but a scope picked, the palette browses that slice instead of
  // ranking — an empty search box is otherwise a dead end.
  const ranked = useMemo(() => {
    if (deferredQuery.trim().length > 0) {
      return fuse ? searchEntries(fuse, deferredQuery, RANK_LIMIT) : [];
    }
    return scope && entries ? entries : [];
  }, [fuse, entries, deferredQuery, scope]);

  // Facets come from the unscoped result set, so picking one narrows the list
  // without collapsing the row you'd need to click to undo it.
  const facets = useMemo(() => buildFacets(ranked), [ranked]);
  // Nothing typed and nothing picked yet: offer the whole taxonomy as a
  // starting point rather than an empty row. Memoised so this doesn't
  // rescan all entries on every keystroke while facets stays empty.
  const fallbackFacets = useMemo(
    () => (entries ? buildFacets(entries) : []),
    [entries]
  );
  const matches = useMemo(
    () =>
      scope ? ranked.filter((e) => e[scope.field] === scope.value) : ranked,
    [ranked, scope]
  );
  const shown = matches.slice(0, SHOWN_LIMIT);

  const groups = useMemo(() => {
    const byDomain = new Map<string, SearchEntry[]>();
    for (const entry of shown) {
      const label = domainLabel(entry);
      const group = byDomain.get(label);
      if (group) {
        group.push(entry);
      } else {
        byDomain.set(label, [entry]);
      }
    }
    return [...byDomain.entries()];
  }, [shown]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      findBarRequested.current = false;
      onOpenChange(next);
      if (!next) {
        setQuery("");
        setScope(null);
        setArticleScope(false);
      }
    },
    [onOpenChange]
  );
  const handleQueryChange = useCallback<
    NonNullable<CommandOptions["onQueryChange"]>
  >(
    (next, details) => {
      if (details.reason === "escape-key") {
        handleOpenChange(false);
      } else {
        setQuery(next);
      }
    },
    [handleOpenChange]
  );

  // Both read the deferred query so the highlighted span and the "no articles"
  // copy always describe the result set actually on screen.
  const emptyMessage = emptyLabel(indexStatus, deferredQuery, scope !== null);
  const openFindBar = useCallback(() => {
    findBarRequested.current = true;
    onOpenChange(false);
  }, [onOpenChange]);
  const handleOpenChangeComplete = useCallback((next: boolean) => {
    if (!next && findBarRequested.current) {
      setFindBarOpen(true);
    }
    findBarRequested.current = false;
  }, []);
  const handleAction = useCallback(
    (slug: string) => {
      if (articleScope) {
        openFindBar();
        return;
      }
      handleOpenChange(false);
      router.push(`/articles/${slug}`);
    },
    [articleScope, handleOpenChange, openFindBar, router]
  );
  const closeFindBar = useCallback(() => {
    setFindBarOpen(false);
    setQuery("");
    setArticleScope(false);
  }, []);
  const selectArticleScope = useCallback((active: boolean) => {
    setArticleScope(active);
    setScope(null);
  }, []);
  const findCountLabel = `${find.count} ${find.count === 1 ? "match" : "matches"}`;
  const showFindCount = articleScope && query.trim().length > 0;
  const canGoToMatch = showFindCount && find.count > 0;
  const handlePaletteKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      const { nativeEvent } = event;
      if (nativeEvent.isComposing || nativeEvent.keyCode === 229) {
        return;
      }
      if (articleScope && event.key === "Enter") {
        event.preventDefault();
        openFindBar();
        return;
      }
      if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }

      const values = articleScope
        ? []
        : groups.flatMap(([, articles]) => articles.map(({ slug }) => slug));
      if (canGoToMatch) {
        values.push(FIND_MATCH_VALUE);
      }

      let nextIndex: number;
      switch (event.key.toLowerCase()) {
        case "home":
          nextIndex = 0;
          break;
        case "end":
          nextIndex = -1;
          break;
        case "j":
          nextIndex = values.indexOf(command.getValue() ?? "") + 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      const next = values.at(nextIndex);
      if (next !== undefined) {
        command.setValue(next, {
          event: nativeEvent,
          reason: "list-navigation",
        });
      }
    },
    [articleScope, canGoToMatch, command, groups, openFindBar]
  );

  return (
    <>
      <span hidden ref={loadIndexOnOpen} />
      {findBarOpen && nav ? (
        <ArticleFindBar onClose={closeFindBar} query={query} />
      ) : null}
      <Dialog
        onOpenChange={handleOpenChange}
        onOpenChangeComplete={handleOpenChangeComplete}
        open={open}
      >
        <DialogBackdrop />
        <DialogContent
          className="top-[calc(var(--visual-viewport-top,0px)+var(--search-inset))] right-0 bottom-auto left-0 mx-auto my-0 h-auto max-h-[calc(var(--search-height)-var(--search-inset)-1rem)] translate-x-0 translate-y-0 gap-0 overflow-hidden p-0 [--search-height:var(--visual-viewport-height,100dvh)] [--search-inset:calc(var(--search-height)*0.12)]"
          initialFocus='[data-slot="command-input"]'
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <DialogDescription className="sr-only">
            Search the site
          </DialogDescription>
          <Command
            className="h-auto min-h-0"
            controller={command}
            filter={false}
            onAction={handleAction}
            onQueryChange={handleQueryChange}
            query={query}
            status={indexStatus}
          >
            <CommandInput
              aria-label={
                nav ? "Search or find in this article" : "Search articles"
              }
              onKeyDown={handlePaletteKeyDown}
              placeholder={
                nav ? "Search, or find in this article" : "Search articles…"
              }
            />
            <ScopeBar
              articleActive={articleScope}
              articleCount={find.count}
              facets={facets.length > 0 || !entries ? facets : fallbackFacets}
              hasArticle={nav !== null}
              onArticleSelect={selectArticleScope}
              onSelect={setScope}
              scope={scope}
            />
            {!articleScope && shown.length === 0 ? (
              <CommandStatus className="text-muted-foreground py-10 text-center text-sm">
                {emptyMessage}
              </CommandStatus>
            ) : null}
            {showFindCount ? (
              <div aria-live="polite" className="px-3 py-2 font-mono text-xs">
                {find.count > 0 ? findCountLabel : "No matches in this article"}
              </div>
            ) : null}
            <CommandList className="min-h-0 overscroll-contain">
              {canGoToMatch ? (
                <CommandGroup>
                  <CommandItem value={FIND_MATCH_VALUE}>
                    Go to first match
                  </CommandItem>
                </CommandGroup>
              ) : null}
              {articleScope
                ? null
                : groups.map(([label, groupEntries]) => (
                    // One group needs no heading — it would just restate the active chip,
                    // or label a list with nothing to be distinguished from. Whichever of
                    // the heading and the per-row domain is redundant is the one dropped,
                    // so the domain is stated exactly once per result either way.
                    <CommandGroup key={label}>
                      {groups.length > 1 ? (
                        <CommandGroupLabel>{label}</CommandGroupLabel>
                      ) : null}
                      {groupEntries.map((entry) => (
                        <CommandItem
                          key={entry.slug}
                          label={entry.title}
                          value={entry.slug}
                        >
                          <ResultRow
                            entry={entry}
                            lowerQuery={lowerQuery}
                            showDomain={
                              groups.length === 1 && scope?.field !== "domain"
                            }
                          />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ))}
            </CommandList>
            {!articleScope && matches.length > shown.length && (
              <div className="border-border text-foreground-subtle border-t px-3 py-2 font-mono text-[10px] tracking-[0.12em] uppercase">
                Showing {shown.length} of {matches.length}
                {matches.length === RANK_LIMIT ? "+" : ""} — narrow with a
                filter
              </div>
            )}
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
