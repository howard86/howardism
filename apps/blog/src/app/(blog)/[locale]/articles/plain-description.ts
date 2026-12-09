/**
 * Translated descriptions keep the source's inline markdown as literal
 * characters — `code`, *emphasis*, and a fully italicised _sentence_. The
 * index renders plain text, so drop the markers. Underscores are stripped only
 * at the ends, where they wrap the sentence, so snake_case identifiers survive.
 * Heading markers are removed outside inline code spans.
 */
export const plainDescription = (text: string) =>
  text
    .replaceAll("*", "")
    .replace(
      /(?<code>(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`))|(?<before>^|\s)#+\s+/gu,
      "$<code>$<before>"
    )
    .replaceAll("`", "")
    .trim()
    .replace(/^_|_$/gu, "");
