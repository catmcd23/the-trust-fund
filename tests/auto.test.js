import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airedUnlogged, validateExtraction, parseModelJson, summarize } from '../scripts/lib/auto.js';

const empty = { episodes: {}, season: {} };
const ep = (episode, x = {}) => ({ episode, reported: true, murdered: [], banished: [], left: [], shields: [], notes: '', ...x });

test('aired but unlogged episodes, with a 2-hour buffer', () => {
  assert.deepEqual(airedUnlogged(empty, new Date('2027-01-14T22:30:00-05:00')), []);
  assert.deepEqual(airedUnlogged(empty, new Date('2027-01-15T08:00:00-05:00')), [1, 2]);
  assert.deepEqual(airedUnlogged({ episodes: { 1: {}, 2: {} } }, new Date('2027-01-22T08:00:00-05:00')), [3]);
});

test('saves clean results', () => {
  const r = validateExtraction({ episodes: [
    ep(1, { banished: ['johnny-sibilly'] }),
    ep(2, { murdered: ['cody-simpson'], shields: ['taylor-hale'] }),
  ] }, empty, [1, 2]);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.save[2], { murdered: ['cody-simpson'], banished: [], left: [], shields: ['taylor-hale'], recruited: [] });
});

test('stops at an episode that is not on Wikipedia yet', () => {
  const r = validateExtraction({ episodes: [ep(1, { banished: ['johnny-sibilly'] }), { episode: 2, reported: false }] }, empty, [1, 2]);
  assert.deepEqual(Object.keys(r.save), ['1']);
  assert.match(r.notes.join(), /Episode 2 isn't on Wikipedia/);
});

test('rejects unknown names, players already out, and shields on murdered players', () => {
  assert.match(validateExtraction({ episodes: [ep(1, { murdered: ['alan-cumming'] })] }, empty, [1]).problems[0], /unknown player/);
  const after = { episodes: { 1: { murdered: [], banished: ['johnny-sibilly'], shields: [] } } };
  assert.match(validateExtraction({ episodes: [ep(2, { murdered: ['johnny-sibilly'] })] }, after, [2]).problems[0], /already out/);
  assert.match(validateExtraction({ episodes: [ep(1, { murdered: ['chloe-kim'], shields: ['chloe-kim'] })] }, empty, [1]).problems[0], /shield but was murdered/);
  assert.deepEqual(validateExtraction({ episodes: [ep(1, { murdered: ['chloe-kim'], shields: ['chloe-kim'] })] }, empty, [1]).save, {});
});

test('a problem in one episode stops later episodes from saving', () => {
  const r = validateExtraction({ episodes: [ep(1, { banished: ['nobody'] }), ep(2, { banished: ['johnny-sibilly'] })] }, empty, [1, 2]);
  assert.deepEqual(r.save, {});
});

test('players who leave another way count as out', () => {
  const r = validateExtraction({ episodes: [ep(1, { left: ['casey-wilson'] })] }, empty, [1]);
  assert.deepEqual(r.save[1].left, ['casey-wilson']);
  assert.match(r.notes.join(), /left the game another way/);
});

test('finale needs finalists still in the game and a winner among them', () => {
  const ok = validateExtraction({ episodes: [ep(11)], finale: { reported: true, finalists: ['taylor-hale', 'chloe-kim'], winner: 'taylor-hale' } }, empty, [11]);
  assert.deepEqual(ok.season, { finalists: ['taylor-hale', 'chloe-kim'], winners: ['taylor-hale'] });
  const bad = validateExtraction({ episodes: [ep(11)], finale: { reported: true, finalists: ['taylor-hale'], winner: 'chloe-kim' } }, empty, [11]);
  assert.equal(bad.season, null);
  assert.deepEqual(bad.save, {});
});

test('reads JSON even with extra text around it', () => {
  assert.deepEqual(parseModelJson('Here you go:\n{"episodes":[]}\nDone'), { episodes: [] });
});

test('summary names players and says how to fix', () => {
  const s = summarize(validateExtraction({ episodes: [ep(1, { banished: ['johnny-sibilly'] })] }, empty, [1]), 'https://thetrustfund.app');
  assert.equal(s.title, 'Results saved: episode 1');
  assert.match(s.body, /Banished: Johnny Sibilly/);
  assert.match(s.body, /admin\.html/);
});

test('saves the original Traitors once, and rejects a bad list', () => {
  const ok = validateExtraction({ original_traitors: ['taylor-hale', 'q-burdette'], episodes: [ep(1)] }, empty, [1]);
  assert.deepEqual(ok.traitors, ['taylor-hale', 'q-burdette']);
  const bad = validateExtraction({ original_traitors: ['alan-cumming'], episodes: [ep(1)] }, empty, [1]);
  assert.equal(bad.traitors, null);
  assert.match(bad.problems.join(), /Traitors list/);
  const already = validateExtraction({ original_traitors: ['chloe-kim'], episodes: [ep(2)] }, { episodes: { 1: {} }, traitors: ['taylor-hale'] }, [2]);
  assert.equal(already.traitors, null);
});

test('recruits and shared wins are read and checked', () => {
  const r = validateExtraction({
    original_traitors: ['casey-wilson'],
    episodes: [ep(1, { recruited: ['q-burdette', 'casey-wilson'] })],
  }, empty, [1]);
  assert.deepEqual(r.save[1].recruited, ['q-burdette']); // an original Traitor can't be recruited
  const shared = validateExtraction({ episodes: [ep(11)], finale: { reported: true, finalists: ['taylor-hale', 'chloe-kim'], winners: ['taylor-hale', 'chloe-kim'] } }, empty, [11]);
  assert.deepEqual(shared.season.winners, ['taylor-hale', 'chloe-kim']);
  const none = validateExtraction({ episodes: [ep(11)], finale: { reported: true, finalists: ['taylor-hale'], winners: [] } }, empty, [11]);
  assert.match(none.problems.join(' '), /no winner found/);
});
