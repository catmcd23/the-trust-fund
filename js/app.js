import { SEASON, TIERS, PLAYERS, WEEKS, FINALE_EPISODE, playerById, tierById } from './data.js';
import {
  POINTS, scoreTeam, rosterAt, castStatus, isOutBefore, isLocked, openWeek, nextEpisode, loggedEpisodes,
  weekOfEpisode, validatePicks, canSetCaptain, eligibleReplacements, addReplacement,
  canCallBanishment, replacementsLeft, captainFor, captainCarried, weekRecap, seasonBench, castPointsByEpisode, validateTraitorGuesses, MAX_REPLACEMENTS, TRAITOR_GUESSES, castScores,
} from './scoring.js';
import { getStore, now, DEMO } from './store.js';
import { pollFor, pollOptions, pollAnswer } from './polls.js';
import {
  isDraft, DRAFT_MAX, DRAFT_MIN, PICK_HOURS, DEFAULT_PICK_HOURS, totalPicks, turnFor, neededTiers, available,
  startDraft, applyPick, autoChoice, draftRosterAt, swapsLeft, draftSwapOptions, addDraftSwap, draftTeamFor,
} from './draft.js';

const app = document.getElementById('app');
const S = {
  store: null, user: null, profile: null, team: null, board: { rows: [] }, leagues: [], admin: false,
  results: { episodes: {}, season: {} },
  draft: null, tab: null, boardFrom: 'leagues', friends: {}, draftCaps: {}, leagueBoards: {}, teamCtx: 'classic', draftTier: null, draftConfirm: null, castFilter: 'all', rulesTab: 'game', replacingTier: null, joinLeague: null, ageChecked: false, msg: '', busy: false,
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
  everyone: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3"/></svg>',
  leagues: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><circle cx="12" cy="2.8" r="1.4"/><circle cx="12" cy="21.2" r="1.4"/><circle cx="2.8" cy="12" r="1.4"/><circle cx="21.2" cy="12" r="1.4"/></svg>',
  rules: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M9 10h6M9 14h6"/></svg>',
  castle: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V8h3v2h3V8h2v2h2V8h2v2h3V8h3v13"/><path d="M10 21v-5a2 2 0 014 0v5"/><path d="M3 21h18"/></svg>',
  crown: '<svg width="22" height="20" viewBox="0 0 24 24" fill="#FFB320" stroke="#2A1B10" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/></svg>',
  dagger: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#C21F3A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2 3v9h-4V5z"/><path d="M8 14h8M12 14v7"/></svg>',
  door: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8E1229" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V7a7 7 0 0114 0v14"/><path d="M3 21h18"/></svg>',
  shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B7A52" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  target: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#C21F3A" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4v4M12 16v4M4 12h4M16 12h4"/></svg>',
  lock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2A1B10" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>',
  calendar: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#C21F3A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M12 14v3l2 1"/></svg>',
  home: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V9l8-6 8 6v12"/><path d="M4 9h16M9 21v-6h6v6"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFF5E4" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
};

const myName = () => (S.team?.displayName || (S.user?.name || '').split(' ')[0] || 'Player').slice(0, 24);

const DISCLAIMER = 'Free to play, no money involved. An unofficial fan game, not affiliated with or endorsed by Peacock, NBCUniversal, Studio Lambert, All3Media or The Traitors. The Traitors is a trademark of its owners.';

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
  await loadPolls().catch((e) => console.error('Reading the poll', e));
  // Draft leagues you're in: your private captains there, and their standings.
  const drafts = (leagues || []).filter((l) => isDraft(l) && l.draft?.status === 'done');
  const extra = await Promise.all(drafts.map((l) => Promise.all([
    step('Reading your draft team', s.getDraftCaptains(l.id, uid)),
    s.getLeagueBoard(l.id).catch(() => null),
  ])));
  drafts.forEach((l, i) => { S.draftCaps[l.id] = extra[i][0]; S.leagueBoards[l.id] = extra[i][1]; });
  const id = joinId();
  S.joinLeague = id && uid ? await s.getLeague(id) : null;
}

// Opening an invite link and signing in joins the league right away, before drafting.
async function acceptInvite() {
  const l = S.joinLeague;
  if (!S.user || !l || !S.profile?.ageConfirmedAt) return;
  if (!l.members?.includes(S.user.uid)) {
    if (isDraft(l) && (l.draft?.status !== 'waiting' || l.members.length >= DRAFT_MAX)) {
      S.msg = l.draft?.status !== 'waiting' ? `“${l.name}” has already started its draft, so it can't take new players.` : `“${l.name}” is full: draft leagues hold ${DRAFT_MAX} players.`;
      S.joinLeague = null;
      history.replaceState(null, '', location.pathname + (location.search.includes('demo') ? '?demo' : '') + (S.team ? '#/leagues' : '#/pick'));
      return;
    }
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
  const link = (to, label) => `<a href="#/${to}" ${r === to || (to === S.boardFrom && r.startsWith('player/')) || (to === 'castle' && r.startsWith('cast/')) ? 'aria-current="page"' : ''}>${icons[to]}${label}</a>`;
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
    ${nav && S.user ? `<nav class="nav oak" aria-label="Main">${link('home', 'Home')}${link('team', 'My team')}${link('everyone', 'Everyone')}${link('leagues', 'Round table')}${link('castle', 'The castle')}</nav>` : ''}`;
}

function render() {
  if (!S.store) return;
  let view;
  if (route() === 'everyone' || route() === 'leagues') S.boardFrom = route();
  if (route() === 'home') view = homeView();
  else if (route() === 'invite' && !S.user) view = inviteView();
  else if (route() === 'rules' && !S.user) view = rulesView();
  else if (route() === 'castle') view = castleView();
  else if (route().startsWith('cast/')) view = castPlayerView(route().slice(5));
  else if (route() === 'everyone' && S.user) view = everyoneView();
  else if (!S.user) view = signInView();
  else if (!S.profile?.ageConfirmedAt) view = ageView();
  else if (route() === 'rules') view = rulesView();
  else if (!S.team || route() === 'pick') view = isLocked(now()) ? (S.team ? teamView() : lockedView()) : (!S.team && !S.introSeen ? tiersIntroView() : pickView());
  else if (route() === 'leagues') view = leaguesView();
  else if (route().startsWith('player/')) view = playerView(decodeURIComponent(route().slice(7)));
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
    body: `<a class="btn primary block" href="#/everyone">See the leaderboard</a>`,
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

const statusPill = (id, outEp, how, shieldEp) => outEp != null
  ? `<span class="pill out">${{ murdered: 'Murdered', banished: 'Banished', left: 'Left the game' }[how] || 'Out'} · Ep ${outEp}</span>`
  : shieldEp ? `<span class="pill shield">Shield · Ep ${shieldEp}</span>` : '<span class="pill">In the castle</span>';
const lastShield = (id) => {
  const eps = loggedEpisodes(S.results).filter((n) => (S.results.episodes[n].shields || []).includes(id));
  return eps.at(-1) || null;
};
const tierBadge = (t) => `<span class="tbadge" style="${tierColors[t - 1]}">T${t}</span>`;

function playerView(uid) {
  const snap = S.friends[uid];
  if (snap === undefined) {
    S.friends[uid] = 'loading';
    S.store.getPublicTeam(uid)
      .then((x) => { S.friends[uid] = x; render(); })
      .catch((e) => { console.error(e); S.friends[uid] = null; render(); });
  }
  const back = S.boardFrom === 'everyone'
    ? '<a href="#/everyone" style="font-weight:700;text-decoration:none">← Everyone</a>'
    : '<a href="#/leagues" style="font-weight:700;text-decoration:none">← Round table</a>';
  if (snap === undefined || snap === 'loading') return layout({ title: 'Loading…', body: back });
  if (!snap) {
    return layout({ title: 'Not revealed yet', body: `${back}<div class="card">Everyone's picks are revealed after teams lock at the premiere, once the first leaderboard update has run.</div>` });
  }
  const lastEp = loggedEpisodes(S.results).at(-1);
  const wk = lastEp ? weekOfEpisode(lastEp) : null;
  const open = openWeek(now());
  const cap = wk ? snap.captains?.[wk] : null;
  const traitors = S.results.traitors || [];
  return layout({
    title: snap.name,
    sub: snap.rank ? `#${snap.rank} overall` : '',
    body: `
      ${back}
      <section class="hero-card oak"><div class="tapestry" style="height:12px"></div>
        <div class="inner">
          <div><div class="label">Still standing</div><div style="margin-top:4px">${candleRow(snap.alive)}</div></div>
          <div style="text-align:right"><div class="big">${snap.total}</div>${snap.week ? `<div class="note" style="color:#A6E8C8;font-weight:700">+${snap.week} this week</div>` : ''}</div>
        </div></section>
      ${open ? `<div class="banner row" style="justify-content:flex-start">${icons.lock}<span>Their episode ${open.episodes.join(' & ')} captain and banishment call stay secret until <b>${esc(fmt(open.airAt))}</b>.</span></div>` : ''}
      <div class="row"><h2>${esc(snap.name)}'s five</h2><span class="meta">${snap.replacementsUsed} of ${MAX_REPLACEMENTS} replacements used</span></div>
      ${(snap.five || []).sort((a, b) => a.tier - b.tier).map((p) => `<div class="card row">
        <div class="row" style="justify-content:flex-start;gap:12px;min-width:0">${tierBadge(p.tier)}
          <div style="min-width:0"><b>${esc(nameOf(p.id))}</b>${cap === p.id ? ' <span class="capbadge">C · week ' + wk + '</span>' : ''}<br>
          ${statusPill(p.id, p.outEp, p.how, lastShield(p.id))}${p.replaced ? ` <span class="cell-sub">replacement from Ep ${p.replaced.from}</span>` : ''}</div></div>
        <div class="pts"><b>${p.pts}</b><small>pts</small></div></div>`).join('')}
      <div class="card" style="font-size:13px"><b>Bonus calls:</b>
        ${snap.traitorGuesses?.length ? `Traitors named: ${snap.traitorGuesses.map((id) => esc(nameOf(id)) + (traitors.includes(id) ? ' ✓' : ' ✗')).join(', ')} · ` : ''}
        banishments called right: ${snap.bonus?.banishHits ?? 0} · bonus points: ${(snap.bonus?.traitorPoints || 0) + (snap.bonus?.banishPoints || 0)}</div>`,
  });
}

