import {
  getArticles,
  getReleaseHistory,
  isHiddenArticle,
  once,
} from "../articles/service";
import { buildReleaseArchive } from "./release-archive";

export const getReleaseArchive = once(async () => {
  const [{ entities, ids }, { releases }] = await Promise.all([
    getArticles(),
    getReleaseHistory(),
  ]);
  const publicSlugs = new Set(
    ids.filter((slug) => {
      const article = entities[slug];
      return article && !isHiddenArticle(article.meta, true);
    })
  );
  return { entities, releases: buildReleaseArchive(releases, publicSlugs) };
});
