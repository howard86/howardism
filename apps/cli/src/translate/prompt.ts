import { GLOSSARY_CATEGORIES } from "../glossary/store.ts";

const SECTION_ID_RULE =
  "- Keep every H2 section in the original order. Copy each trailing `{/* journal-section-id:… */}` marker byte-for-byte at the end of its translated H2. Translate the heading text and keep the marker attached to that heading.";

export interface BuildTranslatePromptArgs {
  /**
   * Shell-quoted glossary CLI prefix, e.g.
   * `bun /abs/path/apps/cli/src/glossary/cli.ts`. The engine appends
   * `list`, `add-many '<json>'`, or (fallback) `add "<term>" <category>` to it.
   */
  glossaryCmd: string;
  outputAbsPath: string;
  sourceAbsPath: string;
  /** ISO/BCP-47 target language tag, e.g. "zh-TW". */
  targetLang: string;
}

/**
 * Build the engine-facing translation brief. Tightly scoped: the engine reads
 * one source MDX, writes one output MDX, never touches anything else, and
 * uses the glossary CLI to keep proper nouns / technical terms verbatim
 * across the corpus.
 *
 * The prompt is deliberately explicit about byte-identical preservation
 * (heroImage line, frontmatter keys `date`/`tag`/`topic`/`readingTime`, link
 * URLs, `sources[].title`) so the post-write validator can trust those
 * invariants. New glossary terms are batched into a single `add-many` call
 * at the end of the run rather than per-term `add` calls so concurrent
 * engines don't dogpile the SQLite writer.
 */
export function buildTranslatePrompt(args: BuildTranslatePromptArgs): string {
  const { sourceAbsPath, outputAbsPath, targetLang, glossaryCmd } = args;
  return [
    `You are translating a single blog article from English into ${targetLang} (Traditional Chinese, traditional script).`,
    "",
    "STRICT WORKFLOW",
    `1. Read the source MDX from: ${sourceAbsPath}`,
    "2. Run the glossary list command first to fetch the do-not-translate (DNT) terms:",
    `   ${glossaryCmd} list`,
    "   Treat every listed `term` as VERBATIM in the output — do not translate, transliterate, or annotate them.",
    "3. While translating, COLLECT every NEW person, organization, product, or technical term you encounter that is NOT in the glossary. Keep each one verbatim in your draft. Do NOT call the glossary CLI yet — buffer them in memory.",
    "4. AFTER the full translation is drafted and BEFORE writing the output file, register every collected new term in a SINGLE batch call:",
    `   ${glossaryCmd} add-many '[{"term":"<term>","category":"<category>"}, ...]'`,
    "   `<category>` is one of: person | org | product | tech | entity. The JSON arg must be a single-quoted array literal so the shell hands it through unchanged. If you have zero new terms, skip this step. As a fallback for a single stray term you noticed last, you may also use:",
    `   ${glossaryCmd} add "<term>" <category>`,
    "   but `add-many` is the primary path — prefer one batched call over many.",
    `5. Write the translated MDX to: ${outputAbsPath}`,
    "   Create the parent directory if it does not exist. Do NOT modify, create, or delete any other file. Only write that single output path.",
    "",
    "OUTPUT FORMAT — the written file MUST",
    "- Start with `---` on the very first line (no commentary, no prose, no code fences before frontmatter).",
    "- Contain a YAML frontmatter block, then a closing `---`, then the body.",
    `- Include the line \`export { default as heroImage } from "../assets/<slug>.webp";\` BYTE-IDENTICAL to the source's heroImage line.`,
    "",
    "BYTE-IDENTICAL — DO NOT CHANGE",
    SECTION_ID_RULE,
    '- The `export { default as heroImage } from "../assets/<slug>.webp";` line.',
    "- Frontmatter values for the keys: `date`, `tag`, `topic`, `readingTime` (copy them verbatim from the source).",
    "- All link URLs, including internal `/articles/<slug>` links and any external `https://...` URLs. The set of links must match the source EXACTLY: do not drop a link, and do not invent or add any link that is not already in the source (inventing internal `/articles/<slug>` cross-references is a common and rejected failure).",
    "- Every `sources[].title` value (the audit-trail titles in the `sources:` frontmatter list and the `## Sources` body block — keep titles in their original language).",
    "- Fenced code blocks (```...```) and inline code spans (`...`) — keep the contents byte-identical. The output has exactly the source's inline code spans — same count, same contents; a word the source writes as plain text stays plain text, with no backticks added.",
    "- All LaTeX math expressions: everything inside `$...$` (inline math) and `$$...$$` (display math) must be copied byte-identical from the source. Do not translate, reformat, or change any characters inside math spans — including backslash-escaped braces (`\\{`, `\\}`) which are required by the MDX parser.",
    "- HTML entities such as `&lt;`, `&gt;`, `&amp;` in the source must be preserved byte-identical. When writing prose that uses `<` before a digit or `$` sign (e.g. `<50 words`, `<$100`), write `&lt;` — raw `<` before a digit or `$` breaks the MDX parser.",
    "- Every glossary term (from the `list` command) wherever it appears.",
    "",
    "TRANSLATE",
    "- Frontmatter `title`, `description`, and `imageAlt`.",
    "- Body prose: headings, paragraphs, lists, blockquotes, table cell text. Translate naturally into idiomatic Traditional Chinese; keep MDX structure (headings, list bullets, blockquote markers, table pipes) intact.",
    "",
    "GUARDRAILS",
    "- Output ONLY the translated MDX file at the destination path. Do not print the file contents to stdout. Do not write logs or extra files.",
    "- The first byte of the output file must be the `-` of the opening `---`. No leading whitespace, no Markdown fences, no commentary.",
    `- If you are unsure whether a term is in the glossary, run \`${glossaryCmd} check "<term>" ...\` (prints which of the given terms are registered) rather than re-listing the whole glossary; rely on the glossary, not on memory.`,
  ].join("\n");
}

