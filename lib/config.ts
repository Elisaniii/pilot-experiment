// 實驗條件定義
export type AgentType = "human" | "ai";
export type EvalLevel = "high" | "low";

export interface Condition {
  id: string;
  agent: AgentType;
  eval: EvalLevel;
  label: string;
  agentName: string;
  agentAvatar: string; // emoji placeholder, 正式版換成圖片
  instruction: string;
  greetings: string[]; // 依序送出的開場訊息
}

// 前導一：僅操弄評價情境，互動對象統一為 AI 介面（高評價 / 低評價各一條件）
export const CONDITIONS: Record<string, Condition> = {
  "ai-high": {
    id: "ai-high",
    agent: "ai",
    eval: "high",
    label: "AI × 高評價",
    agentName: "CareerBot",
    agentAvatar: "/robot consultant pic.png",
    instruction:
      "你將與 CareerBot 進行職涯相關的對談。對談過程中，CareerBot 會請你分享自己的經歷、想法與特質。對談結束後，CareerBot 將綜合你的分享，分析並產出你未來在面對職場的職涯競爭力評估報告，包含競爭力評分與優劣勢分析。",
    greetings: [
      "你好，我是 CareerBot，很高興今天能跟你聊聊。",
      "感謝你願意參加這次的對談，我們會透過幾個問題來了解你，過程中不需要緊張，輕鬆地分享就好，那我們開始吧！",
    ],
  },
  "ai-low": {
    id: "ai-low",
    agent: "ai",
    eval: "low",
    label: "AI × 低評價",
    agentName: "CareerBot",
    agentAvatar: "/robot consultant pic.png",
    instruction:
      "接下來你會和 CareerBot 聊聊你的經歷、想法和喜歡的生活方式。你可以順著聊天的過程，自己想想對未來職涯的想法。",
    greetings: [
      "嗨！我是 CareerBot，今天想跟你聊聊你自己，還有你對未來職涯的一些想法。",
      "我會問你幾個問題，想多認識你一點，那我們開始吧！",
    ],
  },
};

// ── 招募配額（前導三・改版後新一輪）──────────────────────────────────
// 本輪目標：總數 20–30、兩組各 10–15、輪流收。
// 配額只設「上限」，兩組相等（各 15 → 總上限 30）；分配挑「已佔/配額」比例最低的組，
// 相等配額即自動輪流、兩組筆數幾乎不會差超過 1。
// 「下限」（總 20、各 10）無法由配額控制，由研究者看 reservation-status 自行決定何時停收。
export const QUOTAS: Record<string, number> = {
  "ai-low": 15,
  "ai-high": 15,
};

// 名額「預扣」機制：點開始被分配當下即佔住名額，避免多人同時做時超收。
// 每筆保留存一份文件（condition / reservedAt / completed）。計算某組已佔名額時 =
// 已完成數 ＋ 仍在保留期內、尚未完成的保留數；超過保留期仍未完成者視為放棄、自動釋放。
// 換 collection 名稱 = 本輪重新計數，不影響先前資料。
// 改版後新一輪改用 pilot3b，從 0 重算；上一輪的 reservations-pilot3 原封保留。
export const RESERVATION_COLLECTION = "reservations-pilot3b";

// 保留期：40 分鐘內未完成問卷的保留會被釋放，名額讓給其他人
export const RESERVATION_TTL_MS = 40 * 60 * 1000;

// 前導實驗的三道題
// 高/低評價問的是同樣三個主題（自我介紹、決策方式、成就感來源），
// 只改「問法」的包裝：高評價偏正式評估感，低評價走輕鬆的職場性格測驗玩法。
export const PILOT_QUESTIONS_HIGH = [
  "請介紹一下你自己，可以包括你的背景、平常的生活、感興趣的事情，或任何你覺得能讓我更認識你的內容。",
  "當你需要做一個重要決定的時候，你通常怎麼進行？",
  "你覺得什麼樣的狀態或成就會讓你覺得自己做得不錯？",
];

export const PILOT_QUESTIONS_LOW = [
  "先來認識一下你吧！平常的你是什麼樣子？生活、興趣，或任何想讓我知道的都可以！",
  "來個情境題：遇到要做重要決定的時候，你通常會怎麼做？",
  "最後一題！什麼樣的時刻，會讓你心裡覺得「這件事我做得還不錯」？",
];

// 依條件取得對應的制式問題組（找不到條件時預設用高評價版）
export function getPilotQuestions(conditionId: string): string[] {
  const condition = CONDITIONS[conditionId];
  return condition?.eval === "low" ? PILOT_QUESTIONS_LOW : PILOT_QUESTIONS_HIGH;
}

// 向後相容：舊的匯入仍可取用（等同高評價版）
export const PILOT_QUESTIONS = PILOT_QUESTIONS_HIGH;

