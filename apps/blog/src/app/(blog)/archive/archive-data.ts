import {
  getArticles,
  getReleaseHistory,
  isHiddenArticle,
  once,
} from "../articles/service";
import { buildMonthlyArchive } from "./monthly-archive";

export const getMonthlyArchive = once(async () => {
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
  return { entities, months: buildMonthlyArchive(releases, publicSlugs) };
});
