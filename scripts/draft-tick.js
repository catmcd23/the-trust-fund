// Keeps draft leagues moving when nobody has the app open:
// makes any overdue auto-picks, and finishes every draft once the premiere starts.
// Run by .github/workflows/draft-tick.yml every 30 minutes until the premiere (plus one run after).
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { catchUp } from '../js/draft.js';
import { SEASON } from '../js/data.js';

// Every draft is finished at the premiere; a day later there's nothing left to do.
if (Date.now() > new Date(SEASON.lockAt).getTime() + 24 * 3600e3) {
  console.log('The premiere has passed: no drafts left to run. You can disable this workflow.');
  process.exit(0);
}

const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT secret is missing.');
initializeApp({ credential: cert(JSON.parse(sa)) });
const db = getFirestore();

const nowMs = Date.now();
const snap = await db.collection('leagues').where('mode', '==', 'draft').get();
let moved = 0;
for (const doc of snap.docs) {
  await db.runTransaction(async (tx) => {
    const fresh = await tx.get(doc.ref);
    const draft = fresh.data()?.draft;
    if (draft?.status !== 'drafting') return;
    const res = catchUp(draft, nowMs);
    if (!res.made) return;
    tx.update(doc.ref, { draft: res.draft });
    moved += res.made;
    console.log(`${fresh.data().name}: ${res.made} auto-pick(s)${res.draft.status === 'done' ? ', draft finished' : ''}`);
  });
}
console.log(`Checked ${snap.size} draft league(s), made ${moved} auto-pick(s).`);
