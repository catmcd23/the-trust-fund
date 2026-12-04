// Data layer. Two backends with the same interface:
//  - Firebase (Auth + Firestore) once js/firebase-config.js is filled in
//  - Demo mode (this browser's localStorage) until then, so the site can be clicked through
//
// No analytics, no cookies set by this site.

import { firebaseConfig } from './firebase-config.js';
import { PLAYERS } from './data.js';

// Demo mode: no Firebase config yet, or ?demo on a local copy (http://localhost:8000/?demo).
const LOCAL = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
export const DEMO = !firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('YOUR_') ||
  (LOCAL && new URLSearchParams(globalThis.location?.search).has('demo'));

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
      const provider = new A.GoogleAuthProvider();
      try {
        await A.signInWithPopup(auth, provider);
      } catch (e) {
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
          await A.signInWithRedirect(auth, provider);
        } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
          throw e;
        }
      }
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
    // Admin only (teams are private): used to rebuild the leaderboard.
    async listTeams() {
      const q = await F.getDocs(F.collection(db, 'teams'));
      return q.docs.map((x) => ({ uid: x.id, ...x.data() }));
    },
    // Admin: every league (for counts), and renaming or hiding a team.
    async listLeagues() {
      const q = await F.getDocs(F.collection(db, 'leagues'));
      return q.docs.map((x) => ({ id: x.id, ...x.data() }));
    },
    moderateTeam: (uid, changes) => F.updateDoc(d('teams', uid), changes),
    deleteLeague: (id) => F.deleteDoc(d('leagues', id)),
    // ---- Weekly poll ----
    async getPoll(week) {
      const s = await F.getDoc(d('polls', String(week)));
      return s.exists() ? s.data() : { counts: {}, total: 0 };
    },
    async getMyVote(week, uid) {
      const s = await F.getDoc(F.doc(db, 'polls', String(week), 'votes', uid));
      return s.exists() ? s.data().choice : null;
    },
    async vote(week, uid, choice) {
      const b = F.writeBatch(db);
      b.set(F.doc(db, 'polls', String(week), 'votes', uid), { choice, at: Date.now() });
      b.set(d('polls', String(week)), { counts: { [choice]: F.increment(1) }, total: F.increment(1) }, { merge: true });
      await b.commit();
    },
    // Admin: also remove a deleted draft league's standings and members' draft captains.
    async deleteLeagueExtras(id) {
      const q = await F.getDocs(F.query(F.collection(db, 'draftTeams'), F.where('leagueId', '==', id)));
      await Promise.all([...q.docs.map((x) => F.deleteDoc(x.ref)), F.deleteDoc(d('leagueBoards', id))]);
    },

    // All episode results live in one document, so each visit costs one read.
    async getResults() {
      const s = await F.getDoc(d('results', 's5'));
      const data = s.exists() ? s.data() : {};
      return { episodes: data.episodes || {}, season: data.season || {}, traitors: data.traitors || [] };
    },
    saveResults: (results) => F.setDoc(d('results', 's5'), results),
    // The admin rebuilds this after each episode; everyone else reads one document.
    async getLeaderboard() {
      const s = await F.getDoc(d('leaderboard', 's5'));
      return s.exists() ? s.data() : { rows: [] };
    },
    saveLeaderboard: (board) => F.setDoc(d('leaderboard', 's5'), board),
    // Snapshots of each team that other players may see after teams lock (admin writes).
    async savePublicTeams(map) {
      const entries = Object.entries(map);
      for (let i = 0; i < entries.length; i += 400) {
        const batch = F.writeBatch(db);
        for (const [uid, snap] of entries.slice(i, i + 400)) batch.set(d('publicTeams', uid), snap);
        await batch.commit();
      }
    },
    async getPublicTeam(uid) {
      const s = await F.getDoc(d('publicTeams', uid));
      return s.exists() ? s.data() : null;
    },

    async createLeague(uid, name, myName, mode = 'classic', pickHours = 8) {
      const data = { name, ownerUid: uid, members: [uid], names: { [uid]: myName }, createdAt: F.serverTimestamp() };
      if (mode === 'draft') Object.assign(data, { mode: 'draft', draft: { status: 'waiting', pickHours } });
      const ref = await F.addDoc(F.collection(db, 'leagues'), data);
      return ref.id;
    },
    // ---- Draft leagues ----
    setDraft: (id, draft) => F.updateDoc(d('leagues', id), { draft }),
    // Applies a pick only if nobody else picked first (two phones auto-picking at once).
    async draftTransaction(id, expectPickNo, change) {
      return F.runTransaction(db, async (tx) => {
        const ref = d('leagues', id);
        const snap = await tx.get(ref);
        const draft = snap.data()?.draft;
        if (!draft || draft.pickNo !== expectPickNo) return false;
        const next = change(draft);
        if (!next) return false;
        tx.update(ref, { draft: next });
        return true;
      });
    },
    setSwaps: (id, swaps) => F.updateDoc(d('leagues', id), { swaps }),
    async getDraftCaptains(leagueId, uid) {
      const s = await F.getDoc(d('draftTeams', `${leagueId}_${uid}`));
      return s.exists() ? s.data().captains || {} : {};
    },
    saveDraftCaptains: (leagueId, uid, captains) =>
      F.setDoc(d('draftTeams', `${leagueId}_${uid}`), { leagueId, uid, captains, updatedAt: F.serverTimestamp() }, { merge: true }),
    async listDraftLeagues() {
      const q = await F.getDocs(F.query(F.collection(db, 'leagues'), F.where('mode', '==', 'draft')));
      return q.docs.map((x) => ({ id: x.id, ...x.data() }));
    },
    async listDraftCaptains(leagueId) {
      const q = await F.getDocs(F.query(F.collection(db, 'draftTeams'), F.where('leagueId', '==', leagueId)));
      return Object.fromEntries(q.docs.map((x) => [x.data().uid, x.data().captains || {}]));
    },
    saveLeagueBoard: (id, board) => F.setDoc(d('leagueBoards', id), board),
    async getLeagueBoard(id) {
      const s = await F.getDoc(d('leagueBoards', id));
      return s.exists() ? s.data() : null;
    },
    async getLeague(id) {
      const s = await F.getDoc(d('leagues', id));
      return s.exists() ? { id, ...s.data() } : null;
    },
    joinLeague: (id, uid, myName) =>
      F.updateDoc(d('leagues', id), { members: F.arrayUnion(uid), [`names.${uid}`]: myName }),
    leaveLeague: (id, uid) =>
      F.updateDoc(d('leagues', id), { members: F.arrayRemove(uid), [`names.${uid}`]: F.deleteField() }),
    renameInLeague: (id, uid, myName) => F.updateDoc(d('leagues', id), { [`names.${uid}`]: myName }),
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
    async listLeagues() { return Object.entries(db.leagues).map(([id, l]) => ({ id, ...l })); },
    async moderateTeam(uid, changes) { Object.assign(db.teams[uid], changes); commit(); },
    async deleteLeague(id) { delete db.leagues[id]; commit(); },
    async getPoll(week) {
      const p = db.polls?.[week];
      // Demo: a few pretend votes so the results bar has something to show.
      return p || { counts: {}, total: 0 };
    },
    async getMyVote(week, uid) { return db.pollVotes?.[`${week}_${uid}`] || null; },
    async vote(week, uid, choice) {
      db.pollVotes = { ...(db.pollVotes || {}), [`${week}_${uid}`]: choice };
      db.polls = db.polls || {};
      const fake = { 'cody-simpson': 3, 'kristin-chenoweth': 2, 'jag-bains': 4, 'bianca-del-rio': 1 };
      const p = db.polls[week] || { counts: { ...fake }, total: 10 };
      p.counts[choice] = (p.counts[choice] || 0) + 1; p.total += 1;
      db.polls[week] = p; commit();
    },
    async deleteLeagueExtras(id) {
      for (const k of Object.keys(db.draftTeams || {})) if (k.startsWith(id + '_')) delete db.draftTeams[k];
      if (db.leagueBoards) delete db.leagueBoards[id];
      commit();
    },

    async getResults() { return { episodes: db.episodes, season: db.season, traitors: db.traitors || [] }; },
    async saveResults(r) { db.episodes = r.episodes; db.season = r.season; db.traitors = r.traitors || []; commit(); },
    async getLeaderboard() { return db.leaderboard || { rows: [] }; },
    async saveLeaderboard(board) { db.leaderboard = board; commit(); },
    async savePublicTeams(map) { db.publicTeams = { ...(db.publicTeams || {}), ...map }; commit(); },
    async getPublicTeam(uid) { return db.publicTeams?.[uid] || null; },

    async createLeague(uid, name, myName, mode = 'classic', pickHours = 8) {
      const id = 'demo-' + Math.random().toString(36).slice(2, 8);
      db.leagues[id] = { name, ownerUid: uid, members: [uid], names: { [uid]: myName } };
      if (mode === 'draft') Object.assign(db.leagues[id], { mode: 'draft', draft: { status: 'waiting', pickHours } });
      commit();
      return id;
    },
    async setDraft(id, draft) { db.leagues[id].draft = draft; commit(); },
    async draftTransaction(id, expectPickNo, change) {
      const draft = db.leagues[id]?.draft;
      if (!draft || draft.pickNo !== expectPickNo) return false;
      const next = change(draft);
      if (!next) return false;
      db.leagues[id].draft = next; commit(); return true;
    },
    async setSwaps(id, swaps) { db.leagues[id].swaps = swaps; commit(); },
    async getDraftCaptains(leagueId, uid) { return db.draftTeams?.[`${leagueId}_${uid}`]?.captains || {}; },
    async saveDraftCaptains(leagueId, uid, captains) { db.draftTeams = { ...(db.draftTeams || {}), [`${leagueId}_${uid}`]: { leagueId, uid, captains } }; commit(); },
    async listDraftLeagues() { return Object.entries(db.leagues).filter(([, l]) => l.mode === 'draft').map(([id, l]) => ({ id, ...l })); },
    async listDraftCaptains(leagueId) {
      return Object.fromEntries(Object.values(db.draftTeams || {}).filter((t) => t.leagueId === leagueId).map((t) => [t.uid, t.captains || {}]));
    },
    async saveLeagueBoard(id, board) { db.leagueBoards = { ...(db.leagueBoards || {}), [id]: board }; commit(); },
    async getLeagueBoard(id) { return db.leagueBoards?.[id] || null; },
    // Demo only: add pretend friends to a draft league so it can be drafted alone.
    async addDemoMembers(id) {
      const l = db.leagues[id];
      for (const [uid, name] of [['demo-maya', 'Maya R.'], ['demo-dev', 'Dev']]) {
        if (!l.members.includes(uid) && l.members.length < 4) { l.members.push(uid); l.names = { ...(l.names || {}), [uid]: name }; }
      }
      commit();
    },
    async getLeague(id) { return db.leagues[id] ? { id, ...db.leagues[id] } : null; },
    async joinLeague(id, uid, myName) {
      const l = db.leagues[id];
      if (l && !l.members.includes(uid)) { l.members.push(uid); l.names = { ...(l.names || {}), [uid]: myName }; }
      commit();
    },
    async leaveLeague(id, uid) {
      const l = db.leagues[id];
      if (l) { l.members = l.members.filter((m) => m !== uid); delete (l.names || {})[uid]; }
      commit();
    },
    async renameInLeague(id, uid, myName) { const l = db.leagues[id]; if (l) l.names = { ...(l.names || {}), [uid]: myName }; commit(); },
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
    leagues: {
      'demo-groupchat': {
        name: 'Group Chat League', ownerUid: 'demo-maya', members: Object.keys(teams),
        names: Object.fromEntries(Object.entries(teams).map(([uid, t]) => [uid, t.displayName])),
      },
    },
    episodes: {},
    season: {},
  };
}
