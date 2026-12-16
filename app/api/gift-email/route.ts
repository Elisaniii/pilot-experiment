import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "@/lib/firebaseAdmin";

// 完成頁選填的領取禮券 email，存入 gift-emails-pilot3。
// 有帶 reservationId 時用它當 doc id（避免同一人重複送出造成多筆）。
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const body = await request.json();
  const { email, condition, reservationId } = body;

  if (typeof email !== "string" || !EMAIL_RE.test(email.trim())) {
    return NextResponse.json({ ok: false, error: "invalid email" }, { status: 400 });
  }

  const record = {
    email: email.trim(),
    condition: typeof condition === "string" ? condition : "",
    timestamp: FieldValue.serverTimestamp(),
  };

  const db = getDb();
  if (typeof reservationId === "string" && reservationId) {
    await db.collection("gift-emails-pilot3").doc(reservationId).set(record, { merge: true });
  } else {
    await db.collection("gift-emails-pilot3").add(record);
  }

  return NextResponse.json({ ok: true });
}
