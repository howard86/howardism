import { concepts } from "./concepts";
import { essays } from "./essays";
import { openQuestions } from "./questions";
import type { ReadingPath } from "./schemas";
import { sources } from "./sources";

export { concepts } from "./concepts";
export { essays } from "./essays";
export { openQuestions } from "./questions";
export { sources } from "./sources";

export const readingPaths: ReadingPath[] = [
  {
    description: {
      en: "Follow a support signal from a staffing decision to the shared rules that govern how teams use it.",
      "zh-Hant":
        "從一項客服人力決策出發，追蹤各團隊依什麼共同規則使用同一個訊號。",
    },
    id: "from-signals-to-shared-rules",
    steps: [
      {
        anchor: {
          essayId: "when-a-signal-earns-trust",
          paragraphId: "the-queue-alert",
          sectionId: "the-decision",
        },
        note: {
          en: "Start with the staffing choice. Write down what the lead can decide and what it would cost to wait.",
          "zh-Hant":
            "先看人力調度的選擇。寫下主管能做什麼決定、等待又要付出什麼代價。",
        },
      },
      {
        anchor: {
          essayId: "when-a-signal-earns-trust",
          paragraphId: "cost-threshold",
          sectionId: "act-on-the-estimate",
        },
        note: {
          en: "Use the example to identify which assumptions would move the threshold.",
          "zh-Hant": "用例子找出哪些假設一改變，行動門檻就會跟著變動。",
        },
      },
      {
        anchor: {
          essayId: "what-a-dashboard-cannot-govern",
          paragraphId: "one-number-two-queues",
          sectionId: "what-becomes-visible",
        },
        note: {
          en: "Compare the two queues. Identify what their shared number allows you to infer about each one.",
          "zh-Hant": "比較兩組待辦案件，想想同一個數字能讓你對各組推論出什麼。",
        },
      },
      {
        anchor: {
          essayId: "what-a-dashboard-cannot-govern",
          paragraphId: "make-exceptions-reviewable",
          sectionId: "give-exceptions-an-owner",
        },
        note: {
          en: "Draft the information a reviewer would need to decide whether an exception should become a rule change.",
          "zh-Hant":
            "列出審查者需要哪些資訊，才能決定一項例外是否應促成規則修訂。",
        },
      },
    ],
    title: {
      en: "From Signals to Shared Rules",
      "zh-Hant": "從訊號到共同規則",
    },
  },
];

export const editorialDataset = {
  concepts,
  essays,
  openQuestions,
  readingPaths,
  sources,
};
