// Results entry: about five minutes per episode.
// Pick the episode, mark who was murdered, banished or won a shield, save.
// Access is enforced by firestore.rules (admins/{uid} must exist), not by this page.

import { PLAYERS, WEEKS, FINALE_EPISODE, playerById } from './data.js';
import { castStatus, winnersOf, loggedEpisodes, buildLeaderboard, buildPublicTeams } from './scoring.js';
import { buildLeagueBoard } from './draft.js';
import { getStore, DEMO, now } from './store.js';

const root = document.getElementById('admin');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EPISODES = WEEKS.flatMap((w) => w.episodes.map((ep) => ({ ep, week: w.week, airAt: w.airAt })));
const fmt = (iso) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' }).format(new Date(iso));

const S = { store: null, user: null, admin: false, results: { episodes: {}, season: {} }, ep: null, msg: '', players: null, q: '', lq: '' };

function shell(body) {
  root.innerHTML = `
    ${DEMO ? '<div class="demo-bar">Demo mode: results are saved in this browser only.</div>' : ''}
    <header class="top"><div class="brand"><a class="wordmark" href="./">The Trust Fund</a><span class="meta">Admin</span></div>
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
      <td class="num"><input type="checkbox" name="shield-${p.id}" aria-label="${esc(p.name)} won a shield" ${existing.shields?.includes(p.id) ? 'checked' : ''} class="tick"></td>
      <td class="num"><input type="checkbox" name="recruited-${p.id}" aria-label="${esc(p.name)} was recruited as a Traitor" ${existing.recruited?.includes(p.id) ? 'checked' : ''} class="tick"></td></tr>`;
  }).join('');

  const finale = isFinale ? `
    <div class="card stack">
      <h2>Finale</h2>
      <p class="sub">Tick everyone who made the final, then everyone who won. If they shared the win, tick them all. A Traitor who wins gets 15 instead of 10.</p>
      ${stillIn.map((p) => `<label class="check"><input type="checkbox" name="finalist-${p.id}" ${season.finalists?.includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}
      <h2>Winners</h2>
      ${stillIn.map((p) => `<label class="check"><input type="checkbox" name="winner-${p.id}" ${winnersOf(season).includes(p.id) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}
    </div>` : '';

  shell(`
    <label class="field">Episode <select data-action="episode">${epOptions}</select></label>
    <p class="sub">${stillIn.length} players went into this episode. Everyone left on "Survived" gets +1.</p>
    <form class="stack" data-form="results">
      <table><thead><tr><th scope="col">Player</th><th scope="col">Result</th><th scope="col" class="num">Shield</th><th scope="col" class="num">Recruit</th></tr></thead>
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
    ${playersSection()}
    <button class="btn block" data-action="rebuild">Rebuild leaderboard</button>
    <p class="sub">Saving an episode rebuilds the leaderboard automatically. Use this after the premiere locks teams, or if a save was interrupted.</p>
    <a href="./">Back to the game</a>`);
}

// ---- Players: sign-up counts, and renaming or hiding a team ----
// Loaded only when asked, because it reads every team and league (costs database reads).
function playersSection() {
  if (!S.players) {
    return `<div class="card stack"><h2>Players</h2>
      <p class="sub">How many people are playing, and rename or hide a team with an inappropriate name.</p>
      <button class="btn block" data-action="load-players">Load players</button></div>`;
  }
  const { teams, leagues } = S.players;
  const drafts = leagues.filter((l) => l.mode === 'draft');
  const inLeague = new Set(leagues.flatMap((l) => l.members || []));
  const q = S.q.trim().toLowerCase();
  const list = teams
    .filter((t) => !q || (t.displayName || '').toLowerCase().includes(q) || t.uid.toLowerCase().includes(q))
    .sort((a, b) => Number(!!b.hidden) - Number(!!a.hidden) || (a.displayName || '').localeCompare(b.displayName || ''))
    .slice(0, 50);
  return `<div class="card stack"><h2>Players</h2>
    <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr));text-align:center">
      <div><b style="font-size:26px">${teams.length}</b><div class="cell-sub">teams</div></div>
      <div><b style="font-size:26px">${leagues.length - drafts.length}</b><div class="cell-sub">classic leagues</div></div>
      <div><b style="font-size:26px">${drafts.length}</b><div class="cell-sub">draft leagues</div></div>
    </div>
    <p class="sub">${inLeague.size} people are in at least one league. Draft leagues: ${['waiting', 'drafting', 'done'].map((st) => `${drafts.filter((l) => l.draft?.status === st).length} ${st}`).join(', ')}.${teams.some((t) => t.hidden) ? ` Hidden teams: ${teams.filter((t) => t.hidden).length}.` : ''}</p>
    <label class="field">Find a team <input type="search" data-action="player-search" value="${esc(S.q)}" placeholder="Team name"></label>
    ${list.map((t) => `<form class="stack" data-form="moderate" data-uid="${esc(t.uid)}" style="border-top:1px solid #0002;padding-top:10px">
      <div class="row" style="gap:8px"><input name="name" maxlength="24" value="${esc(t.displayName)}" aria-label="Team name" style="flex:1;min-width:0">
        <button class="btn" type="submit" style="flex:none">Save</button></div>
      <label class="check"><input type="checkbox" name="hidden" ${t.hidden ? 'checked' : ''}><span>Hide from the Everyone leaderboard (their leagues still see them)</span></label>
    </form>`).join('') || '<p class="sub">No teams match.</p>'}
    ${teams.length > 50 && !q ? '<p class="sub">Showing 50. Search to find others.</p>' : ''}
    <button class="btn block" data-action="load-players">Refresh counts</button>
  </div>
  ${leaguesSection(leagues, teams)}`;
}

function leaguesSection(leagues, teams) {
  const nameOf = Object.fromEntries(teams.map((t) => [t.uid, t.displayName]));
  const q = S.lq.trim().toLowerCase();
  const list = leagues
    .filter((l) => !q || (l.name || '').toLowerCase().includes(q))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    .slice(0, 50);
  return `<div class="card stack"><h2>Leagues</h2>
    <label class="field">Find a league <input type="search" data-action="league-search" value="${esc(S.lq)}" placeholder="League name"></label>
    ${list.map((l) => {
      const owner = l.names?.[l.ownerUid] || nameOf[l.ownerUid] || 'unknown';
      const type = l.mode === 'draft' ? `Draft (${l.draft?.status || 'waiting'})` : 'Classic';
      return `<div class="row" style="border-top:1px solid #0002;padding-top:10px;gap:10px;align-items:flex-start">
        <div style="min-width:0"><b>${esc(l.name)}</b>
          <div class="cell-sub">${type} · ${(l.members || []).length} member${(l.members || []).length === 1 ? '' : 's'} · started by ${esc(owner)}</div></div>
        <button class="btn" style="flex:none" data-action="delete-league" data-id="${esc(l.id)}">Delete</button></div>`;
    }).join('') || '<p class="sub">No leagues match.</p>'}
    ${leagues.length > 50 && !q ? '<p class="sub">Showing 50. Search to find others.</p>' : ''}
    <p class="sub" style="font-size:12px">Deleting a league removes it for everyone in it. Their teams and points aren't affected.</p>
  </div>`;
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

root.addEventListener('input', (e) => {
  const act = e.target.dataset.action;
  if (act !== 'player-search' && act !== 'league-search') return;
  const key = act === 'player-search' ? 'q' : 'lq';
  S[key] = e.target.value;
  render();
  const box = root.querySelector(`[data-action="${act}"]`);
  box.focus(); box.setSelectionRange(S[key].length, S[key].length);
});

root.addEventListener('change', (e) => {
  if (e.target.dataset.action === 'episode') { S.ep = Number(e.target.value); S.msg = ''; render(); }
});

root.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (e.target.dataset.form === 'moderate') {
    const uid = e.target.dataset.uid;
    const displayName = String(f.get('name') || '').trim().slice(0, 24);
    const hidden = f.get('hidden') === 'on';
    if (!displayName) { S.msg = 'A team needs a name.'; return render(); }
    try {
      await S.store.moderateTeam(uid, { displayName, hidden });
      Object.assign(S.players.teams.find((t) => t.uid === uid), { displayName, hidden });
      await rebuildLeaderboard();
      S.msg = `Saved “${displayName}”${hidden ? ' (hidden from the Everyone leaderboard)' : ''}. Leaderboard updated.`;
    } catch (err) {
      S.msg = 'Save failed: ' + (err.message || err) + '. Have the latest database rules been published?';
    }
    return render();
  }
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
  const data = { murdered: [], banished: [], left: [], shields: [], recruited: [] };
  for (const [k, v] of f.entries()) {
    if (k.startsWith('fate-') && v !== 'in') data[v].push(k.slice(5));
    if (k.startsWith('shield-')) data.shields.push(k.slice(7));
    if (k.startsWith('recruited-')) data.recruited.push(k.slice(10));
  }
  const both = data.shields.filter((id) => data.murdered.includes(id));
  if (both.length && !confirm(`${both.map((id) => playerById[id].name).join(', ')} won a shield but is marked murdered. Save anyway?`)) return;
  try {
    const results = await S.store.getResults();
    results.episodes = { ...results.episodes, [S.ep]: data };
    if (S.ep === FINALE_EPISODE) {
      const finalists = [...f.keys()].filter((k) => k.startsWith('finalist-')).map((k) => k.slice(9));
      const winners = [...f.keys()].filter((k) => k.startsWith('winner-')).map((k) => k.slice(7));
      results.season = { finalists: [...new Set([...finalists, ...winners])], winners };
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
  if (a === 'delete-league') {
    const id = e.target.closest('[data-action]').dataset.id;
    const l = S.players.leagues.find((x) => x.id === id);
    if (!confirm(`Delete “${l?.name}” (${(l?.members || []).length} members)? This can't be undone.`)) return;
    try {
      await S.store.deleteLeague(id);
      if (l?.mode === 'draft') await S.store.deleteLeagueExtras(id);
      S.players.leagues = S.players.leagues.filter((x) => x.id !== id);
      S.msg = `Deleted “${l?.name}”.`;
    } catch (err) { S.msg = 'Delete failed: ' + (err.message || err) + '. Have the latest database rules been published?'; }
    return render();
  }
  if (a === 'load-players') {
    try {
      const [teams, leagues] = await Promise.all([S.store.listTeams(), S.store.listLeagues()]);
      S.players = { teams, leagues };
    } catch (err) { S.msg = 'Loading players failed: ' + (err.message || err); }
    return render();
  }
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
