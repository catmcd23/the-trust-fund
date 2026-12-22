import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreTeam, rankTeams, rosterAt, castStatus, addReplacement, eligibleReplacements,
  canSetCaptain, validatePicks, openWeek, isLocked,
} from '../js/scoring.js';

const team = (extra = {}) => ({
  displayName: 'Test',
  picks: { 1: 'kristin-chenoweth', 2: 'bianca-del-rio', 3: 'whitney-leavitt', 4: 'taylor-hale', 5: 'johnny-sibilly' },
  winnerPick: 'taylor-hale',
  captains: {},
  replacements: [],
  ...extra,
});

const results = {
  episodes: {
    1: { murdered: [], banished: [], shields: [] },
    2: { murdered: [], banished: ['johnny-sibilly'], shields: [] },
    3: { murdered: ['cody-simpson'], banished: [], shields: ['taylor-hale'] },
  },
  season: {},
};

test('survival and shields', () => {
  // 5 survive ep1, 4 survive ep2 (Jag out), 4 survive ep3 + shield
  assert.equal(scoreTeam(team(), results).total, 5 + 4 + 4 + 3);
});

test('captain doubles the whole week, including both premiere episodes', () => {
  // Picked for week 1 only: doubles episodes 1 and 2, then carries over into week 2 (episode 3).
  const s = scoreTeam(team({ captains: { 1: 'kristin-chenoweth' } }), results);
  assert.equal(s.byPlayer['kristin-chenoweth'], 2 + 2 + 2);
  assert.equal(s.total, 16 + 3);
  // A different pick in week 2 stops the carry-over.
  const t = scoreTeam(team({ captains: { 1: 'kristin-chenoweth', 2: 'bianca-del-rio' } }), results);
  assert.equal(t.byPlayer['kristin-chenoweth'], 2 + 2 + 1);
});

test('banished captain earns nothing that episode, and nothing is subtracted', () => {
  const s = scoreTeam(team({ captains: { 1: 'johnny-sibilly' } }), results);
  assert.equal(s.byPlayer['johnny-sibilly'], 2);
});

test('replacement counts from its first episode', () => {
  const t = team({ replacements: [{ tier: 5, playerId: 'jana-craig', fromEpisode: 3 }] });
  assert.equal(rosterAt(t, 2)[5], 'johnny-sibilly');
  assert.equal(rosterAt(t, 3)[5], 'jana-craig');
  assert.equal(scoreTeam(t, results).total, 16 + 1);
});

test('finale and win bonuses', () => {
  const finale = {
    episodes: { 11: { murdered: [], banished: [], shields: [] } },
    season: { finalists: ['taylor-hale', 'kristin-chenoweth'], winner: 'taylor-hale' },
  };
  const s = scoreTeam(team({ picks: { ...team().picks, 5: 'jana-craig' } }), finale);
  // 5 survive + finalists 5 + 5 + win 10
  assert.equal(s.total, 5 + 5 + 5 + 10);
  assert.equal(s.correctWinner, true);
});

test('tiebreaker: correct winner call ranks first, ties share a rank', () => {
  const season = { episodes: {}, season: { winner: 'taylor-hale' } };
  const ranked = rankTeams(
    [team({ displayName: 'A', winnerPick: 'chloe-kim' }), team({ displayName: 'B' }), team({ displayName: 'C', winnerPick: 'chloe-kim' })],
    season,
  );
  assert.deepEqual(ranked.map((t) => [t.displayName, t.rank]), [['B', 1], ['A', 2], ['C', 2]]);
});

test('replacement rules', () => {
  const now = new Date('2027-01-25T12:00:00-05:00'); // after ep 3, before ep 4
  assert.equal(addReplacement(team(), 1, 'chloe-kim', results, now).error, 'You can only replace a player who is out.');
  assert.match(addReplacement(team(), 5, 'chloe-kim', results, now).error, /same tier/);
  const ok = addReplacement(team(), 5, 'jana-craig', results, now);
  assert.deepEqual(ok.replacements, [{ tier: 5, playerId: 'jana-craig', fromEpisode: 4 }]);
  assert.ok(!eligibleReplacements(team(), 1, results, now).some((p) => p.id === 'cody-simpson'));
});

