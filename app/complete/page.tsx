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

export default function CompletePage() {
  // sessionStorage 只能在 client 讀取，掛載後才取，避免 SSR/client 不一致
  const [conditionId, setConditionId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setConditionId(sessionStorage.getItem("pilotCondition"));
    setMounted(true);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="max-w-lg space-y-4 text-center">
        <h1 className="text-xl font-semibold text-gray-800">感謝您的參與！</h1>
        <p className="text-sm leading-relaxed text-gray-600">
          {mounted ? buildDebrief(conditionId) : " "}
        </p>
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
