/**
 * Translated descriptions keep the source's inline markdown as literal
 * characters — `code`, *emphasis*, and a fully italicised _sentence_. The
 * index renders plain text, so drop the markers. Underscores are stripped only
 * at the ends, where they wrap the sentence, so snake_case identifiers survive.
 * Heading markers are removed outside inline code spans.
 */
const codeSpan = (ticks: string, content = "") =>
  `(?<!\`)(?<${ticks}>\`+)(?!\`)${content ? `(?<${content}>` : "(?:"}[\\s\\S]*?)(?<!\`)\\k<${ticks}>(?!\`)`;

/*
 * An emphasis run opens before a letter, digit or code span. It may also open
 * before punctuation or a symbol — `*(optional)*`, `**「重點」**` — unless a
 * Latin letter or digit directly precedes it, which keeps literal asterisks
 * such as `A*, B*` intact.
 */
// A standalone extension glob such as *.json cannot open an emphasis span.
const extensionGlob =
  "\\*\\.[\\p{L}\\p{N}][\\p{L}\\p{N}._-]*(?![\\p{L}\\p{N}._*-])";

const emphasisOpen = (stars: string, adjacent = "") =>
  `(?<![*\\\\])(?!${extensionGlob})(?<${stars}>\\*{1,3})(?=[\\p{L}\\p{N}\`]|(?<=(?:^|[^\\p{Script=Latin}\\p{N}])\\k<${stars}>)[^\\s*]${adjacent})`;

const emphasisClose = (stars: string) => `(?<!\\s)\\k<${stars}>(?!\\*)`;

/*
 * A nested run may close directly before its enclosing run's closer, as in
 * `**bold *italic***` or `*italic **bold***`.
 */
const nestedEmphasisClose = (stars: string, outerStars: string) =>
  `(?<!\\s)\\k<${stars}>(?:(?!\\*)|(?=\\k<${outerStars}>(?!\\*)))`;

const nestedEmphasis = (stars: string, ticks: string, open: string) =>
  `${open}(?:[^*\`]|${codeSpan(ticks)})+?${nestedEmphasisClose(stars, "stars")}`;

// A three-star opener can also split into two nested delimiters.
const outerOpen = emphasisOpen("stars", "|(?<=(?=\\*{3}[^\\s*])\\k<stars>)\\*");
const leadingNested = nestedEmphasis(
  "leadingStars",
  "leadingTicks",
  "(?<leadingStars>\\*{1,2})(?!\\*)"
);
const innerEmphasis = nestedEmphasis(
  "innerStars",
  "innerTicks",
  emphasisOpen("innerStars")
);

const markdownToken = new RegExp(
  [
    codeSpan("ticks", "code"),
    "(?<before>^|\\s)#+\\s+",
    `${outerOpen}(?<emphasis>(?:${leadingNested})?(?:[^*\`]|${codeSpan("inlineTicks")}|${innerEmphasis})*?)${emphasisClose("stars")}`,
  ].join("|"),
  "gu"
);

function stripMarkdownToken(token: string, ...args: unknown[]): string {
  const groups = args.at(-1) as Record<string, string | undefined>;
  if (groups.emphasis !== undefined) {
    return groups.emphasis.replace(markdownToken, stripMarkdownToken);
  }
  return groups.code?.replaceAll("`", "") ?? groups.before ?? token;
}

export function plainDescription(text: string) {
  return text
    .replace(markdownToken, stripMarkdownToken)
    .trim()
    .replace(/^_|_$/gu, "")
    .trim();
}
