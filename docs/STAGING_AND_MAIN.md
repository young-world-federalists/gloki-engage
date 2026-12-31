# Staging and main sites

Decided 22 December 2026 (Eston): the app gets a staging site that shows every part, and a main site that
shows only what is ready. This replaces the beta trim and its per-browser switch (`gloki.fullApp`).
Eston chose "Communities and issues" for the main site: people join communities, raise issues, vote and
pass mandates. Funds, chat, shared workspaces and anything unfinished stay on staging. The SDU pilot keeps
its own site (`docs/PILOT_HOSTING.md`) and is not part of this.

## The two sites

| | Staging | Main |
|---|---|---|
| Address | `https://young-world-federalists.github.io/gloki-engage/` (the app's address until now) | `https://app.globaldemocracyinitiative.org` |
| Shows | Every part, the demo layer (`?demo=true`) and the pilot round pages, with a line at the top saying it is the test site | The parts marked `true` in `src/features.ts`, on the real network only |
| Built with | `npm run build:staging` | `npm run build:main` |
| Built from | Any branch | `main` only (the workflow refuses any other commit) |
| Published by | This repository: Actions, "Deploy the staging site" | Its own repository (suggested `young-world-federalists/gloki-app`), holding `tools/main-site/publish.yml` |
| Network | node1, the same application account and settings contract | The same |

Both sites read and write the same network. A community, an issue or a vote made on one is there on the
other. Only what a browser keeps for itself is per site (below).

**Why staging keeps the old address.** The TEST community, Shani's invitation link and everyone's ballot
papers belong to the old address. Leaving them there means nothing set up so far has to move. The main site
gets a domain of its own, which also gives it browser storage that no other GitHub Pages site of the
organization can read (the same reason the pilot has its own domain, `docs/PILOT_HOSTING.md`).

## What a person notices when they use the other site

- **Account and passkey:** the same. The passkey window opens on the person's own node and is bound to the
  node's name, so it works from any app address.
- **"Trust this app":** asked once more. The node keeps that approval per app address.
- **Ballot paper:** per address. A paper taken on staging is not in the browser's storage for main. Between
  votes the app offers to take a new one on the new site (one passkey prompt; it counts for votes set up
  afterwards) or to bring the ballot key over. During a vote whose voter list is already closed, vote from
  the site where the paper was taken.
- **Local choices** (starred and hidden communities, theme, language): per address, chosen again.

## Rules

1. **New work reaches main in this order:** merge into `main`, deploy staging from `main`, try it there,
   then publish main. Branches may go to staging on their own; nothing goes to main that is not in `main`.
2. **A change in `src/assets/contracts/sol/` goes to both sites in the same sitting.** The node refuses a
   join made with a different contract source, so a community made on one site after such a change takes
   no new people through the other site until both have the change.
3. **Main's address never changes once its first invitation is out.** Every invitation and every ballot
   paper is tied to it.
4. **Never publish during an open vote** on the site where people are voting. A publish swaps every file
   for about a minute.
5. **Bringing a part to main:** set its line in `src/features.ts` to `true`, merge, deploy staging from
   `main` and try it, then publish main. A part that is still a demo (`DemoOnlyPage`) needs its real page
   first.
6. **Secret votes** need `VITE_BALLOT_NETWORK` on each site that should offer them.

7. **The date of the members' vote.** `MEMBERS_VOTE_FROM` (`src/services/pathway/decisions.ts`) is a full UTC
   time that must fall after staging and main both carry the build that brought it (25 December 2026), the
   same on both. A page from before that build cannot read a members' vote and can count a finished one
   differently. So once a members' vote exists, never roll a site back to a build from before it.
8. **The build that brings pledges and the short pathway** (26 December 2026) goes to staging and main in one sitting,
   and neither site is ever rolled back past it. A pledge is a comment of the issue, and an older build lists it as a
   cause, with its writer's name, even where the pledger chose "A member".

## What the main site leaves out (state 22 December 2026)

From `src/features.ts`: the demo layer (`?demo=true` is ignored and a demo-only address says "This part is
not here yet"), community funds, chat, shared workspaces, write together, community settings, the
notifications page and bell, signing in as an organisation, the pilot round pages and developer pages.
Builds made after 31 December 2026 also have public pages and messages between two people (`docs/MESSAGES.md`).

Kept: communities, joining and invitations, issues and their stages, votes (secret ones too), mandates,
members and who is verified, getting verified, profile, the shared forum, three languages.

The main site uses the full app's sign-in page and welcome steps, the ones invited people already use. The
beta's friendlier front door (its doors page and sign-in words) speaks of the forum only, so it was not
carried over; rewriting it for communities is open work.

## Setting up the main site, once

The same steps as the pilot's site. Steps 1 to 6 are done by a person with rights in the organization.

1. **Repository.** Make a public repository `young-world-federalists/gloki-app` with a README (on the free
   plan Pages needs a public repository; it holds one file).
2. **Workflow.** Copy `tools/main-site/publish.yml` from this repository to `.github/workflows/publish.yml`
   there.
3. **Pages.** In `gloki-app`: Settings, Pages, Source "GitHub Actions". Then Custom domain
   `app.globaldemocracyinitiative.org`, Save.
4. **The name, only after step 3.** Where the domain's names are kept (Cloudflare): type `CNAME`, name
   `app`, target `young-world-federalists.github.io`, proxy off. When the certificate is there, tick
   "Enforce HTTPS".
5. **Variables.** In `gloki-app`: Settings, Secrets and variables, Actions, Variables:
   `VITE_APPLICATION_SERVER_URL`, `VITE_APPLICATION_AGENT`, `VITE_APPLICATION_SETTINGS_CONTRACT` and
   `VITE_BALLOT_NETWORK` with the same values as this repository's `github-pages` environment, and
   `VITE_SITE_URL` = `https://app.globaldemocracyinitiative.org`.
6. **Who may publish.** In `gloki-app`: Settings, Environments, `github-pages`: deployment branches
   "Selected branches", `main` only.
7. **Publish.** Actions, "Publish the main Gloki site", Run workflow with `main`. Open the address on a
   phone, sign in, open TEST, and open an inner address such as `/identity/communities` directly.
8. **Staging.** In this repository's `github-pages` environment add the variable `VITE_MAIN_SITE_URL` =
   `https://app.globaldemocracyinitiative.org`, then run "Deploy the staging site" from `main`. From then
   on the old address is staging, with a link to main in its top line.
9. **Links.** Point the GDI site's links to the app at the main address (`gloki-site`).

Do 7 before 8, so the old address never shows the test site with no main site to go to. Neither step may
happen during an open vote.

## In the code

- `src/appMode.ts`: the build modes (`staging`, `main`, and the older `beta`, `pilot`).
- `src/features.ts`: what the main site shows (`ON_MAIN_SITE`, `has()`, `hasCommunitySection()`).
- `src/components/shared/StagingNotice.tsx`: the staging site's top line.
- `vite.config.ts`: each site's link preview; staging asks search engines to leave it out.
- `.github/workflows/deploy.yml`: the staging deploy. `tools/main-site/publish.yml`: the main site's.

The beta build (`build:beta`) still builds but is no longer published; its code can go once nobody needs
its front door as a starting point.
