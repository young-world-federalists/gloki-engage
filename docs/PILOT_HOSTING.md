# Hosting the pilot round

For the organizer of the round. You do not need to be a systems engineer. Where a step needs one, it says
"server person": whoever looks after the node's server.

Written 21 December 2026, corrected 22 December 2026. What the round is: `docs/PILOT.md`. How a ballot box is run:
`tools/ballot-box/README.md`. No secret or key belongs in this file.

**What was checked for this page.** The build settings, the workflow, the limits and the ballot rules were read
in this repository. The state of the servers was not checked: it is what the team reported. The server steps
below have not been run by whoever wrote this page. Try each one in the dry run.

## What runs where

| Part | Where | If it is down |
|---|---|---|
| The app (web pages) | GitHub Pages | Nobody can open or reload it. Nothing is lost. |
| The node: sign-in, the community, the round, the ballot contract | `node1.globaldemocracyinitiative.org`, in the EU, ibc-go v0.2.0 | Nobody can sign in, write, read or vote. |
| Ballot box 1, with its half of the key that opens ballots | The same machine as the node | Nobody can cast a new ballot until it is back. See "If something is down". |
| Ballot box 2, with the other half | The other steward's server. **Its country is not confirmed.** | Nobody can cast a new ballot until it is back. See "If something is down". |
| A person's ballot paper (what lets them vote) | In the browser they joined with, on their own device | If they clear it or change browser, they can take a new one until voting opens, and not after. |

Things that follow from this:

- An issue lives on its creator's node. The organizer must therefore start the round while signed in on node1.
- The closing time of a vote cannot be moved once voting is open. Not by you, not by anyone.
- Both boxes are needed to vote. A ballot leaves a device sealed, through one box to the other, or it does not leave.
- Voting must stay open for at least 30 minutes, and close at the time in the round's settings. The app refuses to
  open it otherwise.
- Both halves of the opening key are needed. If either steward's copy is lost, the ballots can never be opened.
- Ballots can be opened for about 24 hours after the close. After that, unopened ballots stay closed.
- The app's client speaks version 2 of the node's language. The node's newest source speaks version 3. The app
  refuses a node of another version, so the node stays on v0.2.0 until the app is updated.

## The three risks that matter most

**1. One machine holds almost everything.** In December 2026 an automatic system update took the node's web
front down for days. The cheapest protection:

- Keep voting open for several days, never one evening. End it on a weekday afternoon, when both stewards are awake.
- Apply updates by hand the week before kickoff. Then hold automatic updates until the result is out. Afterwards
  switch them back on the same day.
- Copy the node's data off the machine every day, encrypted, to a place in the EU. The copy holds names and
  comments, so treat it as personal data. Restore it once on a spare machine in the dry run. A copy nobody has
  restored is a hope, not a backup. Never run two nodes from the same data at the same time.
- Have the boxes' paste-in page ready. When sending fails, the app shows a code and the page to paste it into. The
  code is sealed, and the other box must also be working before the ballot can be counted. It helps only a person
  whose device has already made the ballot.

**2. Many phones on one address.** The node limits reads by network address: a burst of 20, then 10 a second.
A classroom, an office or a focus group on one Wi-Fi shares one address. The cheapest protection:

- The app already waits and tries again, so pages get slow rather than break. Tell the room so.
- Ask people in one room to use mobile data, or to open the page a few at a time.
- Before kickoff, open the round in 25 browsers from one address and time it. Do it at the size you will really have.

**3. Box 2 may be outside the EU.** It sees network addresses and sealed ballots. The cheapest protection is one of:

- Move box 2 to a small server in the EU. Do this before the ballot setting is built into the app. It must stay
  under the control of the other steward: two boxes run by one person protect nobody.
- Or say it in the consent text, in one sentence: "One of the two ballot boxes is on a server in [country],
  outside the EU; it sees your network address and a sealed ballot it cannot open alone."

## The pilot's own site

