// Draft leagues: 2-4 friends snake-draft exclusive teams (one player per tier, nobody shares).
// Pure logic shared by the app, the scheduled draft job and the tests.
//
// league.draft = {
//   status: 'waiting' | 'drafting' | 'done',
//   pickHours,                // time allowed per pick
//   order: [uid],             // random, set when the draft starts
//   pickNo,                   // picks made so far
//   turnUid, turnEndsAt,      // whose turn, and when it auto-picks (ms since epoch)
//   taken: { playerId: uid },
//   teams: { uid: { tier: playerId } },
//   log: [{ uid, id, auto }],
// }
// league.swaps = [{ uid, tier, playerId, fromEpisode }]   // replacements in this league

import { PLAYERS, TIERS, SEASON, playerById } from './data.js';
import { castStatus, isOutBefore, nextEpisode, MAX_REPLACEMENTS, buildLeaderboard } from './scoring.js';

export const DRAFT_MAX = 4;
export const DRAFT_MIN = 2;
export const PICK_HOURS = [1, 4, 8, 12];
export const DEFAULT_PICK_HOURS = 8;
const LOCK_MS = new Date(SEASON.lockAt).getTime();

export const isDraft = (league) => league?.mode === 'draft';
export const totalPicks = (draft) => (draft?.order?.length || 0) * TIERS.length;

// Snake order: 1-2-3-4, 4-3-2-1, 1-2-3-4 ...
export function turnFor(order, pickNo) {
  const n = order.length;
  if (!n) return null;
  const round = Math.floor(pickNo / n);
  const i = pickNo % n;
  return round % 2 === 0 ? order[i] : order[n - 1 - i];
}

export function neededTiers(draft, uid) {
  const mine = draft?.teams?.[uid] || {};
  return TIERS.map((t) => t.id).filter((t) => !mine[t]);
}

export function available(draft, tier) {
  const taken = draft?.taken || {};
  return PLAYERS.filter((p) => p.tier === tier && !taken[p.id]);
}

// The player auto-picked for someone who runs out of time: first tier they still need,
// first available player in it (players are listed in a fixed order in data.js).
export function autoChoice(draft, uid) {
  for (const tier of neededTiers(draft, uid)) {
    const p = available(draft, tier)[0];
    if (p) return p.id;
  }
  return null;
}

const turnDeadline = (nowMs, hours) => Math.min(nowMs + hours * 3600 * 1000, Math.max(LOCK_MS, nowMs));

export function startDraft(league, nowMs, random = Math.random) {
  const members = [...(league.members || [])];
  if (members.length < DRAFT_MIN) return { error: `You need at least ${DRAFT_MIN} players to start.` };
  if (members.length > DRAFT_MAX) return { error: `A draft league holds at most ${DRAFT_MAX} players.` };
  if (nowMs >= LOCK_MS) return { error: 'Drafts have to finish before the premiere.' };
  for (let i = members.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [members[i], members[j]] = [members[j], members[i]];
  }
  const hours = league.draft?.pickHours || DEFAULT_PICK_HOURS;
  return {
    draft: {
      status: 'drafting',
      pickHours: hours,
      order: members,
      pickNo: 0,
      turnUid: members[0],
      turnEndsAt: turnDeadline(nowMs, hours),
      taken: {},
      teams: Object.fromEntries(members.map((u) => [u, {}])),
      log: [],
    },
  };
}

export function applyPick(draft, uid, playerId, nowMs, auto = false) {
  if (draft?.status !== 'drafting') return { error: 'The draft is not running.' };
  if (draft.turnUid !== uid) return { error: "It isn't your turn." };
  const p = playerById[playerId];
  if (!p) return { error: 'Pick a player.' };
  if (draft.taken?.[playerId]) return { error: `${p.name} has already been picked.` };
  if (!neededTiers(draft, uid).includes(p.tier)) return { error: `You already have a tier ${p.tier} player.` };
  const pickNo = draft.pickNo + 1;
  const done = pickNo >= totalPicks(draft);
  const next = done ? null : turnFor(draft.order, pickNo);
  return {
    draft: {
      ...draft,
      pickNo,
      taken: { ...draft.taken, [playerId]: uid },
      teams: { ...draft.teams, [uid]: { ...(draft.teams?.[uid] || {}), [p.tier]: playerId } },
      log: [...(draft.log || []), { uid, id: playerId, auto }],
      turnUid: next,
      turnEndsAt: done ? null : turnDeadline(nowMs, draft.pickHours || DEFAULT_PICK_HOURS),
      status: done ? 'done' : 'drafting',
    },
  };
}

