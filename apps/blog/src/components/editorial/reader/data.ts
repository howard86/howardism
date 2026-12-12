import "server-only";

import { editorialDataset } from "@/lib/editorial/dataset";
import type { Essay } from "@/lib/editorial/schemas";
import type { ReaderData } from "./model";

const { concepts, essays, openQuestions, readingPaths, sources } =
  editorialDataset;
const sourcesById = new Map(sources.map((source) => [source.id, source]));

function getLocalGraph(seeds: ReadonlySet<string>): ReaderData["concepts"] {
  const localIds = new Set(seeds);
  for (const node of concepts) {
    if (seeds.has(node.id)) {
      for (const { targetId } of node.relations) {
        localIds.add(targetId);
      }
    } else if (node.relations.some(({ targetId }) => seeds.has(targetId))) {
      localIds.add(node.id);
    }
  }
  return concepts
    .filter(({ id }) => localIds.has(id))
    .map((node) => ({
      ...node,
      relations: node.relations.filter(({ targetId }) =>
        localIds.has(targetId)
      ),
    }));
}

function getRelatedEssays(
  essayId: string,
  pathEssayIds: ReadonlySet<string>,
  seeds: ReadonlySet<string>
): ReaderData["relatedEssays"] {
  return essays
    .filter(({ id }) => id !== essayId)
    .map(({ conceptIds, id, title }) => ({
      id,
      onPath: pathEssayIds.has(id),
      score: conceptIds.filter((conceptId) => seeds.has(conceptId)).length,
      title,
    }))
    .filter(({ onPath, score }) => onPath || score > 0)
    .sort(
      (first, second) =>
        Number(second.onPath) - Number(first.onPath) ||
        second.score - first.score
    )
    .map(({ id, title }) => ({ id, title }));
}

function getSources(
  bibliography: Essay["bibliography"],
  sections: Essay["sections"]
): ReaderData["sources"] {
  const ids = new Set(bibliography);
  for (const { paragraphs } of sections) {
    for (const { sourceIds } of paragraphs) {
      for (const id of sourceIds ?? []) {
        ids.add(id);
      }
    }
  }
  return [...ids].flatMap((id) => {
    const source = sourcesById.get(id);
    if (!source) {
      return [];
    }
    const { authors, category, relevance, title, url, year } = source;
    return [{ authors, category, id, relevance, title, url, year }];
  });
}

export function projectEssayReader(essay: Essay): ReaderData {
  const { bibliography, ...content } = essay;
  const seeds = new Set(essay.conceptIds);
  const paths = readingPaths.filter(({ steps }) =>
    steps.some(({ anchor }) => anchor.essayId === essay.id)
  );
  const pathEssayIds = new Set(
    paths.flatMap(({ steps }) => steps.map(({ anchor }) => anchor.essayId))
  );

  return {
    concepts: getLocalGraph(seeds),
    essay: content,
    openQuestions: openQuestions
      .filter(({ anchor }) => anchor.essayId === essay.id)
      .map(({ anchor: { paragraphId, sectionId }, id, prompt }) => ({
        anchor: { paragraphId, sectionId },
        id,
        prompt,
      })),
    readingPaths: paths.map(({ id, steps, title }) => ({
      id,
      steps: steps
        .filter(({ anchor }) => anchor.essayId === essay.id)
        .map(({ anchor: { paragraphId, sectionId }, note }) => ({
          anchor: { paragraphId, sectionId },
          note,
        })),
      title,
    })),
    relatedEssays: getRelatedEssays(essay.id, pathEssayIds, seeds),
    sources: getSources(bibliography, essay.sections),
  };
}
