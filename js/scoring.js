// Pure game logic: no DOM, no Firebase. Covered by tests/scoring.test.js.
//
// results = {
//   episodes: { [n]: { murdered: [id], banished: [id], left: [id], shields: [id], recruited: [id] } },
//   season:   { finalists: [id], winners: [id] },     // several winners can share the win
//   traitors: [id],                                  // the original Traitors, revealed in the premiere
// }
// team = {
//   picks: { 1: id, 2: id, 3: id, 4: id, 5: id },   // tier -> player
//   winnerPick: id,
//   traitorGuesses: [id, id, id],                    // optional, locks with the team
//   captains: { [week]: id },
//   banishCalls: { [week]: id },                     // optional weekly predictions
//   murderCalls: { [week]: id },
//   replacements: [{ tier, playerId, fromEpisode }], // at most MAX_REPLACEMENTS
// }

import { PLAYERS, TIERS, WEEKS, FINALE_EPISODE, SEASON, playerById } from './data.js';

export const POINTS = { survive: 1, shield: 3, recruited: 3, finale: 5, win: 10, winTraitor: 15, captainMultiplier: 2, traitorGuess: 3, banishCall: 2, murderCall: 3 };
export const MAX_REPLACEMENTS = 3;
export const TRAITOR_GUESSES = 3;
const OUT_KINDS = ['murdered', 'banished', 'left'];

export function weekOfEpisode(ep) {
  const w = WEEKS.find((w) => w.episodes.includes(ep));
  return w ? w.week : null;
}

export function loggedEpisodes(results) {
  return Object.keys(results?.episodes || {}).map(Number).sort((a, b) => a - b);
}

// Who is out, and when. Optionally only counting episodes up to `uptoEp`.
export function castStatus(results, uptoEp = Infinity) {
  const status = {};
  for (const p of PLAYERS) status[p.id] = { outEp: null, how: null };
  for (const n of loggedEpisodes(results)) {
    if (n > uptoEp) break;
    const r = results.episodes[n];
    for (const how of OUT_KINDS) {
      for (const id of r[how] || []) {
        if (status[id] && status[id].outEp === null) status[id] = { outEp: n, how };
      }
    }
  }
  return status;
}

// Everyone who won. Older saves hold a single `winner`.
export function winnersOf(season) {
  if (season?.winners?.length) return season.winners;
  return season?.winner ? [season.winner] : [];
}

// The original Traitors plus anyone recruited so far.
export function allTraitors(results) {
  const ids = new Set(results?.traitors || []);
  for (const n of loggedEpisodes(results)) for (const id of results.episodes[n].recruited || []) ids.add(id);
  return ids;
}

// What one player earned in one episode, before any captain doubling. Every score uses this.
export function episodePoints(id, n, results, status = castStatus(results), traitors = allTraitors(results)) {
  if (!status[id] || isOutBefore(status, id, n)) return 0;
  const r = results.episodes[n];
  let pts = status[id].outEp !== n ? POINTS.survive : 0;
  if ((r.shields || []).includes(id)) pts += POINTS.shield;
  if ((r.recruited || []).includes(id)) pts += POINTS.recruited;
  if (n === FINALE_EPISODE) {
    if ((results.season?.finalists || []).includes(id)) pts += POINTS.finale;
    if (winnersOf(results.season).includes(id)) pts += traitors.has(id) ? POINTS.winTraitor : POINTS.win;
  }
  return pts;
}

export function isOutBefore(status, id, ep) {
  const s = status[id];
  return !!s && s.outEp !== null && s.outEp < ep;
}

// The team's five players for a given episode, after replacements.
export function rosterAt(team, ep) {
  const roster = { ...(team.picks || {}) };
  const reps = [...(team.replacements || [])].sort((a, b) => a.fromEpisode - b.fromEpisode);
  for (const r of reps) if (r.fromEpisode <= ep) roster[r.tier] = r.playerId;
  return roster;
}

// The captain for a week: the one picked that week, otherwise the most recent earlier pick
// carries over, as long as that player is still on the team and in the game when the week starts.
export function captainFor(team, week, results, status = castStatus(results)) {
  const caps = team?.captains || {};
  const wk = Number(week);
  if (caps[wk] || caps[String(wk)]) return caps[wk] || caps[String(wk)];
  const w = WEEKS.find((x) => x.week === wk);
  if (!w) return null;
  for (let prev = wk - 1; prev >= 1; prev--) {
    const id = caps[prev] || caps[String(prev)];
    if (!id) continue;
    const ep = w.episodes[0];
    if (!Object.values(rosterAt(team, ep)).includes(id) || isOutBefore(status, id, ep)) return null;
    return id;
  }
  return null;
}

