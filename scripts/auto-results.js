// Automatic episode results. Runs on GitHub Actions the morning after each episode
// (.github/workflows/results.yml).
//
// 1. Finds episodes that have aired but have no results yet.
// 2. Reads the season's Wikipedia article and asks Claude to pull out who was murdered,
//    banished or won a shield.
// 3. Checks that against the cast and the game so far. Anything odd is not saved.
// 4. Saves results, rebuilds the leaderboard, and writes a summary that the workflow
//    posts as a GitHub issue (GitHub emails it to you).
//
// Env: FIREBASE_SERVICE_ACCOUNT (JSON), ANTHROPIC_API_KEY.
// Optional: DRY_RUN=1 (read and check, save nothing), LAST_TRY=1 (report even if Wikipedia isn't updated yet),
//           WIKI_TITLE, ANTHROPIC_MODEL, NOW (pretend time, for testing).

import { writeFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { buildLeaderboard, buildPublicTeams } from '../js/scoring.js';
import { buildLeagueBoard } from '../js/draft.js';
import { airedUnlogged, buildPrompt, parseModelJson, validateExtraction, summarize } from './lib/auto.js';

const SITE = 'https://thetrustfund.app';
const WIKI_TITLES = [process.env.WIKI_TITLE, 'The Traitors (American TV series) season 5'].filter(Boolean);
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const DRY = !!process.env.DRY_RUN;
const now = process.env.NOW ? new Date(process.env.NOW) : new Date();

function report(status, title, body) {
  writeFileSync('auto-summary.md', `${title}\n${body}\n`);
  writeFileSync('auto-status', status);
  console.log(`[${status}] ${title}\n${body}`);
}

async function fetchWikitext() {
  for (let title of WIKI_TITLES) {
    for (let hop = 0; hop < 3; hop++) {
      const url = `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title.replace(/ /g, '_'))}&action=raw`;
      const res = await fetch(url, { headers: { 'User-Agent': 'TheTrustFund/1.0 (fan game results job; https://thetrustfund.app)' } });
      if (!res.ok) break;
      const text = await res.text();
      const redirect = text.match(/^#REDIRECT\s*\[\[([^\]#|]+)/i);
      if (redirect) { title = redirect[1]; continue; }
      return { title, text: text.slice(0, 180000) };
    }
  }
  throw new Error(`Couldn't find the Wikipedia article (tried: ${WIKI_TITLES.join('; ')}).`);
}

async function askClaude(prompt) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 3000, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return data.content.map((c) => c.text || '').join('');
}

async function main() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error('Missing the FIREBASE_SERVICE_ACCOUNT secret.');
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Missing the ANTHROPIC_API_KEY secret.');

  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = getFirestore();
  const resultsRef = db.doc('results/s5');
  const snap = await resultsRef.get();
  const data = snap.exists ? snap.data() : {};
  const results = { episodes: data.episodes || {}, season: data.season || {}, traitors: data.traitors || [] };

  const todo = airedUnlogged(results, now);
  if (!todo.length) { console.log('Nothing to do: every aired episode already has results.'); return; }
  console.log(`Episodes to fill: ${todo.join(', ')}`);

  const wiki = await fetchWikitext();
  console.log(`Read Wikipedia: ${wiki.title} (${wiki.text.length} characters)`);
  const extraction = parseModelJson(await askClaude(buildPrompt(wiki.text, todo, results)));
  const checked = validateExtraction(extraction, results, todo);
  const savedEps = Object.keys(checked.save);

  if (!savedEps.length && !checked.problems.length) {
    // Wikipedia just hasn't been updated yet: stay quiet unless this is the last scheduled try.
    if (process.env.LAST_TRY) {
      const s = summarize(checked, SITE);
      report('problem', `Results not saved: Wikipedia hasn't covered episode ${todo[0]} yet`, s.body);
    } else {
      console.log(checked.notes.join('\n') || 'Not on Wikipedia yet. Will try again later.');
    }
    return;
  }

  if (savedEps.length && !DRY) {
    const merged = {
      episodes: { ...results.episodes, ...checked.save },
      season: checked.season || results.season,
      traitors: checked.traitors || results.traitors,
    };
    await resultsRef.set(merged);
    const teams = (await db.collection('teams').get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
    const board = buildLeaderboard(teams, merged, now.toISOString());
    await db.doc('leaderboard/s5').set(board);
    const snaps = Object.entries(buildPublicTeams(teams, merged, board, now.toISOString()));
    for (let i = 0; i < snaps.length; i += 400) {
      const batch = db.batch();
      for (const [uid, snap] of snaps.slice(i, i + 400)) batch.set(db.doc(`publicTeams/${uid}`), snap);
      await batch.commit();
    }
    // Standings for each finished draft league.
    const byUid = Object.fromEntries(teams.map((t) => [t.uid, t]));
    const drafts = (await db.collection('leagues').where('mode', '==', 'draft').get()).docs;
    for (const doc of drafts) {
      const l = { id: doc.id, ...doc.data() };
      if (l.draft?.status !== 'done') continue;
      const caps = (await db.collection('draftTeams').where('leagueId', '==', l.id).get()).docs
        .reduce((m, x) => ({ ...m, [x.data().uid]: x.data().captains || {} }), {});
      await db.doc(`leagueBoards/${l.id}`).set(buildLeagueBoard(l, caps, byUid, merged, now.toISOString()));
    }
    console.log(`Saved episodes ${savedEps.join(', ')} and rebuilt the leaderboard for ${teams.length} teams and ${drafts.length} draft leagues.`);
  }

  const s = summarize(checked, SITE);
  report(checked.problems.length ? 'problem' : 'saved', (DRY ? '[Dry run] ' : '') + s.title, s.body);
}

main().catch((e) => {
  console.error(e);
  report('problem', 'Results job failed: needs you', `The automatic results job hit an error and saved nothing:\n\n\`${e.message}\`\n\nYou can log this episode by hand at ${SITE}/admin.html.`);
});