/**
 * JSON Schema for the structured single-turn final message — handed to
 * `codex exec --output-schema`. `mdx` is the whole translated file; `newTerms`
 * replaces the agent's `glossary add-many` shell call, so the orchestrator can
 * upsert them itself. Both keys are required and no extras are allowed, which
 * is what the OpenAI structured-output decoder needs to constrain generation.
 */
export const TRANSLATION_OUTPUT_SCHEMA = {
  additionalProperties: false,
  properties: {
    mdx: {
      description:
        "The complete translated MDX file content, starting with the `---` of the frontmatter.",
      type: "string",
    },
    newTerms: {
      description:
        "Proper nouns and technical terms kept verbatim that were NOT already in the do-not-translate glossary.",
      items: {
        additionalProperties: false,
        properties: {
          category: { enum: [...GLOSSARY_CATEGORIES], type: "string" },
          term: { type: "string" },
        },
        required: ["term", "category"],
        type: "object",
      },
      type: "array",
    },
  },
  required: ["mdx", "newTerms"],
  type: "object",
} as const;

/**
 * Chunked-mode twin of {@link TRANSLATION_OUTPUT_SCHEMA}: identical shape, but
 * `mdx` describes one part rather than a whole file, so the schema does not
 * contradict the part prompt's "no frontmatter after part 1" rule.
 */
export const CHUNK_TRANSLATION_OUTPUT_SCHEMA = {
  ...TRANSLATION_OUTPUT_SCHEMA,
  properties: {
    ...TRANSLATION_OUTPUT_SCHEMA.properties,
    mdx: {
      description:
        "The complete translation of THIS part only: part 1 starts with the `---` of the frontmatter; every later part is a body fragment with no frontmatter.",
      type: "string",
    },
  },
} as const;

/** Which slice of a chunked article a structured prompt covers (1-based). */
export interface PromptPart {
  index: number;
  total: number;
}

export interface BuildStructuredTranslatePromptArgs {
  /** Do-not-translate terms, inlined from the glossary DB (`listTerms`). */
  glossaryTerms: string[];
  /**
   * Set when the article is translated in parts (see `chunk.ts`): `sourceText`
   * is then part `index` of `total`, and the brief says so.
   */
  part?: PromptPart;
  /** Full source MDX text, inlined so the engine needs no tool calls. */
  sourceText: string;
  /** ISO/BCP-47 target language tag, e.g. "zh-TW". */
  targetLang: string;
}

/**
 * Single-turn twin of {@link buildTranslatePrompt} for codex structured mode:
 * the source MDX and the glossary are INLINED, and the engine answers with one
 * JSON object matching {@link TRANSLATION_OUTPUT_SCHEMA} instead of reading the
 * source, shelling out to the glossary CLI, and writing the output file. Each
 * of those agent round-trips costs ~11k input tokens of harness overhead, so
 * collapsing three of them into one turn is the entire point.
 *
 * Every byte-identical rule is carried over verbatim in substance from
 * {@link buildTranslatePrompt} — `validate.ts` machine-enforces exactly these,
 * so the two must agree — plus an explicit list-item completeness rule, since
 * dropped bullets are the most common real defect in the existing corpus.
 */
