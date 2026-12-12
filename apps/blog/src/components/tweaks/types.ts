export const MODES = ["light", "dark", "sepia"] as const;
export const TEXT_SIZES = ["s", "m", "l"] as const;
export const LEADINGS = ["compact", "standard", "relaxed"] as const;
export const MEASURES = ["62", "67", "72"] as const;
export const JOURNAL_LANGUAGES = ["en", "zh-Hant"] as const;

export type Mode = (typeof MODES)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
export type Leading = (typeof LEADINGS)[number];
export type Measure = (typeof MEASURES)[number];
export type JournalLanguage = (typeof JOURNAL_LANGUAGES)[number];

export interface Tweaks {
  /** Collapses the site chrome to a running head while reading. */
  focusMode: boolean;
  gloss: boolean;
  journalLang: JournalLanguage;
  leading: Leading;
  measure: Measure;
  mode: Mode;
  /** E-reader tap-to-scroll edge zones (touch devices only). */
  tapToScroll: boolean;
  /** Article prose font scale. */
  textSize: TextSize;
}

export const TWEAKS_STORAGE_KEY = "howardism:tweaks";
export const JOURNAL_STORAGE_KEY = "howardism:journal-preferences";

export const DEFAULT_TWEAKS: Tweaks = {
  focusMode: false,
  gloss: false,
  journalLang: "en",
  leading: "standard",
  measure: "67",
  mode: "light",
  tapToScroll: false,
  textSize: "m",
};
