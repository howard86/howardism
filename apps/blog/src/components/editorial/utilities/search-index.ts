import { domainOrder, domains } from "@/components/editorial/hubs/copy";
import { conceptHref, essayHref } from "@/components/editorial/hubs/model";
import { concepts } from "@/lib/editorial/concepts";
import { essays } from "@/lib/editorial/essays";
import { openQuestions } from "@/lib/editorial/questions";
import type { EditorialLocale, LocalizedText } from "@/lib/editorial/schemas";

export interface JournalSearchEntry {
  href: string;
  kind: "essay" | "domain" | "concept" | "question";
  terms: string;
  title: LocalizedText;
}

const whitespace = /\s+/u;

const index: JournalSearchEntry[] = [
  ...essays.map(
    (essay): JournalSearchEntry => ({
      href: essayHref(essay.id),
      kind: "essay",
      terms: [
        essay.id,
        ...Object.values(essay.thesis),
        ...essay.sections.flatMap((section) => Object.values(section.title)),
      ].join(" "),
      title: essay.title,
    })
  ),
  ...domainOrder.map(
    (domain): JournalSearchEntry => ({
      href: `/concepts#${domain}`,
      kind: "domain",
      terms: [domain, ...Object.values(domains[domain].summary)].join(" "),
      title: domains[domain].title,
    })
  ),
  ...concepts.map(
    (concept): JournalSearchEntry => ({
      href: conceptHref(concept.id),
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
    (question): JournalSearchEntry => ({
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

export function findJournalEntries(query: string, lang: EditorialLocale) {
  const normalized = normalize(query.trim());
  if (!normalized) {
    return [];
  }
  const tokens = normalized.split(whitespace);
  return index
    .flatMap((entry) => {
      const title = normalize(entry.title[lang]);
      const otherTitle = normalize(
        entry.title[lang === "en" ? "zh-Hant" : "en"]
      );
      const terms = normalize(`${title} ${otherTitle} ${entry.terms}`);
      if (!tokens.every((token) => terms.includes(token))) {
        return [];
      }
      const rank = Math.min(
        titleRank(title, normalized) * 2,
        titleRank(otherTitle, normalized) * 2 + 1
      );
      return [{ entry, rank }];
    })
    .sort((first, second) => first.rank - second.rank)
    .map(({ entry }) => entry);
}

function titleRank(title: string, query: string) {
  if (title === query) {
    return 0;
  }
  if (title.startsWith(query)) {
    return 1;
  }
  return title.includes(query) ? 2 : 3;
}
