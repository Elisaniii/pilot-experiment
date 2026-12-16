import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

// 匯出完成頁選填的領取禮券 email（gift-emails-pilot3）成 CSV。
const root = process.cwd();
const outputFile = path.join(root, "data", "gift-emails.csv");

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const databaseId = process.env.FIRESTORE_DATABASE_ID;

const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);

function csvEscape(value) {
  const str = String(value ?? "");
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

const snap = await db.collection("gift-emails-pilot3").get();
const rows = snap.docs.map((doc) => {
  const d = doc.data();
  const ts = d.timestamp?.toDate ? d.timestamp.toDate().toISOString() : "";
  return { email: d.email ?? "", condition: d.condition ?? "", timestamp: ts };
});
rows.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

const header = ["email", "condition", "timestamp"];
const csv =
  [header.join(","), ...rows.map((r) => [r.email, r.condition, r.timestamp].map(csvEscape).join(","))].join("\n") + "\n";

await mkdir(path.join(root, "data"), { recursive: true });
await writeFile(outputFile, csv, "utf-8");

console.log(`已匯出 ${rows.length} 筆領取禮券 email 至 ${outputFile}`);
if (rows.length > 0) {
  console.log("\n── email 清單 ──");
  rows.forEach((r) => console.log(`${r.email}  (${r.condition})`));
}