const ownPct = (id) => (S.board.teamCount ? Math.round(((S.board.ownership?.[id] || 0) / S.board.teamCount) * 100) : 0);

// One cast member: points by episode, how they rank in their tier, and how many teams picked them.
// ---- Weekly poll ----
async function loadPolls() {
  const cur = openWeek(now())?.week ?? null;
  const last = loggedEpisodes(S.results).at(-1);
  const prev = last ? weekOfEpisode(last) : null;
  const weeks = [...new Set([cur, prev].filter(Boolean))];
  const uid = S.user?.uid;
  const got = await Promise.all(weeks.map((w) => Promise.all([S.store.getPoll(w), uid ? S.store.getMyVote(w, uid) : null])));
  S.polls = Object.fromEntries(weeks.map((w, i) => [w, { tally: got[i][0], mine: got[i][1] }]));
  S.pollWeeks = { cur, prev: prev !== cur ? prev : null };
}

function pollBars(poll, data, answer, limit = 6) {
  const total = data.tally.total || 0;
  const rows = Object.entries(data.tally.counts || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  // Always show your pick and any right answer, even if they're outside the top few.
  const keep = new Set([...rows.slice(0, limit).map(([id]) => id), data.mine, ...(answer || [])].filter(Boolean));
  return rows.filter(([id]) => keep.has(id)).map(([id, n]) => {
    const pct = total ? Math.round((n / total) * 100) : 0;
    const right = answer?.includes(id);
    return `<div class="pollrow ${id === data.mine ? 'mine' : ''} ${right ? 'right' : ''}">
      <i style="width:${Math.max(pct, 2)}%"></i>
      <span><b>${esc(nameOf(id))}</b>${id === data.mine ? ' · your pick' : ''}${right ? ' ✓' : ''}</span><b>${pct}%</b></div>`;
  }).join('') + `<span class="sub" style="font-size:12px">${total.toLocaleString()} vote${total === 1 ? '' : 's'}</span>`;
}

function pollCard() {
  if (!S.polls) return '';
  let out = '';
  const { cur, prev } = S.pollWeeks || {};
  if (cur && S.polls[cur]) {
    const poll = pollFor(cur);
    const data = S.polls[cur];
    const voted = !!data.mine;
    const opts = pollOptions(poll, S.results);
    out += `<section class="card stack poll">
      <div class="row"><span class="tierlabel">Poll of the week</span><span class="meta">closes ${esc(fmt(poll.closesAt))}</span></div>
      <h2 style="margin:0">${esc(poll.text)}</h2>
      ${voted ? pollBars(poll, data, null)
        : S.user ? `<div class="row" style="gap:8px"><select id="poll-pick" aria-label="Your answer" style="flex:1;min-width:0"><option value="">Pick someone</option>${opts.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
            <button class="btn primary" style="flex:none" data-action="poll-vote" data-id="${cur}">Vote</button></div>
            <span class="sub" style="font-size:12px">One vote. See what everyone else said once you've voted. Just for fun, no points.</span>`
        : `<a class="btn block" href="#/join">Sign in to vote</a>`}
    </section>`;
  }
  if (prev && S.polls[prev] && S.polls[prev].tally.total) {
    const poll = pollFor(prev);
    const data = S.polls[prev];
    const answer = pollAnswer(poll, S.results);
    let verdict = '';
    if (answer?.length) {
      const pct = Math.round((answer.reduce((a, id) => a + (data.tally.counts?.[id] || 0), 0) / data.tally.total) * 100);
      verdict = `<b>${pct}% called it: ${answer.map((id) => esc(nameOf(id))).join(' and ')}.</b>${data.mine ? (answer.includes(data.mine) ? ' You got it right.' : ` You said ${esc(nameOf(data.mine))}.`) : ''}`;
    } else if (poll.reveal === 'murdered' || poll.reveal === 'shield') {
      verdict = `Nobody was ${poll.reveal === 'shield' ? 'given a shield' : 'murdered'} that week.`;
    }
    out += `<section class="card stack poll">
      <div class="row"><span class="tierlabel">Last week's poll</span><span class="meta">week ${prev}</span></div>
      <b>${esc(poll.text)}</b>
      ${verdict ? `<span>${verdict}</span>` : ''}
      ${pollBars(poll, data, answer, 3)}
    </section>`;
  }
  return out;
}

function castPlayerView(id) {
  const p = playerById[id];
  if (!p) return castleView();
  const cast = castScores(S.results);
  const me = cast.find((x) => x.id === id);
  const byEp = castPointsByEpisode(S.results);
  const status = castStatus(S.results);
  const tierMates = cast.filter((x) => x.tier === p.tier).sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
  const tierRank = tierMates.findIndex((x) => x.pts === me.pts) + 1;
  const hasOwn = !!S.board.ownership;
  const capWeek = S.board.week;
  const capCount = S.board.captained?.[id] || 0;
  const onMine = S.team && Object.values(rosterAt(S.team, nextEpisode(now()) ?? FINALE_EPISODE)).includes(id);
  const eps = loggedEpisodes(S.results).filter((n) => !isOutBefore(status, id, n));
  const what = (n) => {
    const r = S.results.episodes[n];
    const bits = [];
    if (status[id].outEp === n) bits.push({ murdered: 'Murdered', banished: 'Banished', left: 'Left the game' }[status[id].how] || 'Out');
    else bits.push('Survived');
    if ((r.shields || []).includes(id)) bits.push('won a shield');
    if (n === FINALE_EPISODE && (S.results.season?.finalists || []).includes(id)) bits.push('made the finale');
    if (n === FINALE_EPISODE && S.results.season?.winner === id) bits.push('won the season');
    return bits.join(', ');
  };
  const traitorKnown = (S.results.traitors || []).length > 0;
  return layout({
    title: p.name,
    sub: `${esc(p.knownFor)}`,
    body: `
      <a href="#/castle" style="font-weight:700;text-decoration:none">← The castle</a>
      <section class="hero-card oak"><div class="tapestry" style="height:12px"></div>
        <div class="inner">
          <div><div class="label">Tier ${p.tier} · ${esc(tierById[p.tier].name)}</div><div class="big">${me.pts}</div><div class="note">points so far</div></div>
          <div style="text-align:right"><div class="label">In their tier</div><div class="mid">${ordinal(tierRank)}</div><div class="note">of ${tierMates.length}</div></div>
        </div>
      </section>
      <div class="row" style="justify-content:flex-start;gap:8px;flex-wrap:wrap">${statusPill(id, me.outEp, me.how, lastShield(id))}
        ${traitorKnown && S.results.traitors.includes(id) ? '<span class="pill out">Original Traitor</span>' : ''}
        ${onMine ? '<span class="pill">On your team</span>' : ''}</div>
      <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <div class="card" style="text-align:center"><b style="font-family:var(--display);font-size:30px">${hasOwn ? ownPct(id) + '%' : '—'}</b><div class="sub" style="font-size:13px">${hasOwn ? 'of teams picked them' : 'Picks are revealed when teams lock'}</div></div>
        <div class="card" style="text-align:center"><b style="font-family:var(--display);font-size:30px">${hasOwn && capWeek ? Math.round((capCount / (S.board.teamCount || 1)) * 100) + '%' : '—'}</b><div class="sub" style="font-size:13px">${hasOwn && capWeek ? `made them captain in week ${capWeek}` : 'captain picks show after episodes air'}</div></div>
      </div>
      <h2>Episode by episode</h2>
      ${eps.length ? `<div class="standings">${eps.map((n) => `<div class="srow"><span class="rk">${n}</span><span class="nm"><b>Episode ${n}</b><span class="cell-sub">${esc(what(n))}</span></span><span class="pt"><b>${byEp[n][id] ? '+' + byEp[n][id] : '0'}</b></span></div>`).join('')}</div>`
        : `<div class="card">Their record starts after the premiere, <b>${esc(fmt(SEASON.lockAt))}</b>.</div>`}
      <h2>${esc(tierById[p.tier].name)}: tier ${p.tier}</h2>
      <p class="sub" style="font-size:13px;margin:0">${esc(tierById[p.tier].blurb)}</p>
      <div class="standings">${tierMates.map((x, i) => `<a class="srow ${x.id === id ? 'me' : ''} ${x.outEp !== null ? 'gone' : ''}" href="#/cast/${x.id}"><span class="rk">${i + 1}</span>
        <span class="nm"><b>${esc(x.name)}</b>${hasOwn ? `<span class="cell-sub">picked by ${ownPct(x.id)}%</span>` : ''}</span>${statusPill(x.id, x.outEp, x.how, lastShield(x.id))}<span class="pt"><b>${x.pts}</b></span></a>`).join('')}</div>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function castleView() {
  const cast = castScores(S.results);
  const status = castStatus(S.results);
  const inCount = cast.filter((p) => p.outEp === null).length;
  const count = (how) => cast.filter((p) => p.how === how).length;
  const open = openWeek(now());
  const f = S.castFilter;
  const list = cast.filter((p) => f === 'all' || (f === 'in' ? p.outEp === null : p.outEp !== null));
  const eps = loggedEpisodes(S.results).slice().reverse();
  const weekOf = (e) => WEEKS.find((w) => w.episodes.includes(e));
  const line = (icon, label, ids) => ids?.length ? `<div class="recline">${icon}<span><b>${label}:</b> ${ids.map((id) => esc(nameOf(id))).join(', ')}</span></div>` : '';
  const upcoming = WEEKS.filter((w) => new Date(w.airAt) > now());
  return layout({
    title: 'The castle',
    sub: "Who's still in, who's scoring, and everything that's happened so far.",
    body: `
      <section class="hero-card oak"><div class="tapestry" style="height:12px"></div>
        <div class="castle-stats">
          <div><b>${inCount}</b><span>still in</span></div>
          <div><b>${count('murdered')}</b><span>murdered</span></div>
          <div><b>${count('banished') + count('left')}</b><span>banished${count('left') ? ' or left' : ''}</span></div>
        </div>
        <div class="castle-next">${open ? `Next episode <b>${esc(fmt(open.airAt))}</b> · ` : ''}<a href="https://www.peacocktv.com/" target="_blank" rel="noopener">Watch on Peacock</a></div>
      </section>
      ${pollCard()}

      <div class="row" style="align-items:baseline;margin-top:8px"><h2>Cast scoreboard</h2><span class="meta">points they've earned</span></div>
      <div class="chips">
        ${[['all', `All ${cast.length}`], ['in', 'Still in'], ['out', 'Out']].map(([k, l]) => `<button class="chip" data-action="cast-filter" data-id="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}
      </div>
      <div class="standings">
        ${list.map((p, i) => `<a class="srow ${p.outEp !== null ? 'gone' : ''}" href="#/cast/${p.id}"><span class="rk">${i + 1}</span>${tierBadge(p.tier)}
          <span class="nm"><b>${esc(p.name)}</b>${S.board.ownership ? `<span class="cell-sub">picked by ${ownPct(p.id)}%</span>` : ''}</span>${statusPill(p.id, p.outEp, p.how, lastShield(p.id))}
          <span class="pt"><b>${p.pts}</b></span></a>`).join('') || '<div class="srow">No one here yet.</div>'}
      </div>
      <p class="sub" style="font-size:12px">Points before any captain bonus. Tap anyone for their episode-by-episode record.</p>

      <h2 style="margin-top:10px">The record</h2>
      ${eps.length ? `<p class="sub" style="font-size:13px">Missed an episode? Here's what happened, newest first.</p>
        <div class="record">${eps.map((e) => { const r = S.results.episodes[e]; return `<div class="recep"><span class="recnum">${e}</span><div>
          <div class="cell-sub">Episode ${e} · ${esc(new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' }).format(new Date(weekOf(e).airAt)))}</div>
          ${line(icons.dagger, 'Murdered', r.murdered)}${line(icons.door, 'Banished', r.banished)}${line(icons.door, 'Left the game', r.left)}${line(icons.shield, 'Shield', r.shields)}
          ${!(r.murdered?.length || r.banished?.length || r.left?.length || r.shields?.length) ? '<div class="recline">A quiet night: no one left.</div>' : ''}
          </div></div>`; }).join('')}</div>
        ${(S.results.traitors || []).length ? `<div class="card"><b>The original Traitors:</b> ${S.results.traitors.map((id) => esc(nameOf(id))).join(', ')}</div>` : ''}`
      : '<div class="card">The record starts after the premiere, <b>' + esc(fmt(SEASON.lockAt)) + '</b>.</div>'}

      ${upcoming.length ? `<h2 style="margin-top:10px">Coming up</h2>
        <div class="standings">${upcoming.slice(0, 3).map((w, i) => `<div class="srow ${i === 0 ? 'me' : ''}"><span class="nm"><b>${w.finale ? 'Finale' : `Episode${w.episodes.length > 1 ? 's' : ''} ${w.episodes.join(' & ')}`}</b></span><span class="cell-sub">${esc(fmt(w.airAt))}</span></div>`).join('')}
        ${upcoming.length > 3 ? `<div class="srow"><span class="nm"><b>Finale &amp; reunion</b></span><span class="cell-sub">${esc(fmt(WEEKS.at(-1).airAt))}</span></div>` : ''}</div>` : ''}
      <p class="fine"><a href="#/rules">How the game works</a> · ${DISCLAIMER}</p>`,
  });
}

// ---- Reminders (a calendar file: nothing is sent or stored) ---------------
function downloadReminders() {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
  const url = `${location.origin}${location.pathname}#/team`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Trust Fund//Season 5//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:The Trust Fund'];
  for (const w of WEEKS.filter((x) => new Date(x.airAt) > now())) {
    const start = new Date(new Date(w.airAt).getTime() - 2 * 3600 * 1000);
    const end = new Date(start.getTime() + 15 * 60 * 1000);
    const eps = w.episodes.join(' & ');
    lines.push('BEGIN:VEVENT', `UID:trust-fund-s5-week${w.week}@thetrustfund.app`, `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, 'SUMMARY:The Trust Fund: set your captain',
      `DESCRIPTION:Episode ${eps} airs at 9 p.m. ET. Set your captain and banishment call before then: ${url}`,
      `URL:${url}`, 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Set your Trust Fund captain', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'trust-fund-reminders.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function countdownParts(iso) {
  const ms = Math.max(0, new Date(iso) - now());
  const d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000) % 24, m = Math.floor(ms / 60000) % 60;
  return [d, h, m];
}
function tickCountdowns() {
  document.querySelectorAll('[data-deadline]').forEach((el) => {
    const [d, h, m] = countdownParts(el.dataset.deadline);
    el.querySelector('[data-d]').textContent = d;
    el.querySelector('[data-h]').textContent = String(h).padStart(2, '0');
    el.querySelector('[data-m]').textContent = String(m).padStart(2, '0');
  });
}
setInterval(tickCountdowns, 30000);

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
const a2hsDismissed = () => { try { return localStorage.getItem('tf-a2hs') === '1'; } catch { return true; } };

// ---- Draft leagues -------------------------------------------------------
const leagueName = (l, uid) => (uid === S.user?.uid ? 'You' : l.names?.[uid] || 'Player');
const deadlineIso = (ms) => new Date(ms).toISOString();
const countdownBox = (iso, label) => {
  const [d, h, m] = countdownParts(iso);
  return `<div data-deadline="${iso}"><div style="font-size:13px;font-weight:700">${label}</div>
    <div class="cd"><div><b data-d>${d}</b><span>days</span></div><div><b data-h>${String(h).padStart(2, '0')}</b><span>hours</span></div><div><b data-m>${String(m).padStart(2, '0')}</b><span>min</span></div></div></div>`;
};

// Anyone in the league who opens the draft makes overdue auto-picks, one pick per save.
const catching = {};
async function catchUpDraft(l, demoBot = false) {
  const d = l.draft;
  if (catching[l.id] === d.pickNo) return;
  catching[l.id] = d.pickNo;
  try {
    // One auto-pick per save (the database rules allow one pick at a time).
    const ok = await S.store.draftTransaction(l.id, d.pickNo, (cur) => {
      if (cur.status !== 'drafting') return null;
      if (!demoBot && !(now().getTime() > cur.turnEndsAt || isLocked(now()))) return null;
      return applyPick(cur, cur.turnUid, autoChoice(cur, cur.turnUid), now().getTime(), true).draft || null;
    });
    if (ok) { await refresh(); render(); }
  } catch (e) { console.error(e); }
}

function draftBoardGrid(l, label = 'The board') {
  const order = l.draft.order || l.members;
  const ep = nextEpisode(now()) ?? FINALE_EPISODE;
  const status = castStatus(S.results);
  return `<h2 style="margin-top:4px">${label}</h2>
    <div class="dgrid" style="grid-template-columns:72px repeat(${TIERS.length}, minmax(0, 1fr))">
      <span></span>${TIERS.map((t) => `<span class="dh">T${t.id}</span>`).join('')}
      ${order.map((uid) => {
        const roster = l.draft.status === 'done' ? draftRosterAt(l, uid, ep) : (l.draft.teams?.[uid] || {});
        return `<span class="dname ${uid === S.user.uid ? 'me' : ''}">${esc(leagueName(l, uid))}</span>` + TIERS.map((t) => {
          const id = roster[t.id];
          const out = id && isOutBefore(status, id, ep);
          return `<span class="dcell ${id ? '' : 'empty'} ${out ? 'out' : ''}" style="${id ? tierColors[t.id - 1] : ''}">${id ? esc(nameOf(id).split(' ')[0]) : ''}</span>`;
        }).join('');
      }).join('')}
    </div>`;
}

function draftLeagueBody(l) {
  const d = l.draft || {};
  const owner = l.ownerUid === S.user.uid;
  const n = l.members.length;
  const head = `<div class="card stack">
    <div class="row"><b>Draft league</b><span class="meta">${d.status === 'waiting' ? `${n} of ${DRAFT_MAX} players` : `${n} players`}</span></div>
    ${d.status === 'waiting' && n < DRAFT_MAX ? `<div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
      <button class="btn primary" data-action="copy-invite" data-id="${esc(l.id)}">Copy invite link</button>
      <button class="btn" data-action="share" data-id="${esc(l.id)}">Share</button></div>` : ''}
  </div>`;

  if (d.status === 'waiting') {
    const locked = isLocked(now());
    return `${head}
      <div class="card stack">
        <h2>Who's drafting</h2>
        ${l.members.map((uid, i) => `<div class="row"><span>${i + 1}. <b>${esc(leagueName(l, uid))}</b>${uid === l.ownerUid ? ' <span class="cell-sub">(started the league)</span>' : ''}</span></div>`).join('')}
        ${n < DRAFT_MAX ? `<span class="sub">Room for ${DRAFT_MAX - n} more. Send the invite link.</span>` : ''}
      </div>
      <div class="banner"><b>How the draft works:</b> the order is random, then it snakes (1-2-3-4, 4-3-2-1…). Each pick is one player from a tier you still need, and nobody in the league can pick the same player. You get <b>${d.pickHours || DEFAULT_PICK_HOURS} hour${(d.pickHours || DEFAULT_PICK_HOURS) > 1 ? 's' : ''}</b> per pick, then the best available player is auto-picked. It all has to finish before ${esc(fmt(SEASON.lockAt))}.</div>
      ${owner ? `<div class="card stack">
        <label class="field" for="dh">Time per pick
          <select id="dh" data-action="draft-hours">${PICK_HOURS.map((h) => `<option value="${h}" ${h === (d.pickHours || DEFAULT_PICK_HOURS) ? 'selected' : ''}>${h} hour${h > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <button class="btn primary big block" data-action="draft-start" data-id="${esc(l.id)}" ${n < DRAFT_MIN || locked ? 'disabled' : ''}>Start the draft</button>
        <span class="sub" style="font-size:12px">${locked ? 'The premiere has started, so this league can no longer draft.' : n < DRAFT_MIN ? `You need at least ${DRAFT_MIN} players. Invite a friend.` : 'Once it starts, nobody new can join.'}</span>
        ${DEMO && n < DRAFT_MAX ? '<button class="btn link" data-action="draft-demo-friends">Demo: add two pretend friends</button>' : ''}
      </div>` : `<div class="card">Waiting for <b>${esc(leagueName(l, l.ownerUid))}</b> to start the draft.</div>`}`;
  }

  if (d.status === 'drafting') {
    if (now().getTime() > d.turnEndsAt || isLocked(now())) setTimeout(() => catchUpDraft(l), 0);
    else if (DEMO && ['demo-maya', 'demo-dev'].includes(d.turnUid)) setTimeout(() => catchUpDraft(l, true), 1200);
    const mine = d.turnUid === S.user.uid;
    const need = neededTiers(d, S.user.uid);
    if (!need.includes(S.draftTier)) S.draftTier = need[0] ?? null;
    const round = Math.floor(d.pickNo / d.order.length) + 1;
    let picker = '';
    if (mine && S.draftTier) {
      const opts = available(d, S.draftTier);
      picker = `<div class="tiers" style="grid-template-columns:repeat(${need.length}, minmax(0, 1fr))">${need.map((t) => `<button class="tier ${t === S.draftTier ? 'active' : ''}" data-action="draft-tier" data-id="${t}"><b>T${t}</b><span>${esc(tierById[t].name)}</span></button>`).join('')}</div>
        <p class="banner" style="margin:0">${esc(tierById[S.draftTier].blurb)}</p>
        ${S.draftConfirm ? `<div class="card gold stack"><b>Draft ${esc(nameOf(S.draftConfirm))}?</b><span class="sub">Picks are final.</span>
          <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))"><button class="btn primary" data-action="draft-pick" data-id="${esc(S.draftConfirm)}">Draft them</button><button class="btn" data-action="draft-cancel">Back</button></div></div>` : ''}
        <div class="stack">${opts.map((p) => `<button class="player" data-action="draft-choose" data-id="${p.id}" aria-pressed="${S.draftConfirm === p.id}"><span><span class="name">${esc(p.name)}</span><br><span class="known">${esc(p.knownFor)}</span></span></button>`).join('')}</div>`;
    }
    return `${head}
      <section class="countdown">
        ${mine ? '<div style="font-family:var(--display);font-weight:800;font-size:26px;margin-bottom:4px">Your pick!</div>' : `<div style="font-size:15px;margin-bottom:4px">Waiting on <b>${esc(leagueName(l, d.turnUid))}</b></div>`}
        ${countdownBox(deadlineIso(d.turnEndsAt), mine ? 'Auto-pick in' : 'They get auto-picked in')}
        <div style="font-size:13px">Pick ${d.pickNo + 1} of ${totalPicks(d)} · round ${round} of ${TIERS.length}</div>
      </section>
      <div class="chips">${d.order.map((uid, i) => `<span class="chip" aria-pressed="${uid === d.turnUid}">${i + 1}. ${esc(leagueName(l, uid))}</span>`).join('')}</div>
      ${picker}
      ${draftBoardGrid(l)}
      ${d.log?.length ? `<h2>Latest picks</h2><div class="card stack" style="font-size:14px">${d.log.slice(-6).reverse().map((x) => `<span><b>${esc(leagueName(l, x.uid))}</b> drafted ${esc(nameOf(x.id))}${x.auto ? ' <span class="cell-sub">(auto-pick)</span>' : ''}</span>`).join('')}</div>` : ''}`;
  }

  // Draft finished: standings and the board.
  const lb = S.leagueBoards[l.id];
  const started = !!lb?.afterEpisode;
  const rows = started ? lb.rows : rerank(l.draft.order.map((uid) => ({ uid, name: leagueName(l, uid) === 'You' ? (l.names?.[uid] || 'You') : leagueName(l, uid), total: 0, week: 0, correctWinner: false, alive: null, prevRank: null })));
  return `${head}
    <div class="banner row"><span>The draft is done. Set your draft team's captain each week.</span><button class="btn primary" style="flex:none" data-action="team-ctx" data-id="${esc(l.id)}">My draft team</button></div>
    ${started ? podium(rows) + honours(rows) : ''}
    ${leaderboard(rows, started ? 'Standings' : 'Members · points start after the premiere').replace(/href="#\/player\/[^"]*"/g, '').replace(/<p class="sub" style="font-size:12px">[^<]*<\/p>/, '<p class="sub" style="font-size:12px">Everyone\'s draft five is on the board below.</p>')}
    ${draftBoardGrid(l, 'Draft teams')}`;
}

function draftTeamView(l) {
  const uid = S.user.uid;
  const team = draftTeamFor(l, uid, { captains: S.draftCaps[l.id] || {}, classic: S.team });
  const score = scoreTeam(team, S.results);
  const n = now();
  const status = castStatus(S.results);
  const ep = nextEpisode(n) ?? FINALE_EPISODE;
  const week = openWeek(n);
  const roster = draftRosterAt(l, uid, ep);
  const captain = week ? captainFor(team, week.week, S.results, status) : null;
  const carried = !!captain && captainCarried(team, week.week);
  const row = (S.leagueBoards[l.id]?.rows || []).find((r) => r.uid === uid);
  const cards = TIERS.map((tier) => {
    const id = roster[tier.id];
    const st = status[id] || {};
    const out = id && (isOutBefore(status, id, ep) || (st.outEp !== null && !week));
    const isCap = captain === id;
    const capBtn = !out && week ? `<button class="cap" data-action="draft-captain" data-id="${id}" aria-pressed="${isCap}" aria-label="${isCap ? esc(nameOf(id)) + ' is captain' : 'Make ' + esc(nameOf(id)) + ' captain'}">C</button>` : '';
    let replace = '';
    if (out && week) {
      if (swapsLeft(l, uid) === 0) replace = `<p class="sub" style="margin:10px 0 0">Empty chair: you've used all ${MAX_REPLACEMENTS} replacements in this league.</p>`;
      else if (S.replacingTier === tier.id) {
        const opts = draftSwapOptions(l, uid, tier.id, S.results, n);
        replace = `<div class="stack" style="margin-top:10px">${opts.map((p) => `<button class="player" data-action="draft-replace" data-tier="${tier.id}" data-id="${p.id}"><span><span class="name">${esc(p.name)}</span><br><span class="known">Nobody in ${esc(l.name)} has them</span></span></button>`).join('') || '<p class="sub">No one is left in this tier who isn\'t already on a team.</p>'}
          <button class="btn block" data-action="replace-cancel">Cancel</button></div>`;
      } else replace = `<button class="btn outline-gold block" style="margin-top:10px" data-action="replace-open" data-tier="${tier.id}">Pick a ${esc(tier.name.toLowerCase())} replacement (${swapsLeft(l, uid)} left)</button>`;
    }
    return `<div class="card ${isCap ? 'gold' : out ? 'dashed' : ''}"><div class="row">
      <div class="stack" style="gap:3px;min-width:0"><span class="tierlabel">Tier ${tier.id} · ${esc(tier.name)}</span><b>${esc(nameOf(id))}</b>
        <span>${statusPill(id, out ? st.outEp : null, st.how, lastShield(id))}</span></div>
      <div class="row" style="flex:none"><div class="pts"><b>${score.byPlayer[id] || 0}</b><small>pts</small></div>${capBtn}</div>
    </div>${replace}</div>`;
  }).join('');
  return layout({
    title: 'My team',
    meta: loggedEpisodes(S.results).length ? `After episode ${loggedEpisodes(S.results).at(-1)}` : SEASON.label,
    body: `
      ${teamSwitcher()}
      <section class="hero-card oak"><div class="tapestry" style="height:12px"></div>
        <div class="inner">
          <div><div class="label">${esc(l.name)} · draft team</div><div class="big">${score.total}</div>${row?.week ? `<div class="note" style="color:#A6E8C8;font-weight:700">+${row.week} this week</div>` : ''}</div>
          <div style="text-align:right"><div class="label">In ${esc(l.name)}</div><div class="mid">${row?.rank ? ordinal(row.rank) : '—'}</div></div>
        </div></section>
      ${recapCard(team)}
      ${week ? `<section class="countdown">${countdownBox(week.airAt, `${week.episodes.length > 1 ? 'Episodes ' + week.episodes.join(' & ') : 'Episode ' + week.episodes[0]} locks in`)}
        <div style="font-size:13px">Captain: <b>${captain ? esc(nameOf(captain)) : 'not picked yet. Tap C below'}</b>${carried ? ' <span style="opacity:.75">(kept from last week)</span>' : ''}</div></section>` : ''}
      ${banishCallCard(S.team, week, status, true)}
      <div class="row"><h2>Your draft five</h2><span class="meta">${swapsLeft(l, uid)} of ${MAX_REPLACEMENTS} replacements left</span></div>
      ${cards}
      ${stackCard(team)}
      ${bonusSummary(S.team, score.bonus)}
      <span class="sub" style="font-size:12px">Traitor guesses and your winner pick are set on your main team before the premiere and count in every league.</span>
      <a class="btn block" href="#/leagues" data-action="tab-league" data-id="${esc(l.id)}">See ${esc(l.name)} standings</a>`,
  });
}

// The weekly banishment call. There's one call per week, shared by your main team and every
// draft league, so the same dropdown appears on each team tab.
function banishCallCard(t, week, status, shared = false) {
  if (!week || !t) return '';
  const call = t.banishCalls?.[week.week] || '';
  const stillIn = PLAYERS.filter((p) => !isOutBefore(status, p.id, week.episodes[0])).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="card stack">
    <label class="field" for="banish">Call the banishment: who goes home at the round table this week?
      <select id="banish" data-action="banish-call"><option value="">Make your call</option>
      ${stillIn.map((p) => `<option value="${p.id}" ${call === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <span class="sub">+${POINTS.banishCall} if you're right. Locks with your captain, ${esc(fmt(week.airAt))}.${shared ? ' One call a week: it counts for your main team and every league you\'re in.' : ''}</span>
  </div>`;
}

function bonusSummary(t, b) {
  const guesses = t?.traitorGuesses || [];
  const traitors = S.results.traitors || [];
  const revealed = traitors.length > 0;
  return `<div class="card stack">
    <div class="row"><h2>Bonus calls</h2><b>${b.traitorPoints + b.banishPoints} pts</b></div>
    <span class="sub">Traitors: ${guesses.length ? guesses.map((id) => esc(nameOf(id)) + (revealed ? (traitors.includes(id) ? ' ✓' : ' ✗') : '')).join(', ') : 'no guesses'}${revealed ? ` · ${b.traitorHits} right` : ' · revealed in the premiere'}</span>
    <span class="sub">Banishment calls right: ${b.banishHits}</span>
    ${t?.winnerPick ? `<span class="sub">Winner pick: ${esc(nameOf(t.winnerPick))}</span>` : ''}
  </div>`;
}

// ---- How your team did: the latest week, and against every possible team ----
const EVENT = { survived: 'survived', shield: 'won a shield', murdered: 'murdered', banished: 'banished', left: 'left the game', finalist: 'made the finale', winner: 'won the season!' };
const pctLine = (b) => (b.matchedBest ? 'You matched the best possible five' : `Better than ${b.pct}% of all possible teams`);
const bestFive = (ids, pts) => `<div class="chips" style="margin-top:2px">${ids.map((id) => `<span class="chip" style="${tierColors[playerById[id].tier - 1]};border-color:var(--ink)">${esc(nameOf(id))}</span>`).join('')}</div>`;

function recapCard(team) {
  const r = weekRecap(team, S.results);
  if (!r) return '';
  const label = r.episodes.length > 1 ? `Episodes ${r.episodes.join(' & ')}` : `Episode ${r.episodes[0]}`;
  const rows = r.players
    .sort((a, b) => b.pts - a.pts)
    .map((p) => {
      const what = [...new Set(p.events)].map((e) => EVENT[e] || e).join(', ');
      const out = p.events.some((e) => ['murdered', 'banished', 'left'].includes(e));
      return `<div class="row" style="font-size:14px;align-items:flex-start;gap:10px">
        <span><b>${esc(nameOf(p.id))}</b>${p.captain ? ' <span class="pill">Captain ×2</span>' : ''}<br><span class="sub" style="font-size:13px;${out ? 'color:var(--crimson);font-weight:600' : ''}">${esc(what)}</span></span>
        <b style="flex:none">${p.pts ? '+' + p.pts : '0'}</b></div>`;
    }).join('');
  const callRow = r.call ? `<div class="row" style="font-size:14px"><span>Banishment call: <b>${esc(nameOf(r.call))}</b> ${r.callHit ? '✓' : '✗'}</span><b>${r.callHit ? '+' + r.callPoints : '0'}</b></div>` : '';
  const traitorRow = r.traitorPoints ? `<div class="row" style="font-size:14px"><span>Traitors you named</span><b>+${r.traitorPoints}</b></div>` : '';
  return `<section class="card gold stack">
    <div class="row"><h2>${label}</h2><b style="font-family:var(--display);font-size:24px">+${r.total}</b></div>
    ${rows || '<span class="sub">None of your players were in the game.</span>'}
    ${callRow}${traitorRow}
    <div style="border-top:2px dashed #2A1B1033;padding-top:10px" class="stack">
      <b>${pctLine(r.bench)} this week</b>
      <span class="sub" style="font-size:13px">${r.bench.matchedBest ? 'Nobody could have done better with any five players' : `Your players scored +${r.players.reduce((a, p) => a + p.base, 0)} and the best possible five scored +${r.bench.bestPts}`} (before captain and calls):</span>
      ${bestFive(r.bench.best)}
    </div>
  </section>`;
}

function stackCard(team) {
  const b = seasonBench(team, S.results);
  if (!b) return '';
  const bar = Math.max(4, Math.min(100, b.pct));
  return `<section class="card stack">
    <div class="row"><h2>How you stack up</h2><span class="meta">season so far</span></div>
    <p style="margin:0"><b>${b.matchedBest ? `Your five is tied for the best of all ${b.total.toLocaleString()} teams anyone could have picked.` : `Your five has beaten ${b.pct}% of the ${b.total.toLocaleString()} teams anyone could have picked.`}</b></p>
    <div class="gapbar" style="background:#2A1B1018;border-color:var(--ink)"><i style="width:${b.matchedBest ? 100 : bar}%"></i></div>
    <span class="sub" style="font-size:13px">Your players: ${b.mine} pts · best possible five: ${b.bestPts} pts. Captains and bonus calls aren't counted here, so every team is measured the same way.</span>
    <div class="stack" style="gap:6px">${b.picks.map((p) => `<div class="row" style="font-size:14px"><span>${esc(nameOf(p.id))} <span class="cell-sub">· ${esc(tierById[playerById[p.id].tier].name)}</span></span><span><b>${ordinal(p.rank)}</b> <span class="cell-sub">of ${p.of} · ${p.pts} pts</span></span></div>`).join('')}</div>
    <span class="sub" style="font-size:13px">The best five in hindsight:</span>
    ${bestFive(b.best)}
  </section>`;
}

function teamSwitcher() {
  const drafts = S.leagues.filter((l) => isDraft(l) && l.draft?.status === 'done' && l.members.includes(S.user.uid));
  if (!drafts.length) return '';
  if (drafts.length > 1) {
    return `<div class="league-pick"><label for="team-select">Showing</label>
      <select id="team-select" data-action="pick-team">
        <option value="classic" ${S.teamCtx === 'classic' ? 'selected' : ''}>Main team</option>
        ${drafts.map((l) => `<option value="${esc(l.id)}" ${S.teamCtx === l.id ? 'selected' : ''}>${esc(l.name)} · draft team</option>`).join('')}
      </select></div>`;
  }
  return `<div class="tabs" role="tablist" aria-label="Your teams">
    <button role="tab" aria-selected="${S.teamCtx === 'classic'}" data-action="team-ctx" data-id="classic">Main team</button>
    ${drafts.map((l) => `<button role="tab" aria-selected="${S.teamCtx === l.id}" data-action="team-ctx" data-id="${esc(l.id)}">${esc(l.name)}</button>`).join('')}
  </div>`;
}

function teamView() {
  const ctxLeague = S.teamCtx !== 'classic' && S.leagues.find((l) => l.id === S.teamCtx && isDraft(l) && l.draft?.status === 'done');
  if (ctxLeague) return draftTeamView(ctxLeague);
  const t = S.team;
  const n = now();
  const me = { score: scoreTeam(t, S.results), rank: myRow()?.rank ?? '—' };
  const status = castStatus(S.results);
  const ep = nextEpisode(n) ?? FINALE_EPISODE;
  const week = openWeek(n);
  const roster = rosterAt(t, ep);
  const captain = week ? captainFor(t, week.week, S.results, status) : null;
  const carried = !!captain && captainCarried(t, week.week);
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
    const [d, h, m] = countdownParts(week.airAt);
    const call = t.banishCalls?.[week.week];
    banners.push(`<section class="countdown" data-deadline="${week.airAt}">
      <div style="font-size:13px;font-weight:700">${eps[0].toUpperCase() + eps.slice(1)} locks in</div>
      <div class="cd"><div><b data-d>${d}</b><span>days</span></div><div><b data-h>${String(h).padStart(2, '0')}</b><span>hours</span></div><div><b data-m>${String(m).padStart(2, '0')}</b><span>min</span></div></div>
      <div style="font-size:13px">Captain: <b>${captain ? esc(nameOf(captain)) : 'not picked yet. Tap C below'}</b>${carried ? ' <span style="opacity:.75">(kept from last week)</span>' : ''} · Banishment call: <b>${call ? esc(nameOf(call)) : 'not made yet'}</b></div>
    </section>`);
  } else {
    banners.push('<div class="banner">The season is over. Thanks for playing!</div>');
  }
  const banner = banners.join('');

  // Where you stand against the leader (first private league if you have one).
  let gap = null;
  if (S.board.afterEpisode) {
    const lg = S.leagues[0];
    const byUid = Object.fromEntries((S.board.rows || []).map((r) => [r.uid, r]));
    const rows = lg ? rerank(lg.members.map((u) => byUid[u]).filter(Boolean)) : (S.board.rows || []);
    const mine = rows.find((r) => r.uid === S.user.uid);
    const lead = rows[0];
    if (mine && lead) {
      const behind = lead.total - mine.total;
      gap = { league: lg?.name, rank: mine.rank, prevRank: mine.prevRank, bar: rows.length > 1, pct: lead.total ? Math.round((mine.total / lead.total) * 100) : 100,
        text: lead.uid === S.user.uid ? `You're in the lead${rows[1] ? ` by ${lead.total - rows[1].total}` : ''}` : `${behind} pts behind ${esc(lead.name)} (1st)` };
    }
  }

  // Weekly banishment call.
  const callCard = banishCallCard(t, week, status);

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
      ${teamSwitcher()}
      <section class="hero-card oak">
        <div class="tapestry" style="height:12px"></div>
        <div class="inner">
          <div><div class="label">Your points</div><div class="big">${me.score.total}</div>
            ${myRow()?.week ? `<div class="note" style="color:#A6E8C8;font-weight:700">+${myRow().week} this week</div>` : ''}
            <div class="note">${me.score.bonus.traitorPoints + me.score.bonus.banishPoints ? `incl. ${me.score.bonus.traitorPoints + me.score.bonus.banishPoints} from bonus calls` : 'Winner pick: ' + esc(nameOf(t.winnerPick))}</div></div>
          <div style="text-align:right"><div class="label">${gap?.league ? esc(gap.league) : 'Overall'}</div><div class="mid">${gap?.rank ? ordinal(gap.rank) : (S.board.afterEpisode && me.rank !== '—' ? '#' + me.rank : '—')} ${gap ? moveTag({ rank: gap.rank, prevRank: gap.prevRank }).replace('class="mv', 'class="mv onoak') : ''}</div></div>
        </div>
        ${gap?.bar ? `<div class="gap"><div class="row" style="font-size:12px;color:var(--on-oak-muted)"><span>You</span><span>${gap.text}</span></div><div class="gapbar"><i style="width:${gap.pct}%"></i></div></div>` : ''}
      </section>
      ${recapCard(t)}
      ${banner}
      ${S.joinLeague ? joinCard() : ''}
      ${callCard}
      ${pollCard()}
      <div class="row"><h2>Your five</h2><span class="meta">${replacementsLeft(t)} of ${MAX_REPLACEMENTS} replacements left</span></div>
      ${cards}
      ${formerPts ? `<p class="sub">Plus ${formerPts} pts from players you've replaced.</p>` : ''}
      ${stackCard(t)}
      ${bonusCard}
      ${week ? `<section class="card stack">
        <div class="row" style="justify-content:flex-start;gap:10px">${icons.calendar}<div><b>Never miss a captain</b><div class="sub" style="font-size:13px">A Thursday 7 p.m. ET reminder in your calendar, every week until the finale.</div></div></div>
        <button class="btn block" data-action="calendar">Add reminders to my calendar</button>
        <span class="sub" style="font-size:11px">Downloads a calendar file. We don't get your email or send notifications.</span>
      </section>` : ''}
      ${!isStandalone() && !a2hsDismissed() ? `<section class="banner row" style="border-style:dashed">
        <span class="appicon">tf.</span><span style="flex:1"><b>Put it on your home screen.</b> On iPhone: tap Share, then <i>Add to Home Screen</i>. On Android: menu ⋮, then <i>Add to Home screen</i>.</span>
        <button class="btn link" data-action="a2hs-ok">Got it</button></section>` : ''}
      <p class="fine" style="text-align:left">Survive an episode +1 · Win a shield +3 · Make the finale +5 · Win +10 · Captain ×2 · Each Traitor named +3 · Banishment called +2</p>`,
  });
}

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');
const candleRow = (n) => n == null ? '' : `<span class="candlerow" aria-label="${n} of 5 still in">${[0, 1, 2, 3, 4].map((i) => `<i class="cdl ${i < n ? 'on' : 'off'}"></i>`).join('')}</span>`;
const moveTag = (r) => {
  if (r.prevRank == null || r.rank == null) return '<span class="mv"></span>';
  const d = r.prevRank - r.rank;
  return d > 0 ? `<span class="mv up">▲${d}</span>` : d < 0 ? `<span class="mv down">▼${-d}</span>` : '<span class="mv">–</span>';
};
const allEpisodes = WEEKS.flatMap((w) => w.episodes);
function seasonTrack() {
  const done = loggedEpisodes(S.results).length;
  const w = openWeek(now());
  return `<div class="track">${allEpisodes.slice(0, -1).map((e, i) => `<span class="tdot ${i < done ? 'done' : i === done ? 'next' : ''}"></span>`).join('')}<span class="tcrown">${icons.crown}</span></div>
    <div class="sub" style="font-size:12px">Episode ${done} of ${allEpisodes.length} done${w ? ` · next episode ${esc(fmt(w.airAt))}` : ''}</div>`;
}

function myRow() {
  return (S.board.rows || []).find((r) => r.uid === S.user?.uid);
}

// Re-rank a subset of saved leaderboard rows (a private league) with the same tiebreaker.
function rerank(rows) {
  const rankBy = (list, key) => {
    const sorted = [...list].sort((a, b) => b[key] - a[key] || Number(b.correctWinner) - Number(a.correctWinner) || a.name.localeCompare(b.name));
    const out = {};
    let rank = 0;
    sorted.forEach((r, i) => { const p = sorted[i - 1]; rank = p && p[key] === r[key] && p.correctWinner === r.correctWinner ? rank : i + 1; out[r.uid] = rank; });
    return { sorted, out };
  };
  const withPrev = rows.map((r) => ({ ...r, prevTotal: (r.total || 0) - (r.week || 0) }));
  const now = rankBy(withPrev, 'total');
  const hasPrev = rows.some((r) => r.prevRank != null);
  const prev = hasPrev ? rankBy(withPrev, 'prevTotal').out : {};
  return now.sorted.map((r) => ({ ...r, rank: now.out[r.uid], prevRank: hasPrev ? prev[r.uid] : null }));
}

function leaderboard(rows, caption) {
  if (!rows.length) return '<p class="sub">No teams yet.</p>';
  const started = !!S.board.afterEpisode;
  const meIdx = rows.findIndex((r) => r.uid === S.user.uid);
  let shown = rows.slice(0, 50);
  if (meIdx >= 50) shown = [...shown, rows[meIdx]];
  const canOpen = isLocked(now());
  return `<div class="row" style="align-items:baseline"><h2>${esc(caption)}</h2>${started ? '<span class="meta">candles = players still in</span>' : ''}</div>
    <div class="standings">
      <div class="srow head"><span class="rk">#</span>${started ? '<span class="mv">±</span>' : ''}<span class="nm">Player</span>${started ? '<span>Team</span>' : ''}<span class="pt">Pts</span></div>
      ${shown.map((r) => {
        const me = r.uid === S.user.uid;
        const inner = `<span class="rk">${started ? r.rank ?? '—' : '—'}</span>${started ? moveTag(r) : ''}
          <span class="nm"><b>${esc(r.name)}${me ? ' (you)' : ''}</b>${r.captain ? `<small>C: ${esc(nameOf(r.captain))}</small>` : ''}</span>
          ${started ? candleRow(r.alive) : ''}
          <span class="pt"><b>${r.total ?? 0}</b>${started && r.week ? `<small>+${r.week}</small>` : ''}</span>`;
        return canOpen ? `<a class="srow ${me ? 'me' : ''}" href="#/player/${encodeURIComponent(r.uid)}">${inner}</a>` : `<div class="srow ${me ? 'me' : ''}">${inner}</div>`;
      }).join('')}
    </div>
    ${canOpen ? '<p class="sub" style="font-size:12px">Tap anyone to see their five. Captains show once the episode has aired.</p>' : '<p class="sub" style="font-size:12px">Everyone\'s picks are revealed when teams lock at the premiere.</p>'}
    ${S.board.rows?.length && meIdx === -1 && S.team ? '<p class="sub">You\'ll appear here after the next leaderboard update.</p>' : ''}`;
}

function podium(rows) {
  const top = rows.slice(0, 3);
  if (!top.length) return '';
  const label = (r) => esc(r.uid === S.user.uid ? 'You' : r.name);
  const col = (r, place) => (!r ? '<div></div>' : `<div class="pcol p${place}">${place === 1 ? icons.crown : ''}
    <div class="pname">${label(r)}</div><div class="pod-sub">${r.total} pts</div><div class="pod">${place}</div></div>`);
  return `<section class="hero-card oak"><div class="tapestry" style="height:12px"></div>
    <div class="podium">${col(top[1], 2)}${col(top[0], 1)}${col(top[2], 3)}</div></section>`;
}

function honours(rows) {
  if (!S.board.afterEpisode || !rows.length) return '';
  const top = [...rows].sort((x, y) => (y.week || 0) - (x.week || 0))[0];
  const callers = rows.filter((r) => r.called).map((r) => (r.uid === S.user.uid ? 'You' : r.name));
  const most = Math.max(...rows.map((r) => r.alive ?? 0));
  const standing = rows.filter((r) => (r.alive ?? 0) === most).map((r) => (r.uid === S.user.uid ? 'You' : r.name));
  const nameList = (l) => esc(l.slice(0, 3).join(', ') + (l.length > 3 ? ` +${l.length - 3}` : ''));
  return `<h2>This week's honours</h2>
    <div class="honour" style="box-shadow:3px 3px 0 var(--gold)">${icons.crown}<span><b>Top scorer:</b> ${esc(top.uid === S.user.uid ? 'You' : top.name)} (+${top.week || 0})</span></div>
    ${callers.length ? `<div class="honour" style="box-shadow:3px 3px 0 var(--crimson)">${icons.target}<span><b>Called the banishment:</b> ${nameList(callers)}</span></div>` : ''}
    <div class="honour" style="box-shadow:3px 3px 0 var(--emerald)">${candleRow(most)}<span><b>Still standing:</b> ${nameList(standing)} (${most} of 5 in)</span></div>`;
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

function everyoneView() {
  // Teams the admin has hidden stay in their own leagues but not on the public board.
  const all = S.board.rows || [];
  const rows = all.some((r) => r.hidden) ? rerank(all.filter((r) => !r.hidden)) : all;
  const started = !!S.board.afterEpisode;
  return layout({
    title: 'Everyone',
    sub: 'Every team in the game, on one leaderboard.',
    body: `
      ${seasonTrack()}
      ${started
        ? `${podium(rows)}${honours(rows)}${leaderboard(rows, `All players · ${plural(rows.length, 'team')}`)}`
        : `<div class="card stack"><b>Standings start after the premiere.</b>
            <span class="sub">Episodes 1 and 2 air ${esc(fmt(SEASON.lockAt))}. Every team shows up here once the first results are in.</span></div>
          <a class="btn block" href="#/leagues">Go to my leagues</a>`}`,
  });
}

function leaguesView() {
  if (S.joinLeague?.members?.includes(S.user.uid) && !S.tabChosen) S.tab = S.joinLeague.id;
  const tabs = S.leagues;
  if (!tabs.some((x) => x.id === S.tab)) S.tab = tabs[0]?.id ?? null;
  const league = S.leagues.find((l) => l.id === S.tab);
  const started = !!S.board.afterEpisode;

  let body;
  if (!league) {
    body = S.creating ? '' : `<div class="card stack"><b>You're not in a league yet.</b>
      <span class="sub">Start one and send the invite link to your group chat, or open a friend's invite link to join theirs. Everyone who plays is also on the <a href="#/everyone">Everyone</a> leaderboard.</span>
      <button class="btn primary block" data-action="start-league">Start a league</button></div>`;
  } else if (isDraft(league)) {
    body = draftLeagueBody(league) + (league.ownerUid === S.user.uid
      ? `<button class="btn link" data-action="delete-league" data-id="${esc(league.id)}">Delete this league</button>`
      : league.draft?.status === 'waiting' ? `<button class="btn link" data-action="leave" data-id="${esc(league.id)}">Leave this league</button>` : '');
  } else {
    const byUid = Object.fromEntries((S.board.rows || []).map((r) => [r.uid, r]));
    const rows = rerank(league.members.map((uid) => byUid[uid] ||
      { uid, name: league.names?.[uid] || 'Player', total: 0, week: 0, correctWinner: false, captain: null, alive: null, prevRank: null }));
    body = `
      <div class="card stack">
        <div class="row"><b>Invite friends</b><span class="meta">${plural(league.members.length, 'player')}</span></div>
        <div class="stats" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <button class="btn primary" data-action="copy-invite" data-id="${esc(league.id)}">Copy invite link</button>
          <button class="btn" data-action="share" data-id="${esc(league.id)}">Share</button>
        </div>
      </div>
      ${started ? podium(rows) + honours(rows) : ''}
      ${leaderboard(rows, started ? 'Standings' : 'Members · points start after the premiere')}
      ${league.ownerUid !== S.user.uid ? `<button class="btn link" data-action="leave" data-id="${esc(league.id)}">Leave this league</button>` : `<button class="btn link" data-action="delete-league" data-id="${esc(league.id)}">Delete this league</button>`}`;
  }

  return layout({
    title: 'Round table',
    body: `
      ${S.joinLeague ? joinCard() : ''}
      ${seasonTrack()}
      ${S.creating ? createForm(true) : ''}
      ${tabs.length ? `<div class="league-pick">
        <label for="league-select">Your league${tabs.length > 1 ? 's' : ''}</label>
        <div class="row">
          <select id="league-select" data-action="pick-league">
            ${tabs.map((x) => `<option value="${esc(x.id)}" ${x.id === S.tab ? 'selected' : ''}>${esc(x.name)}${isDraft(x) ? ' · Draft' : ''}</option>`).join('')}
          </select>
          <button class="btn" data-action="start-league" aria-pressed="${!!S.creating}" style="flex:none;color:var(--crimson)">+ New</button>
        </div>
      </div>` : ''}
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
    <fieldset class="modes"><legend>League type</legend>
      <label class="mode"><input type="radio" name="mode" value="classic" checked>
        <span><b>Classic</b><small>Any size. Everyone uses their main team, and players can be shared.</small></span></label>
      <label class="mode"><input type="radio" name="mode" value="draft">
        <span><b>Draft league</b><small>${DRAFT_MIN}–${DRAFT_MAX} friends take turns picking. Nobody shares a player. Separate draft teams.</small></span></label>
    </fieldset>
    <label class="field draft-only" for="lhours">Time per pick
      <select id="lhours" name="hours">${PICK_HOURS.map((h) => `<option value="${h}" ${h === DEFAULT_PICK_HOURS ? 'selected' : ''}>${h} hour${h > 1 ? 's' : ''}</option>`).join('')}</select></label>
    <button class="btn ${featured ? 'primary' : 'outline-gold'} block" type="submit">Create league</button>
  </form>`;
}

function rulesView() {
  return layout({
    title: 'How it works',
    body: `
      <div class="tabs" role="tablist" aria-label="How it works">
        <button role="tab" aria-selected="${S.rulesTab !== 'new'}" data-action="rules-tab" data-id="game">The game</button>
        <button role="tab" aria-selected="${S.rulesTab === 'new'}" data-action="rules-tab" data-id="new">New to the show?</button>
      </div>
      ${S.rulesTab === 'new' ? `
      <section class="hero-card oak"><div class="tapestry" style="height:12px"></div>
        <div style="padding:18px;display:flex;flex-direction:column;gap:10px">
          <h2 style="color:#FFF5E4;font-size:24px">The show in 30 seconds</h2>
          <p style="margin:0;color:var(--on-oak)">${PLAYERS.length} celebrities live in a Scottish castle. A few are secretly <b style="color:var(--gold-light)">Traitors</b>; everyone else is a <b style="color:var(--gold-light)">Faithful</b>. The Traitors "murder" Faithfuls in secret, while the group tries to vote the Traitors out at the round table. Whoever's left at the end splits the prize, unless a Traitor makes it to the end.</p>
          <a class="btn primary" style="align-self:flex-start" href="https://www.peacocktv.com/" target="_blank" rel="noopener">Watch on Peacock ↗</a>
        </div></section>
      <section class="card">
        <h2 style="margin:4px 0 2px">Words you'll hear</h2>
        ${[['Faithfuls', "Most of the cast. They're trying to find and banish the Traitors."],
          ['Traitors', 'A secret few, chosen by the host on night one. Most nights they secretly pick a Faithful to "murder".'],
          ['Murder', "The Traitors' victim. They're out of the game by breakfast."],
          ['Round table', 'Everyone debates, then votes. The player with the most votes is banished and reveals whether they were a Traitor.'],
          ['Banishment', 'Being voted out at the round table.'],
          ['Shield', 'Won in missions. Protects the holder from being murdered that night, but not from banishment.'],
          ['Recruitment', 'The Traitors can sometimes recruit a Faithful to join them.']]
          .map(([k, v]) => `<div class="gloss"><b>${k}</b><div>${v}</div></div>`).join('')}
      </section>
      <section class="card" style="background:#A6E8C8"><b>How that turns into points</b>
        <div style="font-size:14px;margin-top:4px">Your players score for every episode they survive (+${POINTS.survive}), every shield (+${POINTS.shield}), making the finale (+${POINTS.finale}) and winning (+${POINTS.win}). Murdered or banished players stop scoring, and you can replace them from the same tier.</div>
      </section>` : `
      <div class="prose">
        <p>The Trust Fund is a free fan fantasy game for The Traitors Season 5 on Peacock.</p>
        <ol>
          <li>Before the premiere (${esc(fmt(SEASON.lockAt))}), pick 5 players: one from each tier, from headliners to wildcards.</li>
          <li>Each week, pick a captain. Your captain scores double for that week's episodes. Forget to pick one and last week's captain stays on, as long as they're still in the game.</li>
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
        <p><b>Draft leagues</b> are for ${DRAFT_MIN}–${DRAFT_MAX} friends who want their own players. You take turns picking in a snake order (1-2-3-4, then 4-3-2-1), one player per tier, and nobody in the league can have the same player. Each pick has a time limit, then the best player left is picked for you. The draft has to finish before the premiere. Your draft team is separate from your main team and has its own captains and ${MAX_REPLACEMENTS} replacements (only players nobody in that league has). Your banishment calls, Traitor guesses and winner call come from your main team.</p>
        <h2>The fine print</h2>
        <p>${DISCLAIMER} <a href="privacy.html">Privacy policy</a>.</p>
      </div>
      `}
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
  if (e.target.dataset.action === 'pick-team') {
    S.teamCtx = e.target.value; S.replacingTier = null; return render();
  }
  if (e.target.dataset.action === 'pick-league') {
    S.tab = e.target.value; S.tabChosen = true; S.creating = false; S.draftConfirm = null; S.draftTier = null;
    return render();
  }
  if (e.target.dataset.action === 'draft-hours') {
    const l = S.leagues.find((x) => x.id === S.tab);
    const pickHours = Number(e.target.value);
    return act(async () => { await S.store.setDraft(l.id, { ...l.draft, pickHours }); await refresh(); });
  }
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
  const fd = new FormData(form);
  const name = fd.get('name').toString().trim();
  if (!name) return;
  const mode = fd.get('mode') === 'draft' ? 'draft' : 'classic';
  if (mode === 'draft' && isLocked(now())) { S.msg = 'Draft leagues have to draft before the premiere.'; return render(); }
  act(async () => {
    const id = await S.store.createLeague(S.user.uid, name, myName(), mode, Number(fd.get('hours')) || DEFAULT_PICK_HOURS);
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
    case 'calendar':
      return downloadReminders();
    case 'a2hs-ok':
      try { localStorage.setItem('tf-a2hs', '1'); } catch { /* storage off */ }
      return render();
    case 'cast-filter':
      S.castFilter = id; return render();
    case 'rules-tab':
      S.rulesTab = id; return render();
    case 'start-league':
      if (!S.user) { intent.set('league'); location.hash = '#/join'; return; }
      if (!S.team) { intent.set('league'); location.hash = '#/pick'; return; }
      S.creating = true;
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
    case 'join': {
      const jl = S.joinLeague || S.leagues.find((x) => x.id === id);
      if (isDraft(jl) && (jl.draft?.status !== 'waiting' || jl.members.length >= DRAFT_MAX)) { S.msg = 'This draft league is full or has already drafted.'; return render(); }
      return act(async () => {
        await S.store.joinLeague(id, S.user.uid, myName());
        history.replaceState(null, '', location.pathname + '#/leagues');
        await refresh();
        S.tab = id;
      });
    }
    case 'poll-vote': {
      const choice = document.getElementById('poll-pick')?.value;
      if (!choice) { S.msg = 'Pick someone first.'; return render(); }
      const wk = Number(id);
      return act(async () => {
        await S.store.vote(wk, S.user.uid, choice);
        await loadPolls();
      });
    }
    case 'delete-league': {
      const lg = S.leagues.find((x) => x.id === id);
      if (!confirm(`Delete “${lg?.name || 'this league'}” for everyone in it? Their teams and points stay; only the league goes. This can't be undone.`)) return;
      return act(async () => { await S.store.deleteLeague(id); S.tab = null; S.msg = `Deleted “${lg?.name || 'the league'}”.`; await refresh(); });
    }
    case 'leave':
      if (!confirm('Leave this league? You can rejoin with the invite link.')) return;
      return act(async () => { await S.store.leaveLeague(id, S.user.uid); S.tab = null; await refresh(); });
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

    // ---- Draft leagues ----
    case 'team-ctx':
      S.teamCtx = id; S.replacingTier = null;
      if (route() !== 'team') location.hash = '#/team';
      return render();
    case 'tab-league':
      S.tab = id; S.tabChosen = true; return;
    case 'draft-demo-friends':
      return act(async () => { await S.store.addDemoMembers(S.tab); await refresh(); });
    case 'draft-start': {
      const l = S.leagues.find((x) => x.id === id);
      const res = startDraft(l, n.getTime());
      if (res.error) { S.msg = res.error; return render(); }
      return act(async () => { await S.store.setDraft(id, res.draft); await refresh(); });
    }
    case 'draft-tier':
      S.draftTier = Number(id); S.draftConfirm = null; return render();
    case 'draft-choose':
      S.draftConfirm = id; window.scrollTo({ top: 0, behavior: 'smooth' }); return render();
    case 'draft-cancel':
      S.draftConfirm = null; return render();
    case 'draft-pick': {
      const l = S.leagues.find((x) => x.id === S.tab);
      const res = applyPick(l.draft, S.user.uid, id, n.getTime());
      if (res.error) { S.msg = res.error; return render(); }
      return act(async () => {
        const ok = await S.store.draftTransaction(l.id, l.draft.pickNo, (cur) => applyPick(cur, S.user.uid, id, now().getTime()).draft || null);
        if (!ok) S.msg = 'The draft moved on before your pick saved. Take another look.';
        S.draftConfirm = null; S.draftTier = null;
        await refresh();
      });
    }
    case 'draft-captain': {
      const l = S.leagues.find((x) => x.id === S.teamCtx);
      const w = openWeek(n);
      if (!w) { S.msg = 'The season is over.'; return render(); }
      if (!Object.values(draftRosterAt(l, S.user.uid, w.episodes[0])).includes(id)) { S.msg = 'That player is not on your draft team this week.'; return render(); }
      if (isOutBefore(castStatus(S.results), id, w.episodes[0])) { S.msg = 'That player is out of the game.'; return render(); }
      return act(async () => {
        const captains = { ...(S.draftCaps[l.id] || {}), [w.week]: id };
        await S.store.saveDraftCaptains(l.id, S.user.uid, captains);
        S.draftCaps[l.id] = captains;
      });
    }
    case 'draft-replace': {
      const l = S.leagues.find((x) => x.id === S.teamCtx);
      const res = addDraftSwap(l, S.user.uid, tier, id, S.results, n);
      if (res.error) { S.msg = res.error; return render(); }
      return act(async () => { await S.store.setSwaps(l.id, res.swaps); S.replacingTier = null; await refresh(); });
    }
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
