import type { Source } from "./schemas";

export const sources: Source[] = [
  {
    authors: ["Herbert A. Simon"],
    bibtex: `@article{simon-1955,
  author = {Simon, Herbert A.},
  title = {A Behavioral Model of Rational Choice},
  journal = {The Quarterly Journal of Economics},
  year = {1955},
  volume = {69},
  number = {1},
  pages = {99--118},
  doi = {10.2307/1884852}
}`,
    category: "theory",
    id: "simon-1955",
    relevance: {
      en: "Explains why a usable decision procedure must account for the information and computation available to the decision maker.",
      "zh-Hant": "說明可行的決策程序為何必須考量決策者能取得的資訊與運算能力。",
    },
    title: {
      en: "A Behavioral Model of Rational Choice",
      "zh-Hant": "理性選擇的行為模型",
    },
    url: "https://doi.org/10.2307/1884852",
    year: 1955,
  },
  {
    authors: ["Daniel Kahneman", "Gary Klein"],
    bibtex: `@article{kahneman-klein-2009,
  author = {Kahneman, Daniel and Klein, Gary},
  title = {Conditions for Intuitive Expertise: A Failure to Disagree},
  journal = {American Psychologist},
  year = {2009},
  volume = {64},
  number = {6},
  pages = {515--526},
  doi = {10.1037/a0016755}
}`,
    category: "research-synthesis",
    id: "kahneman-klein-2009",
    relevance: {
      en: "Identifies learnable regularities and opportunities for feedback as conditions for developing skilled intuition.",
      "zh-Hant": "指出可學習的環境規律與取得回饋的機會，是形成專業直覺的條件。",
    },
    title: {
      en: "Conditions for Intuitive Expertise: A Failure to Disagree",
      "zh-Hant": "專業直覺的形成條件：尋求分歧卻達成共識",
    },
    url: "https://pubmed.ncbi.nlm.nih.gov/19739881/",
    year: 2009,
  },
  {
    authors: ["James C. Scott"],
    bibtex: `@book{scott-1999,
  author = {Scott, James C.},
  title = {Seeing Like a State: How Certain Schemes to Improve the Human Condition Have Failed},
  publisher = {Yale University Press},
  year = {1999},
  isbn = {9780300078152}
}`,
    category: "case-study",
    id: "scott-1999",
    relevance: {
      en: "Uses historical cases to show how administrative simplifications can hide practices and conditions that matter locally. This entry refers to the 1999 paperback.",
      "zh-Hant":
        "以歷史案例說明行政簡化如何遮蔽對當地重要的實務與條件。此處引用一九九九年平裝版。",
    },
    title: {
      en: "Seeing Like a State: How Certain Schemes to Improve the Human Condition Have Failed",
      "zh-Hant": "國家的視角：某些改善人類處境的計畫為何失敗",
    },
    url: "https://yalebooks.yale.edu/book/9780300078152/seeing-like-a-state/",
    year: 1999,
  },
  {
    authors: ["Elinor Ostrom"],
    bibtex: `@book{ostrom-1990,
  author = {Ostrom, Elinor},
  title = {Governing the Commons: The Evolution of Institutions for Collective Action},
  publisher = {Cambridge University Press},
  year = {1990},
  doi = {10.1017/CBO9780511807763}
}`,
    category: "case-study",
    id: "ostrom-1990",
    relevance: {
      en: "Compares arrangements for shared resources and gives concrete cases in which participants shape and monitor their own rules.",
      "zh-Hant":
        "比較共有資源的管理安排，並舉出參與者自行訂定與監督規則的實際案例。",
    },
    title: {
      en: "Governing the Commons: The Evolution of Institutions for Collective Action",
      "zh-Hant": "共有資源的治理：集體行動制度的演化",
    },
    url: "https://doi.org/10.1017/CBO9780511807763",
    year: 1990,
  },
  {
    authors: ["Elinor Ostrom"],
    bibtex: `@article{ostrom-2010,
  author = {Ostrom, Elinor},
  title = {Beyond Markets and States: Polycentric Governance of Complex Economic Systems},
  journal = {American Economic Review},
  year = {2010},
  volume = {100},
  number = {3},
  pages = {641--672},
  doi = {10.1257/aer.100.3.641}
}`,
    category: "research-synthesis",
    id: "ostrom-2010",
    relevance: {
      en: "Connects evidence from several institutional settings to a model of coordination across multiple decision centers.",
      "zh-Hant":
        "把不同制度環境的研究證據連結起來，說明多個決策中心可以如何協調。",
    },
    title: {
      en: "Beyond Markets and States: Polycentric Governance of Complex Economic Systems",
      "zh-Hant": "超越市場與國家：複雜經濟體系的多中心治理",
    },
    url: "https://www.aeaweb.org/articles?id=10.1257/aer.100.3.641",
    year: 2010,
  },
];
