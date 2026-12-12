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
  useState,
} from "react";
import { flushSync } from "react-dom";
import { journalLinks } from "../hubs/copy";

const themes = ["paper", "sepia", "dark"] as const;
const sizes = ["small", "standard", "large"] as const;
const leadings = ["compact", "standard", "relaxed"] as const;
const measures = ["62", "67", "72"] as const;
const languages = ["en", "zh-TW"] as const;
const storageKey = "howardism:journal-preferences";

interface Journal {
  gloss: boolean;
  lang: (typeof languages)[number];
}

interface Preferences extends Journal {
  leading: (typeof leadings)[number];
  measure: (typeof measures)[number];
  size: (typeof sizes)[number];
  theme: (typeof themes)[number];
}

interface LanguageChange {
  lang: Journal["lang"];
  transition?: ViewTransition;
}

const defaults: Preferences = {
  lang: "en",
  gloss: false,
  theme: "paper",
  size: "standard",
  leading: "standard",
  measure: "67",
};

const labels = {
  en: {
    skip: "Skip to content",
    home: "Howardism home",
    nav: "Journal navigation",
    language: "Reading language",
    preferences: "Preferences",
    theme: "Theme",
    themes: ["Paper", "Soft Sepia", "Low-Glare Dark"],
    size: "Type size",
    sizes: ["Small", "Standard", "Large"],
    leading: "Line spacing",
    leadings: ["Compact", "Standard", "Relaxed"],
    measure: "Line width",
    gloss: "Show glosses",
  },
  "zh-TW": {
    skip: "跳至內容",
    home: "Howardism 首頁",
    nav: "期刊導覽",
    language: "閱讀語言",
    preferences: "閱讀偏好",
    theme: "主題",
    themes: ["紙白", "柔和暖褐", "低眩光深色"],
    size: "字級",
    sizes: ["小", "標準", "大"],
    leading: "行距",
    leadings: ["緊密", "標準", "寬鬆"],
    measure: "行寬",
    gloss: "顯示詞語註解",
  },
};

const JournalContext = createContext<Journal>({
  lang: defaults.lang,
  gloss: defaults.gloss,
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

function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    return preferences;
  }
  return preferences;
}

function readPreferences(): Preferences {
  try {
    const saved: Partial<Record<keyof Preferences, unknown>> | null =
      JSON.parse(localStorage.getItem(storageKey) ?? "null");

    const legacy = saved?.lang === "zh-Hant";
    const preferences: Preferences = {
      lang: legacy
        ? "zh-TW"
        : readChoice(saved?.lang, languages, defaults.lang),
      gloss: typeof saved?.gloss === "boolean" ? saved.gloss : defaults.gloss,
      theme: readChoice(saved?.theme, themes, defaults.theme),
      size: readChoice(saved?.size, sizes, defaults.size),
      leading: readChoice(saved?.leading, leadings, defaults.leading),
      measure: readChoice(saved?.measure, measures, defaults.measure),
    };
    return legacy ? savePreferences(preferences) : preferences;
  } catch {
    return defaults;
  }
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
      <span aria-hidden={lang !== "zh-TW"} lang="zh-TW">
        {chinese}
      </span>
    </span>
  );
}

