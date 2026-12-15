import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "@/lib/firebaseAdmin";
import { RESERVATION_COLLECTION } from "@/lib/config";

const VALID_CONDITIONS = ["ai-high", "ai-low"];

export async function POST(request: Request) {
  const body = await request.json();
  const { condition, evalRatings, normRatings, reservationId } = body;

  if (
    typeof condition !== "string" ||
    !VALID_CONDITIONS.includes(condition) ||
    !Array.isArray(evalRatings) ||
    !Array.isArray(normRatings)
  ) {
    return NextResponse.json({ ok: false, error: "invalid payload" }, { status: 400 });
  }

  const record = {
    condition,
    evalRatings, // 評價情境操弄確認量表（7 題）
    normRatings, // 自我呈現規範約束量表（6 題，皆正向計分）
    timestamp: FieldValue.serverTimestamp(),
  };

  const db = getDb();
  await db.collection("survey-responses").add(record);

  // 完成問卷 → 將此次保留標記為 completed（永久佔一個名額，供 assign 計算配額）。
  // 若沒有帶 reservationId（極少數，例如舊流程或直接進入），補一筆已完成紀錄確保計數正確。
  if (typeof reservationId === "string" && reservationId) {
    await db.collection(RESERVATION_COLLECTION).doc(reservationId).set(
      { condition, completed: true, completedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );
  } else {
    await db.collection(RESERVATION_COLLECTION).add({
      condition,
      completed: true,
      reservedAt: FieldValue.serverTimestamp(),
      completedAt: FieldValue.serverTimestamp(),
    });
  }

  return NextResponse.json({ ok: true });
}
