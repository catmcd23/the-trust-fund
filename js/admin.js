// Results entry: about five minutes per episode.
// Pick the episode, mark who was murdered, banished or won a shield, save.
// Access is enforced by firestore.rules (admins/{uid} must exist), not by this page.

import { PLAYERS, WEEKS, FINALE_EPISODE, playerById } from './data.js';
import { castStatus, loggedEpisodes, buildLeaderboard, buildPublicTeams } from './scoring.js';
import { buildLeagueBoard } from './draft.js';
import { getStore, DEMO, now } from './store.js';

const root = document.getElementById('admin');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EPISODES = WEEKS.flatMap((w) => w.episodes.map((ep) => ({ ep, week: w.week, airAt: w.airAt })));
const fmt = (iso) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' }).format(new Date(iso));

const S = { store: null, user: null, admin: false, results: { episodes: {}, season: {} }, ep: null, msg: '' };

function shell(body) {
  root.innerHTML = `
    ${DEMO ? '<div class="demo-bar">Demo mode: results are saved in this browser only.</div>' : ''}
    <header class="top"><div class="brand"><a class="wordmark" href="./">the trust fund<span>.</span></a><span class="meta">Admin</span></div>
      <h1>Log results</h1></header>
    <main>${S.msg ? `<p class="error" role="status">${esc(S.msg)}</p>` : ''}${body}</main>`;
}

