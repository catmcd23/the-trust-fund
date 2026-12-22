// The weekly poll: one question a week, chosen automatically, so there's nothing to write.
// Voting closes when the week's episode airs; factual questions are checked against the results.
import { WEEKS, PLAYERS } from './data.js';
import { castStatus, isOutBefore, winnersOf } from './scoring.js';

const Q = {
  suspect: { text: 'Who is acting the most suspicious?', reveal: null },
  shield: { text: 'Who wins a shield this week?', reveal: 'shield' },
  winner: { text: 'Who wins the season?', reveal: 'winner' },
  mvp: { text: "Who's playing the best game right now?", reveal: null },
};
// Week number → question. Week 1 covers the two premiere episodes.
// Banishments and murders aren't here: those are weekly calls, worth points.
const ROTATION = { 1: 'winner', 2: 'suspect', 3: 'shield', 4: 'mvp', 5: 'suspect', 6: 'shield', 7: 'winner', 8: 'mvp', 9: 'shield', 10: 'winner' };

export function pollFor(week) {
  const w = WEEKS.find((x) => x.week === Number(week));
  if (!w) return null;
  const kind = ROTATION[w.week] || 'mvp';
  return { week: w.week, kind, closesAt: w.airAt, episodes: w.episodes, ...Q[kind] };
}

// Who can be voted for: everyone still in the game going into that week.
export function pollOptions(poll, results) {
  const status = castStatus(results);
  return PLAYERS.filter((p) => !isOutBefore(status, p.id, poll.episodes[0])).sort((a, b) => a.name.localeCompare(b.name));
}

// The right answers once the week has aired (null for opinion questions or before results).
export function pollAnswer(poll, results) {
  if (!poll.reveal) return null;
  const eps = poll.episodes.filter((e) => results?.episodes?.[e]);
  if (poll.reveal === 'winner') { const w = winnersOf(results?.season); return w.length ? w : null; }
  if (eps.length < poll.episodes.length) return null;
  const key = poll.reveal === 'shield' ? 'shields' : 'murdered';
  return [...new Set(eps.flatMap((e) => results.episodes[e][key] || []))];
}
