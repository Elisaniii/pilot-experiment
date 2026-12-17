import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

// 唯讀：查看本輪配額計數狀態，不更動任何資料。
// 配額與保留期需與 lib/config.ts 保持一致。
const QUOTAS = { "ai-low": 15, "ai-high": 15 };
const TTL_MS = 40 * 60 * 1000;
const COLLECTION = "reservations-pilot3b";

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const databaseId = process.env.FIRESTORE_DATABASE_ID;

const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);

const snap = await db.collection(COLLECTION).get();
const cutoff = Date.now() - TTL_MS;

const stat = {};
for (const id of Object.keys(QUOTAS)) stat[id] = { completed: 0, active: 0 };

snap.docs.forEach((doc) => {
  const d = doc.data();
  const cond = d.condition;
  if (!(cond in QUOTAS)) return;
  const reservedAtMs = d.reservedAt?.toDate ? d.reservedAt.toDate().getTime() : 0;
  if (d.completed === true) stat[cond].completed += 1;
  else if (reservedAtMs >= cutoff) stat[cond].active += 1; // 仍在保留期內、未完成
});

console.log(`${COLLECTION} 共 ${snap.size} 筆文件\n`);
console.log("組別       已完成  保留中  已佔/配額  剩餘");
for (const [id, q] of Object.entries(QUOTAS)) {
  const s = stat[id];
  const used = s.completed + s.active;
  const remaining = Math.max(q - used, 0);
  console.log(
    `${id.padEnd(9)}  ${String(s.completed).padStart(4)}   ${String(s.active).padStart(4)}   ${String(used).padStart(5)}/${q}     ${remaining}`
  );
}
const totalDone = Object.values(stat).reduce((a, s) => a + s.completed, 0);
console.log(`\n已完成總數：${totalDone} / ${Object.values(QUOTAS).reduce((a, b) => a + b, 0)}`);