// True when this week's captain was kept from an earlier week rather than picked this week.
export const captainCarried = (team, week) => !(team?.captains?.[week] || team?.captains?.[String(week)]);

// How many weekly calls were right. A week with two episodes counts if either one matches.
function callHits(calls, kind, results) {
  return Object.entries(calls || {}).filter(([week, id]) => {
    const w = WEEKS.find((x) => String(x.week) === String(week));
    return w && id && w.episodes.some((ep) => (results?.episodes?.[ep]?.[kind] || []).includes(id));
  }).length;
}

export function scoreTeam(team, results) {
  const status = castStatus(results);
  const allT = allTraitors(results);
  const byPlayer = {};
  const byEpisode = {};
  let total = 0;

  for (const n of loggedEpisodes(results)) {
    const captain = captainFor(team, weekOfEpisode(n), results, status);
    let epTotal = 0;
    for (const id of Object.values(rosterAt(team, n))) {
      if (!status[id] || isOutBefore(status, id, n)) continue;
      let pts = episodePoints(id, n, results, status, allT);
      if (captain === id) pts *= POINTS.captainMultiplier;
      byPlayer[id] = (byPlayer[id] || 0) + pts;
      epTotal += pts;
    }
    byEpisode[n] = epTotal;
    total += epTotal;
  }

  // Bonus calls (never doubled by the captain).
  const traitors = new Set(results?.traitors || []);
  const traitorHits = [...new Set(team.traitorGuesses || [])].slice(0, TRAITOR_GUESSES).filter((id) => traitors.has(id)).length;
  const traitorPoints = traitorHits * POINTS.traitorGuess;
  const banishHits = callHits(team.banishCalls, 'banished', results);
  const murderHits = callHits(team.murderCalls, 'murdered', results);
  const banishPoints = banishHits * POINTS.banishCall;
  const murderPoints = murderHits * POINTS.murderCall;
  const callPoints = traitorPoints + banishPoints + murderPoints;
  const playerPoints = total;
  total += callPoints;

  return {
    total,
    playerPoints,
    bonus: { traitorHits, traitorPoints, banishHits, banishPoints, murderHits, murderPoints, total: callPoints },
    byPlayer,
    byEpisode,
    // If several players won together, naming any of them counts.
    correctWinner: winnersOf(results?.season).includes(team.winnerPick),
  };
}

// Sort by points, then by a correct winner call (the tiebreaker). Ties share a rank.
export function rankTeams(teams, results) {
  const scored = teams.map((t) => ({ ...t, score: scoreTeam(t, results) }));
  scored.sort(
    (a, b) =>
      b.score.total - a.score.total ||
      Number(b.score.correctWinner) - Number(a.score.correctWinner) ||
      (a.displayName || '').localeCompare(b.displayName || ''),
  );
  let rank = 0;
  scored.forEach((t, i) => {
    const prev = scored[i - 1];
    const tied = prev && prev.score.total === t.score.total && prev.score.correctWinner === t.score.correctWinner;
    rank = tied ? rank : i + 1;
    t.rank = rank;
  });
  return scored;
}

// ---- Time helpers -------------------------------------------------------

export function isLocked(now = new Date()) {
  return now >= new Date(SEASON.lockAt);
}

// The first week that hasn't aired yet: the one whose captain can still be changed.
export function openWeek(now = new Date()) {
  return WEEKS.find((w) => new Date(w.airAt) > now) || null;
}

// The first episode that hasn't aired yet: replacements take effect from here.
export function nextEpisode(now = new Date()) {
  const w = openWeek(now);
  return w ? w.episodes[0] : null;
}

// ---- Team actions (validation lives here so the UI and tests share it) ---

export function validatePicks(picks) {
  for (let tier = 1; tier <= 5; tier++) {
    const p = PLAYERS.find((x) => x.id === picks?.[tier]);
    if (!p || p.tier !== tier) return `Pick one player from tier ${tier}.`;
  }
  return null;
}

export function canSetCaptain(team, playerId, results, now = new Date()) {
  const w = openWeek(now);
  if (!w) return 'The season is over.';
  const ep = w.episodes[0];
  if (!Object.values(rosterAt(team, ep)).includes(playerId)) return 'That player is not on your team for this week.';
  if (isOutBefore(castStatus(results), playerId, ep)) return 'That player is out of the game.';
  return null;
}

