import "server-only";

import { parseArticleGraph } from "@howardism/article-contract/manifests/graph";
import {
  getOpenQuestions,
  getTranslatedArticleLinks,
  getVisibleArticles,
  getWikiSources,
  once,
} from "@/app/(blog)/articles/service";
import graphData from "@/data/article-graph.json";
import {
  buildConceptGroups,
  buildEssays,
  buildJournalArticles,
  buildSources,
} from "./model";

export const getJournal = once(async () => {
  const [{ parseJournal }, { default: data }] = await Promise.all([
    import("@howardism/article-contract/manifests"),
    import("@/data/journal.json"),
  ]);
  return parseJournal(data);
});

export const getJournalArticles = once(async () => {
  const [visible, translated] = await Promise.all([
    getVisibleArticles(),
    getTranslatedArticleLinks(),
  ]);
  return buildJournalArticles(visible, translated);
});

export const getJournalEssays = once(async () => {
  const [articles, journal] = await Promise.all([
    getJournalArticles(),
    getJournal(),
  ]);
  return buildEssays(articles, journal.featuredEssays);
});

export const getJournalConcepts = once(async () =>
  buildConceptGroups(
    await getJournalArticles(),
    parseArticleGraph(graphData).backlinks,
    getOpenQuestions()
  )
);

export const getJournalSources = once(async () =>
  buildSources(await getJournalArticles(), getWikiSources())
);
