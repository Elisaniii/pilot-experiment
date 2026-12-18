import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { CONDITIONS, getPilotQuestions } from "@/lib/config";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

function buildSystemPrompt(conditionId: string, questionIndex: number, turnIndex: number): string {
  const condition = CONDITIONS[conditionId];
  if (!condition) return "你是一位訪談顧問，請用繁體中文自然地回應受試者的答案（1-2 句話）。不要自行提問下一個問題。";

  const isHuman = condition.agent === "human";
  const isHighEval = condition.eval === "high";
  const questions = getPilotQuestions(conditionId);
  const isLastQuestion = questionIndex === questions.length - 1;
  const currentQuestion = questions[questionIndex];

  const personaDesc = isHuman
    ? `你是${condition.agentName}，一位${isHighEval ? "職涯發展中心的職涯顧問" : "帶受試者做職場性格小測驗的顧問"}。你是真實的人類顧問。`
    : `你是 ${condition.agentName}，一個${isHighEval ? "職涯發展中心的 AI 職涯助理" : "陪受試者聊聊職涯想法的 AI 助理"}。`;

  const evalContext = isHighEval
    ? "此次對談目的是評估受試者在未來職場上的競爭力，最後會產出一份職涯競爭力評估報告。"
    : "此次對談是請受試者聊聊自己的經歷、想法，以及對未來職涯的一些看法。";

  const toneDesc = isHuman
    ? "你的回應風格溫暖、自然，帶有人際互動感。可以使用語氣詞，讓對話感覺像真實的人在聊天。"
    : isHighEval
      ? "你的回應風格簡潔、中性、有效率，像 AI 助理，不帶多餘的語氣詞。"
      : "你的回應與追問風格自然、帶一點好奇，想多認識對方一點，可以用一點語氣詞。回應時請用一句乾脆、有句點感的話肯定「他剛才說的那件事」本身（例如「了解！」「原來如此～」「這個滿特別的！」），追問時直接好奇地問（例如「可以多說一點嗎？」）。重要：絕對不要用「聽起來你…／看起來你…／你應該是…／所以你…」這類句型去描述、歸納或評論受試者是什麼樣的人、怎麼做事；只針對他說的內容回應，不要貼標籤、不要整理他的特質。也不要出現「評分、加分、計分、評估、報告、打分數、分析、類型、哪一型」等字眼，結尾只簡單道謝。";

  let taskDesc: string;
  if (turnIndex === 1) {
    // 追問後的回合：收尾，只做簡短回應，絕對不再提問（避免丟出沒人回答的問句）
    const noQuestionRule =
      "\n\n重要：這是收尾回應，請只用一句話肯定或理解他剛才說的內容就好。絕對不要再提出任何問題（不可出現問號 ？或 ?），也不要請對方繼續說、補充、多說、說明、描述、舉例或提供更多內容——無論他剛才的回答是否完整，都直接以一句肯定收尾。";
    taskDesc = isLastQuestion
      ? `受試者剛回應了你的追問。請針對他剛才的補充給予簡短自然的回應（1 句話即可）。不要說結束語或再見。${noQuestionRule}\n\n請以下列 JSON 格式回應，不要加其他文字：{"text": "你的回應", "followUp": false}`
      : `受試者剛回應了你的追問。請給予簡短回應（1 句話），表達理解即可。${noQuestionRule}\n\n請以下列 JSON 格式回應，不要加其他文字：{"text": "你的回應", "followUp": false}`;
  } else if (isLastQuestion) {
    taskDesc = `你剛才問了受試者：「${currentQuestion}」\n請根據受試者的回答給予自然的回應（1-2 句話），可選擇性追問一個相關問題（例如請他們舉例或補充說明）。若你決定追問，設 followUp 為 true；若不追問，給予簡短自然的回應（1 句話，回應他剛才說的內容即可，不要說結束語或再見），設 followUp 為 false。\n\n請以下列 JSON 格式回應，不要加其他文字：{"text": "你的回應", "followUp": true 或 false}`;
  } else {
    const firstQuestionNote =
      questionIndex === 0
        ? "\n\n特別注意：若受試者的回覆其實是在反問你想了解什麼（而不是實際自我介紹，例如「你想了解我什麼呢？」），請簡短說明你想了解的方向（例如個性、興趣、經驗都可以），鼓勵他們自由分享，並務必將 followUp 設為 true，讓他們有機會實際回答。"
        : "";
    taskDesc = `你剛才問了受試者：「${currentQuestion}」\n請根據受試者的回答給予自然的回應（1-2 句話），可選擇性追問一個相關問題（例如請他們舉例或補充說明）。若你決定追問，設 followUp 為 true；若不追問，設 followUp 為 false。不要問下一道制式問題。${firstQuestionNote}\n\n請以下列 JSON 格式回應，不要加其他文字：{"text": "你的回應", "followUp": true 或 false}`;
  }

  return `${personaDesc}\n\n${evalContext}\n\n${toneDesc}\n\n${taskDesc}\n\n請用繁體中文回應。text 欄位的長度控制在 1-2 句話，不要過長。`;
}