// Used for both weekly calls: the banishment and the murder.
export function canMakeCall(playerId, results, now = new Date()) {
  const w = openWeek(now);
  if (!w) return 'The season is over.';
  if (!playerById[playerId]) return 'Pick a player.';
  if (isOutBefore(castStatus(results), playerId, w.episodes[0])) return 'That player is already out of the game.';
  return null;
}

export function replacementsLeft(team) {
  return Math.max(0, MAX_REPLACEMENTS - (team.replacements || []).length);
}

export function validateTraitorGuesses(ids) {
  const list = [...new Set(ids || [])];
  if (list.length > TRAITOR_GUESSES) return `Pick up to ${TRAITOR_GUESSES} Traitors.`;
  if (list.some((id) => !playerById[id])) return 'Unknown player.';
  return null;
}

export function eligibleReplacements(team, tier, results, now = new Date()) {
  const ep = nextEpisode(now);
  if (ep === null) return [];
  const status = castStatus(results);
  const current = rosterAt(team, ep)[tier];
  return PLAYERS.filter((p) => p.tier === tier && p.id !== current && !isOutBefore(status, p.id, ep));
}

export function addReplacement(team, tier, playerId, results, now = new Date()) {
  const ep = nextEpisode(now);
  if (ep === null) return { error: 'The season is over.' };
  const status = castStatus(results);
  const current = rosterAt(team, ep)[tier];
  if (!isOutBefore(status, current, ep)) return { error: 'You can only replace a player who is out.' };
  if (!eligibleReplacements(team, tier, results, now).some((p) => p.id === playerId)) {
    return { error: 'Pick someone still in the game from the same tier.' };
  }
  const replacements = (team.replacements || []).filter((r) => !(r.tier === tier && r.fromEpisode === ep));
  if (replacements.length >= MAX_REPLACEMENTS) return { error: `You've used all ${MAX_REPLACEMENTS} replacements. This chair stays empty.` };
  replacements.push({ tier, playerId, fromEpisode: ep });
  return { replacements };
}

// ---- Leaderboard and public snapshots ------------------------------------

// Results as they stood before a given week aired (for "movement" and "this week").
export function resultsBeforeWeek(results, week) {
  const w = WEEKS.find((x) => x.week === week);
  if (!w) return results;
  const first = w.episodes[0];
  const episodes = Object.fromEntries(Object.entries(results?.episodes || {}).filter(([n]) => Number(n) < first));
  return {
    episodes,
    season: first <= FINALE_EPISODE && w.episodes.includes(FINALE_EPISODE) ? {} : (results?.season || {}),
    traitors: week === 1 ? [] : (results?.traitors || []),
  };
}

// How many of a team's current five are still in the game (the candles).
export function stillStanding(team, results) {
  const status = castStatus(results);
  const next = (loggedEpisodes(results).at(-1) ?? 0) + 1;
  return Object.values(rosterAt(team, next)).filter((id) => status[id] && !isOutBefore(status, id, next)).length;
}

// The saved leaderboard document. Used by the admin page and the automatic results job,
// so both score exactly the same way. Only public fields go in.
export function buildLeaderboard(teams, results, nowIso = new Date().toISOString()) {
  const ranked = rankTeams(teams, results);
  const lastEp = loggedEpisodes(results).at(-1) ?? null;
  const week = lastEp ? weekOfEpisode(lastEp) : null;
  const before = week ? resultsBeforeWeek(results, week) : null;
  const prev = before && loggedEpisodes(before).length ? Object.fromEntries(rankTeams(teams, before).map((t) => [t.uid, t])) : {};
  const weekOuts = (kind) => new Set(week ? WEEKS.find((w) => w.week === week).episodes.flatMap((e) => results.episodes?.[e]?.[kind] || []) : []);
  const weekBanished = weekOuts('banished');
  const weekMurdered = weekOuts('murdered');
  // How many teams picked each player (and captained them in the latest week).
  const ownership = {};
  const captained = {};
  for (const t of teams) {
    for (const id of Object.values(t.picks || {})) ownership[id] = (ownership[id] || 0) + 1;
    const c = week ? captainFor(t, week, results) : null;
    if (c) captained[c] = (captained[c] || 0) + 1;
  }
  return {
    afterEpisode: lastEp,
    week,
    updatedAt: nowIso,
    teamCount: teams.length,
    ownership,
    captained,
    rows: ranked.map((t) => ({
      uid: t.uid,
      name: t.displayName || 'Player',
      total: t.score.total,
      rank: t.rank,
      prevRank: prev[t.uid]?.rank ?? null,
      week: t.score.total - (prev[t.uid]?.score.total ?? 0),
      alive: stillStanding(t, results),
      calls: t.score.bonus.total,
      called: !!(week && weekBanished.has(t.banishCalls?.[week])),
      calledMurder: !!(week && weekMurdered.has(t.murderCalls?.[week])),
      correctWinner: t.score.correctWinner,
      captain: week ? captainFor(t, week, results) : null,
      ...(t.hidden ? { hidden: true } : {}),
    })),
  };
}

