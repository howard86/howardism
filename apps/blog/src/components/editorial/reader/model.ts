import type {
  ConceptNode,
  EditorialLocale,
  Essay,
  OpenQuestion,
  ReadingPath,
  Source,
} from "@/lib/editorial/schemas";

export type {
  ConceptNode,
  EditorialIllustration,
  EditorialLocale,
  Essay,
  Source,
} from "@/lib/editorial/schemas";

export interface ReaderData {
  concepts: readonly ConceptNode[];
  essays: readonly Essay[];
  openQuestions: readonly OpenQuestion[];
  readingPaths: readonly ReadingPath[];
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
    missing: "Essay unavailable",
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
    missing: "找不到這篇論文",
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

export function getNotes(
  essay: Essay,
  data: ReaderData,
  lang: EditorialLocale
) {
  const labels = copy[lang];
  const notes: Note[] = [];
  for (const question of data.openQuestions) {
    if (question.anchor.essayId === essay.id) {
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
  }
  for (const path of data.readingPaths) {
    for (const [index, step] of path.steps.entries()) {
      if (step.anchor.essayId === essay.id) {
        notes.push({
          anchor: paragraphAnchor(
            step.anchor.sectionId,
            step.anchor.paragraphId
          ),
          body: step.note[lang],
          href: `/paths#${path.id}`,
          id: `${path.id}-${index}`,
          kind: "method",
          linkLabel: path.title[lang],
          title: labels.method,
        });
      }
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

export function getLocalGraph(essay: Essay, concepts: readonly ConceptNode[]) {
  const seeds = new Set(essay.conceptIds);
  const nodes = concepts.filter(
    (node) =>
      seeds.has(node.id) ||
      node.relations.some((edge) => seeds.has(edge.targetId))
  );
  const neighbors = new Set(
    nodes.flatMap((node) =>
      seeds.has(node.id) ? node.relations.map((edge) => edge.targetId) : []
    )
  );
  return concepts.filter(
    (node) => nodes.includes(node) || neighbors.has(node.id)
  );
}

export function getContinuations(essay: Essay, data: ReaderData) {
  const pathEssays = new Set<string>();
  for (const path of data.readingPaths) {
    if (path.steps.some(({ anchor }) => anchor.essayId === essay.id)) {
      for (const step of path.steps) {
        pathEssays.add(step.anchor.essayId);
      }
    }
  }
  const seedConcepts = new Set(essay.conceptIds);
  return data.essays
    .filter((candidate) => candidate.id !== essay.id)
    .map((candidate) => ({
      essay: candidate,
      onPath: pathEssays.has(candidate.id),
      score: candidate.conceptIds.filter((id) => seedConcepts.has(id)).length,
    }))
    .filter(({ onPath, score }) => onPath || score > 0)
    .sort(
      (first, second) =>
        Number(second.onPath) - Number(first.onPath) ||
        second.score - first.score
    )
    .map((candidate) => candidate.essay);
}