function render() {
  if (!S.user) return shell('<button class="btn primary block" data-action="signin">Sign in</button>');
  if (!S.admin) return shell('<p>This account isn\'t an admin. Add its user ID to the <code>admins</code> collection in Firestore.</p><p class="cell-sub">Your user ID: ' + esc(S.user.uid) + '</p>');

  const logged = loggedEpisodes(S.results);
  if (S.ep === null) S.ep = EPISODES.find((e) => !logged.includes(e.ep))?.ep ?? FINALE_EPISODE;
  const ep = S.ep;
  const existing = S.results.episodes[ep] || { murdered: [], banished: [], shields: [] };
  const before = castStatus(S.results, ep - 1);
  const stillIn = PLAYERS.filter((p) => before[p.id].outEp === null);
  const isFinale = ep === FINALE_EPISODE;
  const season = S.results.season || {};

  const epOptions = EPISODES.map((e) =>
    `<option value="${e.ep}" ${e.ep === ep ? 'selected' : ''}>Episode ${e.ep} · ${fmt(e.airAt)}${logged.includes(e.ep) ? ' ✓' : ''}</option>`).join('');

  const rows = stillIn.map((p) => {
    const v = existing.murdered?.includes(p.id) ? 'murdered' : existing.banished?.includes(p.id) ? 'banished' : existing.left?.includes(p.id) ? 'left' : 'in';
    return `<tr><td><b>${esc(p.name)}</b><div class="cell-sub">Tier ${p.tier}</div></td>
      <td><select name="fate-${p.id}" aria-label="${esc(p.name)} result">
        <option value="in" ${v === 'in' ? 'selected' : ''}>Survived</option>
        <option value="murdered" ${v === 'murdered' ? 'selected' : ''}>Murdered</option>
        <option value="banished" ${v === 'banished' ? 'selected' : ''}>Banished</option>
        <option value="left" ${v === 'left' ? 'selected' : ''}>Left the game</option></select></td>
      <td class="num"><input type="checkbox" name="shield-${p.id}" aria-label="${esc(p.name)} won a shield" ${existing.shields?.includes(p.id) ? 'checked' : ''} style="width:22px;height:22px;accent-color:#e8b04b"></td></tr>`;
  }).join('');

  const finale = isFinale ? `
    <div class="card stack">
      <h2>Finale</h2>
      <p class="sub">Tick everyone who made the final, then pick the winner.</p>
      ${stillIn.map((p) => `<label class="check"><input type="checkbox" name="finalist-${p.id}" ${season.finalists?.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}
      <label class="field">Winner
        <select name="winner"><option value="">Not decided yet</option>
        ${stillIn.map((p) => `<option value="${p.id}" ${season.winner === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    </div>` : '';

  shell(`
    <label class="field">Episode <select data-action="episode">${epOptions}</select></label>
    <p class="sub">${stillIn.length} players went into this episode. Everyone left on "Survived" gets +1.</p>
    <form class="stack" data-form="results">
      <table><thead><tr><th scope="col">Player</th><th scope="col">Result</th><th scope="col" class="num">Shield</th></tr></thead>
        <tbody>${rows}</tbody></table>
      ${finale}
      <button class="btn primary block" type="submit">Save episode ${ep}</button>
    </form>
    ${logged.includes(ep) ? `<button class="btn block" data-action="clear">Clear episode ${ep}</button>` : ''}
    <p class="sub">Logged so far: ${logged.length ? logged.map((n) => 'Ep ' + n).join(', ') : 'none'}.
      Fix mistakes by re-saving an episode: scores recalculate for everyone.</p>
    <form class="card stack" data-form="traitors">
      <h2>Original Traitors</h2>
      <p class="sub">Revealed in the premiere. Used to score "Name the Traitors". The automatic job fills this in; tick them here if it didn't.</p>
      ${PLAYERS.map((p) => `<label class="check"><input type="checkbox" name="traitor-${p.id}" ${(S.results.traitors || []).includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}
      <button class="btn block" type="submit">Save Traitors</button>
    </form>
    <button class="btn block" data-action="rebuild">Rebuild leaderboard</button>
    <p class="sub">Saving an episode rebuilds the leaderboard automatically. Use this after the premiere locks teams, or if a save was interrupted.</p>
    <a href="./">Back to the game</a>`);
}

// Score every team and save one leaderboard document that all players read.
// Only public fields go in: name, points, rank, and the captain for the last aired week.
async function rebuildLeaderboard() {
  const teams = await S.store.listTeams();
  const board = buildLeaderboard(teams, S.results, now().toISOString());
  await S.store.saveLeaderboard(board);
  await S.store.savePublicTeams(buildPublicTeams(teams, S.results, board, now().toISOString()));
  // Draft leagues get their own standings.
  const byUid = Object.fromEntries(teams.map((t) => [t.uid, t]));
  for (const l of await S.store.listDraftLeagues()) {
    if (l.draft?.status !== 'done') continue;
    const lb = buildLeagueBoard(l, await S.store.listDraftCaptains(l.id), byUid, S.results, now().toISOString());
    if (lb) await S.store.saveLeagueBoard(l.id, lb);
  }
  return teams.length;
}

root.addEventListener('change', (e) => {
  if (e.target.dataset.action === 'episode') { S.ep = Number(e.target.value); S.msg = ''; render(); }
});

root.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (e.target.dataset.form === 'traitors') {
    const traitors = [...f.keys()].filter((k) => k.startsWith('traitor-')).map((k) => k.slice(8));
    try {
      const results = await S.store.getResults();
      results.traitors = traitors;
      await S.store.saveResults(results);
      S.results = results;
      const n = await rebuildLeaderboard();
      S.msg = `Saved ${traitors.length} original Traitors. Leaderboard updated for ${n} teams.`;
    } catch (err) {
      S.msg = 'Save failed: ' + (err.message || err);
    }
    return render();
  }
  const data = { murdered: [], banished: [], left: [], shields: [] };
  for (const [k, v] of f.entries()) {
    if (k.startsWith('fate-') && v !== 'in') data[v].push(k.slice(5));
    if (k.startsWith('shield-')) data.shields.push(k.slice(7));
  }
  const both = data.shields.filter((id) => data.murdered.includes(id));
  if (both.length && !confirm(`${both.map((id) => playerById[id].name).join(', ')} won a shield but is marked murdered. Save anyway?`)) return;
  try {
    const results = await S.store.getResults();
    results.episodes = { ...results.episodes, [S.ep]: data };
    if (S.ep === FINALE_EPISODE) {
      const finalists = [...f.keys()].filter((k) => k.startsWith('finalist-')).map((k) => k.slice(9));
      results.season = { finalists, winner: f.get('winner') || null };
    }
    await S.store.saveResults(results);
    S.results = results;
    const n = await rebuildLeaderboard();
    S.msg = `Saved episode ${S.ep}. Leaderboard updated for ${n} teams.`;
    S.ep = null;
  } catch (err) {
    console.error(err);
    S.msg = 'Save failed: ' + (err.message || err);
  }
  render();
});

root.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-action]')?.dataset.action;
  if (a === 'signin') await S.store.signIn();
  if (a === 'clear' && confirm(`Clear all results for episode ${S.ep}?`)) {
    const results = await S.store.getResults();
    delete results.episodes[S.ep];
    if (S.ep === FINALE_EPISODE) results.season = {};
    await S.store.saveResults(results);
    S.results = results;
    await rebuildLeaderboard();
    S.msg = `Cleared episode ${S.ep}.`;
    render();
  }
  if (a === 'rebuild') {
    try {
      const n = await rebuildLeaderboard();
      S.msg = `Leaderboard rebuilt for ${n} teams.`;
    } catch (err) {
      S.msg = 'Rebuild failed: ' + (err.message || err);
    }
    render();
  }
});

(async () => {
  S.store = await getStore();
  S.store.onUser(async (u) => {
    S.user = u;
    S.admin = u ? await S.store.isAdmin(u.uid) : false;
    S.results = await S.store.getResults();
    render();
  });
})();
