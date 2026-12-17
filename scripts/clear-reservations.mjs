import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const databaseId = process.env.FIRESTORE_DATABASE_ID;

const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);

// 需與 lib/config.ts 的 RESERVATION_COLLECTION 一致
const COLLECTION = "reservations-pilot3b";

const snap = await db.collection(COLLECTION).get();
let n = 0;
for (const doc of snap.docs) {
  await doc.ref.delete();
  n += 1;
}
console.log(`已刪除 ${COLLECTION} 的 ${n} 筆文件（清空測試保留）`);