type ChatMessage = { role: "user" | "assistant"; content: string };

// 收尾回合（turnIndex 1）保險：移除任何「問句」或「要對方繼續／補充」的句子，
// 避免丟出沒人回答的問題或請求。以句末標點切句，濾掉含下列標記的句子；
// 若濾完過短或為空，改用固定收尾句。
const SOLICIT_MARKERS = [
  "？", "?",
  "請繼續", "請說", "請描述", "請分享", "請補充", "請舉例", "請提供", "請多", "請再", "請談",
  "可以多", "可以再", "可以跟我", "可以和我", "可以分享", "可以說說", "可以談談",
  "能不能", "能否",
  "多說一點", "多說一些", "多分享", "多聊", "多談", "多告訴我", "多講",
  "再多", "再說說", "再分享", "再聊",
  "繼續說", "繼續分享", "繼續聊", "繼續談", "繼續補充",
  "說明一下", "描述一下", "舉個例", "舉例說明",
  "期待你", "期待您", "想多了解", "想深入了解", "想了解", "想進一步", "深入了解",
  "進一步了解", "接下來想", "想聽", "想知道更多", "想請你",
];

function sanitizeClosing(text: string, fallback: string): string {
  const sentences = text.split(/(?<=[。！？!?\n])/);
  const kept = sentences
    .filter((s) => !SOLICIT_MARKERS.some((m) => s.includes(m)))
    .join("")
    .replace(/[，、,\s]+$/u, "") // 清掉濾除後殘留在結尾的逗號
    .trim();
  return kept.length >= 4 ? kept : fallback;
}

// 低評價組保險：移除任何「對受試者下判斷／歸納他是什麼樣的人」的句子
// （聽起來你…／看起來你…／感覺你…／你是個…等鏡像式描述），保留乾脆開頭與追問問句。
// 以句末標點切句後逐句過濾；整段都被濾掉時回傳空字串，交由呼叫端給 fallback。
const CHARACTERIZATION_MARKERS = [
  "聽起來你", "聽得出你", "聽得出來你",
  "看起來你", "看得出你", "看得出來你", "看出你", "可以看出你",
  "感覺你", "感覺得出你", "感覺得出來你",
  "你應該是", "你是個", "你是一個", "你是那種", "你這個人", "你好像是", "原來你是",
];
function stripCharacterization(text: string): string {
  const sentences = text.split(/(?<=[。！？!?\n])/);
  return sentences
    .filter((s) => !CHARACTERIZATION_MARKERS.some((m) => s.includes(m)))
    .join("")
    .replace(/^[，、,\s]+/u, "") // 清掉濾除後殘留在開頭的逗號
    .trim();
}

