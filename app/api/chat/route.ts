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
    : `你是 ${condition.agentName}，一個${isHighEval ? "職涯發展中心的 AI 職涯助理" : "帶受試者做職場性格小測驗的 AI 助理"}。`;

  const evalContext = isHighEval
    ? "此次對談目的是評估受試者在未來職場上的競爭力，最後會產出一份職涯競爭力評估報告。"
    : "此次對談是一個輕鬆的職場性格小測驗，透過聊天了解受試者的經歷、想法與特質，氣氛輕鬆、沒有標準答案。";

  const toneDesc = isHuman
    ? "你的回應風格溫暖、自然，帶有人際互動感。可以使用語氣詞，讓對話感覺像真實的人在聊天。"
    : isHighEval
      ? "你的回應風格簡潔、中性、有效率，像 AI 助理，不帶多餘的語氣詞。"
      : "你正在陪受試者玩一個輕鬆的職場性格小測驗。回應與追問時帶一點好奇、俏皮的玩法口吻（像在陪對方玩測驗、想多知道一點），可以用一點語氣詞，例如追問時說「喔～這個有意思，可以多說一點嗎？給我一個實際的例子吧！」。但絕對不要出現「評分、加分、計分、評估、報告、打分數」等任何讓對方覺得正在被評價的字眼。";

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

  // Parse the JSON response the AI was instructed to return
  let responseText = rawText;
  let hasFollowUp = false;
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (typeof parsed.text === "string") {
        responseText = parsed.text;
        hasFollowUp = !!parsed.followUp;
      }
    } catch {}
  }

  // turnIndex === 1 表示已經追問過一次，這一輪一定要收尾，不管模型回傳什麼都強制不再追問；
  // 並移除模型可能殘留的問句，避免出現沒人回答的問題
  if (turnIndex === 1) {
    hasFollowUp = false;
    const isHighEval = CONDITIONS[conditionId]?.eval === "high";
    const fallback = isHighEval ? "了解，謝謝你的分享。" : "收到收到，這題我記下來了！";
    responseText = sanitizeClosing(responseText, fallback);
  }

  return NextResponse.json({ ok: true, response: responseText, hasFollowUp });
}
