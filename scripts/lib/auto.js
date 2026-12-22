// Pure logic for the automatic results job (scripts/auto-results.js). Tested in tests/auto.test.js.

import { PLAYERS, WEEKS, FINALE_EPISODE, playerById } from '../../js/data.js';
import { castStatus, isOutBefore, loggedEpisodes, winnersOf } from '../../js/scoring.js';

const EPISODE_LENGTH_MS = 2 * 60 * 60 * 1000; // give each air time 2 hours before treating it as aired

export const ALL_EPISODES = WEEKS.flatMap((w) => w.episodes.map((ep) => ({ ep, airAt: w.airAt })));

// Episodes that have aired but have no results yet, in order.
export function airedUnlogged(results, now = new Date()) {
  const logged = new Set(loggedEpisodes(results));
  return ALL_EPISODES
    .filter((e) => new Date(e.airAt).getTime() + EPISODE_LENGTH_MS <= now.getTime() && !logged.has(e.ep))
    .map((e) => e.ep);
}

export function buildPrompt(wikitext, episodes, results) {
  const status = castStatus(results);
  const cast = PLAYERS.map((p) => {
    const s = status[p.id];
    return `${p.id} = ${p.name}${s.outEp !== null ? ` (already out: ${s.how} in episode ${s.outEp})` : ''}`;
  }).join('\n');
  const wantFinale = episodes.includes(FINALE_EPISODE);

  return `You are reading the Wikipedia article for Season 5 of the American TV show "The Traitors" (Peacock, 2027).
Report what the article says happened in these episodes: ${episodes.join(', ')}.

Cast (use these ids exactly):
${cast}

For each episode, list:
- murdered: players murdered by the Traitors (their murder is revealed in that episode)
- banished: players banished at that episode's round table
- left: players who left the game any other way in that episode (withdrew, removed). Being "recruited" as a Traitor does NOT count as leaving
- shields: players who won a shield in that episode
- recruited: Faithfuls who accepted an offer to become a Traitor in that episode (not the original Traitors, and not anyone who turned it down)

Rules:
- Only report what the article explicitly states. Never guess or use outside knowledge.
- If the article doesn't cover an episode yet, set "reported": false for it and leave its lists empty.
- Use the article's episode numbering.
- Also list "original_traitors": the players chosen as Traitors at the start of the season (not later recruits), if the article says who they are. Otherwise an empty list.
${wantFinale ? '- Also report the finale: the players still in the game at the end ("finalists") and "winners": everyone who won, even if several players shared the win.\n' : ''}
Reply with JSON only, no other text:
{"original_traitors":[],
 "episodes":[{"episode":1,"reported":true,"murdered":[],"banished":[],"left":[],"shields":[],"recruited":[],"notes":""}],
 "finale":{"reported":false,"finalists":[],"winners":[],"notes":""}}

Article wikitext:
<<<
${wikitext}
>>>`;
}

export function parseModelJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('The reader returned no JSON.');
  return JSON.parse(text.slice(start, end + 1));
}

const MAX_OUT_PER_EPISODE = 4;