test('captain and lock timing', () => {
  assert.equal(isLocked(new Date('2027-01-14T20:59:00-05:00')), false);
  assert.equal(isLocked(new Date('2027-01-14T21:00:00-05:00')), true);
  assert.equal(openWeek(new Date('2027-01-22T09:00:00-05:00')).week, 3);
  const now = new Date('2027-01-25T12:00:00-05:00');
  assert.equal(canSetCaptain(team(), 'taylor-hale', results, now), null);
  assert.match(canSetCaptain(team(), 'johnny-sibilly', results, now), /out/);
  assert.match(canSetCaptain(team(), 'chloe-kim', results, now), /not on your team/);
});

test('pick validation', () => {
  assert.equal(validatePicks(team().picks), null);
  assert.ok(validatePicks({ ...team().picks, 2: 'chloe-kim' }));
});

test('cast status records how a player left', () => {
  assert.deepEqual(castStatus(results)['cody-simpson'], { outEp: 3, how: 'murdered' });
});

test('Name the Traitors: +3 per correct guess, max 3 guesses, captain does not double it', () => {
  const t = team({ traitorGuesses: ['taylor-hale', 'chloe-kim', 'q-burdette'], captains: { 1: 'taylor-hale' } });
  const r = { ...results, traitors: ['taylor-hale', 'q-burdette', 'craig-conover'] };
  const s = scoreTeam(t, r);
  assert.equal(s.bonus.traitorHits, 2);
  assert.equal(s.bonus.traitorPoints, 6);
  assert.equal(s.total, s.playerPoints + 6);
  assert.equal(scoreTeam(team({ traitorGuesses: ['taylor-hale'] }), results).bonus.traitorPoints, 0); // not revealed yet
});

test('Call the banishment: +2 if banished in that week, either premiere episode counts, quitting does not', () => {
  const r = { episodes: {
    1: { murdered: [], banished: [], shields: [] },
    2: { murdered: [], banished: ['johnny-sibilly'], shields: [] },
    3: { murdered: [], banished: [], left: ['casey-wilson'], shields: [] },
  } };
  const s = scoreTeam(team({ banishCalls: { 1: 'johnny-sibilly', 2: 'casey-wilson' } }), r);
  assert.equal(s.bonus.banishHits, 1);
  assert.equal(s.bonus.banishPoints, 2);
});

test('players who leave the game are out', () => {
  const r = { episodes: { 1: { murdered: [], banished: [], left: ['kristin-chenoweth'], shields: [] } } };
  assert.deepEqual(castStatus(r)['kristin-chenoweth'], { outEp: 1, how: 'left' });
  assert.equal(scoreTeam(team(), r).total, 4);
});

test('only 3 replacements per season', async () => {
  const { replacementsLeft, MAX_REPLACEMENTS } = await import('../js/scoring.js');
  const now = new Date('2027-01-25T12:00:00-05:00');
  const used = [1, 2, 3].map((n) => ({ tier: 3, playerId: 'gizelle-bryant', fromEpisode: n }));
  const t = team({ replacements: used });
  assert.equal(MAX_REPLACEMENTS, 3);
  assert.equal(replacementsLeft(t), 0);
  assert.match(addReplacement(t, 5, 'jana-craig', results, now).error, /used all 3/);
  assert.equal(replacementsLeft(team()), 3);
});

test('banishment calls only for players still in', async () => {
  const { canMakeCall } = await import('../js/scoring.js');
  const now = new Date('2027-01-25T12:00:00-05:00');
  assert.equal(canMakeCall('taylor-hale', results, now), null);
  assert.match(canMakeCall('johnny-sibilly', results, now), /already out/);
});

