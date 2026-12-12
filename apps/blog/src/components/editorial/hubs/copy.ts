import type {
  ConceptDomain,
  ConceptNode,
  LocalizedText,
  QuestionStatus,
} from "@/lib/editorial/schemas";

export const copy = {
  allDomains: { en: "All domains", "zh-Hant": "所有領域" },
  allStatuses: { en: "All statuses", "zh-Hant": "所有狀態" },
  clearFilters: { en: "Clear filters", "zh-Hant": "清除篩選" },
  concepts: { en: "Concepts", "zh-Hant": "概念" },
  conceptsIntro: {
    en: "Explore the ideas that recur across the essays and trace what each idea makes possible, depends on, or puts under pressure.",
    "zh-Hant":
      "從論文裡反覆出現的觀念出發，看看一個觀念如何促成另一個觀念、依賴哪些前提，又會動搖什麼。",
  },
  domain: { en: "Domain", "zh-Hant": "領域" },
  domainIndex: { en: "Jump to a domain", "zh-Hant": "前往領域" },
  emptyDomain: {
    en: "Concept entries will appear here as they are published.",
    "zh-Hant": "本領域的概念條目會在發表後列於此處。",
  },
  emptyEssays: {
    en: "Essays will appear here as they are published.",
    "zh-Hant": "論文發表後會列於此處。",
  },
  emptyPaths: {
    en: "Reading paths will appear here as they are published.",
    "zh-Hant": "閱讀路徑發表後會列於此處。",
  },
  emptyQuestions: {
    en: "No questions match these filters.",
    "zh-Hant": "沒有符合目前篩選條件的問題。",
  },
  essays: { en: "Essays", "zh-Hant": "論文" },
  essaysIntro: {
    en: "Follow an argument from its premise to the evidence it draws on and the questions it leaves open.",
    "zh-Hant":
      "沿著一篇論文的論證讀下去，從出發的前提、援引的證據，到推論之後仍留下的問題。",
  },
  essaysUsingConcept: {
    en: "Essays that use this concept",
    "zh-Hant": "運用此概念的論文",
  },
  explore: { en: "Explore the journal", "zh-Hant": "探索期刊" },
  fromConcept: { en: "From this concept", "zh-Hant": "由此概念指向" },
  missingConcept: { en: "Concept unavailable", "zh-Hant": "找不到概念" },
  notes: { en: "Related notes", "zh-Hant": "延伸筆記" },
  notesIntro: {
    en: "Explore the notes archive for shorter entries and background reading.",
    "zh-Hant": "想找篇幅較短的條目或補充背景，可接著瀏覽筆記索引。",
  },
  notesLink: { en: "Browse the notes archive", "zh-Hant": "瀏覽筆記索引" },
  notesQuestions: { en: "Questions from the notes", "zh-Hant": "筆記中的問題" },
  notesQuestionsIntro: {
    en: "Browse questions and follow-ups collected in the wiki notes.",
    "zh-Hant": "瀏覽維基筆記彙整的疑問與後續追蹤事項。",
  },
  paths: { en: "Reading paths", "zh-Hant": "閱讀路徑" },
  pathsIntro: {
    en: "Choose a thread to follow through the journal. Each step takes you to the passage where the next idea comes into focus.",
    "zh-Hant":
      "選一條感興趣的線索，跟著讀過不同篇章。每一步都會帶你到原文中闡明下一個觀念的段落。",
  },
  questions: { en: "Open questions", "zh-Hant": "待解問題" },
  questionsIntro: {
    en: "A working record of questions still under examination. Follow each question back to the passage that raised it.",
    "zh-Hant": "這裡記錄仍在追索的問題。每道問題都可以回到引出它的原文段落。",
  },
  questionsUsingConcept: {
    en: "Questions that use this concept",
    "zh-Hant": "涉及此概念的待解問題",
  },
  start: { en: "Start here", "zh-Hant": "從這裡開始" },
  startIntro: {
    en: "Read a curated sequence of passages across the essays.",
    "zh-Hant": "循著選好的段落順序，在幾篇論文之間讀出一條線索。",
  },
  status: { en: "Status", "zh-Hant": "狀態" },
  toConcept: { en: "Toward this concept", "zh-Hant": "指向此概念" },
} satisfies Record<string, LocalizedText>;

export const domains = {
  "decision-making": {
    summary: {
      en: "How we choose under uncertainty, decide what to test, and revise our judgment when the evidence shifts.",
      "zh-Hant":
        "在不確定中如何作選擇、決定要驗證什麼，並在證據改變時修正判斷。",
    },
    title: { en: "Decision-making", "zh-Hant": "決策" },
  },
  governance: {
    summary: {
      en: "Where authority sits, who bears the costs, and how rules and incentives shape collective decisions.",
      "zh-Hant":
        "權力落在誰手裡、代價由誰承擔，以及規則與誘因如何形塑集體決策。",
    },
    title: { en: "Governance", "zh-Hant": "治理" },
  },
  measurement: {
    summary: {
      en: "What a measure can tell us, what it leaves out, and how it changes behavior once people are judged by it.",
      "zh-Hant":
        "指標能告訴我們什麼、遺漏了什麼，以及它成為評量標準後如何改變人的行為。",
    },
    title: { en: "Measurement", "zh-Hant": "衡量" },
  },
} satisfies Record<
  ConceptDomain,
  { summary: LocalizedText; title: LocalizedText }
>;

export const domainOrder: ConceptDomain[] = [
  "decision-making",
  "measurement",
  "governance",
];

export const statuses = {
  investigating: { en: "Investigating", "zh-Hant": "研究中" },
  open: { en: "Open", "zh-Hant": "待研究" },
  revisiting: { en: "Revisiting", "zh-Hant": "重新審視" },
} satisfies Record<QuestionStatus, LocalizedText>;

export const statusOrder: QuestionStatus[] = [
  "open",
  "investigating",
  "revisiting",
];

export const relations = {
  constrains: { en: "constrains", "zh-Hant": "限制" },
  "depends-on": { en: "depends on", "zh-Hant": "依賴" },
  enables: { en: "enables", "zh-Hant": "促成" },
  undermines: { en: "undermines", "zh-Hant": "削弱" },
} satisfies Record<ConceptNode["relations"][number]["kind"], LocalizedText>;
