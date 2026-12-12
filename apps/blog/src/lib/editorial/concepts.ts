import type { ConceptNode } from "./schemas";

export const concepts: ConceptNode[] = [
  {
    definition: {
      en: "Decision making under limits on time, information, and computation. The available search and comparisons shape the choice.",
      "zh-Hant":
        "在時間、資訊與運算能力有限的情況下做決策。能搜尋哪些資訊、比較哪些方案，都會影響選擇。",
    },
    domain: "decision-making",
    id: "bounded-rationality",
    relations: [{ kind: "constrains", targetId: "decision-threshold" }],
    title: { en: "Bounded rationality", "zh-Hant": "有限理性" },
  },
  {
    definition: {
      en: "The extent to which a cue reliably informs an outcome or choice within specified operating conditions.",
      "zh-Hant": "在指定的運作條件下，一項線索能多可靠地反映結果或支援選擇。",
    },
    domain: "measurement",
    id: "signal-validity",
    relations: [{ kind: "enables", targetId: "decision-threshold" }],
    title: { en: "Signal validity", "zh-Hant": "訊號效度" },
  },
  {
    definition: {
      en: "Agreement between assigned probabilities and observed frequencies for comparable predictions about the same outcome.",
      "zh-Hant":
        "針對同一結果所作、彼此可比較的預測中，預測機率與實際發生頻率的一致程度。",
    },
    domain: "measurement",
    id: "calibration",
    relations: [{ kind: "enables", targetId: "decision-threshold" }],
    title: { en: "Calibration", "zh-Hant": "機率校準" },
  },
  {
    definition: {
      en: "The point at which the estimated benefit of changing course justifies the cost under a specified decision rule.",
      "zh-Hant":
        "在指定的決策規則下，改採其他做法的估計效益足以負擔其代價的臨界點。",
    },
    domain: "decision-making",
    id: "decision-threshold",
    relations: [{ kind: "depends-on", targetId: "signal-validity" }],
    title: { en: "Decision threshold", "zh-Hant": "決策門檻" },
  },
  {
    definition: {
      en: "Information from a credible comparison that helps estimate what would have happened under a different action.",
      "zh-Hant":
        "透過可信的比較取得的資訊，用來估計若採取另一種行動會發生什麼。",
    },
    domain: "decision-making",
    id: "counterfactual-evidence",
    relations: [{ kind: "enables", targetId: "calibration" }],
    title: { en: "Counterfactual evidence", "zh-Hant": "反事實證據" },
  },
  {
    definition: {
      en: "The degree to which a shared representation makes local activity visible and comparable to people coordinating from elsewhere.",
      "zh-Hant":
        "共用的呈現方式能在多大程度上讓遠端協調者看見並比較各地的實際工作。",
    },
    domain: "measurement",
    id: "legibility",
    relations: [{ kind: "enables", targetId: "polycentric-governance" }],
    title: { en: "Legibility", "zh-Hant": "可辨識性" },
  },
  {
    definition: {
      en: "Context learned through participation in a particular setting, including details that standardized reports omit.",
      "zh-Hant": "參與特定場域的實務所累積的脈絡，包括標準化報表省略的細節。",
    },
    domain: "governance",
    id: "local-knowledge",
    relations: [{ kind: "enables", targetId: "accountable-override" }],
    title: { en: "Local knowledge", "zh-Hant": "在地知識" },
  },
  {
    definition: {
      en: "A widening gap between a target measure and the outcome it stands for, often because the target changes people’s behavior.",
      "zh-Hant":
        "考核指標與它所代表的結果逐漸偏離，常見原因是指標成為目標後改變了人的行為。",
    },
    domain: "measurement",
    id: "proxy-distortion",
    relations: [
      { kind: "undermines", targetId: "legibility" },
      { kind: "undermines", targetId: "signal-validity" },
    ],
    title: { en: "Proxy distortion", "zh-Hant": "代理指標失真" },
  },
  {
    definition: {
      en: "Governance across multiple decision centers with room for local action and arrangements for resolving shared problems.",
      "zh-Hant":
        "由多個決策中心共同治理，各自保有採取在地行動的空間，也有處理共同問題的協調安排。",
    },
    domain: "governance",
    id: "polycentric-governance",
    relations: [{ kind: "depends-on", targetId: "local-knowledge" }],
    title: { en: "Polycentric governance", "zh-Hant": "多中心治理" },
  },
  {
    definition: {
      en: "A documented exception to a default rule with a named decision maker, a defined scope, and a review or expiry point.",
      "zh-Hant":
        "對預設規則作出的書面例外，須載明決策者、適用範圍，以及檢討或到期時間。",
    },
    domain: "governance",
    id: "accountable-override",
    relations: [
      { kind: "constrains", targetId: "proxy-distortion" },
      { kind: "enables", targetId: "polycentric-governance" },
    ],
    title: { en: "Accountable override", "zh-Hant": "可追責的例外處理" },
  },
];
