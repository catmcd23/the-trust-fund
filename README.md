# The Trust Fund

A free, unofficial fan fantasy game for The Traitors Season 5 on Peacock. Fans pick five players, choose a captain each week, earn points as the season unfolds, and compete with friends in private leagues. No money involved.

An unofficial fan project, not affiliated with Peacock, NBCUniversal or the show's producers. Names only: no show images or logos.

## How it plays

1. Before the premiere (Thu, Jan 14, 2027, 9 p.m. ET), pick 5 players, one from each of 5 tiers, plus a "who wins" call for the tiebreaker.
2. Pick a captain each week. The captain scores double. If you skip a week, last week's captain carries over (unless they're out).
3. If a player is murdered, banished or leaves, pick a replacement from the same tier. They score from the next episode. **3 replacements per season**; after that the chair stays empty.
4. Bonus calls: before the premiere, name up to 3 Traitors (+3 each one right). Each week, call who gets banished (+2 if right) and who gets murdered (+3 if right).

| Event | Points |
|---|---|
| Survive an episode | +1 |
| Win a shield | +3 |
| Make the finale | +5 |
| Win the season | +10 |
| Each Traitor you name correctly | +3 |
| Correct weekly banishment call | +2 |
| Correct weekly murder call | +3 |
| Recruited as a Traitor | +3 |
| Win the season as a Traitor | +15 (instead of +10) |

No negative points. The captain doubles their own points, not bonus calls. Everyone is on the main leaderboard. Anyone can start a private league with an invite link. Each fan has one team that counts in every league.

**Draft leagues** (optional, 2–4 friends): a snake draft where nobody shares a player. One pick per tier, random order that snakes back (1-2-3-4, 4-3-2-1), a pick timer the league owner chooses (1, 4, 8 or 12 hours), then the best player left is auto-picked. The draft must finish before the premiere (anything left is auto-picked at lock). Each person gets a separate draft team with its own captains and 3 replacements, from players nobody in that league has. Weekly calls, Traitor guesses and the winner call come from the main team. Standings are for that league only.

## Try it now (demo mode)

Run a local copy in demo mode: no sign-in, everything is saved in your browser, nothing touches the real database.

```
python3 -m http.server 8000
```

Open http://localhost:8000/?demo. Useful in demo mode:

- `?demo&now=2027-01-25T12:00` pretends it's that date, to test locks, captains and replacements.
- `admin.html?demo` lets you log episode results (anyone is admin in demo mode).
- Rules › "Reset demo data" starts over.

## Files

| Path | What it is |
|---|---|
| `index.html`, `js/app.js` | The game: sign-in with 18+ check, pick your team, my team and captain, leagues |
| `admin.html`, `js/admin.js` | Log each episode's results (murdered, banished, shields, recruits, finale) |
| `privacy.html` | Privacy policy. Contact: ttf-support@googlegroups.com. Promises deletion of all game data 90 days after the finale (about June 16, 2027). |
| `js/data.js` | Cast, tiers and episode schedule. Edit this to move players between tiers. |
| `js/scoring.js` | All game rules and scoring, with no UI. |
| `js/draft.js` | Draft league rules: snake order, picks, auto-picks, replacements, standings |
| `.github/workflows/draft-tick.yml`, `scripts/draft-tick.js` | Every 30 minutes until the premiere: makes overdue auto-picks so drafts keep moving even if nobody opens the app |
| `.github/workflows/results.yml`, `scripts/auto-results.js` | Automatic results job (see below) |
| `js/store.js` | Firebase backend, plus the demo backend |
| `js/firebase-config.js` | Paste your Firebase config here |
| `firestore.rules` | Security rules: who can read and write what. **Generated:** run `npm run rules` after changing the schedule in `js/data.js`, then paste into Firebase. |
| `scripts/build-rules.js` | Builds `firestore.rules` so lock times always match the schedule |
| `og-image.png` | The preview card shown when the link is shared in a chat |
| `tests/` | Scoring tests: `npm test` (Node 20+) |
| `fonts/` | Self-hosted Gloock and Figtree (SIL Open Font License 1.1, via Fontsource) |

No build step: plain HTML, CSS and JavaScript modules.

## Going live

