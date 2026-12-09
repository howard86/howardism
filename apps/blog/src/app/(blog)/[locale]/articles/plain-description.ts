/**
 * Translated descriptions keep the source's inline markdown as literal
 * characters — `code`, *emphasis*, and a fully italicised _sentence_. The
 * index renders plain text, so drop the markers. Underscores are stripped only
 * at the ends, where they wrap the sentence, so snake_case identifiers survive.
 * Heading markers are also removed wherever they appear as a token.
 */
export const plainDescription = (text: string) =>
  text
    .replaceAll("`", "")
    .replaceAll("*", "")
    .replace(/(?<before>^|\s)#+\s+/gu, "$<before>")
    .trim()
    .replace(/^_|_$/gu, "");