export function JournalShell({
  children,
  search,
}: {
  children: ReactNode;
  search?: ReactNode;
}) {
  const [preferences, setPreferences] = useState(defaults);
  const mainId = useId();
  const main = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const settings = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const position = useRef<ReadingPosition | undefined>(undefined);
  const pendingLanguage = useRef<LanguageChange | undefined>(undefined);
  const currentPreferences = useRef(defaults);
  const { gloss, lang } = preferences;
  const text = labels[lang];

  useLayoutEffect(() => {
    const saved = readPreferences();
    currentPreferences.current = saved;
    setPreferences(saved);
  }, []);

  useLayoutEffect(() => {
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
    const readingTop = Math.max(
      0,
      header.current.getBoundingClientRect().bottom
    );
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

  const updatePreferences = useCallback((update: Partial<Preferences>) => {
    const next = { ...currentPreferences.current, ...update };
    currentPreferences.current = next;
    setPreferences(savePreferences(next));
  }, []);

  const changeLanguage = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      const trigger = event.currentTarget;
      const current = currentPreferences.current.lang;
      const next = readChoice(trigger.value, languages, current);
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
          next === currentPreferences.current.lang
        ) {
          return;
        }
        if (main.current && header.current) {
          position.current = capturePosition(
            main.current,
            Math.max(0, header.current.getBoundingClientRect().bottom),
            next
          );
        }
        const focused = document.activeElement;
        flushSync(() => updatePreferences({ lang: next }));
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
    [updatePreferences]
  );

  const changeTheme = useCallback(
    (theme: Preferences["theme"]) => updatePreferences({ theme }),
    [updatePreferences]
  );
  const changeSize = useCallback(
    (size: Preferences["size"]) => updatePreferences({ size }),
    [updatePreferences]
  );
  const changeLeading = useCallback(
    (leading: Preferences["leading"]) => updatePreferences({ leading }),
    [updatePreferences]
  );
  const changeMeasure = useCallback(
    (measure: Preferences["measure"]) => updatePreferences({ measure }),
    [updatePreferences]
  );
  const changeGloss = useCallback(
    (event: ChangeEvent<HTMLInputElement>) =>
      updatePreferences({ gloss: event.currentTarget.checked }),
    [updatePreferences]
  );

  return (
    <JournalContext.Provider value={{ lang, gloss }}>
      <div
        className="journal"
        data-leading={preferences.leading}
        data-measure={preferences.measure}
        data-reading-size={preferences.size}
        data-theme={preferences.theme}
        lang={lang}
      >
        <a className="journal-skip" href={`#${mainId}`}>
          {text.skip}
        </a>
        <header className="journal-header" ref={header}>
          <div className="journal-bar">
            <Link aria-label={text.home} className="journal-brand" href="/">
              Howardism
            </Link>
            <div className="journal-tools">
              {search}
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
                  aria-pressed={lang === "zh-TW"}
                  lang="zh-TW"
                  onClick={changeLanguage}
                  type="button"
                  value="zh-TW"
                >
                  繁中
                </button>
              </fieldset>
              <details className="journal-settings" ref={settings}>
                <summary ref={summary}>
                  <HeaderLabel
                    chinese={labels["zh-TW"].preferences}
                    english={labels.en.preferences}
                    lang={lang}
                  />
                </summary>
                <div className="journal-settings-panel">
                  <PreferenceSelect
                    label={text.theme}
                    names={text.themes}
                    onChange={changeTheme}
                    options={themes}
                    value={preferences.theme}
                  />
                  <PreferenceSelect
                    label={text.size}
                    names={text.sizes}
                    onChange={changeSize}
                    options={sizes}
                    value={preferences.size}
                  />
                  <PreferenceSelect
                    label={text.leading}
                    names={text.leadings}
                    onChange={changeLeading}
                    options={leadings}
                    value={preferences.leading}
                  />
                  <PreferenceSelect
                    label={text.measure}
                    names={["62 ch", "67 ch", "72 ch"]}
                    onChange={changeMeasure}
                    options={measures}
                    value={preferences.measure}
                  />
                  <label className="journal-preference">
                    <span>{text.gloss}</span>
                    <input
                      checked={gloss}
                      onChange={changeGloss}
                      type="checkbox"
                    />
                  </label>
                </div>
              </details>
            </div>
            <nav aria-label={text.nav} className="journal-nav">
              {journalLinks.map(({ href, label }) => (
                <Link href={href} key={href}>
                  <HeaderLabel
                    chinese={label["zh-TW"]}
                    english={label.en}
                    lang={lang}
                  />
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="journal-main" id={mainId} ref={main} tabIndex={-1}>
          {children}
        </main>
      </div>
    </JournalContext.Provider>
  );
}
