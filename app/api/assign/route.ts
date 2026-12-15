import { NextResponse } from "next/server";
import { getDb } from "@/lib/firebaseAdmin";
import { QUOTAS, ALLOCATION_DOC } from "@/lib/config";

// 前導三：配額制分配。本輪目標 ai-low 15、ai-high 6（見 lib/config QUOTAS）。
// 受試者完成問卷時才於 allocation/ALLOCATION_DOC +1，據此把新受試者分到
// 「完成進度最落後」的那組，維持配額比例；某組額滿即不再分到，兩組皆滿回傳 full。
export async function POST() {
  const db = getDb();

  const countsDoc = await db.collection("allocation").doc(ALLOCATION_DOC).get();
  const counts = (countsDoc.exists ? countsDoc.data() : {}) as Record<string, number>;

  // 仍有名額的條件
  const candidates = Object.entries(QUOTAS)
    .map(([id, quota]) => ({ id, quota, done: counts[id] ?? 0 }))
    .filter((c) => c.done < c.quota);

  // 兩組都收滿了
  if (candidates.length === 0) {
    return NextResponse.json({ ok: true, full: true });
  }

  // 分配給完成進度（done / quota）最低的那組，維持 15:6 的比例；同進度隨機
  const minProgress = Math.min(...candidates.map((c) => c.done / c.quota));
  const pool = candidates.filter((c) => c.done / c.quota === minProgress);
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  return NextResponse.json({ ok: true, conditionId: chosen.id });
}
