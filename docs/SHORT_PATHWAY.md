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
makes the second call only. The vote cannot start until that is done.

## Dates

- Dates show from the first day, in each reader's time zone.
- A date moves later, never earlier. The dates after it move by the same time.
- The vote cannot start before `solutionsUntil`. Solutions stay open until someone starts it.
- Opening solutions more than 24 hours late moves the later dates along, so solutions keep their full time.
  "Around our meetings" never moves by itself: its dates are meetings.
- A vote that starts more than an hour late keeps its full length, and never less than 24 hours.
- From the start of the vote, `vote_plan` holds the closing time. `stage_plan` is not used for short issues.
- Nothing opens by itself.

## App rule, not contract rule

The contract does not know about the timetable, the dates or the agree rule. It takes `set_stage` from an author at
any time, one step at a time, and lets any author rewrite the property. Dates are checked against the reader's own
clock. An author with their own tools, or an older build of the app (which shows five steps), can move a short issue
on early. No contract and no node changes.

## The demo

Two issues in "Digital Rights Coalition" are on the short pathway: "School Apps That Track Pupils" (ready to open
solutions) and "Public Services That Only Work Online" (ready to start the vote). In the demo the ballot is a contract
of its own, filled when the demo is seeded: a solution added by hand never reaches it, on any demo issue, short or not.

## Where the code is

- `src/services/pathway/shortPath.ts`: the timetable, moving a date, the step shown, the agree rule (tests beside it,
  `npm run test:pathway`).
- `src/services/pathway/pendingTimetable.ts`, `components/initiative/PendingDates.tsx`: dates that were not saved yet.
- `src/services/contracts/timetable.ts`: the only place that writes the property.
- `src/services/pathway/progress.ts`, `moveEffects.ts`, `progressMessages.ts`: what the box says.
- Screens: `components/initiative/`, `pages/collaboration/IssuePage.tsx`, the create page and the feed cards.
- Words: keys `council.p.*` in `src/i18n/council/`.
