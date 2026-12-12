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
import type { JournalSearchEntry } from "@/components/editorial/utilities/search-index";
import { findJournalEntries } from "@/components/editorial/utilities/search-index";
import type { EditorialLocale } from "@/lib/editorial/schemas";

import { ArticleFindBar } from "../find/article-find";
import { useFindHighlights } from "../find/use-find-highlights";
import { ResultRow } from "./result-row";
import type { Scope } from "./scope-bar";
import { buildFacets, ScopeBar } from "./scope-bar";
import { searchCopy } from "./search-copy";
import type { SearchEntry } from "./search-data";
import { loadSearchIndex } from "./search-data";

interface SearchPaletteProps {
  lang?: EditorialLocale;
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
const FIND_INPUT_COPY = {
  placeholder: "Search, or find in this article",
  search: "Search or find in this article",
};

function emptyLabel(
  copy: (typeof searchCopy)[EditorialLocale],
  status: "error" | "idle" | "loading",
  query: string,
  scoped: boolean
): string {
  if (status === "error") {
    return copy.failure;
  }
  if (status === "loading") {
    return copy.loading;
  }
  if (query.trim().length > 0) {
    return scoped ? copy.emptyFilter : copy.empty;
  }
  return copy.prompt;
}

const trailingSlash = /\/$/u;

function followLocalHash(href: string): boolean {
  const { location } = window;
  const [path, id] = href.split("#");
  if (!id || path !== location.pathname.replace(trailingSlash, "")) {
    return false;
  }
  const hash = `#${id}`;
  if (hash === location.hash) {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView();
    } else {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  } else {
    location.hash = hash;
  }
  return true;
}

/** Group heading for a result, falling back for articles without a domain. */
function groupByDomain(entries: SearchEntry[]) {
  const groups = new Map<string, SearchEntry[]>();
  for (const entry of entries) {
    const domain = entry.domain && resolveDomain(entry.domain);
    const label = domain ? DOMAIN_META[domain].label : "Other";
    const group = groups.get(label);
    if (group) {
      group.push(entry);
    } else {
      groups.set(label, [entry]);
    }
  }
  return [...groups.entries()];
}

function shortcutIndex(key: string, values: string[], current: string) {
  switch (key.toLowerCase()) {
    case "home":
      return 0;
    case "end":
      return -1;
    case "j":
      return values.indexOf(current) + 1;
    default:
      return null;
  }
}

function ArticleResults({
  groups,
  lowerQuery,
  scope,
}: {
  groups: [string, SearchEntry[]][];
  lowerQuery: string;
  scope: Scope | null;
}) {
  return groups.map(([label, entries]) => (
    <CommandGroup key={label}>
      {groups.length > 1 ? (
        <CommandGroupLabel>{label}</CommandGroupLabel>
      ) : null}
      {entries.map((entry) => (
        <CommandItem key={entry.slug} label={entry.title} value={entry.slug}>
          <ResultRow
            entry={entry}
            lowerQuery={lowerQuery}
            showDomain={groups.length === 1 && scope?.field !== "domain"}
          />
        </CommandItem>
      ))}
    </CommandGroup>
  ));
}

function JournalResults({
  entries,
  locale,
}: {
  entries: JournalSearchEntry[];
  locale: EditorialLocale;
}) {
  if (entries.length === 0) {
    return null;
  }
  const copy = searchCopy[locale];
  return (
    <CommandGroup>
      <CommandGroupLabel>{copy.journal}</CommandGroupLabel>
      {entries.map(({ href, kind, title }) => (
        <CommandItem key={href} label={title[locale]} value={href}>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="font-display text-foreground text-[15px] font-medium">
              {title[locale]}
            </span>
            <span className="text-muted-foreground font-mono text-[10px]">
              {copy.kinds[kind]}
            </span>
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  );
}

function PaletteResults({
  articleScope,
  canGoToMatch,
  groups,
  journalFirst,
  journalMatches,
  locale,
  lowerQuery,
  scope,
}: {
  articleScope: boolean;
  canGoToMatch: boolean;
  groups: [string, SearchEntry[]][];
  journalFirst: boolean;
  journalMatches: JournalSearchEntry[];
  locale: EditorialLocale;
  lowerQuery: string;
  scope: Scope | null;
}) {
  if (articleScope) {
    return canGoToMatch ? (
      <CommandGroup>
        <CommandItem value={FIND_MATCH_VALUE}>Go to first match</CommandItem>
      </CommandGroup>
    ) : null;
  }
  const journal = (
    <JournalResults entries={journalMatches} key="journal" locale={locale} />
  );
  const articles = (
    <ArticleResults
      groups={groups}
      key="articles"
      lowerQuery={lowerQuery}
      scope={scope}
    />
  );
  return journalFirst ? [journal, articles] : [articles, journal];
}

function useArticleSearchIndex(open: boolean) {
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [indexStatus, setIndexStatus] = useState<"error" | "idle" | "loading">(
    "loading"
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
  return { entries, indexStatus, loadIndexOnOpen };
}

export function SearchPalette({
  lang,
  open,
  onOpenChange,
}: SearchPaletteProps) {
  const locale = lang ?? "en";
  const copy = searchCopy[locale];
  const router = useRouter();
  const nav = useArticleNav();
  const inputCopy = nav ? FIND_INPUT_COPY : copy;
  const [command] = useState(createCommandController);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope | null>(null);
  const { entries, indexStatus, loadIndexOnOpen } = useArticleSearchIndex(open);
  const [articleScope, setArticleScope] = useState(false);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const findBarRequested = useRef(false);
  const find = useFindHighlights(
    query,
    open && articleScope && !findBarOpen,
    nav?.slug ?? null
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
  const shown = useMemo(() => matches.slice(0, SHOWN_LIMIT), [matches]);
  const groups = useMemo(() => groupByDomain(shown), [shown]);

  const journalMatches = useMemo(
    () =>
      scope || articleScope ? [] : findJournalEntries(deferredQuery, locale),
    [articleScope, deferredQuery, locale, scope]
  );
  const journalFirst = lang !== undefined;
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

  const emptyMessage = emptyLabel(
    copy,
    indexStatus,
    deferredQuery,
    scope !== null
  );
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
    (value: string) => {
      if (articleScope) {
        openFindBar();
        return;
      }
      handleOpenChange(false);
      const journalEntry = journalMatches.find(({ href }) => href === value);
      if (journalEntry) {
        if (!followLocalHash(journalEntry.href)) {
          router.push(journalEntry.href);
        }
        return;
      }
      router.push(`/articles/${value}`);
    },
    [articleScope, handleOpenChange, journalMatches, openFindBar, router]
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
  const selectScope = useCallback((next: Scope | null) => {
    setScope(next);
    setArticleScope(false);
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

      const articleValues = articleScope
        ? []
        : groups.flatMap(([, articles]) => articles.map(({ slug }) => slug));
      const journalValues = journalMatches.map(({ href }) => href);
      const values = journalFirst
        ? [...journalValues, ...articleValues]
        : [...articleValues, ...journalValues];
      if (canGoToMatch) {
        values.push(FIND_MATCH_VALUE);
      }

      const nextIndex = shortcutIndex(
        event.key,
        values,
        command.getValue() ?? ""
      );
      if (nextIndex === null) {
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
    [
      articleScope,
      canGoToMatch,
      command,
      groups,
      journalFirst,
      journalMatches,
      openFindBar,
    ]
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
          lang={locale}
        >
          <DialogTitle className="sr-only">{copy.search}</DialogTitle>
          <DialogDescription className="sr-only">
            {copy.description}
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
              aria-label={inputCopy.search}
              onKeyDown={handlePaletteKeyDown}
              placeholder={inputCopy.placeholder}
            />
            <ScopeBar
              articleActive={articleScope}
              articleCount={find.count}
              facets={facets.length > 0 || !entries ? facets : fallbackFacets}
              hasArticle={nav !== null}
              onArticleSelect={selectArticleScope}
              onSelect={selectScope}
              scope={scope}
            />
            {!articleScope &&
            ((shown.length === 0 && journalMatches.length === 0) ||
              indexStatus === "error") ? (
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
              <PaletteResults
                articleScope={articleScope}
                canGoToMatch={canGoToMatch}
                groups={groups}
                journalFirst={journalFirst}
                journalMatches={journalMatches}
                locale={locale}
                lowerQuery={lowerQuery}
                scope={scope}
              />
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
