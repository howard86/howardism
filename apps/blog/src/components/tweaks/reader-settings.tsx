"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@howardism/ui/components/popover";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Switch } from "@ui-sdk/react/switch";
import { usePathname } from "next/navigation";
import type { ChangeEvent } from "react";
import { useCallback, useState } from "react";

import { useArticleNav } from "@/components/article-nav-context";
import { InternalLink } from "@/components/internal-link";
import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut";
import { languageSwitch } from "@/utils/locale";

import { useTweaks } from "./tweaks-provider";
import type { Mode, TextSize } from "./types";
import { LEADINGS, MEASURES } from "./types";

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: "s", label: "S" },
  { value: "m", label: "M" },
  { value: "l", label: "L" },
];
const MODES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "sepia", label: "Sepia" },
] as const;

const PILL_CONTROL =
  "hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 data-checked:bg-card data-checked:text-foreground data-checked:shadow-paper inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2.5 text-[0.8rem] font-medium outline-none transition-colors focus-visible:ring-[3px]";
const PILL_GROUP =
  "bg-background-2 m-0 inline-flex gap-1.5 rounded-full border-0 p-1";
const CURRENT_PILL =
  "bg-card text-foreground shadow-paper rounded-full px-3 py-1.5 text-sm";
const LINK_PILL =
  "text-muted-foreground hover:text-foreground rounded-full px-3 py-1.5 text-sm transition-colors";

