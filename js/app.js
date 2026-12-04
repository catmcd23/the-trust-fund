import { SEASON, TIERS, PLAYERS, WEEKS, FINALE_EPISODE, playerById, tierById } from './data.js';
import {
  POINTS, scoreTeam, rosterAt, castStatus, isOutBefore, isLocked, openWeek, nextEpisode, loggedEpisodes,
  weekOfEpisode, validatePicks, canSetCaptain, eligibleReplacements, addReplacement,
  canCallBanishment, replacementsLeft, validateTraitorGuesses, MAX_REPLACEMENTS, TRAITOR_GUESSES,
} from './scoring.js';
import { getStore, now, DEMO } from './store.js';

const app = document.getElementById('app');
const S = {
  store: null, user: null, profile: null, team: null, board: { rows: [] }, leagues: [], admin: false,
  results: { episodes: {}, season: {} },
  draft: null, tab: 'all', replacingTier: null, joinLeague: null, ageChecked: false, msg: '', busy: false,
};

// ---- Helpers -------------------------------------------------------------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = (id) => playerById[id]?.name || '—';
const fmt = (iso) => new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York',
}).format(new Date(iso)) + ' ET';
const route = () => (location.hash.replace(/^#\/?/, '') || (S.user ? (joinId() ? 'leagues' : 'team') : (joinId() ? 'invite' : 'home'))).split('?')[0];
const go = (r) => { if (route() === r) render(); else location.hash = '#/' + r; };
const joinId = () => new URLSearchParams(location.search).get('join');
const joinName = () => (new URLSearchParams(location.search).get('n') || '').slice(0, 40);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const inviteLink = (id, name) => `${location.origin}${location.pathname}?join=${encodeURIComponent(id)}${name ? `&n=${encodeURIComponent(name)}` : ''}`;

const icons = {
  team: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.8c2 .8 3.2 2.6 3.5 5.2"/></svg>',
  leagues: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3"/></svg>',
  rules: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M9 10h6M9 14h6"/></svg>',
  home: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V9l8-6 8 6v12"/><path d="M4 9h16M9 21v-6h6v6"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFF5E4" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
};

const myName = () => (S.team?.displayName || (S.user?.name || '').split(' ')[0] || 'Player').slice(0, 24);

const DISCLAIMER = 'Free to play, no money involved. An unofficial fan game, not affiliated with or endorsed by Peacock, NBCUniversal, Studio Lambert or The Traitors. The Traitors is a trademark of its owners.';

// ---- Data ----------------------------------------------------------------

async function refresh() {
  const s = S.store;
  const uid = S.user?.uid;
  // Label each read so a permissions error says which one failed.
  const step = (label, p) => Promise.resolve(p).catch((e) => { throw new Error(`${label}: ${e?.message || e}`); });
  const [profile, team, results, board, leagues, admin] = await Promise.all([
    uid ? step('Reading your profile', s.getProfile(uid)) : null,
    uid ? step('Reading your team', s.getTeam(uid)) : null,
    step('Reading results', s.getResults()),
    step('Reading the leaderboard', s.getLeaderboard()),
    uid ? step('Reading your leagues', s.myLeagues(uid)) : [],
    uid ? s.isAdmin(uid) : false,
  ]);
  Object.assign(S, { profile, team, results, board, leagues, admin });
  const id = joinId();
  S.joinLeague = id && uid ? await s.getLeague(id) : null;
}

// Opening an invite link and signing in joins the league right away, before drafting.
async function acceptInvite() {
  const l = S.joinLeague;
  if (!S.user || !l || !S.profile?.ageConfirmedAt) return;
  if (!l.members?.includes(S.user.uid)) {
    await S.store.joinLeague(l.id, S.user.uid, myName());
    S.justJoined = l.name;
  }
  S.tab = l.id;
  S.tabChosen = true;
  S.joinedLeagueId = l.id;
  history.replaceState(null, '', location.pathname + (location.search.includes('demo') ? '?demo' : '') + (S.team ? '#/leagues' : '#/pick'));
  await refresh();
}

async function act(fn) {
  if (S.busy) return;
  S.busy = true; S.msg = '';
  try { await fn(); } catch (e) { console.error(e); S.msg = e?.message || 'Something went wrong. Try again.'; }
  S.busy = false;
  render();
}

// ---- Layout --------------------------------------------------------------

function layout({ title, sub = '', meta = SEASON.label, body, nav = true, bare = false }) {
  const r = route();
  const link = (to, label) => `<a href="#/${to}" ${r === to ? 'aria-current="page"' : ''}>${icons[to]}${label}</a>`;
  const right = S.user ? `<span class="meta">${esc(meta)}</span>` : (r === 'join' ? '' : '<a class="signin-link" href="#/join">Sign in</a>');
  return `
    ${DEMO ? '<div class="demo-bar">Demo mode: everything is saved in this browser only.</div>' : ''}
    <header class="top">
      <div class="brand"><a class="wordmark" href="#/home">the trust fund<span>.</span></a>${right}</div>
      ${bare ? '' : `<h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`}
    </header>
    <main>
      ${S.msg ? `<p class="error" role="alert">${esc(S.msg)}</p>` : ''}
      ${body}
    </main>
    ${nav && S.user ? `<nav class="nav oak" aria-label="Main">${link('home', 'Home')}${link('team', 'My team')}${link('leagues', 'Round table')}${link('rules', 'Rules')}</nav>` : ''}`;
}

function render() {
  if (!S.store) return;
  let view;
  if (route() === 'home') view = homeView();
  else if (route() === 'invite' && !S.user) view = inviteView();
  else if (route() === 'rules' && !S.user) view = rulesView();
  else if (!S.user) view = signInView();
  else if (!S.profile?.ageConfirmedAt) view = ageView();
  else if (route() === 'rules') view = rulesView();
  else if (!S.team || route() === 'pick') view = isLocked(now()) ? (S.team ? teamView() : lockedView()) : (!S.team && !S.introSeen ? tiersIntroView() : pickView());
  else if (route() === 'leagues') view = leaguesView();
  else if (route() === 'welcome') view = welcomeView();
  else view = teamView();
  app.className = 'shell' + (route() === 'home' ? ' home' : '');
  app.innerHTML = view;
}

// ---- Views ---------------------------------------------------------------

// Remember that someone came to start a league, across sign-in (this tab only, not a cookie).
const intent = {
  set(v) { try { sessionStorage.setItem('tf-intent', v); } catch { /* storage off */ } },
  take() { try { const v = sessionStorage.getItem('tf-intent'); sessionStorage.removeItem('tf-intent'); return v; } catch { return null; } },
};

const tierColors = ['background:#4A1A14;color:#FFF5E4', 'background:#C21F3A;color:#FFF5E4', 'background:#FF6B2C', 'background:#0B7A52;color:#FFF5E4', 'background:#FFF5E4'];

const candle = (h) => `<svg width="14" height="${h}" viewBox="0 0 18 ${h + 10}" aria-hidden="true"><path d="M9 2c3 4 3 7 0 10-3-3-3-6 0-10z" fill="#FFC94A"/><rect x="5" y="14" width="8" height="${h - 4}" rx="1" fill="#FFF5E4"/></svg>`;

function homeView() {
  const invited = joinId() && !S.user;
  const cta = !S.user
    ? `<a class="btn primary big block" href="#/join">${invited ? 'Join the league' : "Take your seat, it's free"}</a>`
    : `<a class="btn primary big block" href="#/${S.team ? 'team' : 'pick'}">${S.team ? 'Go to my team' : 'Pick your five'}</a>`;
  return layout({
    bare: true,
    nav: !!(S.user && S.team),
    body: `
      ${invited ? `<div class="card gold stack" style="margin-bottom:16px">
        <h2>You're invited to ${joinName() ? `“${esc(joinName())}”` : 'a private league'}</h2>
        <span class="sub">Tap <b>Join the league</b>: sign in, pick your five, then tap Join. It takes about two minutes.</span>
      </div>` : ''}
      <section class="hero oak">
        <div class="tapestry"></div>
        <div class="inner">
          <div class="row" style="align-items:flex-start"><span class="badge">${esc(SEASON.label)} · ${esc(new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' }).format(new Date(SEASON.lockAt)))}</span>
            <span class="candles">${candle(20)}${candle(30)}${candle(20)}</span></div>
          <h1>Trust no one.<br><em>Except your picks.</em></h1>
          <p>A free fan fantasy game for <b>The Traitors</b> Season 5 on Peacock. Draft 5 players, captain one each week, outlast your group chat. No money involved.</p>
          <div class="sample" aria-label="Example league standings">
            <div class="head"><b>Your round table</b><span>example</span></div>
            <div class="r"><span><i>1</i>Maya R.</span><b>34</b></div>
            <div class="r"><span><i>2</i>Dev</span><b>30</b></div>
            <div class="r you"><span><i>3</i>You</span><b>27</b></div>
          </div>
          ${cta}
          <button class="btn block" data-action="start-league" style="background:transparent;color:#FFF5E4;border-color:#FFF5E4;box-shadow:none">Start a league with friends</button>
          <span class="lock">Seats close ${esc(fmt(SEASON.lockAt))} on premiere night.</span>
        </div>
      </section>

      <section class="band emerald">
        <h2>Play with your group chat.</h2>
        <p>Start a private league, drop the link in the chat, and settle it every Thursday. Or play solo: everyone is on the main leaderboard, and your one team counts in every league you join.</p>
        <button class="btn primary block" data-action="start-league">Start a league</button>
        <span style="font-size:13px;color:#E2F5EC">Got an invite link? Just open it: it brings you straight to your friends' league.</span>
      </section>

      <section class="band crimson">
        <h2>How the night goes</h2>
        <div class="steps">
          <div class="step" style="background:#FFD166"><div class="n" style="color:#9A5B00">01</div><b>Draft 5</b><span>One from each tier, before the premiere.</span></div>
          <div class="step" style="background:#FFF5E4"><div class="n" style="color:#C21F3A">02</div><b>Light a captain</b><span>One a week. They score double.</span></div>
          <div class="step" style="background:#A6E8C8"><div class="n" style="color:#0B7A52">03</div><b>Survive the night</b><span>Points for every episode they last and every shield.</span></div>
          <div class="step" style="background:#D8C4FF"><div class="n" style="color:#4A1A14">04</div><b>Fill the empty chair</b><span>Lose someone? Swap in the same tier, ${MAX_REPLACEMENTS} times a season.</span></div>
        </div>
      </section>

      <section class="band gold">
        <h2>No stacking the A-list.</h2>
        <p>${PLAYERS.length} players, ${TIERS.length} tiers, one pick from each. Everyone has to trust a wildcard, and fame won't keep anyone safe in this castle.</p>
        <div class="tierchips">${TIERS.map((t, i) => `<span style="${tierColors[i]}">T${t.id} ${esc(t.name)}</span>`).join('')}</div>
      </section>

      <section class="band plain">
        <h2>Whispers at the table</h2>
        <div class="whispers">
          <div class="whisper" style="border-top:10px solid #C21F3A"><b>Name the Traitors</b><span>Before the premiere, guess up to ${TRAITOR_GUESSES}. <strong style="color:#C21F3A">+${POINTS.traitorGuess} each</strong> you get right.</span></div>
          <div class="whisper" style="border-top:10px solid #FFB320"><b>Call the banishment</b><span>Each week, who goes home? <strong style="color:#C21F3A">+${POINTS.banishCall}</strong> if you're right.</span></div>
        </div>
      </section>

      <section class="points-card oak">
        <div class="tapestry" style="height:12px"></div>
        <div class="inner">
          <h2>Points</h2>
          <div class="line"><span>Survive an episode</span><b>+${POINTS.survive}</b></div>
          <div class="line"><span>Win a shield</span><b>+${POINTS.shield}</b></div>
          <div class="line"><span>Make the finale</span><b>+${POINTS.finale}</b></div>
          <div class="line"><span>Win the season</span><b>+${POINTS.win}</b></div>
          <div class="line"><span>Your captain</span><b style="color:#FFF5E4">×${POINTS.captainMultiplier}</b></div>
          <div class="line"><span>Each Traitor you name</span><b>+${POINTS.traitorGuess}</b></div>
          <div class="line"><span>Banishment called</span><b>+${POINTS.banishCall}</b></div>
          <p>Points never go down. Ties go to whoever called the winner.</p>
        </div>
      </section>



      <footer class="home-footer">
        <div style="display:flex;gap:16px"><a href="#/rules">Full rules</a><a href="privacy.html">Privacy</a></div>
        <span>${DISCLAIMER} 18+.</span>
      </footer>`,
  });
}

function inviteView() {
  const name = joinName();
  return layout({
    bare: true,
    nav: false,
    body: `
      <section class="hero oak">
        <div class="tapestry"></div>
        <div class="inner">
          <span class="badge" style="align-self:flex-start">You're invited</span>
          <h1 style="font-size:40px">Join ${name ? `“${esc(name)}”` : 'my league'}<br><em>on The Trust Fund.</em></h1>
          <p>A free fan fantasy game for <b>The Traitors</b> Season 5 on Peacock. Draft five players, captain one each week, and see who in your group reads the room best. No money involved.</p>
          <div class="sample stack" style="gap:10px">
            <label class="check"><input type="checkbox" data-bind="ageChecked" ${S.ageChecked ? 'checked' : ''}>
              <span>I'm 18 or older and I've read the <a href="privacy.html">privacy policy</a>.</span></label>
            <button class="btn primary big block" data-action="signin" ${S.ageChecked ? '' : 'disabled'}>${DEMO ? 'Join (demo)' : 'Sign in with Google to join'}</button>
          </div>
          <span class="lock">Signing in adds you to the league. Then you'll pick your five before ${esc(fmt(SEASON.lockAt))}.</span>
        </div>
      </section>
      <p style="text-align:center;margin-top:18px"><a href="#/home">What's The Trust Fund? See how it works</a></p>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function signInView() {
  return layout({
    title: 'Take your seat',
    sub: 'Sign in to draft your five. Free, no money involved.',
    nav: false,
    body: `
      <div class="card stack">
        <span>Teams lock when the season premieres, <b>${esc(fmt(SEASON.lockAt))}</b>.</span>
        <label class="check"><input type="checkbox" data-bind="ageChecked" ${S.ageChecked ? 'checked' : ''}>
          <span>I'm 18 or older and I've read the <a href="privacy.html">privacy policy</a>.</span></label>
        <button class="btn primary big block" data-action="signin" ${S.ageChecked ? '' : 'disabled'}>${DEMO ? 'Try the demo' : 'Sign in with Google'}</button>
      </div>
      <a href="#/home" class="sub">Back to how it works</a>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function ageView() {
  return layout({
    title: 'One quick check',
    nav: false,
    body: `
      <label class="check"><input type="checkbox" data-bind="ageChecked" ${S.ageChecked ? 'checked' : ''}>
        <span>I'm 18 or older and I've read the <a href="privacy.html">privacy policy</a>.</span></label>
      <button class="btn primary block" data-action="confirm-age" ${S.ageChecked ? '' : 'disabled'}>Continue</button>
      <button class="btn block" data-action="signout">Sign out</button>`,
  });
}

function lockedView() {
  return layout({
    title: 'Teams are locked',
    sub: 'Picks closed when the season premiered. You can still follow the leaderboard.',
    body: `<a class="btn primary block" href="#/leagues">See the leaderboard</a>`,
  });
}

function tiersIntroView() {
  return layout({
    title: 'Before you draft',
    sub: 'How the five tiers work, in 30 seconds.',
    nav: false,
    body: `
      ${S.justJoined ? `<div class="card gold"><b>You've joined “${esc(S.justJoined)}”.</b> Now pick your five to start scoring.</div>` : ''}
      <div class="card stack">
        <h2>Why tiers?</h2>
        <p style="margin:0">The ${PLAYERS.length} players are split into ${TIERS.length} tiers, from the biggest headliners to the wildcards. You pick <b>one player from each tier</b>, so nobody can load their team with the five most famous names.</p>
        <p style="margin:0">Everyone ends up trusting someone lesser known, and on this show fame has never kept anyone safe. Your wildcard could win you the league.</p>
      </div>
      ${TIERS.map((t, i) => `<div class="card" style="display:flex;gap:12px;align-items:flex-start">
        <span style="flex:none;width:44px;height:44px;border-radius:12px;border:2px solid #2A1B10;display:grid;place-items:center;font-family:var(--display);font-weight:800;${tierColors[i]}">T${t.id}</span>
        <div><div class="row" style="justify-content:flex-start;gap:8px"><b>${esc(t.name)}</b><span class="meta">${PLAYERS.filter((p) => p.tier === t.id).length} players</span></div>
        <div class="sub" style="margin-top:2px">${esc(t.blurb)}</div></div></div>`).join('')}
      <div class="banner">
        <b>Good to know:</b> if one of your players is murdered or banished, you replace them with someone <b>from the same tier</b> (${MAX_REPLACEMENTS} times a season). After your five, you'll make your winner call and can name up to ${TRAITOR_GUESSES} Traitors for bonus points.
      </div>
      <button class="btn primary big block" data-action="intro-done">Ready to pick my players</button>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function pickView() {
  if (!S.draft) {
    const t = S.team;
    S.draft = {
      tier: 1,
      picks: { ...(t?.picks || {}) },
      winnerPick: t?.winnerPick || '',
      traitorGuesses: [...(t?.traitorGuesses || [])],
      displayName: t?.displayName || (S.user.name || '').split(' ')[0] || '',
    };
  }
  const d = S.draft;
  const tierTabs = TIERS.map((t) => {
    const picked = d.picks[t.id];
    const cls = t.id === d.tier ? 'active' : picked ? 'done' : '';
    return `<button class="tier ${cls}" data-action="tier" data-tier="${t.id}" aria-label="Tier ${t.id}, ${esc(t.name)}${picked ? ', picked ' + esc(nameOf(picked)) : ''}">
      <b>T${t.id}</b><span>${picked ? esc(nameOf(picked).split(' ')[0]) : 'Open'}</span></button>`;
  }).join('');
  const tier = tierById[d.tier];
  const players = PLAYERS.filter((p) => p.tier === d.tier).map((p) => {
    const on = d.picks[d.tier] === p.id;
    return `<button class="player" data-action="pick" data-id="${p.id}" aria-pressed="${on}">
      <span><span class="name">${esc(p.name)}</span><br><span class="known">${esc(p.knownFor)}</span></span>
      <span class="dot">${on ? icons.check : ''}</span></button>`;
  }).join('');
  const options = [...PLAYERS].sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => `<option value="${p.id}" ${d.winnerPick === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const count = Object.keys(d.picks).filter((k) => d.picks[k]).length;
  const guessChips = [...PLAYERS].sort((a, b) => a.name.localeCompare(b.name)).map((p) => {
    const on = d.traitorGuesses.includes(p.id);
    return `<button class="chip" data-action="traitor-guess" data-id="${p.id}" aria-pressed="${on}">${esc(p.name)}</button>`;
  }).join('');

  return layout({
    title: S.team ? 'Edit your five' : 'Pick your five',
    sub: `One from each tier. Teams lock ${esc(fmt(SEASON.lockAt))}.`,
    nav: !!S.team,
    body: `
      <nav class="tiers" aria-label="Tiers">${tierTabs}</nav>
      <div class="row"><h2>Tier ${tier.id} · ${esc(tier.name)}</h2><span class="meta">${PLAYERS.filter((p) => p.tier === tier.id).length} players</span></div>
      <p class="banner" style="margin:0">${esc(tier.blurb)} ${S.team ? '' : '<button class="btn link" data-action="intro-again">How tiers work</button>'}</p>
      <div class="stack">${players}</div>
      <div class="card stack">
        <label class="field" for="winner">Tiebreaker: who wins the season?
          <select id="winner" data-bind="winnerPick"><option value="">Choose any player</option>${options}</select></label>
        <label class="field" for="dname">Your name on leaderboards
          <input id="dname" type="text" maxlength="24" autocomplete="nickname" data-bind="displayName" value="${esc(d.displayName)}"></label>
        <p class="fine" style="text-align:left;margin:0">Friends will see this. A first name or nickname is plenty.</p>
      </div>
      <div class="card stack">
        <div class="row"><h2>Bonus: Name the Traitors</h2><span class="meta">${d.traitorGuesses.length} of ${TRAITOR_GUESSES}</span></div>
        <p class="sub">Optional. Who do you think the Traitors are? +${POINTS.traitorGuess} for each one you get right when they're revealed in the premiere. Picks can be on your team or not.</p>
        <div class="chips">${guessChips}</div>
      </div>
      <div class="row"><span class="meta">${count} of 5 picked</span>
        ${S.team ? '<a href="#/team" data-action="cancel-edit">Cancel</a>' : ''}</div>
      <button class="btn primary block" data-action="save-team">${S.team ? 'Save changes' : 'Lock in my team'}</button>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function teamView() {
  const t = S.team;
  const n = now();
  const me = { score: scoreTeam(t, S.results), rank: myRow()?.rank ?? '—' };
  const status = castStatus(S.results);
  const ep = nextEpisode(n) ?? FINALE_EPISODE;
  const week = openWeek(n);
  const roster = rosterAt(t, ep);
  const captain = week ? t.captains?.[week.week] : null;
  const lastEp = loggedEpisodes(S.results).at(-1);
  const lastShields = lastEp ? S.results.episodes[lastEp].shields || [] : [];
  const locked = isLocked(n);

  const cards = TIERS.map((tier) => {
    const id = roster[tier.id];
    const st = status[id] || {};
    const out = isOutBefore(status, id, ep) || (st.outEp !== null && !week);
    const pill = out
      ? `<span class="pill out">${{ murdered: 'Murdered', banished: 'Banished', left: 'Left the game' }[st.how] || 'Out'} · Ep ${st.outEp}</span>`
      : lastShields.includes(id) ? `<span class="pill shield">Won a shield · Ep ${lastEp}</span>` : '<span class="pill">In the castle</span>';
    const isCap = captain === id;
    const capBtn = !out && week
      ? `<button class="cap" data-action="captain" data-id="${id}" aria-pressed="${isCap}" aria-label="${isCap ? esc(nameOf(id)) + ' is captain' : 'Make ' + esc(nameOf(id)) + ' captain'}">C</button>` : '';
    let replace = '';
    if (out && week && replacementsLeft(t) === 0) {
      replace = `<p class="sub" style="margin:10px 0 0">Empty chair: you've used all ${MAX_REPLACEMENTS} replacements.</p>`;
    } else if (out && week) {
      if (S.replacingTier === tier.id) {
        const opts = eligibleReplacements(t, tier.id, S.results, n).map((p) =>
          `<button class="player" data-action="replace" data-tier="${tier.id}" data-id="${p.id}"><span><span class="name">${esc(p.name)}</span><br><span class="known">${esc(p.knownFor)}</span></span></button>`).join('');
        replace = `<div class="stack" style="margin-top:10px">${opts || '<p class="sub">No one is left in this tier.</p>'}
          <button class="btn block" data-action="replace-cancel">Cancel</button></div>`;
      } else {
        replace = `<button class="btn outline-gold block" style="margin-top:10px" data-action="replace-open" data-tier="${tier.id}">Pick a ${esc(tier.name.toLowerCase())} replacement (${replacementsLeft(t)} left)</button>`;
      }
    }
    return `<div class="card ${isCap ? 'gold' : out ? 'dashed' : ''}">
      <div class="row">
        <div class="stack" style="gap:3px;min-width:0">
          <span class="tierlabel">Tier ${tier.id} · ${esc(tier.name)}</span>
          <b>${esc(nameOf(id))}</b>
          <span>${pill}</span>
        </div>
        <div class="row" style="flex:none">
          <div class="pts"><b>${me.score.byPlayer[id] || 0}</b><small>pts</small></div>${capBtn}
        </div>
      </div>${replace}</div>`;
  }).join('');

  const current = new Set(Object.values(roster));
  const formerPts = Object.entries(me.score.byPlayer).filter(([id]) => !current.has(id)).reduce((a, [, v]) => a + v, 0);

  const banners = [];
  if (!locked) {
    banners.push(`<div class="banner row"><span>Teams lock <b>${esc(fmt(SEASON.lockAt))}</b>. You can still change your picks.</span>
      <a href="#/pick" class="btn" style="flex:none">Edit</a></div>`);
  }
  if (week) {
    const eps = week.episodes.length > 1 ? `episodes ${week.episodes.join(' & ')}` : `episode ${week.episodes[0]}`;
    banners.push(captain
      ? `<div class="banner">Your captain for ${eps} is <b>${esc(nameOf(captain))}</b>. You can change it until <b>${esc(fmt(week.airAt))}</b>.</div>`
      : `<div class="banner warn"><b>No captain yet for ${eps}.</b> Tap C on a player before <b>${esc(fmt(week.airAt))}</b>: they score double.</div>`);
  } else {
    banners.push('<div class="banner">The season is over. Thanks for playing!</div>');
  }
  const banner = banners.join('');

  // Weekly banishment call.
  let callCard = '';
  if (week) {
    const call = t.banishCalls?.[week.week] || '';
    const stillIn = PLAYERS.filter((p) => !isOutBefore(status, p.id, week.episodes[0])).sort((a, b) => a.name.localeCompare(b.name));
    callCard = `<div class="card stack">
      <label class="field" for="banish">Call the banishment: who goes home at the round table this week?
        <select id="banish" data-action="banish-call"><option value="">Make your call</option>
        ${stillIn.map((p) => `<option value="${p.id}" ${call === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <span class="sub">+${POINTS.banishCall} if you're right. Locks with your captain, ${esc(fmt(week.airAt))}.</span>
    </div>`;
  }

  // Bonus calls so far.
  const b = me.score.bonus;
  const guesses = t.traitorGuesses || [];
  const revealed = (S.results.traitors || []).length > 0;
  const bonusCard = `<div class="card stack">
    <div class="row"><h2>Bonus calls</h2><b>${b.traitorPoints + b.banishPoints} pts</b></div>
    <span class="sub">Traitors: ${guesses.length ? guesses.map((id) => esc(nameOf(id)) + (revealed ? ((S.results.traitors || []).includes(id) ? ' ✓' : ' ✗') : '')).join(', ') : 'no guesses'}${revealed ? ` · ${b.traitorHits} right` : ' · revealed in the premiere'}</span>
    <span class="sub">Banishment calls right: ${b.banishHits}</span>
  </div>`;

  return layout({
    title: 'My team',
    meta: lastEp ? `After episode ${lastEp}` : SEASON.label,
    body: `
      <section class="hero-card oak">
        <div class="tapestry" style="height:12px"></div>
        <div class="inner">
          <div><div class="label">Your points</div><div class="big">${me.score.total}</div>
            <div class="note">${me.score.bonus.traitorPoints + me.score.bonus.banishPoints ? `incl. ${me.score.bonus.traitorPoints + me.score.bonus.banishPoints} from bonus calls` : 'Winner pick: ' + esc(nameOf(t.winnerPick))}</div></div>
          <div style="text-align:right"><div class="label">Rank</div><div class="mid">${S.board.afterEpisode && me.rank !== '—' ? '#' + me.rank : '—'}</div></div>
        </div>
      </section>
      ${banner}
      ${S.joinLeague ? joinCard() : ''}
      ${callCard}
      <div class="row"><h2>Your five</h2><span class="meta">${replacementsLeft(t)} of ${MAX_REPLACEMENTS} replacements left</span></div>
      ${cards}
      ${formerPts ? `<p class="sub">Plus ${formerPts} pts from players you've replaced.</p>` : ''}
      ${bonusCard}
      <p class="fine" style="text-align:left">Survive an episode +1 · Win a shield +3 · Make the finale +5 · Win +10 · Captain ×2 · Each Traitor named +3 · Banishment called +2</p>`,
  });
}

function myRow() {
  return (S.board.rows || []).find((r) => r.uid === S.user?.uid);
}

// Re-rank a subset of saved leaderboard rows (a private league) with the same tiebreaker.
function rerank(rows) {
  const sorted = [...rows].sort((a, b) =>
    b.total - a.total || Number(b.correctWinner) - Number(a.correctWinner) || a.name.localeCompare(b.name));
  let rank = 0;
  return sorted.map((r, i) => {
    const p = sorted[i - 1];
    rank = p && p.total === r.total && p.correctWinner === r.correctWinner ? rank : i + 1;
    return { ...r, rank };
  });
}

function leaderboard(rows, caption) {
  if (!rows.length) return '<p class="sub">No teams yet.</p>';
  const ep = S.board.afterEpisode;
  const wk = ep ? weekOfEpisode(ep) : null;
  const meIdx = rows.findIndex((r) => r.uid === S.user.uid);
  let shown = rows.slice(0, 50);
  if (meIdx >= 50) shown = [...shown, rows[meIdx]];
  return `<table><caption>${esc(caption)}${wk ? ` · after episode ${ep} · captains shown for week ${wk}` : ''}</caption>
    <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col" class="num">Pts</th></tr></thead>
    <tbody>${shown.map((r) => `<tr class="${r.uid === S.user.uid ? 'me' : ''}">
      <td class="rank">${S.board.afterEpisode ? r.rank ?? '—' : '—'}</td>
      <td><b>${esc(r.name)}${r.uid === S.user.uid ? ' (you)' : ''}</b>
        ${r.captain ? `<div class="cell-sub">C: ${esc(nameOf(r.captain))}</div>` : ''}</td>
      <td class="num">${r.total ?? 0}</td></tr>`).join('')}</tbody></table>
    ${S.board.rows?.length && meIdx === -1 && S.team ? '<p class="sub">You\'ll appear here after the next leaderboard update.</p>' : ''}`;
}

function joinCard() {
  const l = S.joinLeague;
  if (l.members?.includes(S.user.uid)) return '';
  return `<div class="card gold stack"><b>You're invited to ${esc(l.name)}</b>
    <span class="sub">${plural(l.members?.length || 0, 'player')}. Your one team counts in every league you join.</span>
    <button class="btn primary block" data-action="join" data-id="${esc(l.id)}">Join league</button></div>`;
}

function welcomeView() {
  const t = S.team;
  return layout({
    title: "You're in!",
    sub: 'Your team is saved. You can change it until the premiere.',
    body: `
      <section class="hero-card oak">
        <div class="tapestry" style="height:12px"></div>
        <div style="padding:16px 18px;display:flex;flex-direction:column;gap:6px">
          <div class="label" style="color:var(--on-oak-muted);font-size:13px">Your five</div>
          ${TIERS.map((tier) => `<div class="row" style="color:#FFF5E4"><span>${esc(nameOf(t.picks[tier.id]))}</span><span style="font-size:12px;color:var(--on-oak-muted)">${esc(tier.name)}</span></div>`).join('')}
        </div>
      </section>
      ${S.joinLeague ? joinCard() : ''}
      <div class="card stack">
        <h2>You're on the main leaderboard</h2>
        <span class="sub">Everyone who plays is ranked there automatically. Playing solo? You're all set.</span>
      </div>
      <div class="card stack">
        <h2>Playing with friends?</h2>
        <span class="sub">Start a private league and send the link to your group chat. Your one team counts in every league you join.</span>
        <button class="btn primary block" data-action="start-league">Start a league</button>
        <span class="sub">Got an invite link from a friend? Open it and you'll get a "Join league" button.</span>
      </div>
      <a class="btn block" href="#/team">Go to my team</a>`,
  });
}

function leaguesView() {
  if (S.joinLeague?.members?.includes(S.user.uid) && !S.tabChosen) S.tab = S.joinLeague.id;
  const tabs = [{ id: 'all', name: 'Everyone' }, ...S.leagues];
  if (!tabs.some((x) => x.id === S.tab)) S.tab = 'all';
  const league = S.leagues.find((l) => l.id === S.tab);
  const started = !!S.board.afterEpisode;

  let body;
  if (!league) {
    body = started
      ? leaderboard(S.board.rows || [], plural(S.board.rows.length, 'team'))
      : `<div class="card stack"><b>Standings start after the premiere.</b>
          <span class="sub">Episodes 1 and 2 air ${esc(fmt(SEASON.lockAt))}. Until then, start a league and get your group chat in.</span></div>`;
  } else {
    const byUid = Object.fromEntries((S.board.rows || []).map((r) => [r.uid, r]));
    const rows = rerank(league.members.map((uid) => byUid[uid] ||
      { uid, name: league.names?.[uid] || 'Player', total: 0, correctWinner: false, captain: null }));
    body = `
      <div class="card stack">
        <div class="row"><h2>${esc(league.name)}</h2><span class="meta">${plural(league.members.length, 'player')}</span></div>
        <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <button class="btn primary" data-action="copy-invite" data-id="${esc(league.id)}">Copy invite link</button>
          <button class="btn" data-action="share" data-id="${esc(league.id)}">Share</button>
        </div>
      </div>
      ${leaderboard(rows, started ? 'Standings' : 'Members · points start after the premiere')}
      ${league.ownerUid !== S.user.uid ? `<button class="btn link" data-action="leave" data-id="${esc(league.id)}">Leave this league</button>` : ''}`;
  }

  return layout({
    title: 'Leagues',
    body: `
      ${S.joinLeague ? joinCard() : ''}
      ${S.creating ? createForm(true) : ''}
      <div class="tabs" role="tablist" aria-label="Leaderboards">
        ${tabs.map((x) => `<button role="tab" aria-selected="${x.id === S.tab && !S.creating}" data-action="tab" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('')}
        <button data-action="start-league" aria-pressed="${!!S.creating}" style="font-weight:700;color:var(--crimson)">+ New league</button>
      </div>
      ${body}
      ${S.creating || league ? '' : createForm(false)}
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function createForm(featured) {
  return `<form class="card stack ${featured ? 'gold' : ''}" data-action="create-league">
    ${featured ? '<h2>Name your league</h2><span class="sub">Then copy the invite link into your group chat.</span>' : ''}
    ${featured ? '' : '<h2>Start a private league</h2><span class="sub">Name it, then send the invite link to your friends.</span>'}
    <label class="field" for="lname">League name
      <input id="lname" name="name" type="text" maxlength="40" placeholder="e.g. Castle Crew" required ${featured ? 'autofocus' : ''}></label>
    <button class="btn ${featured ? 'primary' : 'outline-gold'} block" type="submit">Create league</button>
  </form>`;
}

function rulesView() {
  return layout({
    title: 'How it works',
    body: `
      <div class="prose">
        <p>The Trust Fund is a free fan fantasy game for The Traitors Season 5 on Peacock.</p>
        <ol>
          <li>Before the premiere (${esc(fmt(SEASON.lockAt))}), pick 5 players: one from each tier, from headliners to wildcards.</li>
          <li>Each week, pick a captain. Your captain scores double for that week's episodes.</li>
          <li>If one of your players is murdered, banished or leaves, pick a replacement from the same tier. They score from the next episode. You get ${MAX_REPLACEMENTS} replacements for the whole season; after that, a lost player's chair stays empty.</li>
          <li>Bonus calls: before the premiere, name up to ${TRAITOR_GUESSES} players you think are Traitors (+${POINTS.traitorGuess} each one you get right). Each week, call who gets banished at the round table (+${POINTS.banishCall} if you're right).</li>
        </ol>
        <h2>Points</h2>
        <ul>
          <li>Survive an episode: +${POINTS.survive}</li>
          <li>Win a shield: +${POINTS.shield}</li>
          <li>Make the finale: +${POINTS.finale}</li>
          <li>Win the season: +${POINTS.win}</li>
        </ul>
        <p>No negative points. Your captain doubles their own points, not bonus calls. Ties are broken by your "who wins the season" call.</p>
        <h2>Leagues</h2>
        <p>Everyone is on the main leaderboard. Start a private league and share the invite link. Your one team counts in every league you join.</p>
        <h2>The fine print</h2>
        <p>${DISCLAIMER} <a href="privacy.html">Privacy policy</a>.</p>
      </div>
      ${S.admin ? '<a href="admin.html">Admin: log episode results</a>' : ''}
      ${S.user ? '<button class="btn block" data-action="signout">Sign out</button>' : ''}
      ${DEMO ? '<button class="btn link" data-action="demo-reset">Reset demo data</button>' : ''}`,
  });
}

// ---- Events --------------------------------------------------------------

app.addEventListener('input', (e) => {
  const key = e.target.dataset.bind;
  if (!key) return;
  const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (key === 'ageChecked') { S.ageChecked = val; render(); return; }
  if (S.draft) S.draft[key] = val;
});

app.addEventListener('change', (e) => {
  if (e.target.dataset.action !== 'banish-call') return;
  const id = e.target.value;
  const n = now();
  const err = id ? canCallBanishment(id, S.results, n) : null;
  if (err) { S.msg = err; return render(); }
  const week = openWeek(n).week;
  act(async () => {
    const banishCalls = { ...(S.team.banishCalls || {}) };
    if (id) banishCalls[week] = id; else delete banishCalls[week];
    await S.store.updateTeam(S.user.uid, { banishCalls });
    S.team.banishCalls = banishCalls;
  });
});

app.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-action="create-league"]');
  if (!form) return;
  e.preventDefault();
  const name = new FormData(form).get('name').toString().trim();
  if (!name) return;
  act(async () => {
    const id = await S.store.createLeague(S.user.uid, name, myName());
    await refresh();
    S.tab = id;
    S.creating = false;
  });
});

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'FORM') return;
  const { action, id } = el.dataset;
  const tier = Number(el.dataset.tier);
  const n = now();

  switch (action) {
    case 'signin':
      return act(() => S.store.signIn());
    case 'signout':
      S.draft = null;
      return act(() => S.store.signOut());
    case 'confirm-age':
      return act(async () => {
        await S.store.confirmAge(S.user.uid).catch((e) => { throw new Error('Saving your 18+ confirmation: ' + e.message); });
        await refresh();
        await acceptInvite();
      });
    case 'tier':
      S.draft.tier = tier; return render();
    case 'pick': {
      const d = S.draft;
      d.picks[d.tier] = id;
      const nextOpen = TIERS.find((t) => !d.picks[t.id]);
      if (nextOpen) d.tier = nextOpen.id;
      return render();
    }
    case 'cancel-edit':
      S.draft = null; return;
    case 'start-league':
      if (!S.user) { intent.set('league'); location.hash = '#/join'; return; }
      if (!S.team) { intent.set('league'); location.hash = '#/pick'; return; }
      S.creating = true; S.tab = 'all';
      return go('leagues');
    case 'intro-done':
      S.introSeen = true; window.scrollTo(0, 0); return render();
    case 'intro-again':
      S.introSeen = false; window.scrollTo(0, 0); return render();
    case 'traitor-guess': {
      const g = S.draft.traitorGuesses;
      if (g.includes(id)) S.draft.traitorGuesses = g.filter((x) => x !== id);
      else if (g.length < TRAITOR_GUESSES) g.push(id);
      else { S.msg = `You can name up to ${TRAITOR_GUESSES} Traitors. Tap one to remove it first.`; }
      return render();
    }
    case 'save-team': {
      const d = S.draft;
      const err = validatePicks(d.picks) || validateTraitorGuesses(d.traitorGuesses) || (!d.winnerPick && 'Make your "who wins" call.') ||
        (!d.displayName.trim() && 'Add a name for the leaderboards.');
      if (err) { S.msg = err; return render(); }
      if (isLocked(n)) { S.msg = 'Teams are locked.'; return render(); }
      return act(async () => {
        await S.store.saveTeam(S.user.uid, {
          displayName: d.displayName.trim().slice(0, 24),
          picks: d.picks,
          winnerPick: d.winnerPick,
          traitorGuesses: d.traitorGuesses,
          captains: S.team?.captains || {},
          banishCalls: S.team?.banishCalls || {},
          replacements: S.team?.replacements || [],
        }, !S.team);
        const newName = d.displayName.trim().slice(0, 24);
        if (!S.team || S.team.displayName !== newName) {
          await Promise.all(S.leagues.map((l) => S.store.renameInLeague(l.id, S.user.uid, newName)));
        }
        const isNew = !S.team;
        S.draft = null;
        await refresh();
        if (isNew && intent.take() === 'league') { S.creating = true; go('leagues'); }
        else if (isNew && S.joinedLeagueId) { S.tab = S.joinedLeagueId; S.tabChosen = true; S.justJoined = null; go('leagues'); }
        else go(isNew ? 'welcome' : 'team');
      });
    }
    case 'captain': {
      const err = canSetCaptain(S.team, id, S.results, n);
      if (err) { S.msg = err; return render(); }
      const week = openWeek(n).week;
      return act(async () => {
        const captains = { ...(S.team.captains || {}), [week]: id };
        await S.store.updateTeam(S.user.uid, { captains });
        S.team.captains = captains;
        await refresh();
      });
    }
    case 'replace-open':
      S.replacingTier = tier; return render();
    case 'replace-cancel':
      S.replacingTier = null; return render();
    case 'replace': {
      const res = addReplacement(S.team, tier, id, S.results, n);
      if (res.error) { S.msg = res.error; return render(); }
      return act(async () => {
        await S.store.updateTeam(S.user.uid, { replacements: res.replacements });
        S.replacingTier = null;
        await refresh();
      });
    }
    case 'tab':
      S.tab = id; S.tabChosen = true; S.creating = false; return render();
    case 'join':
      return act(async () => {
        await S.store.joinLeague(id, S.user.uid, myName());
        history.replaceState(null, '', location.pathname + '#/leagues');
        await refresh();
        S.tab = id;
      });
    case 'leave':
      if (!confirm('Leave this league? You can rejoin with the invite link.')) return;
      return act(async () => { await S.store.leaveLeague(id, S.user.uid); S.tab = 'all'; await refresh(); });
    case 'copy-invite':
      return act(async () => {
        await navigator.clipboard.writeText(inviteLink(id, S.leagues.find((l) => l.id === id)?.name));
        el.textContent = 'Copied!';
        setTimeout(render, 1500);
      });
    case 'share': {
      const league = S.leagues.find((l) => l.id === id);
      const data = { title: 'The Trust Fund', text: league ? `Join my league "${league.name}" on The Trust Fund, a free fan fantasy game for The Traitors.` : 'Join my league on The Trust Fund, a free fan fantasy game for The Traitors.', url: inviteLink(id, league?.name) };
      if (navigator.share) return navigator.share(data).catch(() => {});
      return act(() => navigator.clipboard.writeText(data.url));
    }
    case 'demo-reset':
      return S.store.reset?.();
  }
});

window.addEventListener('hashchange', () => { S.msg = ''; if (route() !== 'pick') S.draft = null; if (route() !== 'leagues') S.creating = false; window.scrollTo(0, 0); render(); });

// ---- Boot ----------------------------------------------------------------

(async () => {
  try {
    S.store = await getStore();
  } catch (e) {
    console.error(e);
    app.innerHTML = '<main><p class="error">Couldn\'t load the game. Check your connection and refresh.</p></main>';
    return;
  }
  S.store.onUser(async (u) => {
    S.user = u;
    S.draft = null;
    try {
      if (u && S.ageChecked) {
        const p = await S.store.getProfile(u.uid);
        if (!p?.ageConfirmedAt) await S.store.confirmAge(u.uid);
      }
      await refresh();
      await acceptInvite();
    } catch (e) {
      console.error(e);
      S.msg = 'Couldn\'t load your data. Refresh to try again.';
    }
    render();
  });
})();
