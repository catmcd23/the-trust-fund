import { SEASON, TIERS, PLAYERS, WEEKS, FINALE_EPISODE, playerById, tierById } from './data.js';
import {
  POINTS, scoreTeam, rosterAt, castStatus, isOutBefore, isLocked, openWeek, nextEpisode, loggedEpisodes,
  weekOfEpisode, validatePicks, canSetCaptain, eligibleReplacements, addReplacement,
  canMakeCall, winnersOf, allTraitors, replacementsLeft, captainFor, captainCarried, weekRecap, seasonBench, castPointsByEpisode, validateTraitorGuesses, MAX_REPLACEMENTS, TRAITOR_GUESSES, castScores,
} from './scoring.js';
import { getStore, now, DEMO } from './store.js';
import { castleArt, towerArt, heroArt, ridgeArt, portrait, tile, draw, colorOf } from './art.js';
import { pollFor, pollOptions, pollAnswer } from './polls.js';
import {
  isDraft, DRAFT_MAX, DRAFT_MIN, PICK_HOURS, DEFAULT_PICK_HOURS, totalPicks, turnFor, neededTiers, available,
  startDraft, applyPick, autoChoice, draftRosterAt, swapsLeft, draftSwapOptions, addDraftSwap, draftTeamFor,
} from './draft.js';

const app = document.getElementById('app');
const S = {
  store: null, user: null, profile: null, team: null, board: { rows: [] }, leagues: [], admin: false,
  results: { episodes: {}, season: {} },
  draft: null, tab: null, boardFrom: 'leagues', friends: {}, draftCaps: {}, leagueBoards: {}, teamCtx: 'classic', draftTier: null, draftConfirm: null, castFilter: 'all', castAll: false, rulesTab: 'points', replacingTier: null, joinLeague: null, ageChecked: false, msg: '', busy: false,
};

