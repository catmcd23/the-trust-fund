import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  turnFor, startDraft, applyPick, autoChoice, catchUp, neededTiers, available,
  draftRosterAt, addDraftSwap, draftSwapOptions, swapsLeft, draftTeamFor, totalPicks,
} from '../js/draft.js';
import { scoreTeam } from '../js/scoring.js';

const BEFORE = new Date('2027-01-05T12:00:00-05:00').getTime();
const LOCK = new Date('2027-01-14T21:00:00-05:00').getTime();
const league = (members = ['a', 'b', 'c']) => ({ mode: 'draft', members, names: { a: 'Ann', b: 'Bo', c: 'Cy', d: 'Di' }, draft: { status: 'waiting', pickHours: 8 } });
const fixedOrder = () => 0; // Math.random stub: keeps a predictable order

test('snake order', () => {
  const o = ['a', 'b', 'c'];
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => turnFor(o, i)), ['a', 'b', 'c', 'c', 'b', 'a', 'a']);
});

test('start needs 2 to 4 players and must be before the premiere', () => {
  assert.match(startDraft(league(['a']), BEFORE).error, /at least 2/);
  assert.match(startDraft(league(['a', 'b', 'c', 'd', 'e']), BEFORE).error, /at most 4/);
  assert.match(startDraft(league(), LOCK).error, /before the premiere/);
  const { draft } = startDraft(league(), BEFORE, fixedOrder);
  assert.equal(draft.status, 'drafting');
  assert.equal(draft.order.length, 3);
  assert.equal(draft.turnUid, draft.order[0]);
  assert.equal(draft.turnEndsAt, BEFORE + 8 * 3600e3);
});

