import type { Essay } from "./schemas";

export const essays: Essay[] = [
  {
    bibliography: ["simon-1955", "kahneman-klein-2009"],
    conceptIds: [
      "bounded-rationality",
      "signal-validity",
      "calibration",
      "decision-threshold",
      "counterfactual-evidence",
    ],
    id: "when-a-signal-earns-trust",
    readingTimeMinutes: { en: 4, "zh-Hant": 4 },
    revision: {
      date: "2026-12-12",
      note: { en: "First edition.", "zh-Hant": "初版。" },
      version: 1,
    },
    sections: [
      {
        id: "the-decision",
        paragraphs: [
          {
            id: "the-queue-alert",
            text: {
              en: "At 9:15 a support lead sees the queue rise from forty tickets to sixty. She can pull a specialist away from investigating a failing payment flow or wait for the next update. Both actions carry a cost, and the dashboard will show only the outcome of the action she chooses. A week later everyone will remember whether the queue cleared. Few people will remember which alternatives were still plausible at 9:15. A useful alert has to help at that earlier moment.",
              "zh-Hant":
                "上午九點十五分，客服主管看到待處理案件從四十件升到六十件。她可以把正在調查付款故障的同事調來支援，也可以等下一次更新。兩種做法都有代價，而儀表板只會顯示實際採取行動後的結果。一週後，大家記得的是案件最後有沒有清完。至於九點十五分還有哪些合理選項，恐怕沒多少人記得。警示必須在那個當下就能幫上忙。",
            },
          },
          {
            id: "name-the-choice",
            sourceIds: ["simon-1955"],
            text: {
              en: "Simon’s account of bounded rationality starts from limits on search and computation. For the lead, that means defining a choice she can actually make before the numbers move again. Ask whether capacity will be insufficient for the next hour under the staffing already scheduled. Record the horizon and the available action alongside the alert. A better estimate of tomorrow’s backlog may be more accurate in the abstract and still arrive too late to inform today’s staffing choice.",
              "zh-Hant":
                "賽蒙對有限理性的解釋，從搜尋資訊與運算能力的限制出發。對客服主管來說，第一步是界定一個能在數字再次變動前做出的決定。問題可以是：照目前班表，接下來一小時的人力夠不夠？把預測的時間範圍與可採取的行動一併記在警示上。明天的積案量即使估得更準，也可能來不及幫助今天調度人力。",
            },
          },
        ],
        title: { en: "Name the decision", "zh-Hant": "先說清楚要做的決定" },
      },
      {
        id: "where-feedback-comes-from",
        paragraphs: [
          {
            id: "useful-regularity",
            sourceIds: ["kahneman-klein-2009"],
            text: {
              en: "Kahneman and Klein agree that skilled intuition can develop when an environment has learnable regularities and people have opportunities to learn them. A weekday influx after a billing run may meet those conditions. An unprecedented outage that changes both demand and the composition of tickets probably will not. Label the operating conditions in which the alert was evaluated. A single score averaged across normal shifts and outages can conceal the very situation in which the lead most needs a reliable cue.",
              "zh-Hant":
                "卡尼曼與克萊因同意：環境若有可學習的規律，人也有機會從回饋中學習，就可能形成專業直覺。平日固定批次出帳後湧入的案件，或許符合這些條件。前所未見的故障若同時改變案件數量與類型，情況就不同。應標明警示是在什麼條件下評估的。把平日與故障時段混成一個平均分數，可能剛好掩蓋主管最需要可靠線索的情境。",
            },
          },
          {
            id: "feedback-after-action",
            text: {
              en: "If the lead moves two people and the queue clears, that observation belongs to a staffed shift. It cannot settle what the original roster would have achieved. Record the forecast before the decision, the intervention and its timing, and the outcome at the original horizon. For routine cases where the cost of waiting is acceptable, a scheduled comparison across comparable shifts can teach more than a collection of remembered wins. When waiting would impose too much cost, keep the comparison explicitly unresolved.",
              "zh-Hant":
                "主管調來兩個人之後清完案件，這是加派人力後的結果，無法判定原本的班表能不能做到同樣的事。應記下決策前的預測、介入的內容與時間，以及原定觀察時點的結果。如果是例行狀況，等待的代價也可接受，可以事先安排條件相近的班次做比較，比靠記憶蒐集成功案例更有學習價值。等待代價太高時，就把另一種做法的結果明確標為未知。",
            },
          },
        ],
        title: {
          en: "Account for the intervention",
          "zh-Hant": "把介入行動算進去",
        },
      },
      {
        id: "act-on-the-estimate",
        paragraphs: [
          {
            id: "cost-threshold",
            illustration: {
              caption: {
                en: "p is the probability of an overload without intervention. C is the cost of acting. L is the loss the action prevents if overload would occur.",
                "zh-Hant":
                  "p 是未介入時發生超載的機率，C 是介入成本，L 是在原本會超載的情況下，介入所能避免的損失。",
              },
              expression: "p × L > C",
              kind: "formula",
            },
            text: {
              en: "Imagine an extra shift costs two staff-hours and prevents a loss equivalent to eight staff-hours whenever the queue would otherwise overload. In this simplified comparison, action has positive expected value above a one-in-four overload probability. At exactly one in four, the expected values tie. The arithmetic assumes the cost is incurred every time the team acts and the benefit occurs only in overload cases. If pulling a specialist also delays a payment repair, include that cost before using the threshold.",
              "zh-Hant":
                "假設加派人力要花兩個工時，而每次原本會超載時，支援都能避免相當於八個工時的損失。在這個簡化的比較中，超載機率高於四分之一，介入的期望淨效益才是正的。機率剛好等於四分之一時，兩種做法的期望值相同。這個算法假設每次介入都會產生成本，只有原本會超載時才有收益。如果調人還會拖延付款故障的修復，就要先把這筆代價算進去。",
            },
          },
          {
            id: "check-calibration",
            text: {
              en: "A threshold is useful only when the probability is interpretable. Compare alerts with similar assigned probabilities across shifts where the relevant outcome can be observed. A well-calibrated group of thirty-percent alerts should see an overload roughly three times in ten over enough comparable observations. Even a calibrated estimate may be too coarse to rank cases well, and a new staffing policy can make its old calibration obsolete. Recheck the estimate and the cost of action separately, since either can move the decision.",
              "zh-Hant":
                "門檻有沒有用，取決於機率能不能解讀。挑出預測機率相近、又能觀察到所需結果的班次比較。若標成三成的警示校準得好，累積足夠多次條件相近的觀察後，超載應大約每十次發生三次。機率就算校準得好，仍可能太粗，無法有效排出案件優先順序。新班表政策也會讓舊校準失效。估計值與行動成本應分開檢查，因為兩者都可能改變決策。",
            },
          },
        ],
        title: { en: "Set an action threshold", "zh-Hant": "訂出行動門檻" },
      },
      {
        id: "keep-a-decision-record",
        paragraphs: [
          {
            id: "review-the-miss",
            text: {
              en: "At the next review, replay the 9:15 decision using only information available at the time. If the alert was ignored, ask whether a staffing change was feasible and who could authorize it. If it fired repeatedly for one billing incident, count the incident once in the review and keep the repeated notifications as a separate measure of interruption. This gives the team two ways to improve: learn from prediction errors, and learn from a decision process that may have had no room to act.",
              "zh-Hant":
                "下次檢討時，只用當時已經取得的資訊，重看九點十五分的決定。如果沒人理會警示，就問當時能不能調動人力、誰有權核准。如果同一次出帳事故引發多則警示，檢討預測時只算一次事故，再用另一個指標衡量重複通知造成的干擾。團隊因此能從兩方面改進：一是修正預測錯誤，二是找出決策流程裡根本無法採取行動的地方。",
            },
          },
        ],
        title: {
          en: "Review the choice as it was made",
          "zh-Hant": "按當時的條件回顧決策",
        },
      },
    ],
    synthesis: {
      en: "Write down the choice, the operating conditions, and the action threshold before the next alert. Save what the intervention changed. The resulting record lets another person judge whether a miss came from an unreliable estimate, a changed cost, or a choice the team could never make.",
      "zh-Hant":
        "下一次警示出現前，先寫下要做的決定、適用條件與行動門檻，並記錄介入改變了什麼。這份紀錄應讓另一個人能分辨，一次失誤是來自估計不可靠、成本改變，還是團隊當時從來沒有能力做出那個選擇。",
    },
    thesis: {
      en: "A signal earns trust when it informs a specific choice, its limits are visible, and the feedback record accounts for the actions it prompted.",
      "zh-Hant":
        "一個訊號要值得信任，必須能支援明確的選擇、清楚交代適用範圍，並在回饋紀錄裡納入它所促成的行動。",
    },
    title: {
      en: "When a Signal Earns Trust",
      "zh-Hant": "訊號何時值得信任",
    },
  },
  {
    bibliography: ["scott-1999", "ostrom-1990", "ostrom-2010"],
    conceptIds: [
      "legibility",
      "local-knowledge",
      "proxy-distortion",
      "polycentric-governance",
      "accountable-override",
    ],
    id: "what-a-dashboard-cannot-govern",
    readingTimeMinutes: { en: 4, "zh-Hant": 4 },
    revision: {
      date: "2026-12-12",
      note: { en: "First edition.", "zh-Hant": "初版。" },
      version: 1,
    },
    sections: [
      {
        id: "what-becomes-visible",
        paragraphs: [
          {
            id: "one-number-two-queues",
            text: {
              en: "Two support teams report a median first response of four hours. One handles password resets, where a response usually completes the job. The other handles disputes, where an acknowledgment may be followed by several days of waiting. The same number gives a regional manager a common starting point. It gives her little basis for moving people between queues. Before changing staffing, she needs to know what the metric treats as a response and where delay accumulates after that event.",
              "zh-Hant":
                "兩個客服團隊的首次回覆時間中位數都是四小時。第一組處理密碼重設，通常回覆一次就能結案。第二組處理爭議，發出確認通知後，客戶可能還要等好幾天。同一個數字給了區域主管共同的比較起點，卻很難單憑它決定該不該跨組調人。調整人力前，她得先弄清楚指標把什麼當成一次回覆，以及回覆後的等待主要發生在哪個環節。",
            },
          },
          {
            id: "the-cost-of-legibility",
            sourceIds: ["scott-1999"],
            text: {
              en: "Scott describes how administrators simplify complicated practices into categories they can see and act on from a distance. A team can borrow that insight without treating a dashboard as equivalent to a state. Track where the simplification enters. The category “waiting for customer” might include a genuine request for more information and an automated message that the customer cannot meaningfully answer. If those cases are grouped, a report can make an internal bottleneck look like a customer delay.",
              "zh-Hant":
                "史考特描述行政管理者如何把複雜的實務簡化為遠端也能辨識與處理的分類。團隊可以借用這個觀察，同時保留企業儀表板與國家治理的尺度差異。先找出簡化發生在哪裡。例如，「等待客戶」可能同時包含確實需要客戶補資料的案件，以及客戶根本無從有效回答的自動通知。若兩類一起統計，報表就可能把內部卡關呈現成客戶拖延。",
            },
          },
        ],
        title: {
          en: "What the dashboard makes visible",
          "zh-Hant": "儀表板讓什麼變得可見",
        },
      },
      {
        id: "choose-the-comparison",
        paragraphs: [
          {
            id: "compare-three-signals",
            illustration: {
              caption: {
                en: "An illustrative comparison of measures for the same queue.",
                "zh-Hant": "同一案件佇列中三項指標的示意比較。",
              },
              headers: [
                { en: "Measure", "zh-Hant": "指標" },
                { en: "Question it answers", "zh-Hant": "可回答的問題" },
              ],
              kind: "table",
              rows: [
                [
                  { en: "Median first reply", "zh-Hant": "首次回覆時間中位數" },
                  {
                    en: "How soon does a typical case hear from us?",
                    "zh-Hant": "一般案件多久會收到第一次回覆？",
                  },
                ],
                [
                  {
                    en: "90th-percentile time to resolution",
                    "zh-Hant": "結案時間第 90 百分位數",
                  },
                  {
                    en: "How long do cases near the slow end take to resolve?",
                    "zh-Hant": "接近最慢端的案件要多久才會結案？",
                  },
                ],
                [
                  {
                    en: "Reopened within seven days",
                    "zh-Hant": "七天內重新開案的比例",
                  },
                  {
                    en: "How often does closure lead back to the queue?",
                    "zh-Hant": "結案後又回到待辦佇列的情況有多常見？",
                  },
                ],
              ],
            },
            text: {
              en: "Start with three measures that answer different questions about the same queue. Define the population each one describes. In a report based on closed tickets, the slowest still-open cases drop out of time-to-resolution estimates. The seven-day reopen fraction also needs cases old enough to have had seven days to return. Record open-case ages and the maturity of the closure cohort alongside the measures. Otherwise a change in which cases qualify can look like a change in service.",
              "zh-Hant":
                "先選三個能回答不同問題的指標，並界定每項指標涵蓋的案件。若報表只用已結案件計算結案時間，拖最久又尚未結案的案件就不會納入。七天內重新開案的比例，也必須以已滿七天的結案案件為分母。呈現這些指標時，也應記下未結案件已等多久，以及有多少結案案件已過完整觀察期。否則，納入條件的變動可能會被誤認成服務品質的變動。",
            },
          },
          {
            id: "watch-the-incentive",
            text: {
              en: "Once first reply becomes a target, a worker can improve the number by sending an acknowledgment earlier. That may be good service when the message clarifies the next step. It may merely shift attention from investigation to message volume. A manager can sample cases from both sides of the target and read the replies with the queue owners. Ask whether the customer learned anything useful and whether the next person had enough context to continue the work.",
              "zh-Hant":
                "首次回覆時間一成為考核目標，承辦人就能靠提早發出確認通知改善數字。若通知說清楚下一步，確實可能改善服務。若只是增加訊息量，也可能讓同事少花時間調查。主管可以在達標和未達標的案件中分別抽樣，與負責團隊一起讀回覆。要問的是：客戶有沒有得到可用的資訊？下一位接手的人有沒有足夠的背景繼續處理？",
            },
          },
        ],
        title: { en: "Choose what to compare", "zh-Hant": "選擇要比較的面向" },
      },
      {
        id: "give-exceptions-an-owner",
        paragraphs: [
          {
            id: "decisions-at-two-levels",
            sourceIds: ["ostrom-1990", "ostrom-2010"],
            text: {
              en: "Ostrom’s studies of self-governance and polycentric arrangements show why decision rights deserve as much attention as reporting. In the support example, keep shared definitions and escalation thresholds at the regional level so teams can coordinate. Give queue owners authority to alter their workflow when local evidence points to a different bottleneck. Choices that affect several queues, such as moving their shared specialist, need a decision forum in which the affected teams can participate.",
              "zh-Hant":
                "奧斯特羅姆對自治與多中心治理的研究，讓我們看到決策權值得和報表受到同等重視。以客服為例，區域層級可以統一定義與通報門檻，方便各組協調。若現場證據顯示真正的瓶頸在其他地方，案件佇列的負責人應有權調整工作流程。跨組調動共用專員等會影響多個團隊的決策，則需要讓各受影響團隊都能參與的協調機制。",
            },
          },
          {
            id: "make-exceptions-reviewable",
            text: {
              en: "Suppose a dispute team wants to suspend its first-reply target for one afternoon while it resolves a batch of related cases. Record who approves the exception, which cases it covers, when it expires, and what evidence will be reviewed afterward. At expiry, inspect both the delayed replies and the batch outcome. If several teams need the same exception, the reporting rule itself may need amendment. A recurring override is evidence about the fit of a rule, even when the individual decisions were all reasonable.",
              "zh-Hant":
                "假設爭議處理團隊想暫停半天的首次回覆目標，好先處理一批相關案件。應記錄誰批准、涵蓋哪些案件、何時到期，以及事後要檢視哪些證據。到期後，同時查看延遲的回覆與那批案件的處理成果。如果好幾組都需要同一種例外，可能就該修訂共同的報表規則。即使每次例外都合理，反覆出現的例外本身也是判斷規則是否合用的證據。",
            },
          },
        ],
        title: {
          en: "Assign ownership for exceptions",
          "zh-Hant": "明確指定例外的負責人",
        },
      },
      {
        id: "review-the-rule",
        paragraphs: [
          {
            id: "learn-across-queues",
            text: {
              en: "Review the reporting rule at the same cadence as the cases that depend on it. Bring one case where the dashboard prompted a helpful intervention and one where it sent attention in the wrong direction. Keep the original metric definitions beside the examples so future readers can reconstruct the comparison. If the regional team revises a definition, mark the date it took effect. The point of a shared measure is to make coordination possible while keeping judgments open to new evidence.",
              "zh-Hant":
                "多常回顧依賴指標做判斷的案件，就多常回顧報表規則。各帶一個例子：一個是儀表板促成有效介入的案件，另一個是它把注意力導向錯處的案件。把原來的指標定義附在案例旁，讓後來的讀者能重建當時的比較。區域團隊如果修訂定義，也要註明生效日期。共用指標的目的，是讓各組可以協作，同時還能根據新證據修正判斷。",
            },
          },
        ],
        title: {
          en: "Review the rule in use",
          "zh-Hant": "回顧規則實際怎麼用",
        },
      },
    ],
    synthesis: {
      en: "Publish the metric definitions, give local teams a route to exercise judgment, and have someone review repeated exceptions. Together these practices let teams compare results and find out when a shared rule needs to change.",
      "zh-Hant":
        "公開指標定義，讓現場團隊有管道行使判斷，並指定負責人回顧反覆出現的例外。團隊因此既能比較結果，也能發現共同規則何時需要調整。",
    },
    thesis: {
      en: "Dashboards can make work comparable across teams. The authority to interpret a measure, grant exceptions, and revise the rule needs an explicit owner.",
      "zh-Hant":
        "儀表板能讓不同團隊的工作可供比較。至於誰有權解讀指標、批准例外與修訂規則，則應明確安排。",
    },
    title: {
      en: "What a Dashboard Cannot Govern",
      "zh-Hant": "儀表板無法治理的事",
    },
  },
];
