# The short pathway (26 Dec 2026)

An issue that carries a `timetable` property is a **short issue**: it shows three steps (Problem, Solutions, Vote)
and then its result. An issue without it keeps five steps, their rules and their screens, for good. The app never
adds a timetable to an issue that has left the Problem step.

## The property

`timetable`, a JSON string written with the issue's existing `set_property` (authors only, silent):

```json
{ "v": 1, "kind": "two" | "four" | "meetings", "agreeBy": "ISO", "solutionsUntil": "ISO", "voteUntil": "ISO" }
```

| Kind | Agree and name causes | Solutions | Vote |
|---|---|---|---|
| `two` | 3 days | 7 days | 5 days |
| `four` | 10 days | 10 days | 7 days |
| `meetings` | the starter picks the three dates (agree-by from today on; the vote open at least 24 hours) | | |

The create page writes it right after the issue is made. If that write fails the page says so and offers to try
again, or to go on without dates. Until then the choice is kept in this browser, per person and issue
(`pendingTimetable.ts`, never sent anywhere else): after a reload the issue's page offers it to its starter again while
the issue is at Problem. A fixed length then counts from the moment of saving. One timetable is written once; after that only a date moves. A value this app
did not write is read as none.

## Stages and steps

| Contract stage | Shown as |
|---|---|
| `problem` | 1 Problem |
| `discussion`, `proposals` | 2 Solutions |
| `vote` | 3 Vote |
| `mandate` | Result (no step number) |

The contract's stages do not change. Causes are named and voted on at the Problem step.

## The agree rule

Solutions can open once the agree-by date has come **and** enough members other than the starter say the problem
matters: one in five, at least two, never more than everyone else (`shortSecondsNeeded`). The starter may say it
matters; it is shown and never counted. In a community of one, nobody else has to agree.

## Opening solutions takes two calls

"Open solutions" runs `set_stage` twice: `problem` to `discussion`, then to `proposals`. Each asks for the passkey.
If the second fails or is cancelled, the issue sits at `discussion`. It already reads as Solutions, members can add
and back solutions (the contract allows it), and whoever can move it on sees "Finish opening solutions", which
makes the second call only, and moves the dates along if they were not moved from the opening on record. A closed window may have been signed, so the page reads the stage by itself before it says
how far the opening got, and again before it repeats a call. The vote cannot start until that is done.

## Dates

- Dates show from the first day, in each reader's time zone.
- A date moves later, never earlier. The dates after it move by the same time.
- The vote cannot start before `solutionsUntil`. Solutions stay open until someone starts it.
- Opening solutions more than 24 hours late moves the later dates along, so solutions keep their full time.
  "Around our meetings" never moves by itself: its dates are meetings.
- A vote that starts more than an hour late keeps its full length, and never less than 24 hours.
- From the start of the vote, `vote_plan` holds the closing time. `stage_plan` is not used for short issues.
- Nothing opens by itself.

## The solution form

On a short issue "Add a solution" asks, in order (the board sees the `timetable` itself; no read is added):

1. your solution, with the three best agreed causes above it;
2. which cause it answers: a named cause, or "Something else" with a reason (140 characters). With no causes named, one
   box takes the reason alone;
3. who needs to do what: at least one step;
4. what we will count (280 characters) and where that is now (140). "Nobody knows yet" is a fine answer;
5. sources, optional.

All but the sources are required; the first gap gets the focus. Cancel, Escape, a reload in the same tab and a refused send
keep every field. What a solution answers can never be changed, so causes that did not load are never treated as "no
causes": the form stays shut until they are read.

**How it is stored** (`services/pathway/solutionFields.ts` is the only reader and writer; never show either field raw):

- `cause_id`: the cause's comment id, as before, or `other:<reason>`. Read it with `solutionAnswer`, compare with
  `sameCause`, show it with `CauseLine`.
- `metrics`: the count, then `now: <where it is>`. Read it with `solutionCount`, or `plainSigns` for the list without it.
  Screens say "When it was added" or "At the start", since "now" stops being true.

Cards and ballots go by the solution, not the issue: only one with a `now: ` entry is headed "What we will count".

## The result: agree, pledge, update

Every result page (`/mandate/...`), of short and older issues alike, runs: the result, the problem, "What will you do with
it?", who took part, what we will count, who needs to do what, pledges and updates, what happened next, review, organisations,
the line to quote. Agreeing promises nothing and can be undone. Paper and the JSON name no pledger.

- **A pledge is a comment** of the issue with category `pledge` and JSON as its text; an update (`pledge-update`) and a
  change of date, pause or end (`pledge-change`) are replies to it. Shapes: [FOR_OURI_seam.md](FOR_OURI_seam.md), 2026-12-26.
