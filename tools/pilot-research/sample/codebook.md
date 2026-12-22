# Codebook

> **SYNTHETIC DATA. Nobody voted, nobody answered.** A program made these numbers up to show the shape of the tables. Nothing here is a finding. Every row has `synthetic` set to TRUE.

Round: Which resolution do we take to the World Federalist Movement Congress?

## What is in this folder

| Table | Rows | What it holds |
| --- | --- | --- |
| `round.csv` | 1 | One row: the round. |
| `proposals.csv` | 6 | One row for each draft on the ballot. |
| `ballots.csv` | 222 | One row for each counted ballot and draft, by method. No name is attached to a ballot. |
| `paired.csv` | 14 | One row for each record a participant handed over. The rows are sorted by their random code. |

The files are CSV as in RFC 4180, in UTF-8. A missing value is `NA`. Truth values are `TRUE` and `FALSE`. R’s `read.csv` needs no options.

## How many people

|  | Number |
| --- | --- |
| People who could vote | 21 |
| Counted ballots, approval (this method decides) | 19 |
| Counted ballots, quadratic | 18 |
| Records received | 14 |
| Records in paired.csv | 14 |
| Records with both ballots | 12 |
| Records with survey answers | 13 |

## What to keep in mind

- **The group is small.** 21 people could vote. One person can move any number here. Give counts, not only percentages.
- **The people in paired.csv chose to be there.** They may differ from those who voted and shared nothing. Say how many of the voters they are.
- **paired.csv is pseudonymous.** No name is attached, but a pattern of choices can be matched to two unnamed ballots, and in a small group one more detail can then point at a person. Treat the table as data about people. Do not publish it or pass it on without the consent text and the data policy allowing it.
- **Do not try to find out who is who**, and do not join ballots.csv across methods. The ballot numbers are not linked.
- **One method decided and the other did not.** People knew which. Their care may differ between the two.
- **Times and changes are rough.** They describe use of the screens, not thought.

**This data can support** a description of this one round: whether the two methods ranked the drafts alike, how credits were spent, whether people’s approvals agree with their own quadratic votes, how many people completed each ballot, and which method they say they prefer.

**This data cannot support** claims about the effect of the order of the ballots, about differences between countries, languages or devices, about causes, or about any group other than this one.

## round.csv

One row: the round.

| Column | Type | Values | Meaning |
| --- | --- | --- | --- |
| `synthetic` | TRUE/FALSE | TRUE, FALSE | TRUE when the data is made up. Never report rows marked TRUE as a finding. |
| `round_id` | text | `round:` and the address | The round’s address on the network. |
| `title` | text | any | The question that was decided. |
| `decides` | text | approval, quadratic | The method that decides, fixed before voting. |
| `credits` | whole number | 1 and up | Credits each person could spend on the quadratic ballot. A number of votes costs its square. |
| `eligible` | whole number | 1 and up | People who could vote. |
| `closes_at` | text | ISO 8601 | When voting closed. |
| `drafts` | whole number | 1 and up | Drafts on the ballot. |
| `approval_cast` | whole number | 0 and up | Ballots cast by the approval method. |
| `approval_counted` | whole number | 0 and up | Ballots counted by the approval method. All totals rest on these. |
| `quadratic_cast` | whole number | 0 and up | Ballots cast by the quadratic method. |
| `quadratic_counted` | whole number | 0 and up | Ballots counted by the quadratic method. All totals rest on these. |
| `winner_draft_id` | whole number | a draft_id | The draft that won under the deciding method and the tie rule. NA when no deciding ballot was counted. |
| `tie_broken_by` | text | none, comparison, earlier | `none`: no tie at the top. `comparison`: the other method’s totals broke it. `earlier`: the draft written earlier won. |
| `records` | whole number | 0 and up | Rows in paired.csv. |

## proposals.csv

One row for each draft on the ballot.

| Column | Type | Values | Meaning |
| --- | --- | --- | --- |
| `synthetic` | TRUE/FALSE | TRUE, FALSE | TRUE when the data is made up. Never report rows marked TRUE as a finding. |
| `draft_id` | whole number | 1 and up | The draft. The same number is used in every table. |
| `written_order` | whole number | 1 and up | Its place on the ballot, which is the order in which the drafts were begun. A revised draft keeps its place and gets a new, higher number. |
| `title` | text | any | Its title. |
| `cosigners` | whole number | 0 and up | People who co-signed it, its author not counted. |
| `approval_total` | whole number | 0 and up | Approvals it got. NA when no approval ballot was counted. |
| `approval_rank` | whole number | 1 and up | Its rank by approvals; 1 is the highest. Equal totals share a rank. |
| `quadratic_total` | whole number | 0 and up | Votes it got on the quadratic ballots, added up. NA when none was counted. |
| `quadratic_rank` | whole number | 1 and up | Its rank by quadratic votes; 1 is the highest. Equal totals share a rank. |
| `won` | TRUE/FALSE | TRUE, FALSE | Whether it won the round. |
| `text` | text | any | Its full text. NA when the export holds no texts. |