export function ReaderSettings() {
  const {
    state,
    setFocusMode,
    setLeading,
    setMeasure,
    setMode,
    setTapToScroll,
    setTextSize,
  } = useTweaks();
  const articleNav = useArticleNav();
  const pathname = usePathname();
  const language = languageSwitch(pathname, articleNav?.translationHref);
  const [open, setOpen] = useState(false);
  const closeSettings = useCallback(() => setOpen(false), []);
  const handleModeChange = useCallback(
    (mode: Mode | null) => {
      if (mode !== null) {
        setMode(mode);
      }
    },
    [setMode]
  );
  const handleTextSizeChange = useCallback(
    (size: TextSize | null) => {
      if (size !== null) {
        setTextSize(size);
      }
    },
    [setTextSize]
  );
  const handleLeadingChange = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      const leading = LEADINGS.find(
        (value) => value === event.currentTarget.value
      );
      if (leading) {
        setLeading(leading);
      }
    },
    [setLeading]
  );
  const handleMeasureChange = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      const measure = MEASURES.find(
        (value) => value === event.currentTarget.value
      );
      if (measure) {
        setMeasure(measure);
      }
    },
    [setMeasure]
  );

  // Focus mode collapses the bar this popover is anchored to, so close it too.
  const handleFocusMode = useCallback(
    (pressed: boolean) => {
      setFocusMode(pressed);
      if (pressed) {
        setOpen(false);
      }
    },
    [setFocusMode]
  );

  const toggleSettings = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);
  const settingsShortcutRef = useKeyboardShortcut<HTMLSpanElement>(
    "t",
    toggleSettings
  );

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label="Display and language"
        className="font-display text-muted-foreground hover:bg-accent hover:text-foreground flex size-9 items-center justify-center rounded-full text-[15px] transition-colors"
        data-appearance="editorial"
      >
        <span aria-hidden="true" ref={settingsShortcutRef}>
          Aa
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Display and language"
        className="max-h-(--available-height) w-60 overflow-y-auto"
      >
        <div className="flex flex-col gap-5">
          <section aria-label="Theme">
            <div className="text-foreground-subtle mb-2.5 font-mono text-[0.6875rem] tracking-[0.16em] uppercase">
              Theme
            </div>
            <SegmentedControl
              aria-label="Select theme"
              className={PILL_GROUP}
              data-appearance="editorial"
              onValueChange={handleModeChange}
              value={state.mode}
            >
              {MODES.map(({ value, label }) => (
                <SegmentedControlItem
                  className={PILL_CONTROL}
                  data-appearance="editorial"
                  key={value}
                  value={value}
                >
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </section>
          <section aria-label="Text size">
            <div className="text-foreground-subtle mb-2.5 font-mono text-[0.6875rem] tracking-[0.16em] uppercase">
              Text size
            </div>
            <SegmentedControl
              aria-label="Select text size"
              className={PILL_GROUP}
              data-appearance="editorial"
              onValueChange={handleTextSizeChange}
              value={state.textSize}
            >
              {TEXT_SIZES.map(({ value, label }) => (
                <SegmentedControlItem
                  className={PILL_CONTROL}
                  data-appearance="editorial"
                  key={value}
                  value={value}
                >
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </section>

          {articleNav ? (
            <>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                <label className="flex flex-col gap-1 text-sm">
                  Line spacing
                  <select
                    className="bg-card border-input rounded-md border px-2 py-1 capitalize"
                    onChange={handleLeadingChange}
                    value={state.leading}
                  >
                    {LEADINGS.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Line width
                  <select
                    className="bg-card border-input rounded-md border px-2 py-1"
                    onChange={handleMeasureChange}
                    value={state.measure}
                  >
                    {MEASURES.map((value, index) => (
                      <option key={value} value={value}>
                        {language.isChinese
                          ? `${32 + index * 4} 字`
                          : `${value} ch`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <section aria-label="Focus mode">
                <div className="text-foreground-subtle mb-2.5 font-mono text-[0.6875rem] tracking-[0.16em] uppercase">
                  Focus mode
                </div>
                <Switch
                  checked={state.focusMode}
                  className={`${PILL_CONTROL} w-full justify-between gap-2 px-3`}
                  data-appearance="editorial"
                  onCheckedChange={handleFocusMode}
                >
                  <span className="font-body text-[13px]">
                    Hide the site bar
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-foreground-subtle font-mono text-[0.6875rem]"
                  >
                    {state.focusMode ? "ON" : "OFF"}
                  </span>
                </Switch>
              </section>
              <section aria-label="Tap to scroll">
                <div className="text-foreground-subtle mb-2.5 font-mono text-[0.6875rem] tracking-[0.16em] uppercase">
                  Tap to scroll
                </div>
                <Switch
                  checked={state.tapToScroll}
                  className={`${PILL_CONTROL} w-full justify-between gap-2 px-3`}
                  data-appearance="editorial"
                  onCheckedChange={setTapToScroll}
                >
                  <span className="font-body text-[13px]">
                    Tap screen edges
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-foreground-subtle font-mono text-[0.6875rem]"
                  >
                    {state.tapToScroll ? "ON" : "OFF"}
                  </span>
                </Switch>
                <p className="font-body text-foreground-subtle mt-2 text-[12px] leading-snug">
                  On touch devices, tap the top or bottom edge to scroll a
                  screen.
                </p>
              </section>
            </>
          ) : null}
          <section
            aria-label="Language · 語言"
            className="border-border border-t pt-4"
          >
            <div className="text-foreground-subtle mb-2.5 font-mono text-[0.6875rem] tracking-[0.16em] uppercase">
              Language · 語言
            </div>
            <div className="bg-background-2 inline-flex gap-1.5 rounded-full p-1">
              {language.isChinese ? (
                <InternalLink
                  className={LINK_PILL}
                  href={language.href}
                  hrefLang="en"
                  lang="en"
                  onClick={closeSettings}
                >
                  English
                </InternalLink>
              ) : (
                <span aria-current="true" className={CURRENT_PILL} lang="en">
                  English
                </span>
              )}
              {language.isChinese ? (
                <span aria-current="true" className={CURRENT_PILL} lang="zh-TW">
                  繁體中文
                </span>
              ) : (
                <InternalLink
                  className={LINK_PILL}
                  href={language.href}
                  hrefLang="zh-TW"
                  lang="zh-TW"
                  onClick={closeSettings}
                >
                  {language.targetIsIndex ? "繁體中文文章 →" : "繁體中文"}
                </InternalLink>
              )}
            </div>
          </section>
        </div>
      </PopoverContent>
    </Popover>
  );
}