// What other players may see about a team once teams lock at the premiere:
// the five (with replacements), captains and banishment calls for weeks that have aired,
// Traitor guesses once the Traitors are revealed. Never anything about the upcoming week.
export function buildPublicTeams(teams, results, board, nowIso = new Date().toISOString()) {
  const now = new Date(nowIso);
  if (!isLocked(now)) return {};
  const aired = new Set(WEEKS.filter((w) => new Date(w.airAt) <= now).map((w) => String(w.week)));
  const onlyAired = (m) => Object.fromEntries(Object.entries(m || {}).filter(([w]) => aired.has(String(w))));
  const rows = Object.fromEntries((board?.rows || []).map((r) => [r.uid, r]));
  const status = castStatus(results);
  const next = (loggedEpisodes(results).at(-1) ?? 0) + 1;
  const out = {};
  for (const t of teams) {
    const score = scoreTeam(t, results);
    const roster = rosterAt(t, next);
    out[t.uid] = {
      name: t.displayName || 'Player',
      total: score.total,
      rank: rows[t.uid]?.rank ?? null,
      week: rows[t.uid]?.week ?? 0,
      alive: rows[t.uid]?.alive ?? null,
      five: Object.entries(roster).map(([tier, id]) => ({
        tier: Number(tier), id, pts: score.byPlayer[id] || 0,
        outEp: status[id]?.outEp ?? null, how: status[id]?.how ?? null,
        replaced: (t.replacements || []).find((r) => String(r.tier) === String(tier) && r.playerId === id)
          ? { from: (t.replacements || []).filter((r) => String(r.tier) === String(tier)).slice(-1)[0].fromEpisode } : null,
      })),
      captains: Object.fromEntries([...aired].map((w) => [w, captainFor(t, w, results, status)]).filter(([, id]) => id)),
      banishCalls: onlyAired(t.banishCalls),
      murderCalls: onlyAired(t.murderCalls),
      traitorGuesses: (results?.traitors || []).length ? (t.traitorGuesses || []) : [],
      bonus: score.bonus,
      replacementsUsed: (t.replacements || []).length,
      winnerPick: t.winnerPick || null,
      updatedAt: nowIso,
    };
  }
  return out;
}

// Points each cast member has earned (no captain bonus), for The castle page.
export function castScores(results) {
  const status = castStatus(results);
  const byEp = castPointsByEpisode(results);
  const pts = Object.fromEntries(PLAYERS.map((p) => [p.id, Object.values(byEp).reduce((a, ep) => a + ep[p.id], 0)]));
  return PLAYERS.map((p) => ({ ...p, pts: pts[p.id], outEp: status[p.id].outEp, how: status[p.id].how }))
    .sort((a, b) => {
      const aIn = a.outEp === null, bIn = b.outEp === null;
      if (aIn !== bIn) return aIn ? -1 : 1;              // still in the castle first
      if (!aIn && a.outEp !== b.outEp) return b.outEp - a.outEp; // then most recently out
      return b.pts - a.pts || a.name.localeCompare(b.name);
    });
}

// ---- Benchmarks: how a team compares with the game itself ----------------
// Points each cast member earned in each logged episode (before any captain doubling).
export function castPointsByEpisode(results) {
  const status = castStatus(results);
  const traitors = allTraitors(results);
  return Object.fromEntries(loggedEpisodes(results).map((n) =>
    [n, Object.fromEntries(PLAYERS.map((p) => [p.id, episodePoints(p.id, n, results, status, traitors)]))]));
}

