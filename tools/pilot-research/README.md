# Pilot research tools

These scripts turn a finished pilot round into a dataset that opens in R. They need Node 22.18 or
newer and the repository, with its packages installed. They send nothing anywhere. What the research
part may and may not do is written in [docs/PILOT.md](../../docs/PILOT.md) (decisions 11 to 13 and
"Research dataset").

**[sample/](./sample/) is made up.** Nobody voted. It shows the shape of the tables, so you can try
your analysis before the round. Every row there has `synthetic` set to `TRUE`. It is the finished
sample round the app shows at `?demo=true`: the same drafts, number of people and result
(`demo-round.mjs` turns the one into the other). The records in it, with their survey answers and
times, come from a seeded generator. A ballot you send in the demo yourself is not in the sample.

## The tables

| File | One row for each | What it is for |
|---|---|---|
| `round.csv` | round | Who could vote, how many did, which method decided, which draft won |
| `proposals.csv` | draft on the ballot | Totals and rank under both methods, co-signers |
| `ballots.csv` | counted ballot and draft | How people voted, by method, with no name attached and no link between methods |
| `paired.csv` | record a participant handed over | One person's two ballots side by side, survey answers, rough times |
| `codebook.md` | | Every column, the survey wording and its source, how many people, what to keep in mind |

`paired.csv` is about people who agreed to share it. It is pseudonymous: a pattern of choices can be
matched to two unnamed ballots on the public ledger. Keep it as the consent text and your data policy
say. Do not commit real records or real tables to this repository.

## How to run

```sh
node tools/pilot-research/build-dataset.mjs <round-export.json> <records> <out folder> [withdrawn codes]
```

- `<round-export.json>`: the round, in the format below.
- `<records>`: a text file with one record text on each line, or a folder of such files. A record
  text starts with `GLOKI-RECORD.1.`
- `<out folder>`: the five files are written there. Files of the same name are replaced.
- `[withdrawn codes]`: a text file with one code on each line, as people send them. Capitals and the
  dash do not matter.

The script prints one line for every record it leaves out, and why: damaged in copying, made for
another round, agreed to a draft of the consent text, ballots that do not fit the round, withdrawn,
or a code that came twice. When the same record came twice, one copy is used. When one code came
with different content, all of its copies are left out, because nobody can tell which one is meant.

When a person withdraws, add the code to the list, run the script again, and delete the older tables.
Delete the record from the records file as well: the script does not change your files.

To make the sample again, after any change to the demo's sample round:

```sh
node tools/pilot-research/sample.mjs
```

To test the tools:

```sh
node --test "tools/pilot-research/*.test.mjs"
```

## The input: `RoundExport`

```jsonc
{
  "format": "pilot-round-export",
  "v": 1,
  "synthetic": false,              // true for made-up data: every table is then marked
  "round": {
    "id": "0x…",                   // the round's issue contract, the same as in the records
    "title": "Which resolution do we take to the Congress?",
    "decides": "approval",         // or "quadratic"
    "credits": 100,
    "eligible": 21,                // people who could vote
    "closesAt": "2027-05-28T16:00:00Z"
  },
  "drafts": [                      // in ballot order, which is the order they were written in
    { "id": 1, "title": "…", "cosigners": 4, "text": "…" }   // "text" may be left out
  ],
  "ballots": {                     // every counted ballot; one value per draft, in the order of "drafts"
    "approval": [[1], [0]],        // 0 or 1
    "quadratic": [[7], [10]]       // votes from 0; the squares add up to at most the credits
  },
  "cast": { "approval": 2, "quadratic": 2 }   // may be left out when every ballot was counted
}
```

The script checks all of this and says in plain words what is wrong. The order of the ballots in the
export does not matter and is not kept.

## What this data can tell you

At 15 to 25 people this is a description of one round:

- whether the two methods put the drafts in the same order (Kendall's tau),
- how people spent their credits: spread out or on one draft, all or only some,
- whether each person's approvals agree with their own quadratic votes,
- how many people completed each ballot,
- which method people say they prefer, and how they rate the ballots.

It cannot tell you whether the order of the ballots mattered, whether countries, languages or devices
differ, or what caused what. It says nothing about other groups. Give counts beside percentages, and
say how many of the voters handed over a record.

## A start in R

Tau here is tau-b, which allows for ties. This snippet has not been run in R yet: R was not
installed where these tools were written.

```r
folder <- "tools/pilot-research/sample"
load_table <- function(name) read.csv(file.path(folder, name))
round_info <- load_table("round.csv")
proposals  <- load_table("proposals.csv")
ballots    <- load_table("ballots.csv")
paired     <- load_table("paired.csv")
if (any(round_info$synthetic)) message("SYNTHETIC DATA: not a finding")

# Do the two methods rank the drafts alike?
cor(proposals$approval_total, proposals$quadratic_total, method = "kendall")

# Credits spent on each quadratic ballot.
quadratic <- subset(ballots, method == "quadratic")
summary(as.vector(tapply(quadratic$value^2, quadratic$ballot, sum)))

# Within one person: take every pair of a draft they approved and a draft they did not.
# How often did the approved one get more votes, the same, or fewer?
approval_columns  <- grep("^approval_draft_", names(paired), value = TRUE)
quadratic_columns <- sub("^approval", "quadratic", approval_columns)
consistency <- function(i) {
  approved <- unlist(paired[i, approval_columns])
  votes    <- unlist(paired[i, quadratic_columns])
  if (anyNA(c(approved, votes))) return(c(more = NA, same = NA, fewer = NA))
  gap <- outer(votes[approved == 1], votes[approved == 0], "-")
  c(more = sum(gap > 0), same = sum(gap == 0), fewer = sum(gap < 0))
}
person <- as.data.frame(t(sapply(seq_len(nrow(paired)), consistency)))
person$share_more <- person$more / (person$more + person$same + person$fewer)
cbind(code = paired$code, person)

# How many completed each ballot, and which method people prefer.
round_info[, c("eligible", "approval_counted", "quadratic_counted")]
table(paired$prefer_method, useNA = "ifany")
```