## ballots.csv

One row for each counted ballot and draft, by method. No name is attached to a ballot.

| Column | Type | Values | Meaning |
| --- | --- | --- | --- |
| `synthetic` | TRUE/FALSE | TRUE, FALSE | TRUE when the data is made up. Never report rows marked TRUE as a finding. |
| `method` | text | approval, quadratic | Which of the two ballots. |
| `ballot` | whole number | 1 and up | Number of the ballot within its method. It says nothing about the person or about when it was cast, and it is not linked across methods: ballot 7 of one method and ballot 7 of the other have nothing in common. |
| `draft_id` | whole number | a draft_id | The draft. |
| `value` | whole number | approval: 0, 1. quadratic: 0 and up | Approval: 1 when approved. Quadratic: votes given; the cost in credits is this number squared. |

## paired.csv

One row for each record a participant handed over. The rows are sorted by their random code.

| Column | Type | Values | Meaning |
| --- | --- | --- | --- |
| `synthetic` | TRUE/FALSE | TRUE, FALSE | TRUE when the data is made up. Never report rows marked TRUE as a finding. |
| `code` | text | 8 characters in two groups | Random code made on the person’s device. It is the handle for withdrawing the record. |
| `consent_version` | text | a version | The consent text the person agreed to. |
| `survey_version` | text | a version | The survey wording the person saw. |
| `ballot_order` | text | approval-first, quadratic-first | Which ballot the person was shown before the other. Drawn at random on the device. |
| `device` | text | phone, tablet, desktop | Kind of device, from the size of its window. |
| `language` | text | en, fr, sw | Language of the app when the record was made. |
| `shared_ballots` | TRUE/FALSE | TRUE, FALSE | Whether the person agreed to share both ballots. |
| `shared_survey` | TRUE/FALSE | TRUE, FALSE | Whether the person agreed to share survey answers. |
| `approval_draft_6` | whole number | 0, 1 | Approval ballot: 1 when draft 6 was approved. NA when not shared or not sent. |
| `approval_draft_2` | whole number | 0, 1 | Approval ballot: 1 when draft 2 was approved. NA when not shared or not sent. |
| `approval_draft_9` | whole number | 0, 1 | Approval ballot: 1 when draft 9 was approved. NA when not shared or not sent. |
| `approval_draft_4` | whole number | 0, 1 | Approval ballot: 1 when draft 4 was approved. NA when not shared or not sent. |
| `approval_draft_5` | whole number | 0, 1 | Approval ballot: 1 when draft 5 was approved. NA when not shared or not sent. |
| `approval_draft_7` | whole number | 0, 1 | Approval ballot: 1 when draft 7 was approved. NA when not shared or not sent. |
| `quadratic_draft_6` | whole number | 0 and up | Quadratic ballot: votes given to draft 6. NA when not shared or not sent. |
| `quadratic_draft_2` | whole number | 0 and up | Quadratic ballot: votes given to draft 2. NA when not shared or not sent. |
| `quadratic_draft_9` | whole number | 0 and up | Quadratic ballot: votes given to draft 9. NA when not shared or not sent. |
| `quadratic_draft_4` | whole number | 0 and up | Quadratic ballot: votes given to draft 4. NA when not shared or not sent. |
| `quadratic_draft_5` | whole number | 0 and up | Quadratic ballot: votes given to draft 5. NA when not shared or not sent. |
| `quadratic_draft_7` | whole number | 0 and up | Quadratic ballot: votes given to draft 7. NA when not shared or not sent. |
| `time_approval` | text | under-30s, 30s-2m, 2m-5m, over-5m | Rough time spent on the approval ballot. NA when ballots were not shared, or when the person agreed only after filling in the ballot. |
| `time_quadratic` | text | under-30s, 30s-2m, 2m-5m, over-5m | Rough time spent on the quadratic ballot. NA when ballots were not shared, or when the person agreed only after filling in the ballot. |
| `changes_approval` | whole number | 0 and up | Times a choice was changed on the approval ballot, as the ballot screen counts them. NA when ballots were not shared, or when the person agreed only after filling in the ballot. |
| `changes_quadratic` | whole number | 0 and up | Times a choice was changed on the quadratic ballot, as the ballot screen counts them. NA when ballots were not shared, or when the person agreed only after filling in the ballot. |
| `explainer_opened` | TRUE/FALSE | TRUE, FALSE | Whether the explanation of quadratic voting was opened. NA when ballots were not shared, or when the person agreed only after filling in the ballot. |
| `understood_approval` | whole number | 1 to 5 | Survey: “I understood how to use this ballot.” Asked about the approval ballot. NA when not shared or not answered. |
| `express_approval` | whole number | 1 to 5 | Survey: “This ballot let me express what I really think.” Asked about the approval ballot. NA when not shared or not answered. |
| `understood_quadratic` | whole number | 1 to 5 | Survey: “I understood how to use this ballot.” Asked about the quadratic ballot. NA when not shared or not answered. |
| `express_quadratic` | whole number | 1 to 5 | Survey: “This ballot let me express what I really think.” Asked about the quadratic ballot. NA when not shared or not answered. |
| `prefer_method` | text | approval, quadratic, none | Survey: “Which ballot would you want for a real decision?” NA when not shared or not answered. |
| `ease_overall` | whole number | 1 to 5 | Survey: “Overall, filling in my ballots was easy.” NA when not shared or not answered. |
| `app_easy` | whole number | 1 to 5 | Survey: “This app is easy to use.” NA when not shared or not answered. |
| `trust_unseen` | whole number | 1 to 5 | Survey: “I trust that nobody can see how I voted.” NA when not shared or not answered. |
| `accept_outcome` | whole number | 1 to 5 | Survey: “I accept the outcome as the group’s decision.” NA when not shared or not answered. |
| `process_fair` | whole number | 1 to 5 | Survey: “The process was fair.” NA when not shared or not answered. |
| `interview` | TRUE/FALSE | TRUE, FALSE | Whether the researchers may ask this person for an interview. How to reach them is not in this data. |

