import type {
  JournalLanguage,
  Leading,
  Measure,
  Mode,
  TextSize,
} from "../../apps/blog/src/components/tweaks/types";
import { DEFAULT_TWEAKS } from "../../apps/blog/src/components/tweaks/types";

const copy = {
  en: {
    heading: "Revisiting a line of thought",
    text: "A note is a place to leave a question open. When we return to it, we can see what we were paying attention to and which parts of the argument still need work.",
  },
  "zh-Hant": {
    heading: "重讀一條思路",
    text: "筆記可以留住一個尚未回答的問題。再次翻閱時，我們會看見當初留意了什麼，也會發現論證裡還有哪些地方值得推敲。",
  },
};

interface ReadingPreviewProps {
  lang?: JournalLanguage;
  leading?: Leading;
  measure?: Measure;
  mode?: Mode;
  textSize?: TextSize;
}

export function ReadingPreview({
  lang = DEFAULT_TWEAKS.journalLang,
  leading = DEFAULT_TWEAKS.leading,
  measure = DEFAULT_TWEAKS.measure,
  mode = DEFAULT_TWEAKS.mode,
  textSize = DEFAULT_TWEAKS.textSize,
}: ReadingPreviewProps) {
  return (
    <div
      className="journal p-6"
      data-leading={leading}
      data-measure={measure}
      data-reading-preview=""
      data-text-size={textSize}
      data-theme={mode}
      lang={lang}
    >
      <section className="mx-auto max-w-(--measure) leading-(--leading) text-(length:--reading-size)">
        <h2 className="mb-4 font-[family-name:var(--display)] text-3xl">
          {copy[lang].heading}
        </h2>
        <p>{copy[lang].text}</p>
      </section>
    </div>
  );
}
