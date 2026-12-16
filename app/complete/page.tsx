"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CONDITIONS } from "@/lib/config";

// 依情境給對應的 debrief：差別僅在「原本允諾會提供的東西」那一句。
function buildDebrief(conditionId: string | null): string {
  const promised =
    conditionId && CONDITIONS[conditionId]?.eval === "high"
      ? "報告摘要"
      : "職場性格類型";
  return `在前面所提到對談後會提供的${promised}，在本次前導研究中不會產生。完整的研究目的會在資料蒐集完畢後再進行說明，也請您暫時不要與他人討論本研究的內容與流程。`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CompletePage() {
  // sessionStorage 只能在 client 讀取，掛載後才取，避免 SSR/client 不一致
  const [conditionId, setConditionId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const [email, setEmail] = useState("");
  const [emailStatus, setEmailStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    setConditionId(sessionStorage.getItem("pilotCondition"));
    setMounted(true);
  }, []);

  const submitEmail = async () => {
    const value = email.trim();
    if (!EMAIL_RE.test(value) || emailStatus === "saving") return;
    setEmailStatus("saving");
    try {
      const res = await fetch("/api/gift-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: value,
          condition: sessionStorage.getItem("pilotCondition") ?? "",
          reservationId: sessionStorage.getItem("pilotReservationId") ?? "",
        }),
      });
      if (!res.ok) throw new Error("submit failed");
      setEmailStatus("saved");
    } catch {
      setEmailStatus("error");
    }
  };

  const emailValid = EMAIL_RE.test(email.trim());

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="max-w-lg space-y-4 text-center">
        <h1 className="text-xl font-semibold text-gray-800">感謝您的參與！</h1>
        <p className="text-sm leading-relaxed text-gray-600">
          {mounted ? buildDebrief(conditionId) : " "}
        </p>

        {/* 選填：領取禮券的 email */}
        <div className="rounded-xl bg-gray-50 p-5 text-left">
          <p className="text-sm font-medium text-gray-700">領取參與禮券（選填）</p>
          <p className="mt-1 text-xs leading-relaxed text-gray-500">
            若願意領取參與禮券，請留下你的 email，我們會用來寄送禮券；不填寫也不影響你完成本研究。
          </p>
          {emailStatus === "saved" ? (
            <p className="mt-3 text-sm text-green-600">已收到你的 email，謝謝！</p>
          ) : (
            <div className="mt-3 flex items-stretch gap-2">
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailStatus === "error") setEmailStatus("idle");
                }}
                placeholder="your@email.com"
                className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-blue-300 focus:outline-none"
              />
              <button
                onClick={submitEmail}
                disabled={!emailValid || emailStatus === "saving"}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white transition hover:bg-blue-700 disabled:bg-gray-300"
              >
                {emailStatus === "saving" ? "送出中⋯" : "送出"}
              </button>
            </div>
          )}
          {emailStatus === "error" && (
            <p className="mt-2 text-xs text-red-500">送出失敗，請確認網路後再試一次。</p>
          )}
        </div>

        <p className="text-sm text-gray-500">前導實驗已完成，你可以關閉此頁面。</p>
        <Link
          href="/"
          onClick={() => {
            // 清掉本次分組與保留，讓同一裝置的下一位受試者重新分配
            sessionStorage.removeItem("pilotCondition");
            sessionStorage.removeItem("pilotReservationId");
          }}
          className="inline-block rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          重新開始
        </Link>
      </div>
    </div>
  );
}
