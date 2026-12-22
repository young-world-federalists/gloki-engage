# Pilot research tools

These scripts turn a finished pilot round into a dataset that opens in R. They need Node 22.18 or
newer and the repository, with its packages installed. They send nothing anywhere;
`export-round.mjs` reads the public result over the network, the others stay on your machine. What the research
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
| `proposals.csv` | draft on the ballot | Totals and rank under both methods |
| `ballots.csv` | counted ballot and draft | How people voted, by method, with no name attached and no link between methods |
| `paired.csv` | record a participant handed over | One person's two ballots side by side, survey answers, rough times, choices changed on return |
| `codebook.md` | | Every column, the survey wording and its source, how many people, what to keep in mind |
| `codebook.csv` | column | The same columns and survey items for a program: question and answers in three languages, right answer, source |

`paired.csv` is about people who agreed to share it. It is pseudonymous: a pattern of choices can be
matched to two unnamed ballots on the public ledger. Keep it as the consent text and your data policy
say. Do not commit real records or real tables to this repository.

## How to run

There are two steps after a round is published.

### 1. The round

```sh
node tools/pilot-research/export-round.mjs <link of the public result page> <round-export.json>
```

The link is the one people get after the result is published (`…/result/<node>/<publisher>/<record>`).
You can also give its three parts, separated by spaces. The script reads what anyone can read, the way
the public result page does: the public record, the texts and every public ballot. It opens and counts
the ballots on your machine, and stops when its count differs from the ledger's. It prints what it
could not fill in: co-signers are not on the public record, so `cosigners` is `null`. Fill them in by
hand from the organizer's page if you need them.

It needs `VITE_BALLOT_NETWORK`, the public setting that names the ballot boxes and the network that
opens the ballots. Ask whoever publishes the app for that line and put it in `.env.local` in the
repository, or in the environment.

**This script has not been run against a real node yet.** Its tests use a made-up node that answers in
the form of the real one, with ballots that are really sealed and opened. Try it on a rehearsal round
before you count on it.

### 2. The dataset

```sh
node tools/pilot-research/build-dataset.mjs <round-export.json> <records> <out folder> [withdrawn codes]
```

- `<round-export.json>`: the round, from step 1, or written by hand in the format below.
- `<records>`: the file your survey tool exports, or a folder of files. A CSV with other columns works
  as it is, with commas, semicolons or tabs, quoted or not. So does plain text or a mail, also when a
  program wrapped the record over several lines. A record text starts with `GLOKI-RECORD.2.` Export
  the full answers: some tools cut long cells, and a cut record cannot be repaired. Save a
  spreadsheet as CSV or text; `.xlsx` files are not read.
- `<out folder>`: the six files are written there. Files of the same name are replaced.
- `[withdrawn codes]`: a text file with one code on each line, as people send them. Capitals and the
  dash do not matter.

The script prints one line for every record it leaves out, and why: damaged in copying, made for
another round, agreed to a draft of the consent text, choices that do not fit the round, withdrawn,
or a code that came twice. A damaged record is named by its code when the code can still be read, so
you can ask for it again. The codebook counts what was received and what was left out. The script also
names the lines that hold no record, such as a header line or an answer left empty.

When the same record came twice, one copy is used. When one code came with different content, all of
its copies are left out, because nobody can tell which one is meant.

When a person withdraws, add the code to the list, run the script again, and delete the older tables.
Delete the record from the records file as well: the script does not change your files.

To make the sample again, after any change to the demo's sample round:

```sh
node tools/pilot-research/sample.mjs tools/pilot-research/sample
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
    { "id": 1, "title": "…", "cosigners": null, "text": "…" }   // a number when you know it; "text" may be left out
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
- how many answered the question about each ballot's rule correctly,
- how much effort people say each ballot took, and which method they prefer.

It cannot tell you whether the order of the ballots mattered, whether countries or languages
differ, or what caused what. It says nothing about other groups. Give counts beside percentages, and
say how many of the voters handed over a record.

## Missing values

A missing value is a word that says why it is missing:

| Word | Why |
|---|---|
| `not_shared` | The person did not agree to share this part |
| `not_answered` | They agreed to share survey answers and left this question out |
| `not_applicable` | There is nothing to give: no such ballot, or a question that was not in their survey |
| `not_recorded` | It was not noted, or the round export does not hold it |

Give R these words in `na.strings`, as below, and every column reads as the type the codebook names.
Leave `na.strings` out to read the reasons themselves as text.

## A start in R

Tau here is tau-b, which allows for ties. This snippet has not been run in R yet: R was not
installed where these tools were written.

```r
folder <- "tools/pilot-research/sample"
missing_codes <- c("not_shared", "not_answered", "not_applicable", "not_recorded")
load_table <- function(name) read.csv(file.path(folder, name), na.strings = missing_codes)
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

# How many knew each ballot's rule, and the effort they report.
colSums(paired[, c("knows_approval_right", "knows_quadratic_right")], na.rm = TRUE)
summary(paired[, c("effort_approval", "effort_quadratic")])

# Why answers are missing.
reasons <- read.csv(file.path(folder, "paired.csv"), colClasses = "character")
table(unlist(reasons)[unlist(reasons) %in% missing_codes])
```
