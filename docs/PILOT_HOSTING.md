# Hosting the pilot round

For the organizer of the round. You do not need to be a systems engineer. Where a step needs one, it says
"server person": whoever looks after the node's server.

Written 21 December 2026. What the round is: `docs/PILOT.md`. How a ballot box is run:
`tools/ballot-box/README.md`. No secret or key belongs in this file.

**What was checked for this page.** The build settings, the workflow, the limits and the ballot rules were read
in this repository. The state of the servers was not checked: it is what the team reported. The server steps
below have not been run by whoever wrote this page. Try each one in the dry run.

## What runs where

| Part | Where | If it is down |
|---|---|---|
| The app (web pages) | GitHub Pages | Nobody new can open it. Nothing is lost. |
| The node: sign-in, the community, the round, the ballot contract | `node1.globaldemocracyinitiative.org`, in the EU, ibc-go v0.2.0 | Nobody can sign in, write, read or vote. |
| Ballot box 1, with its half of the key that opens ballots | The same machine as the node | See "If something is down". |
| Ballot box 2, with the other half | The other steward's server. **Its country is not confirmed.** | See "If something is down". |
| A person's ballot paper (what lets them vote) | In the browser they joined with, on their own device | That person cannot vote if they clear it or change browser. |

Things that follow from this:

- An issue lives on its creator's node. The organizer must therefore start the round while signed in on node1.
- The closing time of a vote cannot be moved once voting is open. Not by you, not by anyone.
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
- Have the boxes' paste-in page ready. A person can paste a ballot code there when the app cannot hand it in.
  It helps only a person whose device has already made the ballot.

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

## The build that must go live

The live site is the **beta** build. The round needs the **pilot** build. `.github/workflows/deploy.yml` today
runs `npm run build:beta` and passes on four settings. It does not pass on `VITE_BALLOT_CHECK`. A developer must
change three things in it:

1. `npm run build:beta` becomes `npm run build:pilot` (this sets `VITE_APP_MODE=pilot`).
2. Under `env:` add `BALLOT_CHECK: ${{ vars.VITE_BALLOT_CHECK }}`.
3. Under `run:`, before `npm ci`, add
   `if [ -n "$BALLOT_CHECK" ]; then export VITE_BALLOT_CHECK="$BALLOT_CHECK"; fi`

There is one site, so this replaces the beta for everyone. Decide first whether that is fine, or whether the
pilot gets an address of its own. The address goes into every invite link, so it must not change later.

Then set these variables in GitHub (Settings, Environments, `github-pages`):

| Variable | Value |
|---|---|
| `VITE_APPLICATION_SERVER_URL` | node1's address. The file `.env` names another node, so without this people are sent to the wrong one. |
| `VITE_APPLICATION_AGENT`, `VITE_APPLICATION_SETTINGS_CONTRACT` | The two values `tools/setup-application.mjs` prints for node1. |
| `VITE_BALLOT_NETWORK` | One line with the boxes' addresses and public keys (box README, section 3). Without it the app offers no secret vote. |
| `VITE_BALLOT_CHECK` | Who checked the ballot code and when, in plain words. Leave it empty until that is true. The page then says "not yet checked by an outside party". |

A push does not publish the site. Someone starts the workflow by hand (Actions, "Deploy to GitHub Pages").

## 1 March 2027: the date to decide

The ballot code has not been checked by an outside party. If it still has not been by 1 March 2027, choose
between postponing the round and holding an open vote. The app has no open vote for a round, so that choice needs
building time. Write the decision down and tell the researchers.

## Six weeks before kickoff

- [ ] The 1 March decision is made and written down.
- [ ] Box 2's country is confirmed. The consent text says the truth about it.
- [ ] Both stewards have a copy of their own key share off the server, each in their own safe place, never in a shared drive.
- [ ] The workflow is changed and the variables are set. The pilot build is live at its final address.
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
- [ ] Box 2 was switched off for an hour during the vote, then switched on. Every ballot still arrived.
- [ ] A ballot code was pasted into a box's page by hand once.
- [ ] A second person can reach the server, and knows this page.
- [ ] From now on the app is frozen. No new contract source goes live: a round made with the old one would refuse new people.

## Kickoff day

- [ ] Updates were applied by hand this week. Automatic updates are now on hold.
- [ ] The node and both boxes answer. Last night's copy exists.
- [ ] The settings are right: deciding method, credits, co-signers, join deadline, closing time.
- [ ] The invite link was tested on a phone that is not signed in.
- [ ] Say on the call: "Use one browser on one device for the whole round. Do not clear it, and do not use a shared phone."
- [ ] Say on the call: "On an iPhone, stay in the browser you joined with." An icon on the home screen has its own
      storage there, so the ballot paper may not be in it.
- [ ] Say on the call when joining ends, and that people who join later cannot vote.

During the writing week, look once a day: do the node and the boxes answer, is there a new copy, is anyone waiting
to be let in?

## Vote week

- [ ] Before opening: every member who should vote has a ballot paper. The voter list closes when voting opens.
- [ ] Before opening: read the closing time aloud to a second person, in UTC and in one local time. It is final.
- [ ] Both boxes agree on the vote when you open the page yourself.
- [ ] Reminders go out the day before opening and the day before the close.
- [ ] Ask people to vote well before the end. Ballots travel in groups, and a ballot sent in the last ten minutes travels alone, so a box could tell whose it is.
- [ ] Look at both boxes twice a day. If a box shows `"pair":"waiting"` and stays so, call the other steward.
- [ ] With fewer than five ballots, talk to the researchers before the close: in a very small vote people can guess each other's ballots.

## Closing day

- [ ] Both stewards can be reached from three hours before the close until the count is done.
- [ ] Two hours before: the node and both boxes answer.
- [ ] Nobody restarts or changes anything in the last two hours.
- [ ] After the close, wait. Ballots open by themselves about a minute later.
- [ ] If the count does not come, act the same day. There are about 24 hours to open the ballots.
- [ ] Compare the recount on two devices before you say the result aloud.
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

**One box is down.** Voting goes on. The app gives new ballots to the other box directly, and that box can then see the ballot with the address it came from. A ballot both boxes took before one went away can be stuck: the member's page says so and offers to send it again. Ask people to look. After the close, both stewards' key halves are needed, so the box must come back before any ballot can be opened.

**A page says the boxes do not agree about the vote.** Stop. Ask people not to vote. Call both stewards. Do not try to talk people past this message.

## What you must never do

- Never promise to move a closing time after voting has opened. It cannot be moved.
- Never publish a name, or how someone wishes to be named, before that person chose it.
- Never update the node during the round, and never past v0.2.0 before the app's client is updated.
- Never publish a new build of the app during the round, and never run `tools/setup-application.mjs` again during it.
- Never say "servers in the EU" before box 2's location is confirmed.
- Never say the ballot is "secure" or "checked" before an outside party has checked it.
- Never ask anyone how they voted, or for a picture of their ballot.
- Never ask a steward for their key share, and never keep both shares.
