"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@howardism/ui/components/popover";
import { cn } from "@howardism/ui/lib/utils";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Switch } from "@ui-sdk/react/switch";
import { usePathname } from "next/navigation";
import type { ChangeEvent } from "react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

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
  "hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 data-checked:bg-card data-checked:text-foreground data-checked:shadow-paper data-checked:ring-border flex h-[44px] min-w-[44px] flex-1 items-center justify-center rounded-full px-[8px] text-[0.8rem] font-medium outline-none transition-colors focus-visible:ring-[3px] data-checked:ring-1 lg:pointer-fine:h-[28px] lg:pointer-fine:min-w-[28px] lg:pointer-fine:flex-none lg:pointer-fine:px-[10px]";
const PILL_GROUP =
  "bg-background-2 m-0 flex w-full gap-[4px] rounded-full border-0 p-[4px] lg:pointer-fine:inline-flex lg:pointer-fine:w-auto lg:pointer-fine:gap-[6px]";
const SELECT_CONTROL =
  "bg-card border-input text-foreground focus-visible:ring-ring/50 h-[44px] min-h-[44px] w-full min-w-0 appearance-none rounded-md border px-[12px] py-0 pr-[36px] text-base leading-tight outline-none transition-colors focus-visible:ring-[3px] lg:pointer-fine:h-auto lg:pointer-fine:min-h-0 lg:pointer-fine:w-auto lg:pointer-fine:appearance-auto lg:pointer-fine:px-[8px] lg:pointer-fine:py-[4px] lg:pointer-fine:pr-[8px] lg:pointer-fine:text-sm lg:pointer-fine:leading-normal";
const SECTION_LABEL =
  "text-foreground-subtle mb-[10px] font-mono text-xs tracking-[0.16em] uppercase lg:pointer-fine:text-[0.6875rem]";
const LANGUAGE_GROUP =
  "bg-background-2 flex w-full flex-wrap gap-[4px] rounded-full p-[4px] lg:pointer-fine:inline-flex lg:pointer-fine:w-auto";
const CURRENT_PILL =
  "bg-card text-foreground shadow-paper ring-border inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full px-[12px] py-[6px] text-center text-sm whitespace-nowrap ring-1 lg:pointer-fine:min-h-0 lg:pointer-fine:flex-none lg:pointer-fine:px-3 lg:pointer-fine:py-1.5";
const LINK_PILL =
  "text-muted-foreground hover:text-foreground inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full px-[12px] py-[6px] text-center text-sm whitespace-nowrap transition-colors lg:pointer-fine:min-h-0 lg:pointer-fine:flex-none lg:pointer-fine:px-3 lg:pointer-fine:py-1.5";

export function ReaderSettings({
  onFocusModeEntry,
}: {
  onFocusModeEntry?: () => void;
} = {}) {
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasFocusMode = useRef(state.focusMode);
  const closeSettings = useCallback(() => setOpen(false), []);
  // Leaving focus mode reveals the header chrome again; hand keyboard focus
  // back to the settings trigger. Entry focus is handled by the header via
  // onFocusModeEntry so it never runs for persisted focus mode or deep links.
  useLayoutEffect(() => {
    if (wasFocusMode.current && !state.focusMode) {
      triggerRef.current?.focus({ preventScroll: true });
    }
    wasFocusMode.current = state.focusMode;
  }, [state.focusMode]);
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
      if (pressed) {
        onFocusModeEntry?.();
        setOpen(false);
      }
      setFocusMode(pressed);
    },
    [onFocusModeEntry, setFocusMode]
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
        className="font-display text-muted-foreground hover:bg-accent hover:text-foreground flex size-[44px] shrink-0 items-center justify-center rounded-full text-[15px] transition-colors lg:pointer-fine:size-[36px]"
        data-appearance="editorial"
        ref={triggerRef}
      >
        <span aria-hidden="true" ref={settingsShortcutRef}>
          Aa
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Display and language"
        className="max-h-(--available-height) w-[calc(100vw_-_16px)] max-w-[320px] min-w-0 overflow-y-auto overscroll-contain p-[10px] lg:pointer-fine:w-[240px] lg:pointer-fine:max-w-[240px]"
      >
        <div className="flex flex-col gap-[16px] lg:pointer-fine:gap-[20px]">
          <section aria-label="Theme">
            <div className={SECTION_LABEL}>Theme</div>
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
            <div className={SECTION_LABEL}>Text size</div>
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
              <div className="grid grid-cols-1 gap-[8px] lg:pointer-fine:flex lg:pointer-fine:flex-wrap lg:pointer-fine:gap-x-4 lg:pointer-fine:gap-y-[8px]">
                <label className="flex min-w-0 flex-col gap-[6px] text-sm lg:pointer-fine:gap-[4px]">
                  Line spacing
                  <span className="relative block min-w-0">
                    <select
                      className={cn(SELECT_CONTROL, "capitalize")}
                      onChange={handleLeadingChange}
                      value={state.leading}
                    >
                      {LEADINGS.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                    <HugeiconsIcon
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 right-[12px] size-[16px] -translate-y-1/2 lg:pointer-fine:hidden"
                      icon={ArrowDown01Icon}
                    />
                  </span>
                </label>
                <label className="flex min-w-0 flex-col gap-[6px] text-sm lg:pointer-fine:gap-[4px]">
                  Line width
                  <span className="relative block min-w-0">
                    <select
                      className={SELECT_CONTROL}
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
                    <HugeiconsIcon
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 right-[12px] size-[16px] -translate-y-1/2 lg:pointer-fine:hidden"
                      icon={ArrowDown01Icon}
                    />
                  </span>
                </label>
              </div>
              <section aria-label="Focus mode">
                <div className={SECTION_LABEL}>Focus mode</div>
                <Switch
                  checked={state.focusMode}
                  className={cn(
                    PILL_CONTROL,
                    "w-full justify-between gap-[8px]"
                  )}
                  data-appearance="editorial"
                  onCheckedChange={handleFocusMode}
                >
                  <span className="font-body text-[13px]">
                    Hide the site bar
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-foreground-subtle font-mono text-xs lg:pointer-fine:text-[0.6875rem]"
                  >
                    {state.focusMode ? "ON" : "OFF"}
                  </span>
                </Switch>
              </section>
              <section aria-label="Tap to scroll">
                <div className={SECTION_LABEL}>Tap to scroll</div>
                <Switch
                  checked={state.tapToScroll}
                  className={cn(
                    PILL_CONTROL,
                    "w-full justify-between gap-[8px]"
                  )}
                  data-appearance="editorial"
                  onCheckedChange={setTapToScroll}
                >
                  <span className="font-body text-[13px]">
                    Tap screen edges
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-foreground-subtle font-mono text-xs lg:pointer-fine:text-[0.6875rem]"
                  >
                    {state.tapToScroll ? "ON" : "OFF"}
                  </span>
                </Switch>
                <p className="font-body text-foreground-subtle mt-2 text-xs leading-snug">
                  On touch devices, tap the top or bottom edge to scroll a
                  screen.
                </p>
              </section>
            </>
          ) : null}
          <section
            aria-label="Language · 語言"
            className="border-border border-t pt-[16px]"
          >
            <div className={SECTION_LABEL}>Language · 語言</div>
            <div className={LANGUAGE_GROUP}>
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
