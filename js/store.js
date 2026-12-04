// Data layer. Two backends with the same interface:
//  - Firebase (Auth + Firestore) once js/firebase-config.js is filled in
//  - Demo mode (this browser's localStorage) until then, so the site can be clicked through
//
// No analytics, no cookies set by this site.

import { firebaseConfig } from './firebase-config.js';
import { PLAYERS } from './data.js';

export const DEMO = !firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('YOUR_');

let instance;
export async function getStore() {
  if (!instance) instance = DEMO ? demoStore() : await firebaseStore();
  return instance;
}

// In demo mode, ?now=2027-01-25T12:00 pretends it's that time, to test locks and captains.
export function now() {
  const param = DEMO && new URLSearchParams(location.search).get('now');
  return param ? new Date(param) : new Date();
}

// ---- Firebase ------------------------------------------------------------

async function firebaseStore() {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const { initializeApp } = await import(base + 'firebase-app.js');
  const A = await import(base + 'firebase-auth.js');
  const F = await import(base + 'firebase-firestore.js');

  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const d = (...path) => F.doc(db, ...path);

  return {
    demo: false,
    onUser(cb) {
      return A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, name: u.displayName || '' } : null));
    },
    async signIn() {
      await A.signInWithPopup(auth, new A.GoogleAuthProvider());
    },
    signOut: () => A.signOut(auth),

    async getProfile(uid) {
      const s = await F.getDoc(d('users', uid));
      return s.exists() ? s.data() : null;
    },
    confirmAge: (uid) => F.setDoc(d('users', uid), { ageConfirmedAt: F.serverTimestamp() }, { merge: true }),
    async isAdmin(uid) {
      try { return (await F.getDoc(d('admins', uid))).exists(); } catch { return false; }
    },

    async getTeam(uid) {
      const s = await F.getDoc(d('teams', uid));
      return s.exists() ? { uid, ...s.data() } : null;
    },
    async saveTeam(uid, team, isNew) {
      const data = { ...team, updatedAt: F.serverTimestamp() };
      if (isNew) data.createdAt = F.serverTimestamp();
      await F.setDoc(d('teams', uid), data, { merge: true });
    },
    updateTeam: (uid, patch) => F.updateDoc(d('teams', uid), { ...patch, updatedAt: F.serverTimestamp() }),
    async listTeams() {
      const q = await F.getDocs(F.collection(db, 'teams'));
      return q.docs.map((x) => ({ uid: x.id, ...x.data() }));
    },

    async getResults() {
      const [eps, season] = await Promise.all([F.getDocs(F.collection(db, 'episodes')), F.getDoc(d('season', 's5'))]);
      const episodes = {};
      eps.forEach((x) => { episodes[x.id] = x.data(); });
      return { episodes, season: season.exists() ? season.data() : {} };
    },
    saveEpisode: (n, data) => F.setDoc(d('episodes', String(n)), data),
    deleteEpisode: (n) => F.deleteDoc(d('episodes', String(n))),
    saveSeason: (data) => F.setDoc(d('season', 's5'), data),

    async createLeague(uid, name) {
      const ref = await F.addDoc(F.collection(db, 'leagues'), {
        name, ownerUid: uid, members: [uid], createdAt: F.serverTimestamp(),
      });
      return ref.id;
    },
    async getLeague(id) {
      const s = await F.getDoc(d('leagues', id));
      return s.exists() ? { id, ...s.data() } : null;
    },
    joinLeague: (id, uid) => F.updateDoc(d('leagues', id), { members: F.arrayUnion(uid) }),
    leaveLeague: (id, uid) => F.updateDoc(d('leagues', id), { members: F.arrayRemove(uid) }),
    async myLeagues(uid) {
      const q = await F.getDocs(F.query(F.collection(db, 'leagues'), F.where('members', 'array-contains', uid)));
      return q.docs.map((x) => ({ id: x.id, ...x.data() }));
    },
  };
}

// ---- Demo (localStorage) -------------------------------------------------

function demoStore() {
  const KEY = 'trust-fund-demo';
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); }
  };
  const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage off */ } };
  let db = load();
  const listeners = new Set();
  const emit = () => listeners.forEach((cb) => cb(db.user));
  const commit = () => save(db);

  return {
    demo: true,
    onUser(cb) { listeners.add(cb); setTimeout(() => cb(db.user), 0); return () => listeners.delete(cb); },
    async signIn() { db.user = { uid: 'demo-you', name: 'You' }; commit(); emit(); },
    async signOut() { db.user = null; commit(); emit(); },
    async getProfile(uid) { return db.profiles[uid] || null; },
    async confirmAge(uid) { db.profiles[uid] = { ageConfirmedAt: new Date().toISOString() }; commit(); },
    async isAdmin() { return true; },

    async getTeam(uid) { return db.teams[uid] ? { uid, ...db.teams[uid] } : null; },
    async saveTeam(uid, team) { db.teams[uid] = { ...(db.teams[uid] || {}), ...team }; commit(); },
    async updateTeam(uid, patch) { db.teams[uid] = { ...db.teams[uid], ...patch }; commit(); },
    async listTeams() { return Object.entries(db.teams).map(([uid, t]) => ({ uid, ...t })); },

    async getResults() { return { episodes: db.episodes, season: db.season }; },
    async saveEpisode(n, data) { db.episodes[n] = data; commit(); },
    async deleteEpisode(n) { delete db.episodes[n]; commit(); },
    async saveSeason(data) { db.season = data; commit(); },

    async createLeague(uid, name) {
      const id = 'demo-' + Math.random().toString(36).slice(2, 8);
      db.leagues[id] = { name, ownerUid: uid, members: [uid] };
      commit();
      return id;
    },
    async getLeague(id) { return db.leagues[id] ? { id, ...db.leagues[id] } : null; },
    async joinLeague(id, uid) { const l = db.leagues[id]; if (l && !l.members.includes(uid)) l.members.push(uid); commit(); },
    async leaveLeague(id, uid) { const l = db.leagues[id]; if (l) l.members = l.members.filter((m) => m !== uid); commit(); },
    async myLeagues(uid) {
      return Object.entries(db.leagues).filter(([, l]) => l.members.includes(uid)).map(([id, l]) => ({ id, ...l }));
    },
    reset() { localStorage.removeItem(KEY); location.reload(); },
  };
}

// Demo rivals so the leaderboards aren't empty.
function seed() {
  const byTier = (t) => PLAYERS.filter((p) => p.tier === t).map((p) => p.id);
  const rival = (name, offset) => ({
    displayName: name,
    picks: Object.fromEntries([1, 2, 3, 4, 5].map((t) => [t, byTier(t)[(offset + t) % byTier(t).length]])),
    winnerPick: byTier(4)[offset % 4],
    captains: {},
    replacements: [],
  });
  const teams = { 'demo-maya': rival('Maya R.', 0), 'demo-dev': rival('Dev', 1), 'demo-jordan': rival('Jordan K.', 2) };
  return {
    user: null,
    profiles: {},
    teams,
    leagues: { 'demo-groupchat': { name: 'Group Chat League', ownerUid: 'demo-maya', members: Object.keys(teams) } },
    episodes: {},
    season: {},
  };
}
