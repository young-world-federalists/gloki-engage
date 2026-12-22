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

The files are CSV as in RFC 4180, in UTF-8. Truth values are `TRUE` and `FALSE`. `codebook.csv` holds this codebook’s columns and survey items for a program to read.

A missing value is a word that says why it is missing. In R, name these words in `na.strings` (README.md), and every column reads as the type given here.

| Word | Why the value is missing |
| --- | --- |
| `not_shared` | The person did not agree to share this part. |
| `not_answered` | The person agreed to share survey answers and left this question out. |
| `not_applicable` | There is nothing to give: no such ballot was sent or counted, or the question was not in the survey this person saw. |
| `not_recorded` | It was not noted: the person agreed only after filling in the ballot, or the round export does not hold it. |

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
- **Times are rough, and reading comes with whichever ballot is shown before the other.** They describe use of the screens, not thought.
- **The survey is untested.** The source of each item says whether it comes from a published scale. The order of the questions and answers is fixed, not drawn at random.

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
| `winner_draft_id` | whole number | a draft_id | The draft that won under the deciding method and the tie rule. Missing when no deciding ballot was counted. |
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
| `cosigners` | whole number | 0 and up | People who co-signed it, its author not counted. The public record does not hold it, so it is missing unless it was filled in from the organizer’s page. |
| `approval_total` | whole number | 0 and up | Approvals it got. |
| `approval_rank` | whole number | 1 and up | Its rank by approvals; 1 is the highest. Equal totals share a rank. |
| `quadratic_total` | whole number | 0 and up | Votes it got on the quadratic ballots, added up. |
| `quadratic_rank` | whole number | 1 and up | Its rank by quadratic votes; 1 is the highest. Equal totals share a rank. |
| `won` | TRUE/FALSE | TRUE, FALSE | Whether it won the round. |
| `text` | text | any | Its full text. |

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
| `ballot_order` | text | approval-first, quadratic-first | Which ballot the person was shown before the other. Drawn at random on the device. The time of that ballot also holds the time spent reading the drafts. |
| `language` | text | en, fr, sw | Language of the app when the record was made. |
| `shared_ballots` | TRUE/FALSE | TRUE, FALSE | Whether the person agreed to share both ballots. |
| `shared_survey` | TRUE/FALSE | TRUE, FALSE | Whether the person agreed to share survey answers. |
| `approval_draft_6` | whole number | 0, 1 | Approval ballot: 1 when draft 6 was approved. |
| `approval_draft_2` | whole number | 0, 1 | Approval ballot: 1 when draft 2 was approved. |
| `approval_draft_9` | whole number | 0, 1 | Approval ballot: 1 when draft 9 was approved. |
| `approval_draft_4` | whole number | 0, 1 | Approval ballot: 1 when draft 4 was approved. |
| `approval_draft_5` | whole number | 0, 1 | Approval ballot: 1 when draft 5 was approved. |
| `approval_draft_7` | whole number | 0, 1 | Approval ballot: 1 when draft 7 was approved. |
| `quadratic_draft_6` | whole number | 0 and up | Quadratic ballot: votes given to draft 6. |
| `quadratic_draft_2` | whole number | 0 and up | Quadratic ballot: votes given to draft 2. |
| `quadratic_draft_9` | whole number | 0 and up | Quadratic ballot: votes given to draft 9. |
| `quadratic_draft_4` | whole number | 0 and up | Quadratic ballot: votes given to draft 4. |
| `quadratic_draft_5` | whole number | 0 and up | Quadratic ballot: votes given to draft 5. |
| `quadratic_draft_7` | whole number | 0 and up | Quadratic ballot: votes given to draft 7. |
| `time_approval` | text | under-30s, 30s-2m, 2m-5m, over-5m | Rough time spent on the approval ballot. When this ballot came before the other (ballot_order), it includes reading the drafts, so compare only ballots in the same place. |
| `time_quadratic` | text | under-30s, 30s-2m, 2m-5m, over-5m | Rough time spent on the quadratic ballot. When this ballot came before the other (ballot_order), it includes reading the drafts, so compare only ballots in the same place. |
| `returns_approval` | whole number | 0 and up | Times the person went back to the approval ballot from the last check before sending. |
| `returns_quadratic` | whole number | 0 and up | Times the person went back to the quadratic ballot from the last check before sending. |
| `edited_approval` | TRUE/FALSE | TRUE, FALSE | Whether the person changed a choice on the approval ballot when they came back to it after seeing both ballots. The choices in this table are the final ones; the earlier ones are not recorded. |
| `edited_quadratic` | TRUE/FALSE | TRUE, FALSE | Whether the person changed a choice on the quadratic ballot when they came back to it after seeing both ballots. The choices in this table are the final ones; the earlier ones are not recorded. |
| `explainer_opened` | TRUE/FALSE | TRUE, FALSE | Whether the explanation of quadratic voting was opened. |
| `knows_approval` | text | third, one, three, not_sure | Survey: “You approve three drafts. What does each of them get from you?” Asked about the approval ballot. |
| `knows_approval_right` | TRUE/FALSE | TRUE, FALSE | Whether knows_approval is the right answer, `one`. “I am not sure” counts as FALSE. |
| `express_approval` | whole number | 1 to 5 | Survey: “This ballot let me express what I really think.” Asked about the approval ballot. |
| `effort_approval` | whole number | 1 to 9 | Survey: “How much mental effort did it take you to fill in this ballot?” Asked about the approval ballot. |
| `knows_quadratic` | text | three, six, nine, not_sure | Survey: “What do 3 votes for one draft cost?” Asked about the quadratic ballot. |
| `knows_quadratic_right` | TRUE/FALSE | TRUE, FALSE | Whether knows_quadratic is the right answer, `nine`. “I am not sure” counts as FALSE. |
| `express_quadratic` | whole number | 1 to 5 | Survey: “This ballot let me express what I really think.” Asked about the quadratic ballot. |
| `effort_quadratic` | whole number | 1 to 9 | Survey: “How much mental effort did it take you to fill in this ballot?” Asked about the quadratic ballot. |
| `prefer_method` | text | approval, quadratic, none | Survey: “For the next decision like this, which way of voting would you want?” |
| `most_wanted` | text | a draft_id, none | Survey: “Which draft did you most want to win?” |
| `app_needs` | whole number | 1 to 7 | Survey: “This app’s capabilities meet my requirements.” |
| `app_easy` | whole number | 1 to 7 | Survey: “This app is easy to use.” |
| `trust_unseen` | whole number | 1 to 5 | Survey: “Nobody else can find out how I voted.” |
| `trust_count` | whole number | 1 to 5 | Survey: “The ballots will be counted correctly.” |
| `accept_outcome` | whole number | 1 to 5 | Survey: “I accept the outcome as the group’s decision.” Asked after the result. |
| `support_outcome` | whole number | 1 to 5 | Survey: “I am willing to support the chosen text, even if my own preferred draft lost.” Asked after the result. |
| `fair_voice` | whole number | 1 to 5 | Survey: “I was able to express my views during this round.” Asked after the result. |
| `fair_equal` | whole number | 1 to 5 | Survey: “The rules of this round were applied to everyone in the same way.” Asked after the result. |
| `prefer_method_after` | text | approval, quadratic, none | Survey: “For the next decision like this, which way of voting would you want?” Asked after the result. |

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

