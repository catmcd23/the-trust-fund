import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreTeam, rankTeams, rosterAt, castStatus, addReplacement, eligibleReplacements,
  canSetCaptain, validatePicks, openWeek, isLocked,
} from '../js/scoring.js';

const team = (extra = {}) => ({
  displayName: 'Test',
  picks: { 1: 'kristin-chenoweth', 2: 'bianca-del-rio', 3: 'whitney-leavitt', 4: 'taylor-hale', 5: 'jag-bains' },
  winnerPick: 'taylor-hale',
  captains: {},
  replacements: [],
  ...extra,
});

const results = {
  episodes: {
    1: { murdered: [], banished: [], shields: [] },
    2: { murdered: [], banished: ['jag-bains'], shields: [] },
    3: { murdered: ['cody-simpson'], banished: [], shields: ['taylor-hale'] },
  },
  season: {},
};

test('survival and shields', () => {
  // 5 survive ep1, 4 survive ep2 (Jag out), 4 survive ep3 + shield
  assert.equal(scoreTeam(team(), results).total, 5 + 4 + 4 + 3);
});

test('captain doubles the whole week, including both premiere episodes', () => {
  const s = scoreTeam(team({ captains: { 1: 'kristin-chenoweth' } }), results);
  assert.equal(s.byPlayer['kristin-chenoweth'], 2 + 2 + 1);
  assert.equal(s.total, 16 + 2);
});

test('banished captain earns nothing that episode, and nothing is subtracted', () => {
  const s = scoreTeam(team({ captains: { 1: 'jag-bains' } }), results);
  assert.equal(s.byPlayer['jag-bains'], 2);
});

test('replacement counts from its first episode', () => {
  const t = team({ replacements: [{ tier: 5, playerId: 'jana-craig', fromEpisode: 3 }] });
  assert.equal(rosterAt(t, 2)[5], 'jag-bains');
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
  assert.match(canSetCaptain(team(), 'jag-bains', results, now), /out/);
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
    2: { murdered: [], banished: ['jag-bains'], shields: [] },
    3: { murdered: [], banished: [], left: ['casey-wilson'], shields: [] },
  } };
  const s = scoreTeam(team({ banishCalls: { 1: 'jag-bains', 2: 'casey-wilson' } }), r);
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
  const { canCallBanishment } = await import('../js/scoring.js');
  const now = new Date('2027-01-25T12:00:00-05:00');
  assert.equal(canCallBanishment('taylor-hale', results, now), null);
  assert.match(canCallBanishment('jag-bains', results, now), /already out/);
});
