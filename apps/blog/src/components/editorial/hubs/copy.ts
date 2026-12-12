import type { LocalizedText } from "@/lib/editorial/model";

export const copy = {
  concepts: { en: "Concept Maps", "zh-TW": "概念地圖" },
  connections: { en: "Connections", "zh-TW": "概念連結" },
  domainIndex: { en: "Concept domains", "zh-TW": "概念領域" },
  emptyConcepts: { en: "No concepts found.", "zh-TW": "找不到概念。" },
  emptyEssays: { en: "No essays available.", "zh-TW": "目前沒有文章。" },
  emptyPaths: {
    en: "No reading paths available.",
    "zh-TW": "目前沒有閱讀路徑。",
  },
  emptySources: {
    en: "No cited sources available.",
    "zh-TW": "目前沒有引用來源。",
  },
  essays: { en: "Essays", "zh-TW": "長篇文章" },
  explore: { en: "Explore the journal", "zh-TW": "探索期刊" },
  featured: { en: "Featured essays", "zh-TW": "精選文章" },
  filterConcepts: { en: "Filter concepts by title", "zh-TW": "依標題篩選概念" },
  incoming: { en: "Linked from", "zh-TW": "連入的概念" },
  moreEssays: { en: "More essays", "zh-TW": "更多文章" },
  notes: { en: "Browse all wiki notes", "zh-TW": "瀏覽所有維基筆記" },
  outgoing: { en: "Links to", "zh-TW": "連出的概念" },
  paths: { en: "Reading Paths", "zh-TW": "閱讀路徑" },
  questions: { en: "Open Questions", "zh-TW": "開放問題" },
  readingList: { en: "Reading List", "zh-TW": "閱讀清單" },
  shelf: { en: "Your Shelf", "zh-TW": "你的書架" },
  shelfIntro: {
    en: "Open your saved articles and reading history.",
    "zh-TW": "查看已儲存的文章與閱讀紀錄。",
  },
  sources: { en: "Sources cited in the wiki", "zh-TW": "維基引用的來源" },
  uncategorized: { en: "Uncategorized", "zh-TW": "未分類" },
} satisfies Record<string, LocalizedText>;

export const journalLinks = [
  { href: "/essays", label: copy.essays },
  { href: "/concepts", label: copy.concepts },
  { href: "/paths", label: copy.paths },
  { href: "/questions", label: copy.questions },
  { href: "/reading-list", label: copy.readingList },
];
