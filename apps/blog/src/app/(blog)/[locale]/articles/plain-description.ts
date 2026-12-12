/**
 * Translated descriptions keep the source's inline markdown as literal
 * characters — `code`, *emphasis*, and a fully italicised _sentence_. The
 * index renders plain text, so drop the markers. Underscores are stripped only
 * at the ends, where they wrap the sentence, so snake_case identifiers survive.
 * Heading markers are removed outside inline code spans.
 */
const markdownToken =
  /(?<!`)(?<ticks>`+)(?!`)(?<code>[\s\S]*?)(?<!`)\k<ticks>(?!`)|(?<before>^|\s)#+\s+|(?<![*\\])(?<stars>\*{1,3})(?=[\p{L}\p{N}`])(?<emphasis>(?:[^*`]|(?<inlineTicks>`+)(?!`)[\s\S]*?(?<!`)\k<inlineTicks>(?!`))+?)(?<!\s)\k<stars>(?!\*)/gu;

function stripMarkdownToken(token: string, ...args: unknown[]): string {
  const groups = args.at(-1) as Record<string, string | undefined>;
  if (groups.emphasis !== undefined) {
    return groups.emphasis.replace(markdownToken, stripMarkdownToken);
  }
  return groups.code?.replaceAll("`", "") ?? groups.before ?? token;
}

export function plainDescription(text: string) {
  return text
    .trim()
    .replace(/^_|_$/gu, "")
    .replace(markdownToken, stripMarkdownToken)
    .trim();
}