// Make every overdue pick (and, once the premiere starts, every remaining pick).
export function catchUp(draft, nowMs) {
  let d = draft;
  let made = 0;
  while (d?.status === 'drafting' && (nowMs > d.turnEndsAt || nowMs >= LOCK_MS)) {
    const id = autoChoice(d, d.turnUid);
    const res = applyPick(d, d.turnUid, id, nowMs, true);
    if (res.error) break;
    d = res.draft;
    made++;
  }
  return { draft: d, made };
}

// ---- After the draft ------------------------------------------------------

export function draftRosterAt(league, uid, ep) {
  const roster = { ...(league?.draft?.teams?.[uid] || {}) };
  const mine = (league?.swaps || []).filter((s) => s.uid === uid).sort((a, b) => a.fromEpisode - b.fromEpisode);
  for (const s of mine) if (s.fromEpisode <= ep) roster[s.tier] = s.playerId;
  return roster;
}

export function swapsLeft(league, uid) {
  return Math.max(0, MAX_REPLACEMENTS - (league?.swaps || []).filter((s) => s.uid === uid).length);
}

// Players nobody in the league currently has (or is bringing in).
function ownedInLeague(league, ep) {
  const owned = new Set();
  for (const uid of league?.draft?.order || []) {
    Object.values(draftRosterAt(league, uid, ep)).forEach((id) => owned.add(id));
    Object.values(draftRosterAt(league, uid, Infinity)).forEach((id) => owned.add(id));
  }
  return owned;
}

export function draftSwapOptions(league, uid, tier, results, now = new Date()) {
  const ep = nextEpisode(now);
  if (ep === null) return [];
  const status = castStatus(results);
  const owned = ownedInLeague(league, ep);
  return PLAYERS.filter((p) => p.tier === tier && !owned.has(p.id) && !isOutBefore(status, p.id, ep));
}

export function addDraftSwap(league, uid, tier, playerId, results, now = new Date()) {
  const ep = nextEpisode(now);
  if (ep === null) return { error: 'The season is over.' };
  if (swapsLeft(league, uid) === 0) return { error: `You've used all ${MAX_REPLACEMENTS} replacements in this league.` };
  const current = draftRosterAt(league, uid, ep)[tier];
  if (!isOutBefore(castStatus(results), current, ep)) return { error: 'You can only replace a player who is out.' };
  if (!draftSwapOptions(league, uid, tier, results, now).some((p) => p.id === playerId)) {
    return { error: 'Pick someone still in the game that nobody in this league has.' };
  }
  return { swaps: [...(league.swaps || []), { uid, tier, playerId, fromEpisode: ep }] };
}

// A draft team in the shape scoring.js expects. Bonus calls and the winner call come from the
// player's main (Classic) team: they're predictions about the show, so they count everywhere.
export function draftTeamFor(league, uid, { captains = {}, classic = null } = {}) {
  const picks = league?.draft?.teams?.[uid] || {};
  return {
    uid,
    displayName: league?.names?.[uid] || classic?.displayName || 'Player',
    picks,
    replacements: (league?.swaps || []).filter((s) => s.uid === uid).map(({ tier, playerId, fromEpisode }) => ({ tier, playerId, fromEpisode })),
    captains,
    banishCalls: classic?.banishCalls || {},
    murderCalls: classic?.murderCalls || {},
    traitorGuesses: classic?.traitorGuesses || [],
    winnerPick: classic?.winnerPick || null,
  };
}

// Standings for one finished draft league. captainsByUid: { uid: captains } from draftTeams;
// classicByUid: { uid: main team } (for bonus calls and the winner pick).
export function buildLeagueBoard(league, captainsByUid, classicByUid, results, nowIso = new Date().toISOString()) {
  if (league?.draft?.status !== 'done') return null;
  const teams = league.draft.order.map((uid) =>
    draftTeamFor(league, uid, { captains: captainsByUid[uid] || {}, classic: classicByUid[uid] || null }));
  return buildLeaderboard(teams, results, nowIso);
}