// Every possible team (one player per tier) scored on the given points, no captain.
// Returns how many score less than `mine`, how many there are, and the best possible five.
export function benchmark(points, mine, myIds = []) {
  const byTier = TIERS.map((t) => PLAYERS.filter((p) => p.tier === t.id));
  let sums = [0];
  for (const list of byTier) {
    const next = [];
    for (const s of sums) for (const p of list) next.push(s + (points[p.id] || 0));
    sums = next;
  }
  // On a tie, show your own player in the best five.
  const mineFirst = (a, b) => Number(myIds.includes(b.id)) - Number(myIds.includes(a.id));
  const best = byTier.map((list) => [...list].sort((a, b) => (points[b.id] || 0) - (points[a.id] || 0) || mineFirst(a, b) || a.name.localeCompare(b.name))[0].id);
  const bestPts = best.reduce((a, id) => a + (points[id] || 0), 0);
  return {
    matchedBest: mine >= bestPts,
    total: sums.length,
    beaten: sums.filter((s) => s < mine).length,
    pct: Math.round((sums.filter((s) => s < mine).length / sums.length) * 100),
    best,
    bestPts,
  };
}

// Rank of a player within their tier on the given points (1 = best).
export function tierRank(points, id) {
  const p = playerById[id];
  const list = PLAYERS.filter((x) => x.tier === p.tier).sort((a, b) => (points[b.id] || 0) - (points[a.id] || 0));
  return { rank: list.findIndex((x) => (points[x.id] || 0) === (points[id] || 0)) + 1, of: list.length };
}

// What happened to your team in the latest week with results.
export function weekRecap(team, results) {
  const last = loggedEpisodes(results).at(-1);
  if (!last) return null;
  const status = castStatus(results);
  const week = weekOfEpisode(last);
  const eps = WEEKS.find((w) => w.week === week).episodes.filter((e) => results.episodes?.[e]);
  const byEp = castPointsByEpisode(results);
  const captain = captainFor(team, week, results, status);
  const season = results.season || {};
  const players = {};
  for (const n of eps) {
    for (const id of Object.values(rosterAt(team, n))) {
      if (!id || isOutBefore(status, id, n)) continue;
      const r = results.episodes[n];
      const row = players[id] || (players[id] = { id, base: 0, events: [] });
      row.base += byEp[n][id] || 0;
      if (status[id].outEp === n) row.events.push(status[id].how);
      else row.events.push('survived');
      if ((r.shields || []).includes(id)) row.events.push('shield');
      if ((r.recruited || []).includes(id)) row.events.push('recruited');
      if (n === FINALE_EPISODE && (season.finalists || []).includes(id)) row.events.push('finalist');
      if (n === FINALE_EPISODE && winnersOf(season).includes(id)) row.events.push('winner');
    }
  }
  const list = Object.values(players).map((p) => ({ ...p, captain: p.id === captain, pts: p.base * (p.id === captain ? POINTS.captainMultiplier : 1) }));
  const callFor = (calls, kind, points) => {
    const id = calls?.[week] || calls?.[String(week)] || null;
    const hit = !!id && eps.some((n) => (results.episodes[n][kind] || []).includes(id));
    return { id, hit, points: hit ? points : 0 };
  };
  const banish = callFor(team.banishCalls, 'banished', POINTS.banishCall);
  const murder = callFor(team.murderCalls, 'murdered', POINTS.murderCall);
  const traitorPoints = week === 1 ? scoreTeam(team, results).bonus.traitorPoints : 0;
  const weekPoints = Object.fromEntries(PLAYERS.map((p) => [p.id, eps.reduce((a, n) => a + (byEp[n][p.id] || 0), 0)]));
  const mineBase = list.reduce((a, p) => a + p.base, 0);
  return {
    week, episodes: eps, players: list, captain,
    banish, murder, traitorPoints,
    total: list.reduce((a, p) => a + p.pts, 0) + banish.points + murder.points + traitorPoints,
    bench: benchmark(weekPoints, mineBase, list.map((p) => p.id)),
  };
}

// Season so far: your five's points (no captain or bonus calls) against every possible team.
export function seasonBench(team, results) {
  if (!loggedEpisodes(results).length) return null;
  const pts = Object.fromEntries(castScores(results).map((p) => [p.id, p.pts]));
  const mine = scoreTeam({ ...team, captains: {} }, results).playerPoints;
  const ids = Object.values(team.picks || {});
  return { mine, ...benchmark(pts, mine, Object.values(rosterAt(team, loggedEpisodes(results).at(-1)))), picks: ids.map((id) => ({ id, ...tierRank(pts, id), pts: pts[id] || 0 })) };
}