// ---- Helpers -------------------------------------------------------------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = (id) => playerById[id]?.name || '—';
const fmt = (iso) => new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York',
}).format(new Date(iso)).replace(':00', '').replace(/\s([AP]M)/, '\u00a0$1\u00a0ET');
const fmtDay = (iso) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'America/New_York' }).format(new Date(iso));
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const plus = (n) => `<span class="pts-sign">+</span>${n || 0}`;
const epLabel = (w) => (w.episodes.length > 1 ? `episodes ${w.episodes.join(' and ')}` : `episode ${w.episodes[0]}`);
const OUT_WORD = { murdered: 'Murdered', banished: 'Banished', left: 'Left the game' };
const route = () => (location.hash.replace(/^#\/?/, '') || (S.user ? (joinId() ? 'leagues' : 'team') : (joinId() ? 'invite' : 'home'))).split('?')[0];
const go = (r) => { if (route() === r) render(); else location.hash = '#/' + r; };
const joinId = () => new URLSearchParams(location.search).get('join');
const joinName = () => (new URLSearchParams(location.search).get('n') || '').slice(0, 40);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const inviteLink = (id, name) => `${location.origin}${location.pathname}?join=${encodeURIComponent(id)}${name ? `&n=${encodeURIComponent(name)}` : ''}`;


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

function layout({ title, sub = '', meta = SEASON.label, body, nav = true, bare = false, sky = false }) {
  const r = route();
  const inLeagues = ['everyone', 'leagues'].includes(r) || r.startsWith('player/');
  const link = (to, label, on = r === to) => `<a href="#/${to}" ${on ? 'aria-current="page"' : ''}>${label}</a>`;
  const right = S.user ? `<span class="meta">${esc(meta)}</span>` : (r === 'join' ? '' : '<a class="signin-link" href="#/join">Sign in</a>');
  S.sky = sky;
  return `
    ${DEMO ? '<div class="demo-bar">Demo mode: everything is saved in this browser only.</div>' : ''}
    <header class="top">
      <div class="brand"><a class="wordmark" href="#/home">The Trust Fund</a>${right}</div>
      ${bare ? '' : `<h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}`}
    </header>
    <main>
      ${S.msg ? `<p class="error" role="alert">${esc(S.msg)}</p>` : ''}
      ${body}
    </main>
    ${nav && S.user ? `<nav class="nav" aria-label="Main">${link('team', 'My team')}${link('leagues', 'Leagues', inLeagues)}${link('castle', 'The castle', r === 'castle' || r.startsWith('cast/'))}${link('rules', 'Points')}</nav>` : ''}`;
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
  app.className = 'shell' + (route() === 'home' ? ' home' : '') + (S.sky ? ' has-sky' : '');
  app.innerHTML = view;
}

// ---- Views ---------------------------------------------------------------

// Remember that someone came to start a league, across sign-in (this tab only, not a cookie).
const intent = {
  set(v) { try { sessionStorage.setItem('tf-intent', v); } catch { /* storage off */ } },
  take() { try { const v = sessionStorage.getItem('tf-intent'); sessionStorage.removeItem('tf-intent'); return v; } catch { return null; } },
};

function homeView() {
  const has = !!S.team;
  const cta = has ? '<a class="btn primary big block" href="#/team">Go to my team</a>'
    : isLocked(now()) ? '<a class="btn primary big block" href="#/castle">See who\'s still in</a>'
    : `<a class="btn primary big block" href="#/${S.user ? 'pick' : 'join'}">Pick your five</a>`;
  return layout({
    bare: true,
    body: `
      <section class="hero">${heroArt}<h1>Someone at this castle is lying</h1></section>
      <div class="hero-copy">
        <p>Pick five players from The Traitors Season 5 and see whose survive the longest. Free, with friends.</p>
        ${cta}
        <button class="btn quiet block" data-action="start-league">Start a league with friends</button>
      </div>
      <h2 style="font-size:34px">How a season goes</h2>
      <div class="two">
        <div class="fact tint peach"><b>Pick five</b><span>One from each tier, before ${esc(fmtDay(SEASON.lockAt))}.</span></div>
        <div class="fact tint peri"><b>Name a captain</b><span>New one every week. Scores double.</span></div>
        <div class="fact tint mint"><b>Make your calls</b><span>Guess who gets banished and who gets murdered.</span></div>
        <div class="fact tint pink"><b>Fill the gap</b><span>${MAX_REPLACEMENTS} swaps a season, same tier.</span></div>
      </div>
      <section class="card stack" style="gap:18px;margin-top:8px">
        <h2>What pays</h2>
        <div class="pays">${[[POINTS.survive, 'Survive an episode'], [POINTS.shield, 'Win a shield'], [POINTS.recruited, 'Get recruited'], [POINTS.finale, 'Make the finale'], [POINTS.win, 'Win it all'], [POINTS.winTraitor, 'Win as a Traitor']]
          .map(([p, t]) => `<div><div class="num p">${plus(p)}</div><span>${t}</span></div>`).join('')}</div>
        <a class="btn link" href="#/rules">See how calls and captains score</a>
      </section>
      <footer class="home-footer">
        <div style="display:flex;gap:20px"><a href="#/rules">Full rules</a><a href="#/castle">The castle</a><a href="privacy.html">Privacy</a></div>
        <span>${DISCLAIMER} 18+.</span>
      </footer>`,
  });
}

function inviteView() {
  const name = joinName();
  return layout({
    title: `You're invited to ${name || 'a league'}`,
    sub: 'Pick five players from The Traitors Season 5, captain one each week, and see who in your group reads the room best. Free to play.',
    nav: false,
    body: `
      ${signInCard(DEMO ? 'Join (demo)' : 'Sign in with Google to join', `Signing in adds you to the league. Then you'll pick your five before ${esc(fmt(SEASON.lockAt))}.`)}
      <div class="sky" style="margin-top:12px;padding-top:20px">${castleArt(() => true)}</div>
      <a class="btn block" href="#/home">See how it works</a>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

// Google refuses sign-in inside the browsers built into Instagram, TikTok and similar apps.
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|Snapchat|LinkedInApp|Pinterest|Twitter/i;
const inAppBrowser = () => IN_APP.test(navigator.userAgent);
const isAndroid = () => /Android/i.test(navigator.userAgent);

function signInCard(label, note) {
  if (inAppBrowser()) {
    const page = location.host + location.pathname + location.search;
    return `<section class="card tint peach stack">
      <h2>Open this in your browser</h2>
      <p style="margin:0">Google doesn't allow sign-in inside this app. It takes two taps to fix:</p>
      ${isAndroid()
        ? `<a class="btn big block" href="intent://${esc(page)}#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(location.href.split('#')[0])};end">Open in my browser</a>
           <span>If that doesn't work, tap <b>⋮</b> at the top, then <b>Open in browser</b>.</span>`
        : `<span>1. Tap <b>•••</b> at the top or the share button.<br>2. Choose <b>Open in browser</b> or <b>Open in Safari</b>.</span>`}
      <button class="btn block" data-action="copy-page">Copy the link instead</button>
    </section>`;
  }
  return `<div class="card stack">
    <label class="check"><input type="checkbox" data-bind="ageChecked" ${S.ageChecked ? 'checked' : ''}>
      <span>I'm 18 or older and I've read the <a href="privacy.html">privacy policy</a>.</span></label>
    <button class="btn primary big block" data-action="signin" ${S.ageChecked ? '' : 'disabled'}>${label}</button>
    <span class="sub">${note}</span>
  </div>`;
}

function signInView() {
  return layout({
    title: 'Take your seat',
    sub: 'Sign in to pick your five. It\'s free.',
    nav: false,
    body: `
      ${signInCard(DEMO ? 'Try the demo' : 'Sign in with Google', `Teams lock when the season premieres, ${esc(fmt(SEASON.lockAt))}.`)}
      <a class="btn quiet block" href="#/home">Back to how it works</a>
      <p class="fine">${DISCLAIMER}</p>`,
  });
}

function ageView() {
  return layout({
    title: 'One quick check',
    sub: 'The game is for adults.',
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
    title: 'Five tiers, five picks',
    sub: `The ${PLAYERS.length} players are split into ${TIERS.length} tiers. You pick one from each, so nobody can load up on the biggest names.`,
    nav: false,
    body: `
      ${S.justJoined ? `<div class="card tint mint"><b>You've joined “${esc(S.justJoined)}”.</b> Now pick your five to start scoring.</div>` : ''}
      ${TIERS.map((t) => `<div class="card stack" style="gap:8px">
        <div class="row"><h2 style="font-size:24px">${esc(t.name)}</h2><span class="meta">${PLAYERS.filter((p) => p.tier === t.id).length} players</span></div>
        <span>${esc(t.blurb)}</span></div>`).join('')}
      <div class="banner">If one of yours is murdered or banished, you can swap in someone from the same tier, ${MAX_REPLACEMENTS} times a season.</div>
      <div class="dockbar"><button class="btn primary" data-action="intro-done">Start picking</button></div>`,
  });
}

// Drop any saved pick whose player has since moved to another tier.
const validPicks = (picks) => Object.fromEntries(Object.entries(picks || {}).filter(([tier, id]) => playerById[id]?.tier === Number(tier)));
const LAST_STEP = TIERS.length + 1;
const windowIcon = (lit, cur) => `<svg viewBox="0 0 30 44" aria-hidden="true"><path d="M2 42V16a13 13 0 0 1 26 0v26z" fill="${lit ? '#FFB08A' : '#1E2860'}" stroke="${cur ? '#FFFFFF' : lit ? '#FFB08A' : '#6776C8'}" stroke-width="${cur ? 3 : 2}"/></svg>`;
const playerRow = (p, attrs, on = false, note = p.knownFor) => `<button class="player" ${attrs} aria-pressed="${on}">${tile(p.id, 'lg')}
  <span class="who"><span class="name">${esc(p.name)}</span><span class="known">${esc(note)}</span></span><span class="dot"></span></button>`;

function pickView() {
  if (!S.draft) {
    const t = S.team;
    S.draft = {
      tier: 1,
      picks: validPicks(t?.picks),
      winnerPick: t?.winnerPick || '',
      traitorGuesses: [...(t?.traitorGuesses || [])],
      displayName: t?.displayName || (S.user.name || '').split(' ')[0] || '',
    };
  }
  const d = S.draft;
  const last = d.tier === LAST_STEP;
  const steps = `<div class="windows" role="group" aria-label="Your picks">${TIERS.map((t) =>
    `<button data-action="tier" data-tier="${t.id}" aria-label="${esc(t.name)}: ${d.picks[t.id] ? esc(nameOf(d.picks[t.id])) : 'not picked yet'}" ${t.id === d.tier ? 'aria-current="step"' : ''}>${windowIcon(!!d.picks[t.id], t.id === d.tier)}</button>`).join('')}
    <span class="meta">${last ? 'Last step' : `Pick ${d.tier} of ${TIERS.length}`}</span></div>`;
  const back = d.tier > 1 ? `<button class="btn" data-action="tier" data-tier="${d.tier - 1}">Back</button>` : S.team ? '<a class="btn" href="#/team" data-action="cancel-edit">Cancel</a>' : '';

  if (!last) {
    const tier = tierById[d.tier];
    const next = TIERS[d.tier]?.name;
    return layout({
      bare: true,
      nav: false,
      body: `${steps}
        <div><h1>${esc(tier.name)}</h1><p style="margin:0">${esc(tier.blurb)} Pick one.</p></div>
        <div class="stack" style="gap:10px">${PLAYERS.filter((p) => p.tier === d.tier).map((p) => playerRow(p, `data-action="pick" data-id="${p.id}"`, d.picks[d.tier] === p.id)).join('')}</div>
        ${S.team ? '' : '<button class="btn link" data-action="intro-again">How tiers work</button>'}
        <div class="dockbar">${back}<button class="btn primary" data-action="tier" data-tier="${d.tier + 1}" ${d.picks[d.tier] ? '' : 'disabled'}>${d.picks[d.tier] ? `Next: ${esc(next || 'final calls')}` : 'Pick one to go on'}</button></div>`,
    });
  }

  const byName = [...PLAYERS].sort((a, b) => a.name.localeCompare(b.name));
  return layout({
    bare: true,
    nav: false,
    body: `${steps}
      <div><h1>Final calls</h1><p style="margin:0">You can change everything here until ${esc(fmt(SEASON.lockAt))}.</p></div>
      <div class="card stack">
        <label class="field" for="winner">Who wins the season?
          <select id="winner" data-bind="winnerPick"><option value="">Choose any player</option>${byName.map((p) => `<option value="${p.id}" ${d.winnerPick === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <span class="sub">This breaks ties, so make it count.</span>
      </div>
      <div class="card stack">
        <label class="field" for="dname">Your name on leaderboards
          <input id="dname" type="text" maxlength="24" autocomplete="nickname" data-bind="displayName" value="${esc(d.displayName)}"></label>
        <span class="sub">Everyone can see this. A first name or nickname is plenty.</span>
      </div>
      <div class="card stack">
        <div class="row"><h2>Name the Traitors</h2><span class="meta">${d.traitorGuesses.length} of ${TRAITOR_GUESSES}</span></div>
        <span>Optional. You get +${POINTS.traitorGuess} for each one you name correctly, on your team or not.</span>
        <div class="chips">${byName.map((p) => `<button class="chip" data-action="traitor-guess" data-id="${p.id}" aria-pressed="${d.traitorGuesses.includes(p.id)}">${esc(p.name)}</button>`).join('')}</div>
      </div>
      <div class="dockbar">${back}<button class="btn primary" data-action="save-team">${S.team ? 'Save changes' : 'Save my team'}</button></div>`,
  });
}

// The recruited or original Traitors we know about so far.
const knownTraitor = (id) => allTraitors(S.results).has(id);

const lastShield = (id) => loggedEpisodes(S.results).filter((n) => (S.results.episodes[n].shields || []).includes(id)).at(-1) || null;
const playerFlags = (id) => {
  const ep = lastShield(id);
  return (knownTraitor(id) ? '<span class="pill traitor">Traitor</span> ' : '') + (ep ? `<span class="pill shield">Shield, episode ${ep}</span>` : '');
};
const statusPill = (id, outEp, how) => (outEp != null ? `<span class="pill out">${OUT_WORD[how] || 'Out'}, episode ${outEp}</span>` : '<span class="pill">In the castle</span>') + ' ' + playerFlags(id);

// One cast member in a list, linking to their page.
function castRow(p, pts, outEp, how, note = '') {
  const own = S.board.ownership && !note ? `Picked by ${ownPct(p.id)}%` : '';
  const line = note || (outEp != null ? `${OUT_WORD[how] || 'Out'} in episode ${outEp}` : knownTraitor(p.id) ? 'Traitor' : lastShield(p.id) ? `Shield in episode ${lastShield(p.id)}` : own || p.knownFor);
  return `<a class="rank ${outEp != null ? 'gone' : ''}" style="padding:10px 18px 10px 10px" href="#/cast/${p.id}">${tile(p.id, outEp != null ? 'out' : '')}<span class="who"><b>${esc(p.name)}</b><small>${esc(line)}</small></span>${pts == null ? '' : `<span class="total">${pts}</span>`}</a>`;
}
const lits = (n) => (n == null ? '' : `<br><span class="lits" role="img" aria-label="${n} of 5 still in">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`);

function playerView(uid) {
  const snap = S.friends[uid];
  if (snap === undefined) {
    S.friends[uid] = 'loading';
    S.store.getPublicTeam(uid)
      .then((x) => { S.friends[uid] = x; render(); })
      .catch((e) => { console.error(e); S.friends[uid] = null; render(); });
  }
  const back = `<a class="btn link" href="#/${S.boardFrom}">Back to ${S.boardFrom === 'everyone' ? 'everyone' : 'my leagues'}</a>`;
  if (snap === undefined || snap === 'loading') return layout({ title: 'Loading…', body: back });
  if (!snap) {
    return layout({ title: 'Not revealed yet', body: `<div class="card">Everyone's picks are revealed after teams lock at the premiere, once the first results are in.</div>${back}` });
  }
  const lastEp = loggedEpisodes(S.results).at(-1);
  const wk = lastEp ? weekOfEpisode(lastEp) : null;
  const open = openWeek(now());
  const cap = wk ? snap.captains?.[wk] : null;
  const traitors = S.results.traitors || [];
  const b = snap.bonus || {};
  return layout({
    title: snap.name,
    sub: [snap.rank ? `${ordinal(snap.rank)} overall` : '', snap.week ? `+${snap.week} last week` : ''].filter(Boolean).join(', '),
    body: `
      <div class="stats card"><div class="stat"><b>${snap.total}</b>points</div><div class="stat"><b>${snap.alive ?? 0}</b>still in</div><div class="stat"><b>${MAX_REPLACEMENTS - (snap.replacementsUsed || 0)}</b>swaps left</div></div>
      ${(snap.five || []).sort((a, b) => a.tier - b.tier).map((p) => castRow(playerById[p.id], p.pts, p.outEp, p.how, cap === p.id ? `Captain in week ${wk}` : p.replaced ? `Swapped in for episode ${p.replaced.from}` : '')).join('')}
      <div class="card stack"><h2>Their calls</h2>
        ${snap.traitorGuesses?.length ? `<div class="breakdown"><span>Traitors named: ${snap.traitorGuesses.map((id) => esc(nameOf(id)) + (traitors.includes(id) ? ' ✓' : ' ✗')).join(', ')}</span><b>${b.traitorPoints || 0}</b></div>` : ''}
        <div class="breakdown"><span>Banishments called: ${b.banishHits ?? 0}</span><b>${b.banishPoints || 0}</b></div>
        <div class="breakdown"><span>Murders called: ${b.murderHits ?? 0}</span><b>${b.murderPoints || 0}</b></div>
      </div>
      ${open ? `<div class="banner">Their picks for ${epLabel(open)} stay secret until ${esc(fmt(open.airAt))}.</div>` : ''}
      ${back}`,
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
  }).join('') + `<span class="sub">${total.toLocaleString()} vote${total === 1 ? '' : 's'}</span>`;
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
      <h2>${esc(poll.text)}</h2><span class="sub">Poll of the week. Closes ${esc(fmt(poll.closesAt))}.</span>
      ${voted ? pollBars(poll, data, null)
        : S.user ? `<div class="row" style="gap:8px"><select id="poll-pick" aria-label="Your answer" style="flex:1;min-width:0"><option value="">Pick someone</option>${opts.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
            <button class="btn primary" style="flex:none" data-action="poll-vote" data-id="${cur}">Vote</button></div>
            <span class="sub">Just for fun, no points. See what everyone said once you vote.</span>`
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
      <h2>${esc(poll.text)}</h2><span class="sub">Last week's poll</span>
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
  const hasOwn = !!S.board.ownership;
  const capWeek = S.board.week;
  const capCount = S.board.captained?.[id] || 0;
  const onMine = S.team && Object.values(rosterAt(S.team, nextEpisode(now()) ?? FINALE_EPISODE)).includes(id);
  const eps = loggedEpisodes(S.results).filter((n) => !isOutBefore(status, id, n));
  const what = (n) => {
    const r = S.results.episodes[n];
    const bits = [status[id].outEp === n ? OUT_WORD[status[id].how] || 'Out' : 'Survived'];
    if ((r.shields || []).includes(id)) bits.push('won a shield');
    if ((r.recruited || []).includes(id)) bits.push('recruited as a Traitor');
    if (n === FINALE_EPISODE && (S.results.season?.finalists || []).includes(id)) bits.push('made the finale');
    if (n === FINALE_EPISODE && winnersOf(S.results.season).includes(id)) bits.push('won the season');
    return bits.join(', ');
  };
  return layout({
    title: p.name,
    sub: `${esc(p.knownFor)}. ${esc(tierById[p.tier].name)}${onMine ? ', on your team' : ''}.`,
    body: `
      ${tile(id, 'xl' + (me.outEp !== null ? ' out' : ''))}
      <div class="row" style="justify-content:flex-start;flex-wrap:wrap;gap:8px">${statusPill(id, me.outEp, me.how)}</div>
      <div class="stats card">
        <div class="stat"><b>${me.pts}</b>points</div>
        <div class="stat"><b>${hasOwn ? ownPct(id) + '%' : '?'}</b>${hasOwn ? 'picked them' : 'picks are secret'}</div>
        <div class="stat"><b>${hasOwn && capWeek ? Math.round((capCount / (S.board.teamCount || 1)) * 100) + '%' : '?'}</b>${hasOwn && capWeek ? `captain, week ${capWeek}` : 'captains are secret'}</div>
      </div>
      <h2>Episode by episode</h2>
      ${eps.length ? `<div class="card stack">${eps.map((n) => `<div class="breakdown"><span><b>Episode ${n}</b><br><span class="sub">${esc(what(n))}</span></span><b class="num" style="font-size:24px">${plus(byEp[n][id])}</b></div>`).join('')}</div>`
        : `<div class="card">Their record starts after the premiere, ${esc(fmt(SEASON.lockAt))}.</div>`}
      <h2>${esc(tierById[p.tier].name)}</h2>
      <div class="stack" style="gap:8px">${tierMates.map((x) => castRow(x, x.pts, x.outEp, x.how)).join('')}</div>
      <a class="btn link" href="#/castle">Back to the castle</a>`,
  });
}

function castleView() {
  const cast = castScores(S.results);
  const status = castStatus(S.results);
  const inCount = cast.filter((p) => p.outEp === null).length;
  const eps = loggedEpisodes(S.results).slice().reverse();
  const started = eps.length > 0;
  const open = openWeek(now());
  const f = S.castFilter;
  const sorted = started ? [...cast].sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name)) : PLAYERS.map((p) => ({ ...p, pts: 0, outEp: null }));
  const list = S.castAll || !started ? sorted.filter((p) => f === 'all' || (f === 'in' ? p.outEp === null : p.outEp !== null)) : sorted.slice(0, 5);
  const names = (ids) => ids.map((id) => esc(nameOf(id))).join(', ');
  const fact = (k, ids) => (ids?.length ? `<dt>${k}</dt><dd>${names(ids)}</dd>` : '');
  const upcoming = WEEKS.filter((w) => new Date(w.airAt) > now());
  return layout({
    title: started ? `${inCount} left in the castle` : `${PLAYERS.length} players, one castle`,
    sub: 'Every lit window is a player who\'s still in.',
    sky: true,
    body: `
      <div class="sky">${castleArt((id) => status[id].outEp === null)}</div>
      ${open ? `<div class="banner">${started ? 'Next episode:' : 'It starts'} ${esc(fmt(open.airAt))}. <a href="https://www.peacocktv.com/" target="_blank" rel="noopener">Watch on Peacock</a></div>` : ''}
      <h2>${started ? (S.castAll ? 'Every player' : 'Top scorers') : 'Meet the players'}</h2>
      ${S.castAll && started ? `<div class="chips">${[['all', `All ${cast.length}`], ['in', 'Still in'], ['out', 'Out']].map(([k, l]) => `<button class="chip" data-action="cast-filter" data-id="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>` : ''}
      <div class="stack" style="gap:8px">${list.map((p) => castRow(p, started ? p.pts : null, p.outEp, p.how)).join('') || '<div class="card">No one here yet.</div>'}</div>
      ${started ? `<button class="btn block" data-action="cast-all">${S.castAll ? 'Show top scorers only' : `See all ${cast.length} players`}</button>
        <p class="sub">Points before any captain bonus. Tap a player for their record.</p>` : ''}
      ${pollCard()}
      ${started ? `<h2>What happened</h2>
        ${eps.map((e) => { const r = S.results.episodes[e]; const any = ['murdered', 'banished', 'left', 'shields', 'recruited'].some((k) => r[k]?.length); return `<div class="card stack"><h2 style="font-size:22px">Episode ${e}</h2>
          ${any ? `<dl class="facts">${fact('Banished', r.banished)}${fact('Murdered', r.murdered)}${fact('Left', r.left)}${fact('Shield', r.shields)}${fact('Recruited', r.recruited)}</dl>` : '<span>A quiet night. No one left.</span>'}</div>`; }).join('')}
        ${(S.results.traitors || []).length ? `<div class="card tint pink stack" style="gap:6px"><h2 style="font-size:22px">The original Traitors</h2><b>${names(S.results.traitors)}</b></div>` : ''}` : ''}
      ${upcoming.length ? `<h2>Coming up</h2><div class="card stack">
        ${[...upcoming.slice(0, 3), ...(upcoming.length > 3 ? [upcoming.at(-1)] : [])].map((w) => `<div class="breakdown"><b>${w.finale ? 'Finale and reunion' : cap1(epLabel(w))}</b><span>${esc(fmtDay(w.airAt))}</span></div>`).join('')}</div>` : ''}
      <p class="fine">${DISCLAIMER}</p>`,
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
      `DESCRIPTION:Episode ${eps} airs at 9 p.m. ET. Set your captain and make your calls before then: ${url}`,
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
  return `<div data-deadline="${iso}"><div style="font-weight:600">${label}</div>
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
  const short = ['Headliner', 'Big name', 'Reality', 'Veteran', 'Wildcard'];
  return `<h2>${label}</h2>
    <div class="dgrid" style="grid-template-columns:58px repeat(${TIERS.length}, minmax(0, 1fr))">
      <span></span>${TIERS.map((t, i) => `<span class="dh">${short[i]}</span>`).join('')}
      ${order.map((uid) => {
        const roster = l.draft.status === 'done' ? draftRosterAt(l, uid, ep) : (l.draft.teams?.[uid] || {});
        return `<span class="dname ${uid === S.user.uid ? 'me' : ''}">${esc(leagueName(l, uid))}</span>` + TIERS.map((t) => {
          const id = roster[t.id];
          const out = id && isOutBefore(status, id, ep);
          return `<span class="dcell ${id ? '' : 'empty'} ${out ? 'out' : ''}" ${id ? `style="background:${colorOf(id)}" title="${esc(nameOf(id))}"` : ''}>${id ? esc(nameOf(id).split(' ')[0]) : ''}</span>`;
        }).join('');
      }).join('')}
    </div>`;
}

function draftLeagueBody(l) {
  const d = l.draft || {};
  const owner = l.ownerUid === S.user.uid;
  const n = l.members.length;
  const hours = d.pickHours || DEFAULT_PICK_HOURS;

  if (d.status === 'waiting') {
    const locked = isLocked(now());
    return `
      <section class="card stack">
        <div class="row"><h2>Who's drafting</h2><span class="meta">${n} of ${DRAFT_MAX}</span></div>
        ${l.members.map((uid) => `<div class="breakdown"><b>${esc(leagueName(l, uid))}</b>${uid === l.ownerUid ? '<span class="sub">started the league</span>' : ''}</div>`).join('')}
        ${n < DRAFT_MAX ? inviteButtons(l) : ''}
      </section>
      ${owner ? `<section class="card stack">
        <label class="field" for="dh">Time per pick
          <select id="dh" data-action="draft-hours">${PICK_HOURS.map((h) => `<option value="${h}" ${h === hours ? 'selected' : ''}>${plural(h, 'hour')}</option>`).join('')}</select></label>
        <button class="btn primary big block" data-action="draft-start" data-id="${esc(l.id)}" ${n < DRAFT_MIN || locked ? 'disabled' : ''}>Start the draft</button>
        <span class="sub">${locked ? 'The premiere has started, so this league can no longer draft.' : n < DRAFT_MIN ? `You need at least ${DRAFT_MIN} players. Invite a friend.` : 'Once it starts, nobody new can join.'}</span>
        ${DEMO && n < DRAFT_MAX ? '<button class="btn link" data-action="draft-demo-friends">Demo: add two pretend friends</button>' : ''}
      </section>` : `<div class="card">Waiting for <b>${esc(leagueName(l, l.ownerUid))}</b> to start the draft.</div>`}
      <section class="card stack"><h2>How the draft works</h2>
        <span>The order is random, then it snakes: 1-2-3-4, then 4-3-2-1. Each pick is one player from a tier you still need, and nobody in the league can share a player.</span>
        <span>You get ${plural(hours, 'hour')} per pick. After that, someone is picked for you. It all has to finish before ${esc(fmt(SEASON.lockAt))}.</span></section>`;
  }

  if (d.status === 'drafting') {
    if (now().getTime() > d.turnEndsAt || isLocked(now())) setTimeout(() => catchUpDraft(l), 0);
    else if (DEMO && ['demo-maya', 'demo-dev'].includes(d.turnUid)) setTimeout(() => catchUpDraft(l, true), 1200);
    const mine = d.turnUid === S.user.uid;
    const need = neededTiers(d, S.user.uid);
    if (!need.includes(S.draftTier)) S.draftTier = need[0] ?? null;
    let picker = '';
    if (mine && S.draftTier) {
      picker = `<div class="tiers" style="grid-template-columns:repeat(${need.length}, minmax(0, 1fr))">${need.map((t) => `<button class="tier ${t === S.draftTier ? 'active' : ''}" data-action="draft-tier" data-id="${t}" aria-pressed="${t === S.draftTier}"><span>${esc(tierById[t].name)}</span></button>`).join('')}</div>
        <div class="stack" style="gap:10px">${available(d, S.draftTier).map((p) => playerRow(p, `data-action="draft-choose" data-id="${p.id}"`, S.draftConfirm === p.id)
          + (S.draftConfirm === p.id ? `<div class="two"><button class="btn primary" data-action="draft-pick" data-id="${esc(p.id)}">Draft ${esc(p.name.split(' ')[0])}</button><button class="btn" data-action="draft-cancel">Not yet</button></div><span class="sub">Picks are final.</span>` : '')).join('')}</div>`;
    }
    return `
      <section class="card ${mine ? 'tint peach' : ''}">
        <h2>${mine ? 'Your pick' : `Waiting on ${esc(leagueName(l, d.turnUid))}`}</h2>
        ${countdownBox(deadlineIso(d.turnEndsAt), mine ? 'Someone is picked for you in' : 'Someone is picked for them in')}
        <span>Pick ${d.pickNo + 1} of ${totalPicks(d)}. Order: ${d.order.map((uid) => esc(leagueName(l, uid))).join(', ')}.</span>
      </section>
      ${picker}
      ${draftBoardGrid(l)}
      ${d.log?.length ? `<section class="card stack"><h2>Latest picks</h2>${d.log.slice(-6).reverse().map((x) => `<span><b>${esc(leagueName(l, x.uid))}</b> drafted ${esc(nameOf(x.id))}${x.auto ? ' <span class="sub">(auto-pick)</span>' : ''}</span>`).join('')}</section>` : ''}`;
  }

  // Draft finished: standings and the board.
  const { rows, started } = leagueRows(l);
  return `
    ${standings(rows, started, false)}
    <button class="btn primary block" data-action="team-ctx" data-id="${esc(l.id)}">Go to my draft team</button>
    ${started ? lastWeek(rows) : ''}
    ${draftBoardGrid(l, 'Who has who')}`;
}

function draftTeamView(l) {
  const uid = S.user.uid;
  const team = draftTeamFor(l, uid, { captains: S.draftCaps[l.id] || {}, classic: S.team });
  const n = now();
  const row = (S.leagueBoards[l.id]?.rows || []).find((r) => r.uid === uid);
  return teamScreen({
    team, league: l,
    roster: draftRosterAt(l, uid, nextEpisode(n) ?? FINALE_EPISODE),
    rankText: row?.rank && S.leagueBoards[l.id]?.afterEpisode ? `${ordinal(row.rank)} in ${esc(l.name)}` : `Your draft team in ${esc(l.name)}`,
    left: swapsLeft(l, uid),
    options: (tier) => draftSwapOptions(l, uid, tier, S.results, n),
    acts: { captain: 'draft-captain', replace: 'draft-replace' },
    noOne: "No one is left in this tier who isn't already on a team.",
    footer: `<span class="sub">Your calls, Traitor guesses and winner pick come from your main team and count in every league.</span>
      <a class="btn block" href="#/leagues" data-action="tab-league" data-id="${esc(l.id)}">See ${esc(l.name)} standings</a>`,
  });
}

// One screen for both your main team and a draft team.
function teamScreen({ team, league, roster, rankText, left, options, acts, noOne, footer = '', top = '', bottom = '' }) {
  const score = scoreTeam(team, S.results);
  const n = now();
  const status = castStatus(S.results);
  const ep = nextEpisode(n) ?? FINALE_EPISODE;
  const week = openWeek(n);
  const started = loggedEpisodes(S.results).length > 0;
  const captain = week ? captainFor(team, week.week, S.results, status) : null;
  const carried = !!captain && captainCarried(team, week.week);
  const isOut = (id) => isOutBefore(status, id, ep) || (status[id]?.outEp !== null && !week);
  const standing = Object.values(roster).filter((id) => id && !isOut(id)).length;
  const words = ['No one left', 'One still', 'Two still', 'Three still', 'Four still', 'All five'];
  const title = !started ? 'Your five<br>are in' : standing ? `${words[standing]}<br>standing` : 'No one left<br>standing';

  const order = [...TIERS].sort((a, b) => Number(roster[b.id] === captain) - Number(roster[a.id] === captain));
  const cards = order.map((tier) => {
    const id = roster[tier.id];
    const pts = plural(score.byPlayer[id] || 0, 'point');
    if (isOut(id)) {
      const st = status[id];
      const head = `<div><h2>${esc(nameOf(id))}</h2><div style="margin-top:6px">${OUT_WORD[st.how] || 'Out'} in episode ${st.outEp} with ${pts}</div></div>`;
      if (!week) return `<article class="pcard gone">${head}</article>`;
      if (left === 0) return `<article class="pcard gone">${head}<span class="sub">No swaps left, so this seat stays empty.</span></article>`;
      if (S.replacingTier === tier.id) {
        return `<article class="pcard gone wide">${head}<b>Swap in from ${esc(tier.name.toLowerCase())}</b>
          <div class="stack" style="gap:8px">${options(tier.id).map((p) => playerRow(p, `style="background:var(--night)" data-action="${acts.replace}" data-tier="${tier.id}" data-id="${p.id}"`)).join('') || `<span>${noOne}</span>`}</div>
          <button class="btn block" data-action="replace-cancel">Cancel</button></article>`;
      }
      return `<article class="pcard gone">${head}<button class="btn primary small" data-action="replace-open" data-tier="${tier.id}">Swap (${left} left)</button></article>`;
    }
    const flags = playerFlags(id);
    if (id === captain) {
      return `<article class="pcard cap tint peach">${portrait(id)}<div><b>Captain, scores double</b><h2 style="margin:2px 0 6px">${esc(nameOf(id))}</h2><div class="ppts">${pts} ${flags}</div>${carried ? '<div style="margin-top:4px">Kept from last week</div>' : ''}</div></article>`;
    }
    return `<article class="pcard tint" style="background:${colorOf(id)}">${portrait(id)}<div><h2>${esc(nameOf(id))}</h2><div class="ppts" style="margin-top:4px">${pts}</div>${flags ? `<div style="margin-top:6px">${flags}</div>` : ''}</div>
      ${week ? `<button class="btn small" data-action="${acts.captain}" data-id="${id}" aria-label="Make ${esc(nameOf(id))} captain">Make captain</button>` : ''}</article>`;
  }).join('');

  const current = new Set(Object.values(roster));
  const former = Object.entries(score.byPlayer).filter(([id]) => !current.has(id)).reduce((a, [, v]) => a + v, 0);
  const b = score.bonus;
  const guesses = team.traitorGuesses || [];
  const revealed = (S.results.traitors || []).length > 0;
  return layout({
    bare: true,
    meta: S.team?.displayName || SEASON.label,
    sky: true,
    body: `
      <section class="sky teamhero"><div class="row">
        <div><h1>${title}</h1><p style="margin:8px 0 0">${rankText}</p></div>
        <div class="orb"><b class="${score.total > 99 ? 'long' : ''}">${score.total}</b><span>point${score.total === 1 ? '' : 's'}</span></div></div>${ridgeArt}</section>
      ${teamSwitcher()}
      ${top}
      ${week && !captain ? '<div class="banner"><b>You need a captain this week.</b> Pick one below and they\'ll score double.</div>' : ''}
      <div class="two five">${cards}</div>
      ${former ? `<p class="sub">Plus ${plural(former, 'point')} from players you've swapped out.</p>` : ''}
      ${week ? callCards(week, status) : '<div class="banner">The season is over. Thanks for playing!</div>'}
      ${recapCard(team)}
      ${started ? `<section class="card stack"><h2>Where your ${score.total} came from</h2>
        <div class="breakdown"><span>Your players</span><b>${score.playerPoints}</b></div>
        <div class="breakdown"><span>${revealed ? `Traitors named: ${b.traitorHits}` : 'Traitors named'}</span><b>${b.traitorPoints}</b></div>
        <div class="breakdown"><span>Banishments called: ${b.banishHits}</span><b>${b.banishPoints}</b></div>
        <div class="breakdown"><span>Murders called: ${b.murderHits}</span><b>${b.murderPoints}</b></div>
      </section>` : ''}
      ${stackCard(team)}
      <section class="card stack"><h2>Before the premiere, you said</h2>
        <div class="breakdown"><span>Winner</span><b>${esc(nameOf(team.winnerPick))}</b></div>
        <div class="breakdown"><span>Traitors</span><b style="text-align:right">${guesses.length ? guesses.map((id) => esc(nameOf(id)) + (revealed ? (S.results.traitors.includes(id) ? ' ✓' : ' ✗') : '')).join(', ') : 'No guesses'}</b></div>
      </section>
      ${bottom}${footer}`,
  });
}

// The weekly banishment call. There's one call per week, shared by your main team and every
// draft league, so the same dropdown appears on each team tab.
// The two weekly calls. They're shared by your main team and every draft league.
const CALLS = {
  banish: { field: 'banishCalls', q: 'Who gets banished?', points: POINTS.banishCall, tint: 'mint' },
  murder: { field: 'murderCalls', q: 'Who gets murdered?', points: POINTS.murderCall, tint: 'pink' },
};
function callCards(week, status) {
  if (!S.team) return '';
  const stillIn = PLAYERS.filter((p) => !isOutBefore(status, p.id, week.episodes[0])).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="sectionhead"><h2 style="font-size:28px">This Thursday's calls</h2>
      <p style="margin:6px 0 0">Your captain and both calls lock ${esc(fmt(week.airAt))}.</p></div>
    ${Object.entries(CALLS).map(([k, c]) => `<div class="card tint ${c.tint} call"><label for="call-${k}">${c.q}</label>
      <select id="call-${k}" data-action="weekly-call" data-id="${k}"><option value="">No call yet</option>
      ${stillIn.map((p) => `<option value="${p.id}" ${S.team[c.field]?.[week.week] === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <span>+${c.points} if you're right</span></div>`).join('')}`.replace("This Thursday's calls", new Date(week.airAt) - now() < 7 * 86400000 ? "This Thursday's calls" : `Calls for ${epLabel(week)}`);
}


// ---- How your team did: the latest week, and against every possible team ----
const EVENT = { survived: 'survived', shield: 'won a shield', recruited: 'recruited as a Traitor', murdered: 'murdered', banished: 'banished', left: 'left the game', finalist: 'made the finale', winner: 'won the season' };
const pctLine = (b) => (b.matchedBest ? 'You matched the best possible five' : `Better than ${b.pct}% of all possible teams`);
const bestFive = (ids) => `<div class="chips">${ids.map((id) => `<span class="chip mini">${esc(nameOf(id))}</span>`).join('')}</div>`;

function recapCard(team) {
  const r = weekRecap(team, S.results);
  if (!r) return '';
  const callRow = (label, c) => (c.id ? `<div class="breakdown"><span>${label}: ${esc(nameOf(c.id))} ${c.hit ? '✓' : '✗'}</span><b>${c.hit ? '+' + c.points : '0'}</b></div>` : '');
  return `<section class="card stack">
    <div class="row"><h2>${cap1(epLabel(r))}</h2><b class="num" style="font-size:30px;color:#FFB08A">${plus(r.total)}</b></div>
    ${r.players.sort((a, b) => b.pts - a.pts).map((p) => `<div class="breakdown"><span><b>${esc(nameOf(p.id))}</b><br><span class="sub">${esc(cap1([...new Set(p.events)].map((e) => EVENT[e] || e).join(', ')))}${p.captain ? '. Captain, doubled' : ''}</span></span><b>${p.pts ? '+' + p.pts : '0'}</b></div>`).join('') || '<span>None of your players were in the game.</span>'}
    ${callRow('Banishment call', r.banish)}${callRow('Murder call', r.murder)}
    ${r.traitorPoints ? `<div class="breakdown"><span>Traitors you named</span><b>+${r.traitorPoints}</b></div>` : ''}
    <div class="gloss"><b>${pctLine(r.bench)} this week.</b>
      <div class="sub">${r.bench.matchedBest ? 'Nobody could have done better with any five players.' : `Your players scored ${r.players.reduce((a, p) => a + p.base, 0)}. The best possible five scored ${r.bench.bestPts}, before captains and calls:`}</div></div>
    ${r.bench.matchedBest ? '' : bestFive(r.bench.best)}
  </section>`;
}

function stackCard(team) {
  const b = seasonBench(team, S.results);
  if (!b) return '';
  return `<section class="card stack">
    <h2>How you stack up</h2>
    <span>${b.matchedBest ? `Your five is tied for the best of all ${b.total.toLocaleString()} teams anyone could have picked.` : `Your five has beaten ${b.pct}% of the ${b.total.toLocaleString()} teams anyone could have picked.`}</span>
    <div class="bar"><i style="width:${b.matchedBest ? 100 : Math.max(4, Math.min(100, b.pct))}%"></i></div>
    ${b.picks.map((p) => `<div class="breakdown"><span>${esc(nameOf(p.id))}</span><span>${ordinal(p.rank)} of ${p.of} in their tier</span></div>`).join('')}
    <span class="sub">The best five in hindsight:</span>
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
  const locked = isLocked(n);
  // Where you stand in your first classic league, or overall.
  let rankText = locked ? 'Points land the morning after each episode' : `Teams lock ${esc(fmt(SEASON.lockAt))}`;
  if (S.board.afterEpisode) {
    const lg = S.leagues.find((l) => !isDraft(l) && l.members.length > 1);
    const rows = lg ? leagueRows(lg).rows : (S.board.rows || []);
    const mine = rows.find((r) => r.uid === S.user.uid);
    if (mine) rankText = `${ordinal(mine.rank)} ${lg ? `in ${esc(lg.name)}` : 'overall'}`;
  }
  return teamScreen({
    team: t,
    roster: rosterAt(t, nextEpisode(n) ?? FINALE_EPISODE),
    rankText,
    left: replacementsLeft(t),
    options: (tier) => eligibleReplacements(t, tier, S.results, n),
    acts: { captain: 'captain', replace: 'replace' },
    noOne: 'No one is left in this tier.',
    top: `${S.joinLeague ? joinCard() : ''}${!locked && Object.keys(validPicks(t.picks)).length < TIERS.length ? '<div class="card tint pink stack"><h2>One of your picks changed tiers</h2><span>Tap below to choose someone new before the premiere.</span></div>' : ''}${locked ? '' : '<a href="#/pick" class="btn block">Change my picks</a>'}`,
    bottom: `${openWeek(n) ? `<section class="card stack"><h2>Never miss a captain</h2><span>Add a Thursday 7 p.m. ET reminder to your calendar, every week until the finale.</span>
        <button class="btn block" data-action="calendar">Add reminders to my calendar</button><span class="sub">This downloads a calendar file. We don't send notifications.</span></section>` : ''}
      ${!isStandalone() && !a2hsDismissed() ? `<section class="card stack"><h2>Put it on your home screen</h2>
        <span>On iPhone, tap Share, then Add to Home Screen. On Android, open the ⋮ menu, then Add to Home screen.</span>
        <button class="btn block" data-action="a2hs-ok">Got it</button></section>` : ''}`,
  });
}

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th');
const moveTag = (r) => {
  const d = r.prevRank == null || r.rank == null ? 0 : r.prevRank - r.rank;
  return d ? `<span class="mv" aria-label="${d > 0 ? 'up' : 'down'} ${Math.abs(d)}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : '';
};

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

// Rows for one league: saved leaderboard rows re-ranked, or members at zero before the premiere.
function leagueRows(l) {
  const blank = (uid) => ({ uid, name: l.names?.[uid] || 'Player', total: 0, week: 0, correctWinner: false, captain: null, alive: null, prevRank: null });
  if (isDraft(l)) {
    const lb = S.leagueBoards[l.id];
    return lb?.afterEpisode ? { rows: lb.rows, started: true } : { rows: rerank((l.draft.order || l.members).map(blank)), started: false };
  }
  const byUid = Object.fromEntries((S.board.rows || []).map((r) => [r.uid, r]));
  return { rows: rerank(l.members.map((uid) => byUid[uid] || blank(uid))), started: !!S.board.afterEpisode };
}

const TOWER_MAX = 190;
function towers(rows) {
  let top = rows.slice(0, 5);
  const mine = rows.find((r) => r.uid === S.user.uid);
  if (mine && !top.includes(mine)) top = [...top.slice(0, 4), mine];
  const most = Math.max(1, ...top.map((r) => r.total));
  const label = (r) => (r.uid === S.user.uid ? 'You' : r.name);
  return {
    sky: `<div class="towers">${top.map((r) => `<div><b>${r.total}</b>${towerArt(Math.max(12, Math.round((r.total / most) * TOWER_MAX)), r.alive ?? 0, r.uid === S.user.uid)}</div>`).join('')}</div>`,
    names: `<div class="townames">${top.map((r) => `<span>${esc(label(r))}</span>`).join('')}</div>`,
  };
}

function standings(rows, started, linked = true, limit = 50) {
  if (!rows.length) return '<div class="card">No teams yet.</div>';
  const meIdx = rows.findIndex((r) => r.uid === S.user.uid);
  let shown = rows.slice(0, limit);
  if (meIdx >= limit) shown = [...shown, rows[meIdx]];
  const canOpen = linked && isLocked(now());
  const t = started ? towers(rows) : null;
  return `${t ? `<div class="sky">${t.sky}</div>${t.names}` : ''}
    <div class="stack" style="gap:8px">${shown.map((r) => {
      const me = r.uid === S.user.uid;
      const from = r.calls != null ? `${r.total - r.calls} from players, ${r.calls} from calls` : r.week ? `+${r.week} last week` : '';
      const inner = `${started ? `<span class="n">${r.rank ?? ''}</span>` : ''}<span class="who"><b>${esc(me ? 'You' : r.name)} ${started ? moveTag(r) : ''}</b>${started ? `<small>${from}</small>` : ''}</span>
        ${started ? `<span style="text-align:right"><span class="total">${r.total}</span>${lits(r.alive)}</span>` : ''}`;
      return canOpen ? `<a class="rank ${me ? 'me' : ''}" href="#/player/${encodeURIComponent(r.uid)}">${inner}</a>` : `<div class="rank ${me ? 'me' : ''}">${inner}</div>`;
    }).join('')}</div>
    ${!linked ? '' : canOpen ? `<p class="sub">${started ? 'Lit windows are players still in the castle. ' : ''}Tap anyone to see their five.</p>` : '<p class="sub">Picks are revealed when teams lock at the premiere.</p>'}`;
}


function lastWeek(rows) {
  if (!rows.length) return '';
  const nm = (r) => (r.uid === S.user.uid ? 'You' : r.name);
  const list = (l) => esc(l.slice(0, 3).map(nm).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : ''));
  const best = Math.max(...rows.map((r) => r.week || 0));
  const banish = rows.filter((r) => r.called), murder = rows.filter((r) => r.calledMurder);
  const line = (l, t, p) => (l.length ? `<div class="breakdown"><span>${list(l)} ${t}</span><b style="color:#FFB08A">+${p}</b></div>` : '');
  return `<section class="card stack"><h2>Last Thursday</h2>
    ${line(rows.filter((r) => (r.week || 0) === best), 'scored the most', best)}
    ${line(murder, 'called the murder', POINTS.murderCall)}
    ${line(banish, 'called the banishment', POINTS.banishCall)}
    ${!murder.length && !banish.length ? '<span>Nobody called the banishment or the murder.</span>' : ''}</section>`;
}

const inviteButtons = (l) => `<div class="two"><button class="btn primary" data-action="share" data-id="${esc(l.id)}">Text an invite</button><button class="btn" data-action="copy-invite" data-id="${esc(l.id)}">Copy link</button></div>`;

function joinCard() {
  const l = S.joinLeague;
  if (l.members?.includes(S.user.uid)) return '';
  return `<div class="card tint mint stack"><h2>You're invited to ${esc(l.name)}</h2>
    <span>${plural(l.members?.length || 0, 'player')} so far. Your one team counts in every league you join.</span>
    <button class="btn block" data-action="join" data-id="${esc(l.id)}">Join league</button></div>`;
}

function welcomeView() {
  const t = S.team;
  return layout({
    title: "You're in",
    sub: `Your team is saved. You can change it until ${esc(fmt(SEASON.lockAt))}.`,
    body: `
      <div class="stack" style="gap:8px">${TIERS.map((tier) => castRow(playerById[t.picks[tier.id]], null, null, null, tier.name)).join('')}</div>
      ${S.joinLeague ? joinCard() : ''}
      <section class="card stack"><h2>Bring your group chat</h2>
        <span>Start a league and text everyone the link. Your one team counts in every league you join.</span>
        <button class="btn primary block" data-action="start-league">Start a league</button></section>
      <a class="btn block" href="#/team">Go to my team</a>`,
  });
}

const boardTabs = (on) => `<div class="tabs"><a href="#/leagues" ${on === 'leagues' ? 'aria-current="true"' : ''}>My leagues</a><a href="#/everyone" ${on === 'everyone' ? 'aria-current="true"' : ''}>Everyone</a></div>`;

function everyoneView() {
  // Teams the admin has hidden stay in their own leagues but not on the public board.
  const all = S.board.rows || [];
  const rows = all.some((r) => r.hidden) ? rerank(all.filter((r) => !r.hidden)) : all;
  const started = !!S.board.afterEpisode;
  return layout({
    title: 'Everyone',
    sub: started ? `${plural(rows.length, 'team')} after episode ${S.board.afterEpisode}.` : 'Every team in the game, on one leaderboard.',
    sky: true,
    body: `<div class="sky" style="padding-bottom:${started ? 0 : 18}px">${boardTabs('everyone')}</div>
      ${started ? `<div style="margin-top:-13px" class="stack">${standings(rows, true)}</div>${lastWeek(rows)}`
        : `<div class="card stack" style="margin-top:8px"><h2>Nothing to rank yet</h2><span>The first points land the morning after the premiere, ${esc(fmt(SEASON.lockAt))}.</span></div>`}`,
  });
}

function leaguesView() {
  if (S.joinLeague?.members?.includes(S.user.uid) && !S.tabChosen) S.tab = S.joinLeague.id;
  const tabs = S.leagues;
  if (!tabs.some((x) => x.id === S.tab)) S.tab = tabs[0]?.id ?? null;
  const league = S.leagues.find((l) => l.id === S.tab);
  const picker = tabs.length > 1 ? `<select id="league-select" data-action="pick-league" aria-label="Choose a league" style="margin-top:12px">
    ${tabs.map((x) => `<option value="${esc(x.id)}" ${x.id === S.tab ? 'selected' : ''}>${esc(x.name)}${isDraft(x) ? ' (draft)' : ''}</option>`).join('')}</select>` : '';

  let body = '';
  let towersUp = false;
  if (league) {
    const remove = league.ownerUid === S.user.uid ? `<button class="btn link" data-action="delete-league" data-id="${esc(league.id)}">Delete this league</button>`
      : !isDraft(league) || league.draft?.status === 'waiting' ? `<button class="btn link" data-action="leave" data-id="${esc(league.id)}">Leave this league</button>` : '';
    if (isDraft(league)) {
      towersUp = league.draft?.status === 'done' && leagueRows(league).started;
      body = draftLeagueBody(league) + remove;
    } else {
      const { rows, started } = leagueRows(league);
      towersUp = started;
      body = `${standings(rows, started)}${started ? lastWeek(rows) : ''}
        <section class="card stack"><h2>Bring more people</h2><span>${started ? 'New teams can\'t join once the season starts, but friends who already play can.' : 'Text the link to your group chat. They\'ll join as soon as they sign in.'}</span>${inviteButtons(league)}</section>${remove}`;
    }
  }
  return layout({
    title: league && !S.creating ? league.name : 'Leagues',
    sub: league && towersUp ? 'Taller towers have more points.' : '',
    sky: true,
    body: `<div class="sky" style="padding-bottom:${towersUp && !S.creating ? 0 : 18}px">${boardTabs('leagues')}${picker}</div>
      ${S.joinLeague ? joinCard() : ''}
      ${S.creating || !league ? createForm() : ''}
      ${body ? `<div class="stack" ${towersUp && !S.creating ? 'style="margin-top:-13px"' : ''}>${body}</div>` : ''}
      ${league && !S.creating ? '<button class="btn block" data-action="start-league">Start another league</button>' : ''}`,
  });
}

function createForm() {
  return `<form class="card stack" data-action="create-league" style="margin-top:4px">
    <h2>Start a league</h2><span>Name it, then text the link to your friends.</span>
    <label class="field" for="lname">League name
      <input id="lname" name="name" type="text" maxlength="40" placeholder="Thursday Club" required></label>
    <fieldset class="modes"><legend>How should it work?</legend>
      <label class="mode"><input type="radio" name="mode" value="classic" checked>
        <span><b>Classic</b><small>Any number of friends. Everyone uses their main team.</small></span></label>
      <label class="mode"><input type="radio" name="mode" value="draft">
        <span><b>Draft</b><small>${DRAFT_MIN} to ${DRAFT_MAX} friends take turns picking, and nobody shares a player.</small></span></label>
    </fieldset>
    <label class="field draft-only" for="lhours">Time per pick
      <select id="lhours" name="hours">${PICK_HOURS.map((h) => `<option value="${h}" ${h === DEFAULT_PICK_HOURS ? 'selected' : ''}>${plural(h, 'hour')}</option>`).join('')}</select></label>
    <button class="btn primary block" type="submit">Create league</button>
    ${S.creating && S.leagues.length ? '<button class="btn block" type="button" data-action="cancel-league">Cancel</button>' : ''}
  </form>`;
}

function rulesView() {
  const tab = S.rulesTab;
  const line = (p, t, d = '') => `<div class="pline"><span class="p">${typeof p === 'number' ? plus(p) : p}</span><span><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span></div>`;
  const block = (tint, title, art, lines) => `<section class="card tint ${tint} stack" style="gap:14px"><div class="cardhead"><h2>${title}</h2>${draw(art)}</div>${lines.join('')}</section>`;
  const text = (title, ...ps) => `<section class="card stack"><h2>${title}</h2>${ps.map((p) => `<span>${p}</span>`).join('')}</section>`;
  const views = {
    points: `
      ${block('peach', 'Your players', 'torch', [
        line(POINTS.survive, 'Survive an episode'), line(POINTS.shield, 'Win a shield'), line(POINTS.recruited, 'Get recruited', 'A Faithful who turns Traitor'),
        line(POINTS.finale, 'Make the finale'), line(POINTS.win, 'Win the season', 'If they share the win, each one gets it'), line(POINTS.winTraitor, 'Win as a Traitor', `Instead of the ${POINTS.win}`)])}
      ${block('peri', 'Your captain', 'candle', [line('<span class="pts-sign">×</span>2', 'Double for the week', 'Pick one before each Thursday episode')])}
      ${block('pink', 'Your calls', 'mask', [
        line(POINTS.traitorGuess, 'Each Traitor you name', `Up to ${TRAITOR_GUESSES}, before the premiere`), line(POINTS.banishCall, 'Call the banishment', 'One guess a week'), line(POINTS.murderCall, 'Call the murder', 'One guess a week')])}
      <span>Tied? It goes to whoever called the winner. If several players win together, naming any of them counts.</span>`,
    game: `
      ${text('Pick your five', `Choose one player from each of the five tiers before ${esc(fmt(SEASON.lockAt))}. After that, teams are locked.`)}
      ${text('Every week', 'Name a captain, who scores double. If you forget, last week\'s captain stays on as long as they\'re still in the game.', 'Then call who gets banished and who gets murdered. Everything locks when the episode starts. In a week with two episodes, being right about either one counts.')}
      ${text('When you lose someone', `Swap in a player from the same tier, and they start scoring from the next episode. You get ${MAX_REPLACEMENTS} swaps a season. After that, an empty seat stays empty.`)}
      ${text('Leagues', 'Everyone is on the main leaderboard. You can also start a league and text the link to your friends. Your one team counts in every classic league you join.', `Draft leagues are for ${DRAFT_MIN} to ${DRAFT_MAX} friends. You take turns picking, nobody can share a player, and your draft team is separate from your main one. Your calls and guesses count in both.`)}`,
    new: `
      ${text('The show in 30 seconds', `${PLAYERS.length} celebrities live in a Scottish castle. A few are secretly Traitors, and everyone else is a Faithful. The Traitors "murder" Faithfuls in secret, while the group tries to vote the Traitors out at the round table.`, 'Whoever is left at the end splits the prize, unless a Traitor makes it that far.', '<a class="btn primary block" href="https://www.peacocktv.com/" target="_blank" rel="noopener">Watch on Peacock</a>')}
      <section class="card"><h2 style="margin-bottom:6px">Words you'll hear</h2>
        ${[['Faithfuls', "Most of the cast. They're trying to find and banish the Traitors."],
          ['Traitors', 'A secret few, chosen on night one. Most nights they pick a Faithful to "murder".'],
          ['Murder', "The Traitors' victim. They're out of the game by breakfast."],
          ['Round table', 'Everyone debates, then votes. The player with the most votes is banished.'],
          ['Shield', 'Won in missions. It protects the holder from murder that night, but not from banishment.'],
          ['Recruitment', 'The Traitors can sometimes offer a Faithful the chance to join them.']]
          .map(([k, v]) => `<div class="gloss"><b>${k}</b><div>${v}</div></div>`).join('')}</section>`,
  };
  return layout({
    title: { points: 'How points work', game: 'How to play', new: 'New to the show?' }[tab],
    sub: tab === 'points' ? 'You never lose points, even when you lose a player.' : '',
    body: `
      <div class="tabs" role="tablist" aria-label="Rules">${[['points', 'Points'], ['game', 'How to play'], ['new', 'The show']].map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-action="rules-tab" data-id="${k}">${l}</button>`).join('')}</div>
      ${views[tab]}
      ${S.admin ? '<a class="btn block" href="admin.html">Admin: log results</a>' : ''}
      ${S.user ? '<button class="btn block" data-action="signout">Sign out</button>' : `<a class="btn primary block" href="#/join">Pick your five</a>`}
      ${DEMO ? '<button class="btn link" data-action="demo-reset">Reset demo data</button>' : ''}
      <p class="fine">${DISCLAIMER} <a href="privacy.html">Privacy policy</a></p>`,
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
  if (e.target.dataset.action !== 'weekly-call') return;
  const id = e.target.value;
  const { field } = CALLS[e.target.dataset.id];
  const n = now();
  const err = id ? canMakeCall(id, S.results, n) : null;
  if (err) { S.msg = err; return render(); }
  const week = openWeek(n).week;
  act(async () => {
    const calls = { ...(S.team[field] || {}) };
    if (id) calls[week] = id; else delete calls[week];
    await S.store.updateTeam(S.user.uid, { [field]: calls });
    S.team[field] = calls;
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
      S.draft.tier = tier; window.scrollTo(0, 0); return render();
    case 'pick':
      S.draft.picks[S.draft.tier] = id; return render();
    case 'cancel-edit':
      S.draft = null; return;
    case 'calendar':
      return downloadReminders();
    case 'a2hs-ok':
      try { localStorage.setItem('tf-a2hs', '1'); } catch { /* storage off */ }
      return render();
    case 'cast-all':
      S.castAll = !S.castAll; S.castFilter = 'all'; return render();
    case 'cancel-league':
      S.creating = false; return render();
    case 'copy-page':
      return act(async () => { await navigator.clipboard.writeText(location.href.split('#')[0]); S.msg = 'Link copied. Paste it into Safari or Chrome.'; });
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
          murderCalls: S.team?.murderCalls || {},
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
      return act(async () => { await navigator.clipboard.writeText(data.url); el.textContent = 'Link copied'; S.msg = 'Invite link copied. Paste it into a text.'; });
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
      S.draftConfirm = id; return render();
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