Version draft-2 is a draft. The researchers have not approved its wording. The Swahili has not been read by a native speaker.

Every item could be skipped. The scales:

- `agree5`: 1 strongly disagree; 2 disagree; 3 neither agree nor disagree; 4 agree; 5 strongly agree
- `agree7`: 1 strongly disagree; 2 disagree; 3 somewhat disagree; 4 neither agree nor disagree; 5 somewhat agree; 6 agree; 7 strongly agree
- `effort9`: 1 very, very low effort; 2 very low effort; 3 low effort; 4 rather low effort; 5 neither low nor high effort; 6 rather high effort; 7 high effort; 8 very high effort; 9 very, very high effort

### Version draft-2

**`knows_approval`** (asked after sending the ballots, about the approval ballot)

- English: You approve three drafts. What does each of them get from you?
- French: Vous approuvez trois projets. Que reçoit chacun d’eux de votre part ?
- Swahili: Unaidhinisha rasimu tatu. Kila moja inapata nini kutoka kwako?
- Answers: `third` A third of an approval; `one` One full approval; `three` Three approvals; `not_sure` I am not sure
- Right answer: `one`
- Source: Own item, untested.

**`express_approval`** (asked after sending the ballots, about the approval ballot)

- English: This ballot let me express what I really think.
- French: Ce bulletin m’a permis d’exprimer ce que je pense vraiment.
- Swahili: Karatasi hii ya kura iliniwezesha kueleza ninachofikiri kweli.
- Answers: scale `agree5`
- Source: Own item, untested.