- **A pledge is never a cause.** Read causes through `getComments` (`discussionApi.ts`), which leaves pledges out. Any new
  reader of raw `get_comments` must use `withoutPledges`, and give it the deleted comments too.
- **The reducer decides what counts** (`services/pathway/pledges.ts`): updates from the pledger, or from the starter or a
  co-author with `logged: true`; changes from the pledger alone. Anything unclear is left out, never guessed.
- **Names.** The pledger picks how the page shows them: `full`, `first` (first name) or `member` ("A member").
  There is no default: the form picks nothing for them and cannot be sent without a choice.
  It changes the page only: the comment keeps its author's id. Never print more than was picked.
- **The aim and the review date** are issue properties, one new key per change (`aim_<ms>_<writer>`, `review_<ms>_<writer>`;
  `services/pathway/resultDates.ts`). The latest aim wins; a review date only moves later.
- Days are `YYYY-MM-DD` on the reader's device. Use `dayOf`, `addMonths`, `dayWords`, never `new Date(day)`.
- The next update day is kept in this browser (`services/pledgeDue.ts`) for home's "For you"; it is never sent.
- The `stage_log` entry for leaving Problem carries `members`, so the result can say "5 of 19 members agreed".
- A write to a part of an issue uses `ensureStagePart` (`services/contracts/stagePart.ts`); a read must not call it.

## App rule, not contract rule

No contract and no node changed. The contract knows nothing of the timetable, the dates, the agree rule, the required fields
or the pledge rules. It takes `set_stage` from an author at any time, one step at a time; lets any author rewrite a property;
and takes a comment of any category, and any reply, from anyone who may comment. Dates are checked against the reader's own
clock. An author with their own tools, or an older build of the app (which shows five steps), can move a short issue on early.

## Known limits

- Opening solutions asks for the passkey twice, and nothing opens by itself: someone has to be there.
- The Issues page keeps one column for results, still named "Mandate", because it holds older issues too.
- After a reload at Vote or Result, the folded "What causes it?" and "Solutions" rows show no number until opened.
- Counts in updates are the pledger's own words. Nobody checks them and Gloki adds nothing up.
- Organisations cannot pledge yet. Gloki sends no reminders; a late update shows on the page and on the pledger's home.
- French and Swahili are drafts for native review.

## Walk it on the demo

Start at `/?demo=true` (it fills the demo), then open these. The ids change only when `DEMO_VERSION` does; the ending is
the version.

| What | Address |
|---|---|
| Community, and "Start an issue" | `/community/demo-comm-digital-v24?demo=true` |
| At Problem, ready to open solutions | `/initiative/_/_/demo-comm-digital-v24/demo-init-schoolapps-v24?demo=true` |
| At Solutions, ready to start the vote | `/initiative/_/_/demo-comm-digital-v24/demo-init-onlineonly-v24?demo=true` |
| A result with a pledge in each state | `/mandate/demo-comm-climate-v24/demo-init-adaptation-v24?demo=true` |

- The result belongs to an older five-step issue; its result page is the same one. You are its co-author, so you can set the
  aim, move the review date and log an update for someone.
- An issue you start on the demo goes the whole way. The app keeps real time, so its dates must pass: "Around our meetings"
  takes the shortest ones.
- Solutions added by hand reach the ballot when the vote starts (`services/demo/demoBallot.ts`).
- A vote on a demo issue you started does not record how many could vote, and the result says so.
- "Reset the demo" (a community's Options) puts everything back at the same addresses.

## Where the code is

- `src/services/pathway/shortPath.ts`: the timetable, moving a date, the step shown, the agree rule (tests beside it,
  `npm run test:pathway`).
- `src/services/pathway/pendingTimetable.ts`, `components/initiative/PendingDates.tsx`: dates that were not saved yet.
- `src/services/contracts/timetable.ts`: the only place that writes the property.
- `src/services/pathway/progress.ts`, `moveEffects.ts`, `progressMessages.ts`: what the box says.
- Screens: `components/initiative/`, `pages/collaboration/IssuePage.tsx`, the create page and the feed cards.
- Words: keys `council.p.*` in `src/i18n/council/`.
- Solutions: `services/pathway/solutionFields.ts`, `components/initiative/stages/SolutionsBoard.tsx`.
- Results: `services/pathway/pledges.ts`, `resultDates.ts`, `mandateRecord.ts`, `hooks/useMandate.ts`, `hooks/usePledges.ts`,
  `components/mandate/`. Words: `council.s.*` and `council.r.*`.
- Lists learn that an issue is short from `communities.initiativeShort`, written with the stage by `fetchInitiativeStage`;
  absent means not read, and a card then names the step without a number.
- Demo: `services/demo/fixtures/shortIssues.ts`, `seedDemoCommunity.ts`.
