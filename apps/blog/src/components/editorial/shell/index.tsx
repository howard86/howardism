"use client";

import "./tokens.css";
import "./shell.css";

import Link from "next/link";
import type { ChangeEvent, MouseEvent, ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { flushSync } from "react-dom";

import { Avatar } from "@/app/(blog)/(layout)/avatar";
import { SearchProvider } from "@/components/search/search-provider";
import { SearchTrigger } from "@/components/search/search-trigger";
import {
  TweaksProvider,
  useOptionalTweaks,
  useTweaks,
} from "@/components/tweaks/tweaks-provider";
import type { JournalLanguage } from "@/components/tweaks/types";
import {
  DEFAULT_TWEAKS,
  JOURNAL_LANGUAGES,
  LEADINGS,
  MEASURES,
  MODES,
  TEXT_SIZES,
} from "@/components/tweaks/types";

interface Journal {
  gloss: boolean;
  lang: JournalLanguage;
}

interface LanguageChange {
  lang: Journal["lang"];
  transition?: ViewTransition;
}

const labels = {
  en: {
    skip: "Skip to content",
    home: "Howardism home",
    nav: "Journal navigation",
    links: [
      "Essays & Notes",
      "Concept Maps",
      "Open Questions",
      "Reading List",
      "Articles",
    ],
    language: "Reading language",
    preferences: "Preferences",
    theme: "Theme",
    themes: ["Paper", "Low-Glare Dark", "Soft Sepia"],
    size: "Type size",
    sizes: ["Small", "Standard", "Large"],
    leading: "Line spacing",
    leadings: ["Compact", "Standard", "Relaxed"],
    measure: "Line width",
    measures: ["62 ch", "67 ch", "72 ch"],
    gloss: "Show glosses",
    focus: "Focus mode",
    exitFocus: "Exit focus mode",
  },
  "zh-Hant": {
    skip: "跳至內容",
    home: "Howardism 首頁",
    nav: "期刊導覽",
    links: ["文章與筆記", "概念地圖", "開放問題", "閱讀清單", "文章"],
    language: "閱讀語言",
    preferences: "閱讀偏好",
    theme: "主題",
    themes: ["紙白", "低眩光深色", "柔和暖褐"],
    size: "字級",
    sizes: ["小", "標準", "大"],
    leading: "行距",
    leadings: ["緊密", "標準", "寬鬆"],
    measure: "行寬",
    measures: ["32 字", "36 字", "40 字"],
    gloss: "顯示詞語註解",
    focus: "專注模式",
    exitFocus: "結束專注模式",
  },
};

const routes = [
  "/essays",
  "/concepts",
  "/open-questions",
  "/reading-list",
  "/articles",
];
const JournalContext = createContext<Journal>({
  lang: DEFAULT_TWEAKS.journalLang,
  gloss: DEFAULT_TWEAKS.gloss,
});

export function useJournal(): Journal {
  return useContext(JournalContext);
}

function readChoice<Value extends string>(
  value: unknown,
  choices: readonly Value[],
  fallback: Value
): Value {
  return choices.find((choice) => choice === value) ?? fallback;
}

interface ReadingPosition {
  id: string;
  lang: Journal["lang"];
  offset: number;
}

function readingParagraphs(main: HTMLElement) {
  return Array.from(
    main.querySelectorAll<HTMLElement>("p[id], [data-journal-paragraph]"),
    (element) => ({
      element,
      id: element.dataset.journalParagraph || element.id,
    })
  ).filter(({ element, id }) => id && element.getClientRects().length > 0);
}

function readingEdge(main: HTMLElement, header: HTMLElement) {
  return (
    Math.max(0, header.getBoundingClientRect().bottom) +
    (main.querySelector<HTMLElement>(".er-mobile")?.offsetHeight ?? 0)
  );
}

function capturePosition(
  main: HTMLElement,
  readingTop: number,
  lang: Journal["lang"]
): ReadingPosition | undefined {
  for (const { element, id } of readingParagraphs(main)) {
    const { bottom, top } = element.getBoundingClientRect();
    if (top < window.innerHeight && bottom > readingTop) {
      return { id, offset: top - readingTop, lang };
    }
  }
}

function PreferenceSelect<Value extends string>({
  label,
  names,
  onChange,
  options,
  value,
}: {
  label: string;
  names: readonly string[];
  onChange: (value: Value) => void;
  options: readonly Value[];
  value: Value;
}) {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      onChange(readChoice(event.currentTarget.value, options, value));
    },
    [onChange, options, value]
  );

  return (
    <label className="journal-preference">
      <span>{label}</span>
      <select onChange={handleChange} value={value}>
        {options.map((option, index) => (
          <option key={option} value={option}>
            {names[index]}
          </option>
        ))}
      </select>
    </label>
  );
}

