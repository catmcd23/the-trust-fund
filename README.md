# The Trust Fund

A free fantasy game for Season 5 of a reality competition on Peacock. Fans pick five players, choose a captain each week, earn points as the season unfolds, and compete with friends in private leagues. No money involved.

An unofficial fan project, not affiliated with Peacock, NBCUniversal or the show's producers. Names only: no show images or logos.

## How it plays

1. Before the premiere (Thu, Jan 14, 2027, 9 p.m. ET), pick 5 players, one from each of 5 tiers, plus a "who wins" call for the tiebreaker.
2. Pick a captain each week. The captain scores double.
3. If a player is murdered or banished, pick a replacement from the same tier. They score from the next episode.

| Event | Points |
|---|---|
| Survive an episode | +1 |
| Win a shield | +3 |
| Make the finale | +5 |
| Win the season | +10 |

No negative points. Everyone is on the main leaderboard. Anyone can start a private league with an invite link. Each fan has one team that counts in every league.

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
| `admin.html`, `js/admin.js` | Log each episode's results (murdered, banished, shields, finale) |
| `privacy.html` | Privacy policy. **Fill in the two [BRACKETED] placeholders before launch.** |
| `js/data.js` | Cast, tiers and episode schedule. Edit this to move players between tiers. |
| `js/scoring.js` | All game rules and scoring, with no UI. |
| `js/store.js` | Firebase backend, plus the demo backend |
| `js/firebase-config.js` | Paste your Firebase config here |
| `firestore.rules` | Security rules: who can read and write what. **Generated:** run `npm run rules` after changing the schedule in `js/data.js`, then paste into Firebase. |
| `scripts/build-rules.js` | Builds `firestore.rules` so lock times always match the schedule |
| `og-image.png` | The preview card shown when the link is shared in a chat |
| `tests/` | Scoring tests: `npm test` (Node 20+) |
| `fonts/` | Self-hosted Inter and Bricolage Grotesque (SIL Open Font License 1.1, via Fontsource) |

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
| `teams/{uid}` | Only that player (and the admin) | That player. Picks lock at the premiere; only the current week's captain can change. |
| `leagues/{id}` | Signed-in players | Owner creates; anyone can add or remove only themselves |
| `results/s5` | Everyone | Admin: every episode's results in one document |
| `leaderboard/s5` | Everyone | Admin: rebuilt automatically each time an episode is saved |
| `users/{uid}` | That player | That player (18+ confirmation) |
| `admins/{uid}` | That admin | Nobody: add by hand in the console |

Teams are private so nobody can see anyone else's upcoming captain. The leaderboard only shows captains for episodes that have aired. A typical visit costs about 6 database reads, so the free plan's 50,000 reads a day covers roughly 8,000 visits.

## Each episode (about 5 minutes)

Open `admin.html`, the next episode is selected automatically. Mark who was murdered or banished and who won a shield, then Save. Saving rebuilds the leaderboard. For the finale, also tick the finalists and pick the winner. Re-saving an episode fixes mistakes and recalculates everyone's scores.

Right after the premiere starts, click **Rebuild leaderboard** once so everyone's team appears on it.

## Known limits of v1

- Replacement timing (only for a player who's out, from the next episode) is enforced in the app, not in `firestore.rules`. Picks, the winner call and captain deadlines are enforced by the rules.
- The leaderboard is one document, so it holds about 8,000 teams. Past that, split it into pages.
- The leaderboard updates when the admin saves results, not live. Teams created between rebuilds appear after the next one.
- The episode schedule after the premiere is an estimate (9 weekly episodes ending Mar 18). Update `WEEKS` in `js/data.js` if Peacock's schedule differs.