1. **Firebase project** (separate from any other site): create it at console.firebase.google.com. Don't enable Google Analytics.
2. **Authentication** › Sign-in method › enable **Google**. Under Settings › Authorized domains, add your domain and `catmcd23.github.io`.
3. **Firestore Database** › create it (production mode), then paste `firestore.rules` into the Rules tab and Publish.
4. **Web app config**: Project settings › Your apps › add a Web app, copy the config into `js/firebase-config.js`. (These values are meant to be public; the rules protect the data.)
5. **Make yourself admin**: sign in on the live site, open `admin.html` to see your user ID, then in Firestore create a document `admins/<your user ID>` (any field, e.g. `name: "Catherine"`).
6. **GitHub Pages**: Settings › Pages › Deploy from branch `main`, folder `/ (root)`.
7. **Domain**: in Settings › Pages › Custom domain, enter it, add the DNS records GitHub shows you at your registrar, then tick **Enforce HTTPS** once it's available (required for `.app` domains).

## How the data is stored

| Firestore path | Who reads | Who writes |
|---|---|---|
| `publicTeams/{uid}` | Signed-in players | Admin: rebuilt with the leaderboard once teams lock. A team's five, aired captains and calls, bonus results. Never the upcoming week. |
| `teams/{uid}` | Only that player (and the admin) | That player. Picks lock at the premiere; only the current week's captain can change. |
| `leagues/{id}` | Signed-in players | Owner creates; anyone can add or remove only themselves. Draft leagues: max 4, closed once the draft starts; the owner starts it; a pick is only allowed on your turn (or by anyone once the turn's time runs out), one player at a time. |
| `draftTeams/{leagueId_uid}` | That player (and the admin) | That player: draft-team captains, current week only |
| `polls/{week}`, `polls/{week}/votes/{uid}` | Everyone (tallies); only you (your vote) | Each player once per week, while that week is open. The vote and the +1 on the tally are checked against each other. |
| `leagueBoards/{leagueId}` | Signed-in players | Admin: draft league standings, rebuilt with the leaderboard |
| `results/s5` | Everyone | Admin: every episode's results in one document |
| `leaderboard/s5` | Everyone | Admin: rebuilt automatically each time an episode is saved |
| `users/{uid}` | That player | That player (18+ confirmation) |
| `admins/{uid}` | That admin | Nobody: add by hand in the console |

Teams are private so nobody can see anyone else's upcoming captain. The leaderboard only shows captains for episodes that have aired. A typical visit costs about 6 database reads, so the free plan's 50,000 reads a day covers roughly 8,000 visits.

## Automatic results

`.github/workflows/results.yml` runs the morning after each episode (Friday 8 a.m. ET, retrying Friday afternoon and Saturday morning). It:

1. finds episodes that have aired but have no results,
2. reads the season's Wikipedia article and uses Claude to pull out who was murdered, banished (or left) who won a shield and who was recruited,
3. checks it against the cast and the game so far (real names only, nobody out twice, a sensible number out, finalists still in the game). Anything that doesn't add up is **not saved**,
4. saves the results, rebuilds the leaderboard, and opens a GitHub issue with what it saved. GitHub emails you the issue.

If something is wrong, fix it on `admin.html`. If Wikipedia still hasn't covered an episode by Saturday, you get an issue asking you to log it by hand.

**One-time setup** (repo Settings › Secrets and variables › Actions › New repository secret):

| Secret | Where to get it |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | Firebase console (project **the-trust-fund**) › Project settings › Service accounts › Generate new private key. Paste the whole downloaded file. |
| `ANTHROPIC_API_KEY` | console.anthropic.com › API keys. Needs a few dollars of credit; a season costs a few dollars at most. |

To test: Actions tab › "Save episode results automatically" › Run workflow, tick "Dry run". Before the premiere it just reports that there's nothing to do.

Logic lives in `scripts/lib/auto.js` (tested in `tests/auto.test.js`); the job itself is `scripts/auto-results.js`.

## Logging results by hand (backup, about 5 minutes)

Open `admin.html`, the next episode is selected automatically. Mark who was murdered or banished and who won a shield, then Save. Saving rebuilds the leaderboard. For the finale, also tick the finalists and every winner (shared wins pay each winner in full). Re-saving an episode fixes mistakes and recalculates everyone's scores.

Right after the premiere starts, click **Rebuild leaderboard** once so everyone's team appears on it.

## Known limits of v1

- Replacement timing (only for a player who's out, from the next episode) is enforced in the app, not in `firestore.rules`. Picks, the winner call and captain deadlines are enforced by the rules.
- The leaderboard is one document, so it holds about 8,000 teams. Past that, split it into pages.
- The leaderboard updates when the admin saves results, not live. Teams created between rebuilds appear after the next one.
- The episode schedule after the premiere is an estimate (9 weekly episodes ending Mar 18). Update `WEEKS` in `js/data.js` if Peacock's schedule differs.