test('leaderboard: movement, points this week, candles, banishment call', async () => {
  const { buildLeaderboard } = await import('../js/scoring.js');
  const r = { episodes: {
    1: { murdered: [], banished: [], shields: [] },
    2: { murdered: [], banished: ['johnny-sibilly'], shields: [] },
    3: { murdered: ['bianca-del-rio'], banished: [], shields: ['taylor-hale'] },
  } };
  const a = team({ uid: 'a', displayName: 'A', banishCalls: { 2: 'cody-simpson' } });
  const b = team({ uid: 'b', displayName: 'B', picks: { ...team().picks, 2: 'joey-graziadei', 5: 'jana-craig' }, captains: { 2: 'taylor-hale' } });
  const board = buildLeaderboard([a, b], r);
  const A = board.rows.find((x) => x.uid === 'a'), B = board.rows.find((x) => x.uid === 'b');
  assert.equal(board.week, 2);
  assert.equal(B.rank, 1); assert.equal(B.prevRank, 1);
  assert.equal(B.week, 4 + 8);           // ep3: four survivors +1 each, captain Taylor (1 + 3 shield) x2
  assert.equal(A.alive, 3);              // Jag banished, Bianca murdered
  assert.equal(B.alive, 5);
  assert.equal(A.called, false);
});

test('public snapshots only after lock, hide the upcoming week', async () => {
  const { buildPublicTeams, buildLeaderboard } = await import('../js/scoring.js');
  const t = team({ uid: 'a', captains: { 1: 'taylor-hale', 2: 'kristin-chenoweth' }, banishCalls: { 2: 'johnny-sibilly' }, traitorGuesses: ['q-burdette'] });
  const r = { episodes: { 1: { murdered: [], banished: [], shields: [] } }, traitors: ['q-burdette'] };
  assert.deepEqual(buildPublicTeams([t], r, null, '2027-01-10T12:00:00Z'), {});
  const snap = buildPublicTeams([t], r, buildLeaderboard([t], r), '2027-01-16T12:00:00Z').a;
  assert.deepEqual(snap.captains, { 1: 'taylor-hale' });   // week 2 hasn't aired
  assert.deepEqual(snap.banishCalls, {});
  assert.deepEqual(snap.traitorGuesses, ['q-burdette']);
  assert.equal(snap.five.length, 5);
});

test('cast scores: in the castle first, then most recently out', async () => {
  const { castScores } = await import('../js/scoring.js');
  const list = castScores(results);
  assert.equal(list[0].id, 'taylor-hale');           // 3 survives + shield
  assert.equal(list[0].pts, 6);
  const outs = list.filter((p) => p.outEp !== null).map((p) => p.id);
  assert.deepEqual(outs, ['cody-simpson', 'johnny-sibilly']);
});

test('captain carries over from the last week you picked one', async () => {
  const { captainFor, captainCarried, scoreTeam } = await import('../js/scoring.js');
  const team = {
    picks: { 1: 'kristin-chenoweth', 2: 'bianca-del-rio', 3: 'gizelle-bryant', 4: 'taylor-hale', 5: 'johnny-sibilly' },
    captains: { 1: 'taylor-hale' },
  };
  const ep = (o = {}) => ({ murdered: [], banished: [], left: [], shields: [], ...o });
  const results = { episodes: { 1: ep(), 2: ep(), 3: ep() } };
  assert.equal(captainFor(team, 2, results), 'taylor-hale');
  assert.equal(captainCarried(team, 2), true);
  assert.equal(captainCarried(team, 1), false);
  // Taylor doubled in episodes 1-3 (week 1 and the carried week 2): 3 x 2 = 6.
  assert.equal(scoreTeam(team, results).byPlayer['taylor-hale'], 6);
  // A new pick replaces the carry-over.
  assert.equal(captainFor({ ...team, captains: { 1: 'taylor-hale', 3: 'johnny-sibilly' } }, 4, results), 'johnny-sibilly');
  // Banished in episode 2: no carry-over into week 3.
  const out = { episodes: { 1: ep(), 2: ep({ banished: ['taylor-hale'] }), 3: ep() } };
  assert.equal(captainFor(team, 3, out), null);
  // Replaced on the team: no carry-over either.
  const swapped = { ...team, replacements: [{ tier: 4, playerId: 'q-burdette', fromEpisode: 3 }] };
  assert.equal(captainFor(swapped, 2, results), null);
});