function HeaderLabel({
  english,
  chinese,
  lang,
}: {
  english: string;
  chinese: string;
  lang: Journal["lang"];
}) {
  return (
    <span className="journal-header-label">
      <span aria-hidden={lang !== "en"} lang="en">
        {english}
      </span>
      <span aria-hidden={lang !== "zh-Hant"} lang="zh-Hant">
        {chinese}
      </span>
    </span>
  );
}

interface JournalShellProps {
  children: ReactNode;
  search?: ReactNode;
}

export function JournalShell(props: JournalShellProps) {
  if (useOptionalTweaks()) {
    return <JournalFrame {...props} />;
  }
  return (
    <TweaksProvider>
      <JournalFrame {...props} />
    </TweaksProvider>
  );
}

function JournalFrame({ children, search }: JournalShellProps) {
  const {
    state,
    setFocusMode,
    setGloss,
    setJournalLang,
    setLeading,
    setMeasure,
    setMode,
    setTextSize,
  } = useTweaks();
  const {
    focusMode,
    gloss,
    journalLang: lang,
    leading,
    measure,
    mode,
    textSize,
  } = state;
  const mainId = useId();
  const main = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const settings = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const focusExit = useRef<HTMLButtonElement>(null);
  const focusExitRequested = useRef(false);
  const position = useRef<ReadingPosition | undefined>(undefined);
  const pendingLanguage = useRef<LanguageChange | undefined>(undefined);
  const currentLang = useRef(lang);
  const text = labels[lang];

  useLayoutEffect(() => {
    if (focusMode && focusExitRequested.current) {
      focusExitRequested.current = false;
      focusExit.current?.focus({ preventScroll: true });
    }
  }, [focusMode]);

  useLayoutEffect(() => {
    currentLang.current = lang;
    const saved = position.current;
    position.current = undefined;
    if (!(saved?.lang === lang && main.current && header.current)) {
      return;
    }

    const paragraph = readingParagraphs(main.current).find(
      ({ id }) => id === saved.id
    );
    if (!paragraph) {
      return;
    }

    const { height, top } = paragraph.element.getBoundingClientRect();
    const readingTop = readingEdge(main.current, header.current);
    const offset = Math.max(saved.offset, 1 - height);
    window.scrollBy({ top: top - readingTop - offset, behavior: "instant" });
  }, [lang]);

  useLayoutEffect(() => {
    function closeOutside(event: Event) {
      const disclosure = settings.current;
      if (
        disclosure?.open &&
        event.target instanceof Node &&
        !disclosure.contains(event.target)
      ) {
        disclosure.open = false;
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      const disclosure = settings.current;
      if (event.key === "Escape" && disclosure?.open) {
        disclosure.open = false;
        summary.current?.focus();
      }
    }

    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    const disclosure = settings.current;
    disclosure?.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
      disclosure?.removeEventListener("keydown", closeOnEscape);
      const pending = pendingLanguage.current;
      if (pending) {
        pendingLanguage.current = undefined;
        pending.transition?.skipTransition();
        delete document.documentElement.dataset.journalLanguageTransition;
      }
    };
  }, []);

  const changeLanguage = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      const trigger = event.currentTarget;
      const { current } = currentLang;
      const next = readChoice(trigger.value, JOURNAL_LANGUAGES, current);
      const pending = pendingLanguage.current;
      if (next === (pending?.lang ?? current)) {
        return;
      }

      const root = document.documentElement;
      const change: LanguageChange = { lang: next };
      pendingLanguage.current = change;
      pending?.transition?.skipTransition();

      function finish() {
        if (pendingLanguage.current === change) {
          pendingLanguage.current = undefined;
          delete root.dataset.journalLanguageTransition;
        }
      }

      function commit() {
        if (
          pendingLanguage.current !== change ||
          next === currentLang.current
        ) {
          return;
        }
        if (main.current && header.current) {
          position.current = capturePosition(
            main.current,
            readingEdge(main.current, header.current),
            next
          );
        }
        const focused = document.activeElement;
        flushSync(() => setJournalLang(next));
        if (
          focused &&
          !focused.isConnected &&
          document.activeElement === document.body
        ) {
          trigger.focus({ preventScroll: true });
        }
      }

      if (typeof document.startViewTransition === "function") {
        try {
          root.dataset.journalLanguageTransition = "";
          const transition = document.startViewTransition(commit);
          change.transition = transition;
          void transition.ready.catch(() => undefined);
          void transition.finished.then(finish, finish);
          return;
        } catch {
          delete root.dataset.journalLanguageTransition;
        }
      }
      commit();
      finish();
    },
    [setJournalLang]
  );

  const changeGloss = useCallback(
    (event: ChangeEvent<HTMLInputElement>) =>
      setGloss(event.currentTarget.checked),
    [setGloss]
  );
  const changeFocus = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const focused = event.currentTarget.checked;
      focusExitRequested.current = focused;
      if (focused && settings.current) {
        settings.current.open = false;
      }
      setFocusMode(focused);
    },
    [setFocusMode]
  );
  const exitFocus = useCallback(() => {
    setFocusMode(false);
    summary.current?.focus({ preventScroll: true });
  }, [setFocusMode]);

  const shell = (
    <JournalContext.Provider value={{ lang, gloss }}>
      <div
        className="journal"
        data-leading={leading}
        data-measure={measure}
        data-text-size={textSize}
        data-theme={mode}
        lang={lang}
      >
        <a className="journal-skip" href={`#${mainId}`}>
          {text.skip}
        </a>
        <header className="journal-header" ref={header}>
          <div className="journal-bar">
            <div className="journal-brand">
              <Avatar label={text.home} />
              <span>Howardism</span>
            </div>
            <div className="journal-tools">
              {search === undefined ? (
                <div className="journal-search-trigger">
                  <SearchTrigger />
                </div>
              ) : (
                search
              )}
              <fieldset
                aria-label={text.language}
                className="journal-languages"
              >
                <button
                  aria-label="English"
                  aria-pressed={lang === "en"}
                  lang="en"
                  onClick={changeLanguage}
                  type="button"
                  value="en"
                >
                  EN
                </button>
                <button
                  aria-label="繁體中文"
                  aria-pressed={lang === "zh-Hant"}
                  lang="zh-Hant"
                  onClick={changeLanguage}
                  type="button"
                  value="zh-Hant"
                >
                  繁中
                </button>
              </fieldset>
              <details className="journal-settings" ref={settings}>
                <summary ref={summary}>
                  <HeaderLabel
                    chinese={labels["zh-Hant"].preferences}
                    english={labels.en.preferences}
                    lang={lang}
                  />
                </summary>
                <div className="journal-settings-panel">
                  <PreferenceSelect
                    label={text.theme}
                    names={text.themes}
                    onChange={setMode}
                    options={MODES}
                    value={mode}
                  />
                  <PreferenceSelect
                    label={text.size}
                    names={text.sizes}
                    onChange={setTextSize}
                    options={TEXT_SIZES}
                    value={textSize}
                  />
                  <PreferenceSelect
                    label={text.leading}
                    names={text.leadings}
                    onChange={setLeading}
                    options={LEADINGS}
                    value={leading}
                  />
                  <PreferenceSelect
                    label={text.measure}
                    names={text.measures}
                    onChange={setMeasure}
                    options={MEASURES}
                    value={measure}
                  />
                  <label className="journal-preference">
                    <span>{text.gloss}</span>
                    <input
                      checked={gloss}
                      onChange={changeGloss}
                      type="checkbox"
                    />
                  </label>
                  <label className="journal-preference">
                    <span>{text.focus}</span>
                    <input
                      checked={focusMode}
                      onChange={changeFocus}
                      type="checkbox"
                    />
                  </label>
                </div>
              </details>
            </div>
            <nav aria-label={text.nav} className="journal-nav">
              {routes.map((route, index) => (
                <Link
                  href={
                    route === "/articles" && lang === "zh-Hant"
                      ? "/zh-TW/articles"
                      : route
                  }
                  key={route}
                >
                  <HeaderLabel
                    chinese={labels["zh-Hant"].links[index]}
                    english={labels.en.links[index]}
                    lang={lang}
                  />
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {focusMode ? (
          <button
            className="journal-exit-focus"
            data-reader-utility=""
            onClick={exitFocus}
            ref={focusExit}
            type="button"
          >
            {text.exitFocus}
          </button>
        ) : null}
        <main className="journal-main" id={mainId} ref={main} tabIndex={-1}>
          {children}
        </main>
      </div>
    </JournalContext.Provider>
  );

  return search === undefined ? (
    <SearchProvider lang={lang}>{shell}</SearchProvider>
  ) : (
    shell
  );
}
