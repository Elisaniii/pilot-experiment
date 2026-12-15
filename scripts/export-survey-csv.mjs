import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const root = process.cwd();
const outputFile = path.join(root, "data", "survey-responses.csv");

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const databaseId = process.env.FIRESTORE_DATABASE_ID;

if (!projectId || !clientEmail || !privateKey) {
  console.error(
    "缺少 Firebase 服務帳號環境變數，請確認 .env.local 內有 FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY"
  );
  process.exit(1);
}

const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
// 重要：資料存在具名資料庫（例如 pilot-v2），需帶 databaseId，否則會讀到預設資料庫
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);

function csvEscape(value) {
  const str = String(value ?? "");
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const snapshot = await db.collection("survey-responses").orderBy("timestamp", "asc").get();

// 取有 evalRatings / normRatings 的資料
const all = [];
let skippedLegacy = 0; // 更舊的 ratings 結構
snapshot.docs.forEach((doc) => {
  const data = doc.data();
  if (Array.isArray(data.evalRatings) && Array.isArray(data.normRatings)) {
    all.push({
      condition: data.condition ?? "",
      timestamp: data.timestamp?.toDate ? data.timestamp.toDate().toISOString() : "",
      evalRatings: data.evalRatings,
      normRatings: data.normRatings,
    });
  } else {
    skippedLegacy += 1;
  }
});

if (all.length === 0) {
  console.log(`Firestore（資料庫：${databaseId || "(default)"}）中沒有可匯出的問卷資料。`);
  process.exit(0);
}

// 以「最新一筆的自我呈現題數」為準，只匯出目前版本的資料；題數不同的視為舊版本排除
const currentNormLen = all[all.length - 1].normRatings.length;
const records = all.filter((r) => r.normRatings.length === currentNormLen);
const skippedVersion = all.length - records.length;

const evalLen = Math.max(...records.map((r) => r.evalRatings.length)); // 預期 7
const normLen = Math.max(...records.map((r) => r.normRatings.length)); // 預期 8
const reverseIdx = normLen - 1; // 反向題 = 自我呈現量表最後一題

const header = [
  "timestamp",
  "condition",
  ...Array.from({ length: evalLen }, (_, i) => `eval_${i + 1}`), // 評價情境操弄
  ...Array.from({ length: normLen }, (_, i) => `norm_${i + 1}`), // 自我呈現規範約束
  `norm_${normLen}_reverse`, // 反向題計分後（8 - 原始分）
];

const rows = records.map((r) => {
  const evalScores = Array.from({ length: evalLen }, (_, i) => r.evalRatings[i]?.score ?? "");
  const normScores = Array.from({ length: normLen }, (_, i) => r.normRatings[i]?.score ?? "");
  const rawReverse = r.normRatings[reverseIdx]?.score;
  const reverseScored = typeof rawReverse === "number" ? 8 - rawReverse : "";
  return [r.timestamp, r.condition, ...evalScores, ...normScores, reverseScored].map(csvEscape).join(",");
});

const csv = [header.join(","), ...rows].join("\n") + "\n";
await mkdir(path.join(root, "data"), { recursive: true });
await writeFile(outputFile, csv, "utf-8");

console.log(`已匯出 ${records.length} 筆「目前版本（自我呈現 ${currentNormLen} 題）」資料至 ${outputFile}`);
if (skippedVersion > 0) console.log(`（排除 ${skippedVersion} 筆舊版本資料：自我呈現題數不同）`);
if (skippedLegacy > 0) console.log(`（排除 ${skippedLegacy} 筆更舊的 ratings 結構資料）`);

console.log("\n── 欄位對照 ──");
records[0].evalRatings.forEach((item, i) => console.log(`eval_${i + 1}: ${item.item}`));
records[0].normRatings.forEach((item, i) => {
  const tag = i === reverseIdx ? "（反向題）" : "";
  console.log(`norm_${i + 1}${tag}: ${item.item}`);
});
console.log(`\nnorm_${normLen}_reverse = 8 − norm_${normLen}（反向題計分後，與其他規範題同方向）`);
