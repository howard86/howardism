import { parseJournal } from "@howardism/article-contract/manifests";
import { isHiddenArticleSlug } from "@/app/(blog)/articles/service";
import type { SearchPath } from "@/components/search/search-data";
import journalData from "@/data/journal.json";
import searchIndex from "@/data/search-index.json";

export const dynamic = "force-static";

export function GET() {
  const { paths } = parseJournal(journalData);
  const indexed = new Set(searchIndex.entries.map(({ slug }) => slug));
  const searchable: SearchPath[] = paths
    .filter(({ steps }) =>
      steps.every(
        ({ slug }) => indexed.has(slug) && !isHiddenArticleSlug(slug, true)
      )
    )
    .map(({ id, title, steps }) => ({
      id,
      title,
      notes: steps.map(({ note }) => note),
    }));
  return Response.json(searchable);
}