test('picks are exclusive, one per tier, and only on your turn', () => {
  let { draft } = startDraft(league(), BEFORE, fixedOrder);
  const first = draft.turnUid, second = turnFor(draft.order, 1);
  assert.match(applyPick(draft, second, 'chloe-kim', BEFORE).error, /isn't your turn/);
  draft = applyPick(draft, first, 'chloe-kim', BEFORE).draft;
  assert.match(applyPick(draft, second, 'chloe-kim', BEFORE).error, /already been picked/);
  draft = applyPick(draft, second, 'kristin-chenoweth', BEFORE).draft;
  const third = draft.turnUid;
  draft = applyPick(draft, third, 'taylor-hale', BEFORE).draft;
  // snake: third picks again
  assert.equal(draft.turnUid, third);
  assert.match(applyPick(draft, third, 'q-burdette', BEFORE).error, /already have a tier 4/);
});

test('a full draft finishes with exclusive five-player teams', () => {
  let { draft } = startDraft(league(['a', 'b', 'c', 'd']), BEFORE, fixedOrder);
  let t = BEFORE;
  while (draft.status === 'drafting') {
    draft = applyPick(draft, draft.turnUid, autoChoice(draft, draft.turnUid), t).draft;
    t += 60000;
  }
  assert.equal(draft.pickNo, totalPicks(draft));
  const all = Object.values(draft.teams).flatMap((x) => Object.values(x));
  assert.equal(all.length, 20);
  assert.equal(new Set(all).size, 20);
  for (const team of Object.values(draft.teams)) assert.deepEqual(Object.keys(team).map(Number).sort(), [1, 2, 3, 4, 5]);
});

test('overdue picks are auto-picked, and everything finishes at the premiere', () => {
  let { draft } = startDraft(league(), BEFORE, fixedOrder);
  const r1 = catchUp(draft, BEFORE + 1000);
  assert.equal(r1.made, 0);
  const r2 = catchUp(draft, BEFORE + 8 * 3600e3 + 1);
  assert.equal(r2.made, 1);
  assert.equal(r2.draft.log[0].auto, true);
  const r3 = catchUp(draft, LOCK);
  assert.equal(r3.draft.status, 'done');
  assert.equal(r3.made, 15);
});

test('turn deadlines never run past the premiere', () => {
  const nearLock = LOCK - 3600e3;
  const { draft } = startDraft(league(), nearLock, fixedOrder);
  assert.equal(draft.turnEndsAt, LOCK);
});

test('draft replacements: only from players nobody in the league has', () => {
  let { draft } = startDraft(league(['a', 'b']), BEFORE, fixedOrder);
  while (draft.status === 'drafting') draft = applyPick(draft, draft.turnUid, autoChoice(draft, draft.turnUid), BEFORE).draft;
  const lg = { ...league(['a', 'b']), draft, swaps: [] };
  const aT5 = draft.teams.a[5];
  const results = { episodes: { 1: { murdered: [aT5], banished: [], shields: [] } } };
  const now = new Date('2027-01-16T12:00:00-05:00');
  const opts = draftSwapOptions(lg, 'a', 5, results, now).map((p) => p.id);
  assert.ok(!opts.includes(draft.teams.b[5]));
  assert.ok(!opts.includes(aT5));
  assert.equal(opts.length, 2);
  const res = addDraftSwap(lg, 'a', 5, opts[0], results, now);
  assert.deepEqual(res.swaps, [{ uid: 'a', tier: 5, playerId: opts[0], fromEpisode: 3 }]);
  const lg2 = { ...lg, swaps: res.swaps };
  assert.equal(draftRosterAt(lg2, 'a', 3)[5], opts[0]);
  assert.equal(swapsLeft(lg2, 'a'), 2);
  assert.match(addDraftSwap(lg, 'a', 1, 'chloe-kim', results, now).error, /only replace a player who is out/);
});

test('draft teams score like classic teams, with bonus calls from the classic team', () => {
  let { draft } = startDraft(league(['a', 'b']), BEFORE, fixedOrder);
  while (draft.status === 'drafting') draft = applyPick(draft, draft.turnUid, autoChoice(draft, draft.turnUid), BEFORE).draft;
  const lg = { ...league(['a', 'b']), draft, swaps: [] };
  const tA = draftTeamFor(lg, 'a', { captains: { 1: draft.teams.a[1] }, classic: { banishCalls: { 1: 'johnny-sibilly' } } });
  const results = { episodes: { 1: { murdered: [], banished: [], shields: [] }, 2: { murdered: [], banished: ['johnny-sibilly'], shields: [] } } };
  const s = scoreTeam(tA, results);
  assert.equal(s.bonus.banishPoints, 2);
  assert.ok(s.playerPoints >= 10);
  assert.deepEqual(neededTiers(draft, 'a'), []);
  assert.equal(available(draft, 4).length, 3);
});

test('draft league standings use draft teams and main-team calls', async () => {
  const { buildLeagueBoard } = await import('../js/draft.js');
  const league = { draft: { status: 'done', order: ['a', 'b'], teams: {
    a: { 1: 'kristin-chenoweth', 2: 'bianca-del-rio', 3: 'gizelle-bryant', 4: 'taylor-hale', 5: 'johnny-sibilly' },
    b: { 1: 'dominic-monaghan', 2: 'joey-graziadei', 3: 'cynthia-bailey', 4: 'michele-fitzgerald', 5: 'jana-craig' },
  } }, names: { a: 'A', b: 'B' } };
  const results = { episodes: { 1: { murdered: ['dominic-monaghan'], banished: [], left: [], shields: ['kristin-chenoweth'] } } };
  const lb = buildLeagueBoard(league, {}, {}, results, '2027-01-15T00:00:00Z');
  assert.equal(lb.rows.length, 2);
  assert.equal(lb.rows[0].uid, 'a');
  assert.ok(lb.rows[0].total > lb.rows[1].total);
  assert.equal(buildLeagueBoard({ draft: { status: 'drafting' } }, {}, {}, results), null);
});

test('every tier has enough players for a full draft league', async () => {
  const { PLAYERS, TIERS } = await import('../js/data.js');
  const { DRAFT_MAX } = await import('../js/draft.js');
  for (const t of TIERS) assert.ok(PLAYERS.filter((p) => p.tier === t.id).length >= DRAFT_MAX, `${t.name} has too few players`);
});