export function buildStructuredTranslatePrompt(
  args: BuildStructuredTranslatePromptArgs
): string {
  const { glossaryTerms, part, sourceText, targetLang } = args;
  const unit = part ? "part" : "article";
  return [
    part
      ? `You are translating PART ${part.index} OF ${part.total} of a single blog article from English into ${targetLang} (Traditional Chinese, traditional script).`
      : `You are translating a single blog article from English into ${targetLang} (Traditional Chinese, traditional script).`,
    "",
    "Answer in ONE turn. Do NOT read files, do NOT run shell commands, do NOT write files — the source article and the glossary are inlined below.",
    "",
    ...(part ? partBrief(part) : []),
    `DO-NOT-TRANSLATE (DNT) GLOSSARY — ${glossaryTerms.length} terms found in this ${unit}, one per line. Keep every one VERBATIM in the output: do not translate, transliterate, or annotate them.`,
    glossaryTerms.length > 0 ? glossaryTerms.join("\n") : "(empty)",
    "",
    "BYTE-IDENTICAL — DO NOT CHANGE",
    SECTION_ID_RULE,
    '- The `export { default as heroImage } from "../assets/<slug>.webp";` line.',
    "- Frontmatter values for the keys: `date`, `tag`, `topic`, `readingTime` (copy them verbatim from the source).",
    "- All link URLs, including internal `/articles/<slug>` links and any external `https://...` URLs. The set of links must match the source EXACTLY: do not drop a link, and do not invent or add any link that is not already in the source (inventing internal `/articles/<slug>` cross-references is a common and rejected failure).",
    "- Every `sources[].title` value (the audit-trail titles in the `sources:` frontmatter list and the `## Sources` body block — keep titles in their original language).",
    "- Fenced code blocks (```...```) and inline code spans (`...`) — keep the contents byte-identical. The output has exactly the source's inline code spans — same count, same contents; a word the source writes as plain text stays plain text, with no backticks added.",
    "- All LaTeX math expressions: everything inside `$...$` (inline math) and `$$...$$` (display math) must be copied byte-identical from the source. Do not translate, reformat, or change any characters inside math spans — including backslash-escaped braces (`\\{`, `\\}`) which are required by the MDX parser.",
    "- HTML entities such as `&lt;`, `&gt;`, `&amp;` in the source must be preserved byte-identical. When writing prose that uses `<` before a digit or `$` sign (e.g. `<50 words`, `<$100`), write `&lt;` — raw `<` before a digit or `$` breaks the MDX parser.",
    "- Every glossary term listed above, wherever it appears.",
    "",
    "TRANSLATE",
    "- Frontmatter `title`, `description`, and `imageAlt`.",
    "- Body prose: headings, paragraphs, lists, blockquotes, table cell text. Translate naturally into idiomatic Traditional Chinese; keep MDX structure (headings, list bullets, blockquote markers, table pipes) intact.",
    "",
    "COMPLETENESS",
    "- EVERY markdown list item (`-`, `*`, or `+` bullet) in the source MUST appear in the translation — same count, same order, same nesting. Long Connections / Open Questions / Sources lists are where bullets get silently dropped; translate every single one.",
    `- Translate the WHOLE ${unit}. Never summarise, merge, or omit a section.`,
    "",
    "OUTPUT — return ONLY a JSON object matching the schema, nothing else:",
    part
      ? '{"mdx":"<the complete translated MDX of this part>","newTerms":[{"term":"...","category":"person|org|product|tech|entity"}]}'
      : '{"mdx":"<the complete translated MDX file content>","newTerms":[{"term":"...","category":"person|org|product|tech|entity"}]}',
    part && part.index > 1
      ? "- `mdx` is this ENTIRE part and nothing else: a body fragment. It must NOT start with `---` and must NOT contain frontmatter or a heroImage line; begin with the translation of the part's first line and end with the translation of its last."
      : "- `mdx` is the ENTIRE file: it must start with `---` on the very first line (no commentary, no prose, no code fences before the frontmatter), then the YAML frontmatter, then a closing `---`, then the body.",
    `- \`newTerms\` lists every NEW person, organization, product, or technical term you kept verbatim that is not already in the glossary above. \`category\` is one of: ${GLOSSARY_CATEGORIES.join(" | ")}. Use an empty array when there are none.`,
    "",
    part ? `SOURCE MDX — PART ${part.index} OF ${part.total}` : "SOURCE MDX",
    sourceText,
  ].join("\n");
}

/**
 * The extra brief for one part of a chunked article. Parts are translated
 * independently and concatenated, so the model must neither frame its part
 * (intros, recaps, "continued" notes) nor re-emit the frontmatter.
 */
function partBrief(part: PromptPart): string[] {
  return [
    `PART ${part.index} OF ${part.total}`,
    `This article is too long for one pass, so it was split at section boundaries into ${part.total} parts that are translated separately and concatenated in order. Translate ONLY the part inlined below, completely and in order.`,
    "- Do NOT add an introduction, summary, transition, heading, or closing remark of your own, and do not mention the other parts or that this is a part.",
    part.index === 1
      ? `- This is the FIRST part: it carries the article's frontmatter and heroImage line, so \`mdx\` starts with \`---\` exactly as a full file would. The body stops mid-article; do not conclude it.`
      : "- This is a LATER part: a body fragment with no frontmatter and no heroImage line. Do not add either. The text may begin or end mid-article; do not introduce or conclude it.",
    "",
  ];
}