**The address is `https://pilot2027.globaldemocracyinitiative.org`** (chosen 22 December 2026). It goes into
every invite link and every result link, so it never changes after the first invite.

Why an address of its own: the beta is at `young-world-federalists.github.io/gloki-engage/`, and a browser keeps
one storage for everything under `young-world-federalists.github.io`. Every other Pages project of that
organization could read what this app keeps on a person's device: the key of their ballot paper, their receipts
with their choices, and their research record. A browser gives `pilot2027.globaldemocracyinitiative.org` a
storage of its own, which the organization's main site cannot read either. Moving later loses every ballot paper,
because browser storage does not move with a site.

The beta stays where it is, on the beta build. The pilot is a second site: GitHub gives a repository one Pages
site, so the pilot is published from a small repository of its own that holds one workflow and no code. Steps 1,
3 and 4 were done on 22 December 2026 (`young-world-federalists/gloki-pilot`; the name is at Cloudflare). The
steps, once:

1. **The repository.** In the organization, make a public repository named `gloki-pilot` with a README. (On the
   free plan Pages needs a public repository. It will hold one file.)
2. **The workflow.** Copy `tools/pilot-site/publish.yml` from this repository to
   `.github/workflows/publish.yml` in `gloki-pilot`. It takes the app's source from `gloki-engage` at the branch
   you name, builds the pilot for the root of the domain, and publishes it. It publishes only a commit that is
   already in `gloki-engage`'s `main` (GitHub also serves commits that exist only in a stranger's fork). The job
   that builds runs other people's packages and holds no right to publish; publishing is a second job. Every
   action is pinned to a commit. The published site carries `/version.txt`: the source commit and the SHA-256 of
   every file, the same text as in the run's summary on GitHub, so anyone can tell what is online.
3. **Pages.** In `gloki-pilot`: Settings, Pages, Source "GitHub Actions". Then Custom domain
   `pilot2027.globaldemocracyinitiative.org`, Save.
