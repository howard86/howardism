import type {
  ConceptDomain,
  ConceptNode,
  EditorialAnchor,
  Essay,
  OpenQuestion,
} from "@/lib/editorial/schemas";

export function essayHref(essayId: string) {
  return `/essays/${essayId}`;
}

export function conceptHref(conceptId: string) {
  return `/concepts/${conceptId}`;
}

export function paragraphHref(anchor: EditorialAnchor) {
  return `${essayHref(anchor.essayId)}#${anchor.paragraphId}`;
}

export function resolveAnchor(
  essays: ReadonlyMap<string, Essay>,
  anchor: EditorialAnchor
) {
  const essay = essays.get(anchor.essayId);
  const section = essay?.sections.find(({ id }) => id === anchor.sectionId);
  const paragraph = section?.paragraphs.find(
    ({ id }) => id === anchor.paragraphId
  );
  return essay && section && paragraph ? { essay, section } : undefined;
}

export function conceptDomains(
  ids: readonly string[],
  concepts: ReadonlyMap<string, ConceptNode>
) {
  const domains = new Set<ConceptDomain>();
  for (const id of ids) {
    const concept = concepts.get(id);
    if (concept) {
      domains.add(concept.domain);
    }
  }
  return [...domains];
}

export function filterQuestions(
  questions: readonly OpenQuestion[],
  concepts: ReadonlyMap<string, ConceptNode>,
  filters: { domain: string; status: string }
) {
  return questions.filter(
    (question) =>
      (!filters.status || question.status === filters.status) &&
      (!filters.domain ||
        conceptDomains(question.conceptIds, concepts).some(
          (domain) => domain === filters.domain
        ))
  );
}

export function linkedConcepts(
  concept: ConceptNode,
  concepts: ReadonlyMap<string, ConceptNode>
) {
  const outgoing = concept.relations.flatMap(({ kind, targetId }) => {
    const target = concepts.get(targetId);
    return target ? [{ kind, source: concept, target }] : [];
  });
  const incoming = [...concepts.values()].flatMap((source) =>
    source.relations
      .filter(({ targetId }) => targetId === concept.id)
      .map(({ kind }) => ({ kind, source, target: concept }))
  );
  return { incoming, outgoing };
}
