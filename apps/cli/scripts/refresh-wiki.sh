#!/usr/bin/env bash
set -eu

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "wiki:refresh requires write access and does not support DRY_RUN=1." >&2
  exit 1
fi

: "${WIKI_PATH:?set WIKI_PATH to your Obsidian wiki root}"
: "${CONTENT_ROOT:?set CONTENT_ROOT to the external authoring directory}"

SKIP_IMAGES=1 bun run import:wiki
bun src/translate/backfill-section-ids.ts \
  "${TRANSLATE_SOURCE_PATH:-$CONTENT_ROOT/content/articles}" \
  "${TRANSLATE_OUTPUT_PATH:-$CONTENT_ROOT/content/articles-zh-TW}" --apply
bun run build:articles-meta
bun run wiki:images
bun run content:check
bun run translate:check
