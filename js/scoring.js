// Pure game logic: no DOM, no Firebase. Covered by tests/scoring.test.js.
//
// results = {
//   episodes: { [n]: { murdered: [id], banished: [id], left: [id], shields: [id] } },
//   season:   { finalists: [id], winner: id | null },
//   traitors: [id],                                  // the original Traitors, revealed in the premiere
// }
// team = {
//   picks: { 1: id, 2: id, 3: id, 4: id, 5: id },   // tier -> player
//   winnerPick: id,
//   traitorGuesses: [id, id, id],                    // optional, locks with the team
//   captains: { [week]: id },
//   banishCalls: { [week]: id },                     // optional weekly prediction
//   replacements: [{ tier, playerId, fromEpisode }], // at most MAX_REPLACEMENTS
// }

import { PLAYERS, WEEKS, FINALE_EPISODE, SEASON, playerById } from './data.js';

export const POINTS = { survive: 1, shield: 3, finale: 5, win: 10, captainMultiplier: 2, traitorGuess: 3, banishCall: 2 };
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

export function scoreTeam(team, results) {
  const status = castStatus(results);
  const season = results?.season || {};
  const byPlayer = {};
  const byEpisode = {};
  let total = 0;

  for (const n of loggedEpisodes(results)) {
    const r = results.episodes[n];
    const captain = captainFor(team, weekOfEpisode(n), results, status);
    let epTotal = 0;
    for (const id of Object.values(rosterAt(team, n))) {
      if (!status[id] || isOutBefore(status, id, n)) continue;
      let pts = 0;
      if (status[id].outEp !== n) pts += POINTS.survive;
      if ((r.shields || []).includes(id)) pts += POINTS.shield;
      if (n === FINALE_EPISODE) {
        if ((season.finalists || []).includes(id)) pts += POINTS.finale;
        if (season.winner === id) pts += POINTS.win;
      }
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
  let banishPoints = 0;
  let banishHits = 0;
  for (const [week, id] of Object.entries(team.banishCalls || {})) {
    const w = WEEKS.find((x) => String(x.week) === String(week));
    if (!w || !id) continue;
    if (w.episodes.some((ep) => (results?.episodes?.[ep]?.banished || []).includes(id))) { banishHits++; banishPoints += POINTS.banishCall; }
  }
  const playerPoints = total;
  total += traitorPoints + banishPoints;

  return {
    total,
    playerPoints,
    bonus: { traitorHits, traitorPoints, banishHits, banishPoints },
    byPlayer,
    byEpisode,
    correctWinner: !!season.winner && team.winnerPick === season.winner,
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

export function canCallBanishment(playerId, results, now = new Date()) {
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
  const weekBanished = new Set(week ? WEEKS.find((w) => w.week === week).episodes.flatMap((e) => results.episodes?.[e]?.banished || []) : []);
  return {
    afterEpisode: lastEp,
    week,
    updatedAt: nowIso,
    rows: ranked.map((t) => ({
      uid: t.uid,
      name: t.displayName || 'Player',
      total: t.score.total,
      rank: t.rank,
      prevRank: prev[t.uid]?.rank ?? null,
      week: t.score.total - (prev[t.uid]?.score.total ?? 0),
      alive: stillStanding(t, results),
      called: !!(week && weekBanished.has(t.banishCalls?.[week])),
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
  const season = results?.season || {};
  const pts = Object.fromEntries(PLAYERS.map((p) => [p.id, 0]));
  for (const n of loggedEpisodes(results)) {
    const r = results.episodes[n];
    for (const p of PLAYERS) {
      if (isOutBefore(status, p.id, n)) continue;
      if (status[p.id].outEp !== n) pts[p.id] += POINTS.survive;
      if ((r.shields || []).includes(p.id)) pts[p.id] += POINTS.shield;
      if (n === FINALE_EPISODE) {
        if ((season.finalists || []).includes(p.id)) pts[p.id] += POINTS.finale;
        if (season.winner === p.id) pts[p.id] += POINTS.win;
      }
    }
  }
  return PLAYERS.map((p) => ({ ...p, pts: pts[p.id], outEp: status[p.id].outEp, how: status[p.id].how }))
    .sort((a, b) => {
      const aIn = a.outEp === null, bIn = b.outEp === null;
      if (aIn !== bIn) return aIn ? -1 : 1;              // still in the castle first
      if (!aIn && a.outEp !== b.outEp) return b.outEp - a.outEp; // then most recently out
      return b.pts - a.pts || a.name.localeCompare(b.name);
    });
}