**`effort_approval`** (asked after sending the ballots, about the approval ballot)

- English: How much mental effort did it take you to fill in this ballot?
- French: Quel effort mental avez-vous fourni pour remplir ce bulletin ?
- Swahili: Ulitumia juhudi kiasi gani za akili kujaza karatasi hii ya kura?
- Answers: scale `effort9`
- Source: Adapted from the nine-point mental effort rating of Paas (1992, Journal of Educational Psychology). The question names the ballot in place of the original’s learning task. The French and Swahili are own translations, untested.

**`knows_quadratic`** (asked after sending the ballots, about the quadratic ballot)

- English: What do 3 votes for one draft cost?
- French: Combien coûtent 3 voix pour un même projet ?
- Swahili: Kura 3 kwa rasimu moja zinagharimu kiasi gani?
- Answers: `three` 3 credits; `six` 6 credits; `nine` 9 credits; `not_sure` I am not sure
- Right answer: `nine`
- Source: Own item, untested. The ballot’s own page states the answer.

**`express_quadratic`** (asked after sending the ballots, about the quadratic ballot)

- English: This ballot let me express what I really think.
- French: Ce bulletin m’a permis d’exprimer ce que je pense vraiment.
- Swahili: Karatasi hii ya kura iliniwezesha kueleza ninachofikiri kweli.
- Answers: scale `agree5`
- Source: Own item, untested.

**`effort_quadratic`** (asked after sending the ballots, about the quadratic ballot)

- English: How much mental effort did it take you to fill in this ballot?
- French: Quel effort mental avez-vous fourni pour remplir ce bulletin ?
- Swahili: Ulitumia juhudi kiasi gani za akili kujaza karatasi hii ya kura?
- Answers: scale `effort9`
- Source: Adapted from the nine-point mental effort rating of Paas (1992, Journal of Educational Psychology). The question names the ballot in place of the original’s learning task. The French and Swahili are own translations, untested.

**`prefer_method`** (asked after sending the ballots)

- English: For the next decision like this, which way of voting would you want?
- French: Pour la prochaine décision de ce type, quelle façon de voter voudriez-vous ?
- Swahili: Kwa uamuzi ujao kama huu, ungependa njia gani ya kupiga kura?
- Answers: `approval` Approval voting; `quadratic` Quadratic voting; `none` No preference
- Source: Own item, untested.

**`most_wanted`** (asked after sending the ballots)

- English: Which draft did you most want to win?
- French: Quel projet souhaitiez-vous le plus voir gagner ?
- Swahili: Ulitaka rasimu gani ishinde zaidi ya nyingine?
- Answers: the `draft_id` of a draft on the ballot; `none` No one draft more than the others
- Source: Own item, untested. Asked before the result is known, as a benchmark for both rankings.