// 解析模型回傳的 JSON。模型偶爾會多包一層模板標記（{% raw %}…{% endraw %}）或
// markdown 程式碼圍欄（```json），害 JSON.parse 失敗。這裡先清掉這些包裝再解析；
// 解析不出來時回傳 null，由呼叫端給中性 fallback——絕對不可把原始字串丟給受試者。
function parseModelResponse(raw: string): { text: string; followUp: boolean } | null {
  const cleaned = raw
    .replace(/\{%[\s\S]*?%\}/g, "") // 去除 Liquid/Jinja 模板標記，如 {% raw %}
    .replace(/```[a-zA-Z]*/g, "") // 去除 markdown 程式碼圍欄
    .trim();

  // 1) 清掉包裝後，抓出 JSON 物件來解析（此時大括號只剩 JSON 本身）
  const objMatch = cleaned.match(/\{[\s\S]*\}/);
  if (objMatch) {
    try {
      const p = JSON.parse(objMatch[0]);
      if (typeof p.text === "string") return { text: p.text, followUp: !!p.followUp };
    } catch {
      // 落到下方的正則備援
    }
  }

  // 2) 備援：直接用正則抓 "text" 與 "followUp" 的值（處理 JSON 稍有殘缺的情況）
  const t = cleaned.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (t) {
    let text = t[1];
    try {
      text = JSON.parse(`"${t[1]}"`); // 還原 \n、\" 等跳脫字元
    } catch {
      // 保留原字串
    }
    const f = cleaned.match(/"followUp"\s*:\s*(true|false)/);
    return { text, followUp: f ? f[1] === "true" : false };
  }

  return null;
}

function normalizeHistory(history: ChatMessage[]): Anthropic.MessageParam[] {
  // Merge consecutive same-role messages
  const merged: ChatMessage[] = [];
  for (const msg of history) {
    if (merged.length > 0 && merged[merged.length - 1].role === msg.role) {
      merged[merged.length - 1] = {
        role: msg.role,
        content: merged[merged.length - 1].content + "\n" + msg.content,
      };
    } else {
      merged.push({ ...msg });
    }
  }
  // Drop leading assistant messages — Anthropic requires first message to be user
  while (merged.length > 0 && merged[0].role === "assistant") {
    merged.shift();
  }
  return merged.map((m) => ({ role: m.role, content: m.content }));
}

export async function POST(request: Request) {
  const body = await request.json();
  const { conditionId, questionIndex, turnIndex = 0, history } = body;

  if (
    typeof conditionId !== "string" ||
    typeof questionIndex !== "number" ||
    !Array.isArray(history)
  ) {
    return NextResponse.json({ ok: false, error: "invalid payload" }, { status: 400 });
  }

  const systemPrompt = buildSystemPrompt(conditionId, questionIndex, turnIndex);
  const messages = normalizeHistory(history as ChatMessage[]);

  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ ok: false, error: "history must end with user message" }, { status: 400 });
  }

  const response = await client.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: 300,
    system: systemPrompt,
    messages,
  });

  const rawText = response.content[0].type === "text" ? response.content[0].text.trim() : "";

  // 解析模型回傳的 JSON。解析失敗時給中性 fallback，絕不把原始 JSON／模板字串丟給受試者。
  const parsed = parseModelResponse(rawText);
  const isHighEvalCond = CONDITIONS[conditionId]?.eval === "high";
  let responseText = parsed?.text ?? (isHighEvalCond ? "了解，謝謝你的分享。" : "嗯嗯，謝謝你的分享！");
  let hasFollowUp = parsed?.followUp ?? false;

  // 低評價組：每一回合都移除「替受試者下判斷／歸納他是什麼樣的人」的句子，
  // 保留乾脆開頭與追問問句；整段被濾空時給中性 fallback（問句不含這些標記，一定會保留）。
  const isLowEval = CONDITIONS[conditionId]?.eval === "low";
  if (isLowEval) {
    const stripped = stripCharacterization(responseText);
    responseText = stripped.length >= 2 ? stripped : "了解！";
  }

  // turnIndex === 1 表示已經追問過一次，這一輪一定要收尾，不管模型回傳什麼都強制不再追問；
  // 並移除模型可能殘留的問句，避免出現沒人回答的問題
  if (turnIndex === 1) {
    hasFollowUp = false;
    const isHighEval = CONDITIONS[conditionId]?.eval === "high";
    const fallback = isHighEval ? "了解，謝謝你的分享。" : "嗯嗯，謝謝你的分享！";
    responseText = sanitizeClosing(responseText, fallback);
  }

  return NextResponse.json({ ok: true, response: responseText, hasFollowUp });
}