4. **The name, only after step 3.** A name that points at GitHub before a repository has claimed it can be
   claimed by anyone on GitHub, who could then publish a site of their own under it (GitHub's guide says so).
   Where the domain's names are kept, add one record: type `CNAME`, name `pilot2027`, target
   `young-world-federalists.github.io`. If the service offers to pass traffic through itself ("proxy"), switch
   that off for this record: GitHub must see the name to give the site its certificate. When the certificate is
   there (minutes to an hour), tick "Enforce HTTPS" in the Pages settings.
5. **The variables.** In `gloki-pilot`: Settings, Secrets and variables, Actions, Variables, "New repository
   variable": the variables of the table below. They are this site's own; the beta's stay in `gloki-engage`.
   None is a secret: each ships to every browser. Write the values down at each publish, because they are not
   part of the commit.
6. **Who may publish.** In `gloki-pilot`: Settings, Environments, `github-pages` (it appears with step 3):
   deployment branches "Selected branches", `main` only. A required reviewer there makes every publish wait for
   that person's approval; whether to have one is the organizer's choice.
7. **Publish.** Actions, "Publish the pilot app", Run workflow, with `main` (or a tag or full commit that is in
   `main`). Open the address on a phone that is not signed in. Then open a link to an inner page, such as
   `/rounds`: it must arrive there and not at an error page. Read `/version.txt`.

**Taking it down or back.** Down: `gloki-pilot`, Settings, Pages, the menu beside "Your site is live at",
Unpublish site; keep the custom domain saved (or, while the domain is not verified for the organization, also
delete the `pilot2027` record). A copy already open in a browser keeps running. Back to a known build: Actions,
the last good run (kept 30 days), re-run the `deploy` job only. Back to a known commit: run the workflow with
the full commit from that build's `version.txt`. Never roll back across a change in
`src/assets/contracts/sol/`, and never publish during a round.

**Still advised, not done (22 December 2026):** verify the domain for the organization (below); a ruleset on
`main` in `gloki-engage` and in `gloki-pilot` (no direct or forced pushes; the site is built from
`gloki-engage`'s `main`, so whoever can push there can change what voters run); in `gloki-pilot`, Settings,
Actions, General: allow only GitHub's own actions, require actions pinned to a full commit, workflow
permissions "Read repository contents"; a content policy in the pilot's page (tested with one ballot proof in
Chromium only; try a real sign-in and vote with it first); serve the QR scanner's wasm from the site itself.

Better still, before step 3: verify the domain for the organization (the organization's Settings, Pages, "Add a
domain"; it asks for one TXT record). After that nobody else on GitHub can claim any of its names, whatever the
order. Whether this was already done for the main site was not checked.

Two settings are fixed in that workflow and not in the table: `VITE_BASE_PATH=/` (the site is at the root of its
domain; without it the build is made for `/gloki-engage/`) and `VITE_SITE_URL` (the address a pasted link shows).
The pilot build has words and a picture of its own for a pasted link (`PREVIEWS` in `vite.config.ts`, `public/og-pilot.png`).
The picture shows only when `VITE_SITE_URL` is set.

Sign-in from this address, by reading the code (22 December 2026; not yet tried on a phone): the passkey
window opens on the person's own node and is bound to that node's name, so it works from any app address; the
"trust this app" approval is per app address, so a person who used the beta approves once more here; the
ballot paper and receipts live in the browser's storage for this address, so a paper taken on the beta is not
here (a member can take a new one here until voting opens). The site must be opened over https: sign-in fails
on plain http, so tick "Enforce HTTPS". Safari may clear a site's storage after seven days without a visit,
which would lose a ballot paper: tell members to open the round in the week before voting, or to add the site
to their home screen. On an iPhone the home screen icon has storage of its own, so it must come before joining
(see the checklist below).

The variables (in `gloki-pilot`, Settings, Secrets and variables, Actions, Variables):

| Variable | Value |
|---|---|
| `VITE_APPLICATION_SERVER_URL` | node1's address. The file `.env` names another node, so without this people are sent to the wrong one. |
| `VITE_APPLICATION_AGENT`, `VITE_APPLICATION_SETTINGS_CONTRACT` | The two values `tools/setup-application.mjs` prints for node1. |
| `VITE_BALLOT_NETWORK` | One line with the boxes' addresses and public keys (box README, section 3). It needs two boxes, each with its key. Without that the app offers no vote. |
| `VITE_BALLOT_CHECK` | Who checked the ballot code and when, in plain words. Leave it empty until that is true. The pages then say the ballot software has not yet been checked by an outside party. |
| `VITE_PILOT_PUBLISHERS` | Whose results this site stands behind: `<server origin>\|<agent id>`, more than one separated by commas. Without it a result has the neutral wording, no organization line and no PDF. After a result is published, the organizer's page shows the line to add. Take it from the practice round: the same organizer signed in on the same node gives the same line. |
| `VITE_PILOT_BOX_KEEPERS` | The two people who keep the ballot boxes, `A Person\|B Person`, with their agreement. Without it the vote page names nobody and the organizer's page warns. |
| `VITE_PILOT_CREDIT_LINE` | The organization line on the public result. |
| `VITE_PILOT_CONTACT` | An email address or https link, for questions. (A published name cannot be taken off the result: `docs/PILOT.md`.) |
| `VITE_PILOT_SOURCE_URL` | An https link to the source code. |

All of them except `VITE_BALLOT_CHECK` must be set before real people are invited.

A push does not publish the site. Someone starts the workflow by hand (Actions, "Publish the pilot app"), and never during a round.

## 1 March 2027: the date to decide

The ballot code has not been checked by an outside party. If it still has not been by 1 March 2027, choose
between postponing the round and holding an open vote. The app has no open vote for a round, so that choice needs
building time. Write the decision down and tell the researchers.

## Six weeks before kickoff

- [ ] The 1 March decision is made and written down.
- [ ] Box 2's country is confirmed. The consent text says the truth about it.
- [ ] Both stewards have a copy of their own key share off the server, each in their own safe place, never in a shared drive.
- [ ] The pilot's own site is set up ("The pilot's own site", steps 1 to 6) and the variables are set. The pilot build is live at its final address. Nobody is invited before this.
- [ ] The node reports v0.2.0. Its version is pinned, so a restart cannot bring a newer one.
- [ ] The daily copy runs, and one copy has been restored on a spare machine.
- [ ] An outside uptime check watches the node and both boxes (`/health` on each box), and alerts two people by phone.
- [ ] The web server in front of each box keeps no access log. The one in front of the node keeps none for contract reads: those addresses carry the community's reading pass.
- [ ] The dates are chosen. The close is on a weekday afternoon in UTC, with both stewards free that day and the next.

## Two weeks before: the dry run

Five people, on their own phones, in a practice community and a practice round. Go from invite to result, with a
short voting window. Two of the phones are one cheap Android and one iPhone. One person opens the invite inside a
chat app's browser and says what happened.

- [ ] Everyone joined, wrote or co-signed, voted on both ballots, and saw the result and the recount.
- [ ] The person in the chat app's browser was told to open Chrome or Safari, and it then worked.
- [ ] Making a ballot on the cheap Android took a time people will accept. Write it down.
- [ ] The calendar file opened on both phones, at the right local time.
- [ ] The 25 browser test from one address was done. Write down the slowest page.
- [ ] Box 2 was switched off for an hour during the vote, then switched on. While it was off nobody could cast a new
      ballot, and the page said that a ballot box is not answering. Every ballot taken before arrived after it came back.
- [ ] A ballot code was pasted into a box's page by hand once.
- [ ] A second person can reach the server, and knows this page.
- [ ] From now on the app is frozen. No new contract source goes live: a round made with the old one would refuse new people.

## Kickoff day

- [ ] Updates were applied by hand this week. Automatic updates are now on hold.
- [ ] The node and both boxes answer. Last night's copy exists.
- [ ] The settings are right: deciding method, credits, co-signers, join deadline, closing time.
- [ ] The invite link was tested on a phone that is not signed in.
- [ ] Say on the call: "Use one browser on one device for the whole round. Do not clear it, and do not use a shared phone: it keeps your choices."
- [ ] Say on the call: "On an iPhone, put Gloki on your home screen before you join, and from then on open it only
      from the icon. If you already joined in Safari, stay in Safari." The icon has storage of its own there, so a
      ballot paper taken in Safari is not in it. The invite page shows the steps (26 Dec 2026,
      `components/identity/HomeScreenFirst.tsx`): copy the invitation, add the icon, paste it in the icon.
      Do not remove the icon during a round: removing it deletes the web app, and with it the ballot paper.
- [ ] Say on the call when joining ends, and that people who join later cannot vote.

During the writing week, look once a day: do the node and the boxes answer, is there a new copy, is anyone waiting
to be let in?

## Vote week

- [ ] Before opening: every member who should vote has a ballot paper. The voter list closes when voting opens.
- [ ] Before opening: read the closing time aloud to a second person, in UTC and in one local time. It is final.
- [ ] Both boxes agree on the vote when you open the page yourself.
- [ ] Reminders go out the day before opening and the day before the close.
- [ ] Ask people to vote well before the end. Ballots travel in groups, and a ballot sent in the last ten minutes travels alone, so a box could tell which network address it came from.
- [ ] Look at both boxes twice a day. If a box shows `"pair":"waiting"` and stays so, call the other steward.
- [ ] With fewer than five ballots, talk to the researchers before the close: in a very small vote people can guess each other's ballots.

## Closing day

- [ ] Both stewards can be reached from three hours before the close until the count is done.
- [ ] Two hours before: the node and both boxes answer.
- [ ] Nobody restarts or changes anything in the last two hours.
- [ ] After the close, wait. Ballots open by themselves about a minute later.
- [ ] If the count does not come, act the same day. There are about 24 hours to open the ballots.
- [ ] Compare the recount on two devices before you say the result aloud.
- [ ] Have a page ready on the organization's own site that tells the story of the result and links to it. The public
      link itself shows only the app's general title when it is pasted into a chat.
- [ ] Publish the record only when people have chosen how they are named.

## Afterwards

The times below are a proposal. The data policy is not written yet. When it is, it wins.

| What | What happens | When |
|---|---|---|
| Automatic updates | Back on | The day the result is out |
| The public record, the ballot contract | Kept, so that anyone can recount | As long as the result is quoted |
| The community and the round on the node (names, drafts, comments) | Kept on the node. Single entries cannot be taken out of a ledger. Say so before people join. | Decide with the data policy |
| The daily copies | Deleted, all of them, at every place they were sent to | 30 days after the result |
| The practice community and round | No longer used; no real names in it | After the dry run |
| The boxes' waiting ballots | The files empty themselves. Check that they did. | The day after the result |
| Lists of phone numbers or emails used for reminders | Deleted | 30 days after the result |
| Research records | With the researchers, under their own rules | Handed over by each person, not by you |

## If something is down

**The node is down during the vote.** Nobody can open the vote, and the closing time keeps coming.

1. Tell everyone within the hour: "The server is down. Your ballot is safe if you already sent it. Please wait for our message." Say the second sentence only if both boxes were working before.
2. The server person looks at the web front first. That is what failed in December.
3. If the machine is lost, restore the last copy on a new machine under the same name. Ballots that reached the ledger after that copy are gone from it. Ask everyone who voted to open the vote page and check that their ballot is there, and to send it again if it is not. (Nobody has tried this path. Try it in the dry run.)
4. When it is back, tell everyone, with the closing time once more.
5. If it is not back before the close, this vote cannot be saved by moving the time. Ballots the boxes still hold cannot go in after it. Do not open a second vote on the same round: the app refuses it on purpose. Start a new round, with the same texts, and say why in public.

**The node is down after the close.** You have about 24 hours to bring it back so that the ballots can be opened. This is as urgent as during the vote.

**One box is down during the vote.** Nobody can cast a new ballot until it is back. The app never sends a ballot
unsealed to the box that still works.

1. What members see: "A ballot box is not answering". If their device had already made the ballots, the page says they are not sent yet, keeps them, and offers "Send again" and a code to paste. What you see: `"pair":"waiting"` at `/health` of the other box, or no answer.
2. Just after opening, wait a minute and look again. If it stays so, call that box's steward at once.
3. Tell members: "One of the two ballot boxes is not working. Please wait with voting. If the page says your ballot is not sent yet, keep that browser as it is and press Send again when we write. The closing time stays the same."
4. Ballots that both boxes had taken wait in the box that works. It tries again by itself, and they arrive once the other is back.
5. How long this may last: until people still have time to vote before the close. An hour in the middle of the week does little harm. In the last day it costs votes, and in the last hours it is as urgent as the node. A ballot that has not reached the ledger at the close is not counted.
6. When it is back, tell everyone, with the closing time. Ask those who voted to open the vote page and check that their ballots are there.

**One box is down after the close.** Both stewards' key halves are needed to open the ballots, and there are about 24 hours. Call the steward at once.

**A page says the boxes do not agree about the vote.** Stop. Ask people not to vote. Call both stewards. Do not try to talk people past this message.

## What you must never do

- Never promise to move a closing time after voting has opened. It cannot be moved.
- Never publish a name, or how someone wishes to be named, before that person chose it.
- Never update the node during the round, and never past v0.2.0 before the app's client is updated.
- Never move the site to another address after the invites went out. Every ballot paper would be lost.
- Never publish a new build of the app during the round, and never run `tools/setup-application.mjs` again during it.
- Never say "servers in the EU" before box 2's location is confirmed.
- Never say the ballot is "secure" or "checked" before an outside party has checked it.
- Never say that nobody can see the ballots before the close. Say "sealed until voting closes": the two stewards together could open them.
- Never ask anyone how they voted, or for a picture of their ballot.
- Never ask a steward for their key share, and never keep both shares.