// Check the extraction against the cast and the game so far.
// Returns the episodes that are safe to save (in order, stopping at the first gap or problem).
export function validateExtraction(extraction, results, episodes) {
  const problems = [];
  const notes = [];
  const save = {};
  let season = null;
  const working = { episodes: { ...(results.episodes || {}) }, season: results.season || {} };
  const byEp = Object.fromEntries((extraction.episodes || []).map((e) => [Number(e.episode), e]));

  for (const n of episodes) {
    const e = byEp[n];
    if (!e || !e.reported) { notes.push(`Episode ${n} isn't on Wikipedia yet.`); break; }

    const list = (k) => [...new Set((e[k] || []).map(String))];
    const murdered = list('murdered');
    const banished = list('banished');
    const left = list('left');
    const shields = list('shields');
    const original = new Set([...(results.traitors || []), ...(extraction.original_traitors || []).map(String)]);
    const recruited = list('recruited').filter((id) => !original.has(id));
    const status = castStatus(working);
    const errs = [];

    for (const id of [...murdered, ...banished, ...left, ...shields, ...recruited]) {
      if (!playerById[id]) errs.push(`unknown player "${id}"`);
      else if (isOutBefore(status, id, n)) errs.push(`${playerById[id].name} was already out`);
    }
    const outs = [...murdered, ...banished, ...left];
    for (const id of new Set(outs)) if (outs.filter((x) => x === id).length > 1) errs.push(`${playerById[id]?.name || id} is listed as leaving twice`);
    for (const id of shields) if (murdered.includes(id)) errs.push(`${playerById[id]?.name || id} won a shield but was murdered`);
    if (outs.length > MAX_OUT_PER_EPISODE) errs.push(`${outs.length} players out in one episode looks wrong`);

    if (errs.length) { problems.push(`Episode ${n}: ${[...new Set(errs)].join('; ')}.`); break; }

    if (outs.length === 0) notes.push(`Episode ${n}: no one left the game. Worth a quick check.`);
    if (left.length) notes.push(`Episode ${n}: ${left.map((id) => playerById[id].name).join(', ')} left the game another way (not a banishment).`);
    if (e.notes) notes.push(`Episode ${n} note from the reader: ${e.notes}`);

    save[n] = { murdered, banished, left, shields, recruited };
    working.episodes[n] = save[n];

    if (n === FINALE_EPISODE) {
      const f = extraction.finale || {};
      if (!f.reported) { problems.push('The finale results (finalists and winner) aren\'t on Wikipedia yet, so the finale wasn\'t saved.'); delete save[n]; break; }
      const finalists = [...new Set((f.finalists || []).map(String))];
      const st = castStatus(working);
      const bad = finalists.filter((id) => !playerById[id] || st[id].outEp !== null);
      if (bad.length || !finalists.length) { problems.push(`Finale: finalists don't match who is still in (${bad.join(', ') || 'none listed'}).`); delete save[n]; break; }
      const winners = [...new Set(winnersOf(f).map(String))];
      if (winners.some((id) => !finalists.includes(id))) { problems.push('Finale: a winner isn\'t one of the finalists.'); delete save[n]; break; }
      season = { finalists, winners };
      if (!winners.length) problems.push(`Finale: no winner found, so nobody got the win points. Tick the winners on the admin page. ${f.notes || ''}`.trim());
    }
  }
  // The original Traitors, for "Name the Traitors". Saved once, the first time they're reported.
  let traitors = null;
  if (!(results.traitors || []).length && Object.keys(save).length) {
    const t = [...new Set((extraction.original_traitors || []).map(String))];
    if (t.length && t.length <= 6 && t.every((id) => playerById[id])) traitors = t;
    else if (t.length) problems.push(`The original Traitors list didn't check out (${t.join(', ')}), so it wasn't saved. Tick them on the admin page.`);
  }
  return { save, season, traitors, problems, notes };
}

export function summarize({ save, season, traitors, problems, notes }, siteUrl) {
  const name = (id) => playerById[id]?.name || id;
  const names = (ids) => (ids.length ? ids.map(name).join(', ') : 'none');
  const saved = Object.keys(save).map(Number).sort((a, b) => a - b);
  const lines = [];
  for (const n of saved) {
    const r = save[n];
    lines.push(`**Episode ${n}**`, `- Murdered: ${names(r.murdered)}`, `- Banished: ${names(r.banished)}`, ...(r.left?.length ? [`- Left the game: ${names(r.left)}`] : []),
      `- Shields: ${r.shields.length ? names(r.shields) : 'none found. If someone won one, add it.'}`, ...(r.recruited?.length ? [`- Recruited as a Traitor: ${names(r.recruited)}`] : []), '');
  }
  if (traitors) lines.push('**Original Traitors** (for Name the Traitors)', `- ${names(traitors)}`, '');
  if (season) lines.push(`**Finale**`, `- Finalists: ${names(season.finalists)}`, `- Winners: ${season.winners.length ? names(season.winners) : 'not saved'}`, '');
  if (problems.length) lines.push('**Needs you**', ...problems.map((p) => `- ${p}`), '');
  if (notes.length) lines.push('**Notes**', ...notes.map((p) => `- ${p}`), '');
  lines.push(
    saved.length ? 'The leaderboard has been updated.' : 'Nothing was saved.',
    '',
    `To fix anything, open ${siteUrl}/admin.html, choose the episode, correct it and save. Scores recalculate for everyone.`,
    '',
    '_Read from Wikipedia by the automatic results job._',
  );
  const title = saved.length
    ? `Results saved: episode${saved.length > 1 ? 's' : ''} ${saved.join(', ')}${problems.length ? ' (needs a look)' : ''}`
    : 'Results not saved: needs you';
  return { title, body: lines.join('\n') };
}
