import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "@/lib/firebaseAdmin";
import { QUOTAS, RESERVATION_COLLECTION, RESERVATION_TTL_MS } from "@/lib/config";

// 前導三（改版後新一輪）：配額制 ＋ 名額預扣分配。兩組相等配額（QUOTAS，各 15）→ 輪流收、維持平衡。
// 受試者點開始被分配的當下就在 RESERVATION_COLLECTION 新增一筆保留（completed:false）；
// 完成問卷時由 survey 標記 completed:true。計算某組已佔名額 =
// 已完成 ＋ 保留期內未完成者；超過保留期（RESERVATION_TTL_MS）未完成者自動視為釋放。
// 整個「讀取佔用 → 判斷名額 → 寫入保留」包在 transaction 內，避免多人同時送出造成超收。
export async function POST() {
  const db = getDb();
  const cutoff = Date.now() - RESERVATION_TTL_MS;

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(db.collection(RESERVATION_COLLECTION));

    const taken: Record<string, number> = {};
    snap.docs.forEach((doc) => {
      const d = doc.data();
      const cond = d.condition as string | undefined;
      if (!cond || !(cond in QUOTAS)) return;
      const completed = d.completed === true;
      const reservedAtMs = d.reservedAt?.toDate ? d.reservedAt.toDate().getTime() : 0;
      const active = !completed && reservedAtMs >= cutoff; // 仍在保留期內
      if (completed || active) {
        taken[cond] = (taken[cond] ?? 0) + 1;
      }
    });

    // 仍有名額的條件
    const candidates = Object.entries(QUOTAS)
      .map(([id, quota]) => ({ id, quota, used: taken[id] ?? 0 }))
      .filter((c) => c.used < c.quota);

    if (candidates.length === 0) {
      return { full: true as const };
    }

    // 分配給佔用進度（used / quota）最低的那組，相等配額即輪流、維持兩組平衡；同進度隨機
    const minProgress = Math.min(...candidates.map((c) => c.used / c.quota));
    const pool = candidates.filter((c) => c.used / c.quota === minProgress);
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    // 預扣名額：立即寫入一筆保留
    const ref = db.collection(RESERVATION_COLLECTION).doc();
    tx.set(ref, {
      condition: chosen.id,
      completed: false,
      reservedAt: FieldValue.serverTimestamp(),
    });

    return { conditionId: chosen.id, reservationId: ref.id };
  });

  if ("full" in result) {
    return NextResponse.json({ ok: true, full: true });
  }
  return NextResponse.json({ ok: true, conditionId: result.conditionId, reservationId: result.reservationId });
}