// 假回應（前導實驗用，之後會換成 Claude API）
// 每題回應為一個陣列，陣列中每個字串會拆成獨立的對話框依序送出
export const MOCK_RESPONSES: Record<string, string[][]> = {
  "human-high": [
    ["謝謝你的分享，聽起來你對自己有蠻清楚的認識！", "那我想接著問你下一個問題"],
    ["嗯，我覺得你描述得很具體，這讓我更了解你的思考方式了。我們繼續聊下一個問題吧。"],
    ["很棒的分享！從你的回答可以看出你對自己有一定的期許，這在職涯發展上是很重要的。謝謝你今天的分享，對談就到這裡結束囉。"],
  ],
  "human-low": [
    ["謝謝你的分享，聽起來蠻有趣的！那我們接著聊下一個問題⋯⋯"],
    ["嗯嗯，了解了，每個人的方式都不一樣呢。那我們來看最後一個問題。"],
    ["謝謝你跟我分享這些！聽起來你對生活有自己的一套想法，很不錯。今天的對談就到這邊囉，謝謝你！"],
  ],
  "human-icon-high": [
    ["謝謝你的分享，聽起來你對自己有蠻清楚的認識！", "那我想接著問你下一個問題"],
    ["嗯，我覺得你描述得很具體，這讓我更了解你的思考方式了。我們繼續聊下一個問題吧。"],
    ["很棒的分享！從你的回答可以看出你對自己有一定的期許，這在職涯發展上是很重要的。謝謝你今天的分享，對談就到這裡結束囉。"],
  ],
  "human-icon-low": [
    ["謝謝你的分享，聽起來蠻有趣的！那我們接著聊下一個問題⋯⋯"],
    ["嗯嗯，了解了，每個人的方式都不一樣呢。那我們來看最後一個問題。"],
    ["謝謝你跟我分享這些！聽起來你對生活有自己的一套想法，很不錯。今天的對談就到這邊囉，謝謝你！"],
  ],
  "ai-high": [
    ["謝謝你的分享，聽起來你對自己有蠻清楚的認識！", "那我想接著問你下一個問題"],
    ["嗯，我覺得你描述得很具體，這讓我更了解你的思考方式了。我們繼續聊下一個問題吧。"],
    ["很棒的分享！從你的回答可以看出你對自己有一定的期許，這在職涯發展上是很重要的。謝謝你今天的分享，對談就到這裡結束囉。"],
  ],
  "ai-low": [
    ["謝謝你的分享，聽起來蠻有趣的！那我們接著聊下一個問題⋯⋯"],
    ["嗯嗯，了解了，每個人的方式都不一樣呢。那我們來看最後一個問題。"],
    ["謝謝你跟我分享這些！聽起來你對生活有自己的一套想法，很不錯。今天的對談就到這邊囉，謝謝你！"],
  ],
};

// 事後問卷 — 評價情境操弄確認量表（7 題，7 點 Likert）
export const EVAL_CONTEXT_ITEMS = [
  "在這段對話中，我認為我的表現正在被評估。",
  "我認為這次對話的目的是在評量我的能力或特質。",
  "我認為這次對話會對我產生某種評價結果。",
  "在這段對話中，我覺得對方會對我形成評價。",
  "在這段對話中，我覺得對方在意我說了什麼。",
  "在這段對話中，我覺得對方在觀察我是什麼樣的人。",
  "在這段對話中，我認為對方會根據這段對話對我形成判斷。",
];

// 事後問卷 — 自我呈現規範約束量表（5 題，7 點 Likert，皆為正向計分、無反向題）
// 註：題數 5 同時作為「前導三改版後新一輪」的版本標記 —— 上一輪為 6 題，
// 匯出腳本以題數辨識版本，故新舊兩輪會自動分開、不需額外 round 欄位。
export const SELF_PRESENTATION_ITEMS = [
  "在這個互動對象面前，我覺得不該誇大自己的能力。",
  "在這個互動對象面前，把自己說得比實際更好是不合適的。",
  "在這個互動對象面前，過度強調自己的優勢是不得體的。",
  "在這個互動對象面前，太愛自誇是不恰當的。",
  "在這個互動對象面前，過度強調自己的優點會顯得自大。",
];

export const LIKERT_LABELS = [
  "非常不同意",
  "不同意",
  "有點不同意",
  "普通",
  "有點同意",
  "同意",
  "非常同意",
];

// ── 前導二：互動對象操弄確認 ──────────────────────────────────────────────
// 兩位顧問（同頭像、不同名），先後順序固定：第一段陳顧問、第二段林顧問。
// 哪一位是真人／AI 由 session 隨機決定（advisorOrder），名字不與類型綁定。
export const PILOT2_ADVISORS = [
  { slot: 1, name: "陳顧問", avatar: "/user-icon.png" },
  { slot: 2, name: "林顧問", avatar: "/user-icon.png" },
];

// 第一段對話（陳顧問）題組 A
export const PILOT2_QUESTIONS_A = [
  "當你需要做一個重要決定的時候，你通常怎麼進行？",
  "有沒有什麼事情是你曾經嘗試過，但結果跟預期不一樣的？",
  "你覺得什麼樣的狀態或成就會讓你覺得自己做得不錯？",
];

// 第二段對話（林顧問）題組 B
export const PILOT2_QUESTIONS_B = [
  "你有沒有遇過什麼挑戰或困難的時刻？你當時怎麼應對的？",
  "你在團隊或群體中通常扮演什麼樣的角色？",
  "你在選擇要投入什麼事情的時候，最在意的是什麼？",
];
