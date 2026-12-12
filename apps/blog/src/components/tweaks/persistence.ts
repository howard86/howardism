import type { Tweaks } from "./types";
import {
  DEFAULT_TWEAKS,
  JOURNAL_LANGUAGES,
  JOURNAL_STORAGE_KEY,
  LEADINGS,
  MEASURES,
  MODES,
  TEXT_SIZES,
  TWEAKS_STORAGE_KEY,
} from "./types";

const STORAGE_OPTIONS = {
  defaults: DEFAULT_TWEAKS,
  journalKey: JOURNAL_STORAGE_KEY,
  key: TWEAKS_STORAGE_KEY,
  languages: JOURNAL_LANGUAGES,
  leadings: LEADINGS,
  legacySizes: { small: "s", standard: "m", large: "l" },
  measures: MEASURES,
  modes: MODES,
  sizes: TEXT_SIZES,
};

function readPreferences(options: typeof STORAGE_OPTIONS): Tweaks {
  function read(key: string): Record<string, unknown> {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null");
      return stored && typeof stored === "object" ? stored : {};
    } catch {
      return {};
    }
  }

  function choice<Value extends string>(
    value: unknown,
    legacy: unknown,
    choices: readonly Value[],
    fallback: Value
  ): Value {
    return (
      choices.find((item) => item === value) ??
      choices.find((item) => item === legacy) ??
      fallback
    );
  }

  const saved = read(options.key);
  const journal = read(options.journalKey);
  const { defaults } = options;
  // The legacy article record wrote defaults even for settings the reader
  // never changed. Shared records carry fields from the journal.
  const shared =
    "journalLang" in saved ||
    "gloss" in saved ||
    "leading" in saved ||
    "measure" in saved;
  const mode = shared || saved.mode !== defaults.mode ? saved.mode : undefined;
  const textSize =
    shared || saved.textSize !== defaults.textSize ? saved.textSize : undefined;
  const legacySize =
    typeof journal.size === "string"
      ? options.legacySizes[journal.size as keyof typeof options.legacySizes]
      : undefined;
  return {
    focusMode: saved.focusMode === true,
    gloss:
      typeof saved.gloss === "boolean" ? saved.gloss : journal.gloss === true,
    journalLang: choice(
      saved.journalLang === "zh-Hant" ? "zh-TW" : saved.journalLang,
      journal.lang === "zh-Hant" ? "zh-TW" : journal.lang,
      options.languages,
      defaults.journalLang
    ),
    leading: choice(
      saved.leading,
      journal.leading,
      options.leadings,
      defaults.leading
    ),
    measure: choice(
      saved.measure,
      journal.measure,
      options.measures,
      defaults.measure
    ),
    mode: choice(mode, journal.theme, options.modes, defaults.mode),
    tapToScroll: saved.tapToScroll === true,
    textSize: choice(textSize, legacySize, options.sizes, defaults.textSize),
  };
}

export function applyToDom(tweaks: Tweaks) {
  const root = document.documentElement;
  root.classList.toggle("dark", tweaks.mode === "dark");
  root.dataset.theme = tweaks.mode;
  root.dataset.textSize = tweaks.textSize;
  root.dataset.leading = tweaks.leading;
  root.dataset.measure = tweaks.measure;
  if (tweaks.focusMode) {
    root.dataset.focusMode = "true";
  } else {
    delete root.dataset.focusMode;
  }
}

export const INIT_TWEAKS_SCRIPT = `(${applyToDom.toString()})((${readPreferences.toString()})(${JSON.stringify(STORAGE_OPTIONS)}));`;

export function readStorage(): Tweaks {
  const saved = readPreferences(STORAGE_OPTIONS);
  const keys = Object.keys(DEFAULT_TWEAKS) as (keyof Tweaks)[];
  return keys.every((key) => saved[key] === DEFAULT_TWEAKS[key])
    ? DEFAULT_TWEAKS
    : saved;
}
