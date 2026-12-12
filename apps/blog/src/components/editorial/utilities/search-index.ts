import { concepts, essays, openQuestions } from "@/lib/editorial/dataset";

type Locale = keyof (typeof essays)[number]["title"];
type Localized = Record<Locale, string>;
type Kind = "essay" | "tag" | "concept" | "question";

interface SearchEntry {
  href: string;
  kind: Kind;
  terms: string;
  title: Localized;
}

const domains = {
  "decision-making": { en: "Decision-making", "zh-Hant": "決策" },
  governance: { en: "Governance", "zh-Hant": "治理" },
  measurement: { en: "Measurement", "zh-Hant": "衡量" },
};
const whitespace = /\s+/u;

const index: SearchEntry[] = [
  ...essays.map(
    (essay): SearchEntry => ({
      href: `/essays/${essay.id}`,
      kind: "essay",
      terms: [
        essay.id,
        ...Object.values(essay.thesis),
        ...essay.sections.flatMap((section) => Object.values(section.title)),
      ].join(" "),
      title: essay.title,
    })
  ),
  ...Object.entries(domains).map(
    ([tag, title]): SearchEntry => ({
      href: `/concepts#${tag}`,
      kind: "tag",
      terms: tag,
      title,
    })
  ),
  ...concepts.map(
    (concept): SearchEntry => ({
      href: `/concepts/${concept.id}`,
      kind: "concept",
      terms: [
        concept.id,
        concept.domain,
        ...Object.values(concept.definition),
      ].join(" "),
      title: concept.title,
    })
  ),
  ...openQuestions.map(
    (question): SearchEntry => ({
      href: `/open-questions#${question.id}`,
      kind: "question",
      terms: [
        question.id,
        ...question.subquestions.flatMap((item) => Object.values(item)),
      ].join(" "),
      title: question.prompt,
    })
  ),
];

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase();
}

export function findEntries(query: string, lang: Locale) {
  const normalized = normalize(query.trim());
  if (!normalized) {
    return [];
  }
  const tokens = normalized.split(whitespace);
  return index
    .flatMap((entry) => {
      const title = normalize(entry.title[lang]);
      const terms = normalize(
        `${entry.title.en} ${entry.title["zh-Hant"]} ${entry.terms}`
      );
      if (!tokens.every((token) => terms.includes(token))) {
        return [];
      }
      const rank = title.startsWith(normalized)
        ? 0
        : Number(!title.includes(normalized)) + 1;
      return [{ entry, rank }];
    })
    .sort((first, second) => first.rank - second.rank)
    .slice(0, 20)
    .map(({ entry }) => entry);
}
