import type { OpenQuestion } from "./schemas";

export const openQuestions: OpenQuestion[] = [
  {
    anchor: {
      essayId: "when-a-signal-earns-trust",
      paragraphId: "feedback-after-action",
      sectionId: "where-feedback-comes-from",
    },
    conceptIds: ["counterfactual-evidence", "calibration"],
    id: "learn-after-intervening",
    prompt: {
      en: "How can a team assess its alert if acting on it changes the outcome?",
      "zh-Hant": "如果依警示採取行動會改變結果，團隊該如何評估警示本身？",
    },
    status: "investigating",
    subquestions: [
      {
        en: "Which decisions can safely be compared across shifts under the same staffing policy?",
        "zh-Hant": "在同一人力政策下，哪些決策可以安全地跨班比較？",
      },
      {
        en: "Where should the decision record show the outcome that remains unknown?",
        "zh-Hant": "決策紀錄應在哪裡標註仍然未知的結果？",
      },
    ],
  },
  {
    anchor: {
      essayId: "when-a-signal-earns-trust",
      paragraphId: "cost-threshold",
      sectionId: "act-on-the-estimate",
    },
    conceptIds: ["decision-threshold", "bounded-rationality"],
    id: "price-a-displaced-task",
    prompt: {
      en: "How should a lead estimate the cost of delaying work that belongs to another queue?",
      "zh-Hant": "主管該如何估計延後另一個案件佇列工作的代價？",
    },
    status: "open",
    subquestions: [
      {
        en: "Which costs can be expressed in staff-hours, and which need a separate decision constraint?",
        "zh-Hant": "哪些代價能換算成工時，哪些需要另外設決策限制？",
      },
      {
        en: "Who can revise the estimate when the delayed work turns out to be time sensitive?",
        "zh-Hant": "若被延後的工作其實有時效壓力，誰有權修正估計？",
      },
    ],
  },
  {
    anchor: {
      essayId: "what-a-dashboard-cannot-govern",
      paragraphId: "compare-three-signals",
      sectionId: "choose-the-comparison",
    },
    conceptIds: ["legibility", "signal-validity"],
    id: "make-delayed-cases-visible",
    prompt: {
      en: "What dashboard view makes unresolved cases visible without obscuring the performance of completed work?",
      "zh-Hant": "儀表板怎麼呈現才能讓未結案件可見，又保留已結案件的處理成效？",
    },
    status: "investigating",
    subquestions: [
      {
        en: "Which age bands would reveal the delays that the resolution percentile leaves out?",
        "zh-Hant":
          "應該用哪些等待時間區間，才能看見結案時間百分位數漏掉的延遲？",
      },
      {
        en: "How should reports label closure cohorts with incomplete follow-up?",
        "zh-Hant": "觀察期未滿的結案批次，在報表上該怎麼標示？",
      },
    ],
  },
  {
    anchor: {
      essayId: "what-a-dashboard-cannot-govern",
      paragraphId: "watch-the-incentive",
      sectionId: "choose-the-comparison",
    },
    conceptIds: ["proxy-distortion", "local-knowledge"],
    id: "test-an-incentive",
    prompt: {
      en: "How can reviewers distinguish a useful acknowledgment from one sent to meet the target?",
      "zh-Hant": "審查者如何分辨有用的確認通知，以及只為達標而發出的通知？",
    },
    status: "open",
    subquestions: [
      {
        en: "What would two reviewers need to agree on before reading the sampled replies?",
        "zh-Hant": "兩位審查者在閱讀抽樣回覆前，需要先就哪些標準達成共識？",
      },
      {
        en: "Which customer actions would support or challenge their judgments?",
        "zh-Hant": "客戶的哪些後續行動可以支持或反駁他們的判斷？",
      },
    ],
  },
  {
    anchor: {
      essayId: "what-a-dashboard-cannot-govern",
      paragraphId: "make-exceptions-reviewable",
      sectionId: "give-exceptions-an-owner",
    },
    conceptIds: ["accountable-override", "polycentric-governance"],
    id: "revise-a-shared-rule",
    prompt: {
      en: "When do repeated local exceptions justify revising a shared rule?",
      "zh-Hant": "在什麼情況下，反覆出現的在地例外足以支持修改共同規則？",
    },
    status: "revisiting",
    subquestions: [
      {
        en: "How many different queues need to encounter the same problem before it merits a joint review?",
        "zh-Hant": "至少要有多少不同團隊遇到同一問題，才值得共同檢討？",
      },
      {
        en: "What evidence shows that an exception helped one team without moving the delay to another?",
        "zh-Hant":
          "哪些證據能顯示例外確實幫到一組，而且沒有把延遲轉嫁給另一組？",
      },
    ],
  },
];
