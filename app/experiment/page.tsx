"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CONDITIONS,
  getPilotQuestions,
  MOCK_RESPONSES,
  type Condition,
} from "@/lib/config";

interface Message {
  role: "agent" | "user";
  text: string;
}

// 固定結尾句（不由 AI 生成，確保每位受試者結尾一致）
const FINAL_CLOSING = "那今天的對談因為時間關係就先到這邊，謝謝你的分享！";

function ExperimentContent({ conditionId }: { conditionId: string }) {
  const router = useRouter();
  const condition: Condition = CONDITIONS[conditionId] || CONDITIONS["ai-high"];
  const isHuman = condition.agent === "human";
  const participantId = "";
  const questions = getPilotQuestions(conditionId);

  const [phase, setPhase] = useState<"instruction" | "connecting" | "chat" | "done">("instruction");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [turnIndex, setTurnIndex] = useState(0);
  const [canType, setCanType] = useState(false);
  const [connectingStep, setConnectingStep] = useState(0);

  const chatHistoryRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);

  // 真人組專用：模擬連線過程的階段文字
  const connectingSteps = [
    "正在建立連線⋯",
    `正在等待 ${condition.agentName} 上線⋯`,
    "已連線",
  ];

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastKeyWasEnter = useRef(false);
  const messagesRef = useRef<Message[]>([]);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    messagesRef.current = messages;
    scrollToBottom();
  }, [messages, typing]);

  // 真人組：依字數模擬打字時間（含隨機停頓），AI 組固定短延遲
  const simulateTyping = useCallback(
    (text: string, onDone: () => void) => {
      setTyping(true);
      setCanType(false);

      if (isHuman) {
        // 字數越多打越久：約 60ms/字，最短 2.5s，最長 9s
        const baseDelay = Math.min(Math.max(text.length * 60, 2500), 9000);
        const totalDelay = baseDelay + Math.random() * 800;

        // 30% 無停頓、50% 一次停頓、20% 兩次停頓
        const pauseCount = Math.random() < 0.3 ? 0 : Math.random() < 0.7 ? 1 : 2;
        let cumulativePause = 0;

        for (let i = 0; i < pauseCount; i++) {
          const pauseAt = (Math.random() * 0.6 + 0.1) * totalDelay + cumulativePause;
          const pauseDuration = 700 + Math.random() * 800;
          setTimeout(() => setTyping(false), pauseAt);
          setTimeout(() => setTyping(true), pauseAt + pauseDuration);
          cumulativePause += pauseDuration;
        }

        setTimeout(() => {
          setTyping(false);
          onDone();
        }, totalDelay + cumulativePause);
      } else {
        // AI：固定 1–2 秒
        setTimeout(() => {
          setTyping(false);
          onDone();
        }, 1000 + Math.random() * 1000);
      }
    },
    [isHuman]
  );

  const addAgentMessage = useCallback(
    (text: string, onDone?: () => void) => {
      simulateTyping(text, () => {
        setMessages((prev) => [...prev, { role: "agent", text }]);
        setCanType(true);
        setTimeout(() => inputRef.current?.focus(), 100);
        onDone?.();
      });
    },
    [simulateTyping]
  );

  // 依序送出一連串訊息（多個對話框），用於開場白或拆成多則的回應
  // 不用 useCallback：函式會遞迴呼叫自己，包成 useCallback 在新版 eslint-plugin-react-hooks 下會被判定為提前存取
  function sendMessageSequence(texts: string[], index: number, onDone: () => void) {
    if (index >= texts.length) {
      onDone();
      return;
    }
    const text = texts[index];
    simulateTyping(text, () => {
      setMessages((prev) => [...prev, { role: "agent", text }]);
      if (index < texts.length - 1) {
        setTimeout(() => sendMessageSequence(texts, index + 1, onDone), 800);
      } else {
        onDone();
      }
    });
  }

  // 依序送出多個對話框，結束後開放受試者輸入
  const addAgentMessages = useCallback(
    (texts: string[], onDone?: () => void) => {
      sendMessageSequence(texts, 0, () => {
        setCanType(true);
        setTimeout(() => inputRef.current?.focus(), 100);
        onDone?.();
      });
    },
    [sendMessageSequence]
  );

  // 依序送開場訊息，接著直接送出第一題並開放受試者作答
  const beginChat = useCallback(() => {
    setPhase("chat");
    sendMessageSequence(condition.greetings, 0, () => {
      setTimeout(() => {
        chatHistoryRef.current.push({ role: "assistant", content: questions[0] });
        addAgentMessage(questions[0]);
      }, 800);
    });
  }, [sendMessageSequence, condition.greetings, addAgentMessage, questions]);

  // 開始對話：真人組先跑連線等待動畫，AI 組直接進入對話
  const startChat = () => {
    if (!isHuman) {
      beginChat();
      return;
    }

    setPhase("connecting");
    setConnectingStep(0);

    const stepDurations = [1300, 1900, 900];
    let cumulative = 0;
    stepDurations.forEach((duration, i) => {
      if (i === 0) return;
      cumulative += stepDurations[i - 1];
      setTimeout(() => setConnectingStep(i), cumulative);
    });
    const totalDelay = stepDurations.reduce((a, b) => a + b, 0);
    setTimeout(beginChat, totalDelay);
  };

  const handleSend = () => {
    const text = input.trim();
    if (!text || typing || !canType) return;

    setMessages((prev) => [...prev, { role: "user", text }]);
    setInput("");

    // 立即鎖住輸入，顯示 loading 狀態
    setCanType(false);
    setTyping(true);

    // 將使用者答案存入對話紀錄
    chatHistoryRef.current.push({ role: "user", content: text });
    const currentQ = questionIndex;
    const currentTurnIndex = turnIndex;

    const saveAndNavigate = () => {
      fetch("/api/conversation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId, condition: conditionId, messages: messagesRef.current }),
      }).catch(() => {});
      router.push("/survey");
    };

    const advanceQuestion = () => {
      if (currentQ < questions.length - 1) {
        const nextQ = currentQ + 1;
        setTurnIndex(0);
        setTimeout(() => {
          chatHistoryRef.current.push({ role: "assistant", content: questions[nextQ] });
          addAgentMessages(["那我們先繼續下一題！", questions[nextQ]], () => { setQuestionIndex(nextQ); });
        }, 1200);
      } else {
        // 三題都答完：AI 簡短回應後，送出固定結尾句，再停留一段時間跳問卷頁
        setTimeout(() => {
          addAgentMessages([FINAL_CLOSING], () => {
            setTimeout(saveAndNavigate, 5000);
          });
        }, 1000);
      }
    };

    const afterResponse = (responseText: string, hasFollowUp: boolean) => {
      chatHistoryRef.current.push({ role: "assistant", content: responseText });
      setTimeout(() => {
        addAgentMessages([responseText], () => {
          if (hasFollowUp) {
            setTurnIndex(1);
          } else {
            advanceQuestion();
          }
        });
      }, 300);
    };

    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conditionId, questionIndex: currentQ, turnIndex: currentTurnIndex, history: chatHistoryRef.current }),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        setTyping(false);
        const responseText = data.ok && data.response ? data.response : (MOCK_RESPONSES[conditionId]?.[currentQ]?.[0] ?? "謝謝你的分享。");
        const hasFollowUp = data.ok ? (data.hasFollowUp ?? false) : false;
        afterResponse(responseText, hasFollowUp);
      })
      .catch(() => {
        setTyping(false);
        const fallbackTexts = (MOCK_RESPONSES[conditionId] || MOCK_RESPONSES["ai-high"])[currentQ];
        chatHistoryRef.current.push({ role: "assistant", content: fallbackTexts.join(" ") });
        setTimeout(() => {
          addAgentMessages(fallbackTexts, () => advanceQuestion());
        }, 300);
      });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (lastKeyWasEnter.current) {
        lastKeyWasEnter.current = false;
        handleSend();
      } else {
        lastKeyWasEnter.current = true;
      }
    } else {
      lastKeyWasEnter.current = false;
    }
  };

  // 指導語頁面
  if (phase === "instruction") {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-lg space-y-6 rounded-2xl bg-white p-8 shadow-sm">
          <div className="text-center">
            {condition.agentAvatar.startsWith("/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={condition.agentAvatar}
                alt={condition.agentName}
                width={80}
                height={80}
                className="mx-auto rounded-full object-cover"
              />
            ) : (
              <span className="text-4xl">{condition.agentAvatar}</span>
            )}
            <h2 className="mt-3 text-lg font-semibold text-gray-800">
              {condition.agentName}
            </h2>
          </div>
          <div className="rounded-xl bg-gray-50 p-5 text-sm leading-relaxed text-gray-600">
            {condition.instruction}
          </div>
          <button
            onClick={startChat}
            className="w-full rounded-xl bg-blue-600 py-3 text-white font-medium transition hover:bg-blue-700"
          >
            開始對話
          </button>
        </div>
      </div>
    );
  }

  // 連線等待頁面（真人組專用）
  if (phase === "connecting") {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-lg space-y-6 rounded-2xl bg-white p-8 text-center shadow-sm">
          <div className="relative mx-auto h-20 w-20">
            <span className="absolute inset-0 animate-ping rounded-full bg-blue-200 opacity-75" />
            {condition.agentAvatar.startsWith("/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={condition.agentAvatar}
                alt={condition.agentName}
                width={80}
                height={80}
                className="relative h-20 w-20 rounded-full object-cover"
              />
            ) : (
              <span className="relative flex h-20 w-20 items-center justify-center text-4xl">
                {condition.agentAvatar}
              </span>
            )}
          </div>
          <div>
            <p className="text-sm text-gray-500">{connectingSteps[connectingStep]}</p>
            <div className="mt-3 flex justify-center gap-1">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400" style={{ animationDelay: "0ms" }} />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400" style={{ animationDelay: "150ms" }} />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 對話介面
  return (
    <div className="flex h-screen flex-col bg-gray-50">
      {/* 頂部欄 */}
      <div className="flex items-center gap-3 border-b bg-white px-4 py-3">
        {condition.agentAvatar.startsWith("/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={condition.agentAvatar}
            alt={condition.agentName}
            width={40}
            height={40}
            className="rounded-full object-cover"
          />
        ) : (
          <span className="text-2xl">{condition.agentAvatar}</span>
        )}
        <div>
          <p className="font-medium text-gray-800">{condition.agentName}</p>
        </div>
      </div>

      {/* 指導語提示橫幅（常駐，提醒受試者此次對談的情境） */}
      <div className="border-b border-amber-100 bg-amber-50 px-4 py-2.5">
        <p className="mx-auto max-w-3xl text-xs leading-relaxed text-amber-800">
          {condition.instruction}
        </p>
      </div>

      {/* 訊息區 */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-blue-500 text-white"
                  : "bg-white text-gray-700 shadow-sm"
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {typing && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
              <div className="flex gap-1">
                <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: "0ms" }} />
                <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: "150ms" }} />
                <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 輸入區 */}
      <div className="border-t bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onKeyDown={handleKeyDown}
            placeholder={canType ? "輸入你的回答⋯⋯（按兩次 Enter 送出）" : "請稍候⋯⋯"}
            disabled={!canType || typing}
            rows={1}
            className="flex-1 resize-none rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:border-blue-300 focus:outline-none disabled:bg-gray-50 disabled:text-gray-400 max-h-40 overflow-y-auto"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || !canType || typing}
            className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm text-white transition hover:bg-blue-700 disabled:bg-gray-300"
          >
            送出
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ExperimentPage() {
  const router = useRouter();
  const [conditionId, setConditionId] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  // 從 sessionStorage 讀取分組，不再經由網址傳遞，避免在網址列洩漏條件
  useEffect(() => {
    const c = sessionStorage.getItem("pilotCondition");
    if (c && CONDITIONS[c]) setConditionId(c);
    setChecked(true);
  }, []);

  // 沒有有效分組（例如直接開網址進來）→ 導回首頁重新分配
  useEffect(() => {
    if (checked && !conditionId) router.replace("/");
  }, [checked, conditionId, router]);

  if (!conditionId) {
    return <div className="flex min-h-screen items-center justify-center text-gray-400">載入中⋯⋯</div>;
  }
  return <ExperimentContent conditionId={conditionId} />;
}
