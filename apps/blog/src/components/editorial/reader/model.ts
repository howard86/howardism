import type {
  ConceptNode,
  EditorialAnchor,
  EditorialLocale,
  Source as EditorialSource,
  Essay,
  OpenQuestion,
  ReadingPath,
} from "@/lib/editorial/schemas";

export type {
  ConceptNode,
  EditorialIllustration,
  EditorialLocale,
} from "@/lib/editorial/schemas";

type Passage = Pick<EditorialAnchor, "paragraphId" | "sectionId">;
type TitledEntry = Pick<Essay, "id" | "title">;
export type Source = Omit<EditorialSource, "bibtex">;

export interface ReaderData {
  concepts: readonly ConceptNode[];
  essay: Omit<Essay, "bibliography">;
  openQuestions: readonly (Pick<OpenQuestion, "id" | "prompt"> & {
    anchor: Passage;
  })[];
  readingPaths: readonly (TitledEntry & {
    steps: { anchor: Passage; note: ReadingPath["steps"][number]["note"] }[];
  })[];
  relatedEssays: readonly TitledEntry[];
  sources: readonly Source[];
}

export const copy = {
  en: {
    all: "All",
    bibliography: "Bibliography",
    close: "Close",
    concept: "Explore concept",
    contents: "Contents",
    continue: "Continue reading",
    domains: {
      "decision-making": "Decision-making",
      governance: "Governance",
      measurement: "Measurement",
    },
    essay: "Essay",
    graph: "Local graph",
    graphUnavailable: "The local graph is unavailable.",
    hidden: "Hidden",
    loading: "Loading graph…",
    method: "Method",
    minute: "min read",
    noLinks: "No connections match these filters.",
    noNotes: "There are no notes for this selection.",
    noteFilter: "Show margin notes",
    notes: "Margin notes",
    openQuestions: "Open questions",
    paths: "Reading paths",
    progress: "Reading progress",
    question: "Question",
    questions: "Questions",
    relationship: "Relationship",
    relationships: {
      constrains: "Constrains",
      "depends-on": "Depends on",
      enables: "Enables",
      undermines: "Undermines",
    },
    revision: "Revision",
    source: "Jump to bibliography",
    sourceCategories: {
      "case-study": "Case studies",
      "research-synthesis": "Research synthesis",
      theory: "Theory",
    },
    sourceLabel: "Source",
    synthesis: "Synthesis",
    thesis: "Thesis",
    topic: "Topic",
  },
  "zh-Hant": {
    all: "全部",
    bibliography: "參考文獻",
    close: "關閉",
    concept: "探索概念",
    contents: "目錄",
    continue: "延伸閱讀",
    domains: {
      "decision-making": "決策",
      governance: "治理",
      measurement: "衡量",
    },
    essay: "論文",
    graph: "相關概念圖",
    graphUnavailable: "無法載入相關概念圖。",
    hidden: "隱藏",
    loading: "載入概念圖中…",
    method: "方法",
    minute: "分鐘閱讀",
    noLinks: "沒有符合篩選條件的連結。",
    noNotes: "目前沒有符合條件的側註。",
    noteFilter: "顯示側註",
    notes: "側註",
    openQuestions: "待解問題",
    paths: "閱讀路徑",
    progress: "閱讀進度",
    question: "問題",
    questions: "問題",
    relationship: "關係",
    relationships: {
      constrains: "限制",
      "depends-on": "依賴",
      enables: "促成",
      undermines: "削弱",
    },
    revision: "版本",
    source: "前往參考文獻",
    sourceCategories: {
      "case-study": "案例研究",
      "research-synthesis": "研究綜述",
      theory: "理論",
    },
    sourceLabel: "來源",
    synthesis: "綜合觀點",
    thesis: "核心論點",
    topic: "主題",
  },
} as const;

export const synthesisId = "essay-synthesis";
export const bibliographyId = "essay-bibliography";
export const continuationsId = "essay-continuations";
export const sourceAnchor = (id: string) => `source-${id}`;
export const paragraphAnchor = (sectionId: string, paragraphId: string) =>
  `${sectionId}--${paragraphId}`;
export const essayHref = (id: string) => `/essays/${id}`;
export const conceptHref = (id: string) => `/concepts/${id}`;

export type NoteFilter = "all" | "questions" | "hidden";
export interface Note {
  anchor: string;
  body: string;
  href?: string;
  id: string;
  kind: "question" | "method" | "synthesis";
  linkLabel?: string;
  title: string;
}

export function getNotes(data: ReaderData, lang: EditorialLocale) {
  const { essay } = data;
  const labels = copy[lang];
  const notes: Note[] = [];
  for (const question of data.openQuestions) {
    notes.push({
      anchor: paragraphAnchor(
        question.anchor.sectionId,
        question.anchor.paragraphId
      ),
      body: question.prompt[lang],
      href: `/open-questions#${question.id}`,
      id: question.id,
      kind: "question",
      linkLabel: labels.openQuestions,
      title: labels.question,
    });
  }
  for (const path of data.readingPaths) {
    for (const [index, step] of path.steps.entries()) {
      notes.push({
        anchor: paragraphAnchor(step.anchor.sectionId, step.anchor.paragraphId),
        body: step.note[lang],
        href: `/paths#${path.id}`,
        id: `${path.id}-${index}`,
        kind: "method",
        linkLabel: path.title[lang],
        title: labels.method,
      });
    }
  }
  const finalSection = essay.sections.at(-1);
  const finalParagraph = finalSection?.paragraphs.at(-1);
  if (finalSection && finalParagraph) {
    notes.push({
      anchor: paragraphAnchor(finalSection.id, finalParagraph.id),
      body: essay.synthesis[lang],
      href: `#${synthesisId}`,
      id: synthesisId,
      kind: "synthesis",
      linkLabel: labels.synthesis,
      title: labels.synthesis,
    });
  }
  return notes;
}

export const filterNotes = (notes: Note[], filter: NoteFilter) =>
  notes.filter(
    (note) =>
      filter === "all" || (filter === "questions" && note.kind === "question")
  );