test('benchmarks: every possible team, the best five, and the weekly recap', async () => {
  const { benchmark, weekRecap, seasonBench } = await import('../js/scoring.js');
  const none = benchmark({}, 0);
  assert.equal(none.total, 5 * 4 * 5 * 5 * 4);
  assert.equal(none.beaten, 0);
  const pts = { 'kristin-chenoweth': 4, 'bianca-del-rio': 1 };
  const b = benchmark(pts, 5);
  assert.equal(b.bestPts, 5);
  assert.ok(b.best.includes('kristin-chenoweth') && b.best.includes('bianca-del-rio'));
  assert.equal(b.beaten, b.total - 5 * 5 * 4); // only teams with both Kristin and Bianca tie at 5
  const team = {
    picks: { 1: 'kristin-chenoweth', 2: 'bianca-del-rio', 3: 'gizelle-bryant', 4: 'taylor-hale', 5: 'johnny-sibilly' },
    captains: { 1: 'taylor-hale' }, banishCalls: { 1: 'cody-simpson' },
  };
  const ep = (o = {}) => ({ murdered: [], banished: [], left: [], shields: [], ...o });
  const results = { episodes: { 1: ep({ shields: ['taylor-hale'] }), 2: ep({ murdered: ['johnny-sibilly'], banished: ['cody-simpson'] }) } };
  const r = weekRecap(team, results);
  assert.equal(r.week, 1);
  const taylor = r.players.find((p) => p.id === 'taylor-hale');
  assert.equal(taylor.pts, (1 + 3 + 1) * 2);
  assert.deepEqual(r.players.find((p) => p.id === 'johnny-sibilly').events, ['survived', 'murdered']);
  assert.equal(r.banish.hit, true);
  assert.equal(r.total, 10 + 2 + 2 + 2 + 1 + 2);
  const s = seasonBench(team, results);
  assert.equal(s.mine, 2 + 2 + 2 + 5 + 1);
  assert.equal(s.picks.find((p) => p.id === 'taylor-hale').rank, 1);
});

test('recruited +3, Traitor win +15, shared wins pay everyone', () => {
  const t = team({ captains: {}, winnerPick: 'chloe-kim' });
  const five = Object.values(t.picks);
  const [a, b] = five;
  const base = { episodes: { 11: { murdered: [], banished: [], shields: [] } }, season: { finalists: [a, b], winners: [a, b] } };
  const plain = scoreTeam(t, base);
  assert.equal(plain.byPlayer[a], 1 + 5 + 10);
  assert.equal(plain.byPlayer[b], 1 + 5 + 10);
  // The same finale, but one of them was a Traitor from the start.
  assert.equal(scoreTeam(t, { ...base, traitors: [a] }).byPlayer[a], 1 + 5 + 15);
  // Recruited mid-season: +3 that episode, and the Traitor win later.
  const rec = { ...base, episodes: { 4: { recruited: [b] }, 11: base.episodes[11] } };
  assert.equal(scoreTeam(t, rec).byPlayer[b], (1 + 3) + (1 + 5 + 15));
  // Naming any of the winners counts; the older single-winner format still works.
  assert.equal(scoreTeam({ ...t, winnerPick: b }, base).correctWinner, true);
  assert.equal(scoreTeam({ ...t, winnerPick: a }, { ...base, season: { winner: a } }).correctWinner, true);
  assert.equal(scoreTeam({ ...t, winnerPick: 'nobody' }, base).correctWinner, false);
});

test('murder calls: +3, never doubled, separate from banishment calls', () => {
  const r = { episodes: { 3: { murdered: ['johnny-sibilly'], banished: ['cody-simpson'], shields: [] } }, season: {} };
  const calls = (murder, banish) => scoreTeam(team({ murderCalls: { 2: murder }, banishCalls: { 2: banish } }), r).bonus;
  assert.equal(calls('johnny-sibilly', 'cody-simpson').total, 5);
  assert.equal(calls('cody-simpson', 'johnny-sibilly').total, 0);
  assert.equal(calls('johnny-sibilly', 'johnny-sibilly').murderPoints, 3);
});