**`app_needs`** (asked after sending the ballots)

- English: This app’s capabilities meet my requirements.
- French: Les fonctions de cette application répondent à mes besoins.
- Swahili: Uwezo wa programu hii unakidhi mahitaji yangu.
- Answers: scale `agree7`
- Source: The UMUX-Lite (Lewis, Utesch and Maher, 2013), both items on the original seven points, with “this app” for “this system”. Its score is (needs + ease − 2) × 100 / 12 with app_needs and app_easy. The middle points’ words are ours; the original names only the ends. The French and Swahili are own translations, untested.

**`app_easy`** (asked after sending the ballots)

- English: This app is easy to use.
- French: Cette application est facile à utiliser.
- Swahili: Programu hii ni rahisi kutumia.
- Answers: scale `agree7`
- Source: The UMUX-Lite (Lewis, Utesch and Maher, 2013), both items on the original seven points, with “this app” for “this system”. Its score is (needs + ease − 2) × 100 / 12 with app_needs and app_easy. The middle points’ words are ours; the original names only the ends. The French and Swahili are own translations, untested.

**`trust_unseen`** (asked after sending the ballots)

- English: Nobody else can find out how I voted.
- French: Personne d’autre ne peut savoir comment j’ai voté.
- Swahili: Hakuna mtu mwingine anayeweza kujua jinsi nilivyopiga kura.
- Answers: scale `agree5`
- Source: Own item, untested.

**`trust_count`** (asked after sending the ballots)

- English: The ballots will be counted correctly.
- French: Les bulletins seront comptés correctement.
- Swahili: Kura zitahesabiwa kwa usahihi.
- Answers: scale `agree5`
- Source: Own item, untested.

**`accept_outcome`** (asked after the result)

- English: I accept the outcome as the group’s decision.
- French: J’accepte le résultat comme la décision du groupe.
- Swahili: Nakubali matokeo kama uamuzi wa kikundi.
- Answers: scale `agree5`
- Source: Own item, untested.

**`support_outcome`** (asked after the result)

- English: I am willing to support the chosen text, even if my own preferred draft lost.
- French: Je veux bien soutenir le texte choisi, même si le projet que je préférais a perdu.
- Swahili: Niko tayari kuunga mkono maandishi yaliyochaguliwa, hata kama rasimu niliyoipendelea ilishindwa.
- Answers: scale `agree5`
- Source: Own item, untested. Read it together with most_wanted.

**`fair_voice`** (asked after the result)

- English: I was able to express my views during this round.
- French: J’ai pu exprimer mon point de vue pendant ce tour.
- Swahili: Niliweza kutoa maoni yangu wakati wa raundi hii.
- Answers: scale `agree5`
- Source: Adapted from the procedural justice items of Colquitt (2001, Journal of Applied Psychology), here a statement on five points of agreement where the original asks a question about extent, so values cannot be compared with published ones. The French and Swahili are own translations, untested.

**`fair_equal`** (asked after the result)

- English: The rules of this round were applied to everyone in the same way.
- French: Les règles de ce tour ont été appliquées à tout le monde de la même façon.
- Swahili: Kanuni za raundi hii zilitumika kwa kila mtu kwa njia ileile.
- Answers: scale `agree5`
- Source: Adapted from the procedural justice items of Colquitt (2001, Journal of Applied Psychology), here a statement on five points of agreement where the original asks a question about extent, so values cannot be compared with published ones. The French and Swahili are own translations, untested.

**`prefer_method_after`** (asked after the result)

- English: For the next decision like this, which way of voting would you want?
- French: Pour la prochaine décision de ce type, quelle façon de voter voudriez-vous ?
- Swahili: Kwa uamuzi ujao kama huu, ungependa njia gani ya kupiga kura?
- Answers: `approval` Approval voting; `quadratic` Quadratic voting; `none` No preference
- Source: Own item, untested. The question of prefer_method, asked again.