## The drafts

| draft_id | Title |
| --- | --- |
| 6 | A Parliamentary Assembly at the United Nations |
| 2 | A seat for future generations |
| 9 | Limit the veto in the Security Council |
| 4 | A global citizens’ initiative |
| 5 | An international anti-corruption court |
| 7 | Binding global rules for advanced AI |

## The survey

Version draft-1 is a draft. The researchers have not approved its wording. The Swahili has not been read by a native speaker.

Answers from 1 to 5 mean: 1 strongly disagree, 2 disagree, 3 neither agree nor disagree, 4 agree, 5 strongly agree. Every item could be skipped.

### Version draft-1

**`understood_approval`** (asked after sending the ballots, about the approval ballot)

- English: I understood how to use this ballot.
- French: J’ai compris comment utiliser ce bulletin.
- Swahili: Nilielewa jinsi ya kutumia karatasi hii ya kura.
- Source: Written for this pilot. Not a published scale.

**`express_approval`** (asked after sending the ballots, about the approval ballot)

- English: This ballot let me express what I really think.
- French: Ce bulletin m’a permis d’exprimer ce que je pense vraiment.
- Swahili: Karatasi hii ya kura iliniwezesha kueleza ninachofikiri kwa kweli.
- Source: Written for this pilot. Not a published scale.

**`understood_quadratic`** (asked after sending the ballots, about the quadratic ballot)

- English: I understood how to use this ballot.
- French: J’ai compris comment utiliser ce bulletin.
- Swahili: Nilielewa jinsi ya kutumia karatasi hii ya kura.
- Source: Written for this pilot. Not a published scale.

**`express_quadratic`** (asked after sending the ballots, about the quadratic ballot)

- English: This ballot let me express what I really think.
- French: Ce bulletin m’a permis d’exprimer ce que je pense vraiment.
- Swahili: Karatasi hii ya kura iliniwezesha kueleza ninachofikiri kwa kweli.
- Source: Written for this pilot. Not a published scale.

**`prefer_method`** (asked after sending the ballots)

- English: Which ballot would you want for a real decision?
- French: Quel bulletin voudriez-vous pour une vraie décision ?
- Swahili: Ungependa kura ya aina gani kwa uamuzi halisi?
- Answers: `approval` Approval voting; `quadratic` Quadratic voting; `none` No preference
- Source: Written for this pilot. Not a published scale.

**`ease_overall`** (asked after sending the ballots)

- English: Overall, filling in my ballots was easy.
- French: Dans l’ensemble, remplir mes bulletins a été facile.
- Swahili: Kwa ujumla, kujaza kura zangu kulikuwa rahisi.
- Source: Adapted from the Single Ease Question (Sauro and Dumas, 2009). The original asks how difficult or easy a task was, on seven points from very difficult to very easy. Here it is a statement on the five-point agreement scale of the other items, so its values cannot be compared with published scores.

**`app_easy`** (asked after sending the ballots)

- English: This app is easy to use.
- French: Cette application est facile à utiliser.
- Swahili: Programu hii ni rahisi kutumia.
- Source: The ease-of-use item of the UMUX-Lite (Lewis, Utesch and Maher, 2013), here on five points where the original uses seven. The other UMUX-Lite item is not asked, so no UMUX-Lite score can be computed.

**`trust_unseen`** (asked after sending the ballots)

- English: I trust that nobody can see how I voted.
- French: J’ai confiance : personne ne peut voir comment j’ai voté.
- Swahili: Nina imani kwamba hakuna anayeweza kuona jinsi nilivyopiga kura.
- Source: Written for this pilot. Not a published scale.

**`accept_outcome`** (asked after the result)

- English: I accept the outcome as the group’s decision.
- French: J’accepte le résultat comme la décision du groupe.
- Swahili: Nakubali matokeo kama uamuzi wa kikundi.
- Source: Written for this pilot. Not a published scale.

**`process_fair`** (asked after the result)

- English: The process was fair.
- French: Le déroulement a été équitable.
- Swahili: Mchakato ulikuwa wa haki.
- Source: Written for this pilot. Not a published scale.
