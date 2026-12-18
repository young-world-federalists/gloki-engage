# fr / sw native-speaker review — candidate list

**Status:** open · **Owner:** (assign a native fr + a native sw reviewer) · **Created:** Batch 14 (2026-06-14)
· **Last verified against HEAD `5e96d20`:** 2026-07-05 / S21 (parity OK, fr = sw = 1126 keys; stale references
struck through — see the Reviewer quick-start below)

The French and Swahili UI overlays (`src/i18n/fr.ts`, `src/i18n/sw.ts`) were **model-translated**.
They are live, verified for layout (360px, light + dark, no `{token}` artifacts) and at **full key +
`{var}` parity** with each other. What they have **not** had is a human native-speaker pass for register,
idiom, and civic-vocabulary consistency. This doc is the **scoped** worklist for that pass — it lists the
least-reviewed key families and the specific concern per family, rather than dumping all ~859 keys.

> Scope note: this is *not* a request to rewrite the overlays wholesale. They read correctly. The goal is a
> targeted polish pass on the families below plus the two cross-cutting decisions (sw vocab consistency, fr
> register). If a string here is already good, leave it.

---

## Reviewer quick-start — read this first

**Verified against `ui` HEAD `5e96d20` (2026-07-05, S21):** key parity is clean — `fr.ts` and `sw.ts` each hold
**1126 keys** with identical key sets and matching `{var}` tokens (`RESULT: PARITY OK`). `en.ts` is the small
70-key base; everything else is the inline-default fallback (see Ground rule 3). The families below were
auto-checked against HEAD: every key the worklist still asks you to review **exists in the live overlays**,
*except* the small set of keys retired since this doc was first written — those are now struck through and
labelled **[removed]** / **[relocated]** inline so you don't hunt for them.

**Where to spend your time (highest signal first):**

1. **The two cross-cutting decisions** (bottom of this doc) are the most leveraged — decide each *once*,
   then apply consistently:
   - **sw — one term per concept** (Cross-cutting decision 1). The biggest machine-translation risk. Confirm
     the canonical-term table, with special attention to the **Suluhisho** noun-class concord (the Wave 2a
     lexical swap that may have left wrong agreement).
   - **fr — register & inclusive writing** (Cross-cutting decision 2): confirm **vous** throughout, and pick
     one house style for *écriture inclusive* (currently standard forms, no midpoints).
2. **Swahili noun-class agreement** — the recurring error class. Concentrated in: `communities.*`
   (jumuiya / mpango concord), the three `*.howItWorks` subject prefixes, `stage.pipelineOverview`,
   `mechanisms.approval.*` + `mechanisms.qv.*` (the *suluhisho* concord), and
   `problems.thresholdHintShort`.
3. **The named S6 doubts** (Session 6 section): sw `mandate.card.viewLess` = *Tazama chache* ("see fewer"
   for a collapse control), sw `mandate.card.jurisdictionLabel` = *Mamlaka* (authority vs. territory), and
   the fr `mandate.card.reachNote` phrasing/apostrophe.
4. Everything else is per-family polish — work top-to-bottom through the sections as time allows.

**Keys retired since this list was written (do NOT review — they no longer exist):**

| cited key(s) | status |
|---|---|
| `dashboard.stage.{proposals,vote}.desc`, `dashboard.proposals.summary.*` | **[removed]** — the dashboard pipeline view was retired |
| `pipeline.hint.{proposals,vote}` | **[removed]** — PipelineView deleted |
| `currency.explainerBody1` | **[removed]** |
| `country.quickAdd` | **[removed]** — only `country.add` / `country.remove` / `country.other` remain |
| `region.*` (africa/asia/americas/europe/oceania) | **[relocated]** — continent labels now live in `src/utils/regions.ts` as data, not i18n keys; the only live region-label key is `mechanisms.qv.regionOther` |
| `discussionFlow.category.solutions` | **[superseded]** — review `deliberation.category.solutions` instead (= fr *Idées* / sw *Mawazo* / en *Ideas*); it still exists and carries the "Ideas" category |

> To re-verify parity after any edit, run the scanner (recreate it per Ground rule 4 if missing) and confirm
> `RESULT: PARITY OK`.

---

## Ground rules for the reviewer (do not break these)

1. **Keep fr and sw at identical key sets.** Never add a key to one without the other. The two overlays
   must stay parallel.
2. **Never change the `{var}` tokens** inside a string (e.g. `{error}`, `{count}`, `{name}`). They are
   interpolation slots — the surrounding words may move around them, but the token text must stay exactly
   `{error}` etc., and every token present in a string must remain present.
3. **Don't worry about English.** `en.ts` intentionally does **not** contain most feature keys — English is
   the inline default in each component, resolved via the `active → en → inline default → key` fallback in
   `src/i18n/index.ts`. So you are editing **only** `fr.ts` and `sw.ts`. The "Intended meaning" column
   below is the English gloss to translate against.
4. **After editing, re-run the parity scanner** and confirm `RESULT: PARITY OK`:
   ```
   node /tmp/i18ncheck_b12.mjs "$(pwd)"
   ```
   (If `/tmp` was cleared, the scanner is trivial to recreate — it parses single-line `'key': 'value'`
   entries from `en/fr/sw.ts`, diffs the fr↔sw key sets, and compares the `{var}` set per shared key.)
5. **Then layout-check** the touched screens at 360px in `fr` and `sw` (`localStorage.setItem('gloki.locale','fr')`,
   reload). Longer strings must not clip or overflow buttons.

---

## Priority families (newest, least-reviewed — Batch 12 + Batch 13 additions)

### ⚑ Proposals → **Solutions** rename (Wave 2a, 2026-06-20) — sw needs an agreement pass

The "Proposals" pipeline stage was relabelled **Solutions** app-wide (label-only; the contract id /
stage key stays `proposals`). Per-locale terms, **decided by Eston 2026-06-20**:

- **fr** → **Solutions** (clean noun swap; "Propositions" → "Solutions").
- **sw** → **Suluhisho** (Eston chose *Suluhisho* over *Suluhu*). ⚠️ **This was a lexical swap**
  (`Mapendekezo`/`pendekezo` → `Suluhisho`) that preserved the surrounding words, so **noun-class
  agreement may now be wrong** and needs a native fix. Examples to check: `dashboard.stage.proposals.desc`
  ("Suluhisho **yanawasilishwa**…"), `mechanisms.approval.noResults` ("Suluhisho **za** kuonyesha…"),
  `mechanisms.qv.*`. `mandate.recapPropose*` already used the **zi-/za-** concord for *suluhisho* — make
  the rest consistent with whichever class is correct.
- Affected keys (live): `nav.proposals`, `stage.proposals`, `home.proposals`, `stagefeed.{sample.proposals,
  proposals.info, discussion.info, vote.info}`, `initiative.stages.{proposals,vote,mandate}.desc`,
  `deliberation.proposals.error`, `mechanisms.approval.*`, `mechanisms.qv.*` (the votable-item words), plus
  the `createCommunity.why.mandates.body` prose mention.
- ~~`dashboard.stage.{proposals,vote}.desc`, `dashboard.proposals.summary.*`,
  `pipeline.hint.{proposals,vote}`, `currency.explainerBody1`~~ **[removed]** — these were retired with the
  dashboard pipeline view; skip them.
- **Category collision:** the discussion-board "Solutions" *category* was renamed to avoid clashing with
  the stage — **fr Idées · sw Mawazo · en Ideas** (`deliberation.category.solutions`; the old
  `discussionFlow.category.solutions` duplicate is **[removed]**; internal key stays `solutions`). Confirm
  *Mawazo* reads as "Ideas".
- **Intentionally NOT renamed** (stay `pendekezo`/`proposition`): the **Merge** feature
  (`deliberation.merge.*`, `collab.tabMerges`), `collab.tabSuggestions` (edit *suggestions*), and the
  *propose* verb (`pendekeza`, `proposer`). Confirm these read as distinct from the Solutions stage.

### `join.*` — the Join-a-Community screen (Batch 13, 14 keys)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `join.intro` | Pour rejoindre une communauté, demandez à un membre de partager son QR code d'invitation ou son identifiant JSON. Vous pouvez scanner le code ou coller le JSON ci-dessous. | Ili kujiunga na jumuiya, mwombe mwanachama ashiriki msimbo wa QR wa mwaliko au kitambulisho cha JSON. Unaweza kuchanganua msimbo au kubandika JSON hapa chini. | To join a community, ask a member to share their invite QR code or JSON ID. You can scan the code or paste the JSON below. |
| `join.scannerPlaceholder` | Espace réservé du scanner de QR code | Nafasi ya kichanganuzi cha msimbo wa QR | QR code scanner placeholder |
| `join.scanQr` | Scanner le QR code | Changanua msimbo wa QR | Scan QR Code |
| `join.joining` | Connexion… En attente de confirmation | Inajiunga… Inasubiri uthibitisho | Joining… Waiting for confirmation |
| `join.resetting` | Réinitialisation… | Inaweka upya… | Resetting… |
| `join.cta` | Rejoindre la communauté | Jiunge na jumuiya | Join community |
| `join.manualTitle` | Saisie manuelle | Kuweka kwa mikono | Manual input |
| `join.manualHelp` | Collez l'identifiant JSON de la communauté qui vous a été partagé. Il doit contenir trois champs : | Bandika kitambulisho cha JSON cha jumuiya ulichoshirikiwa. Kinapaswa kuwa na sehemu tatu: | Paste the community JSON ID shared with you. It must contain three fields: |
| `join.credentialsLabel` | Identifiants de la communauté (JSON) | Vitambulisho vya jumuiya (JSON) | Community credentials (JSON) |
| `join.successTitle` | Communauté rejointe avec succès ! | Umejiunga na jumuiya kwa mafanikio! | Joined community successfully! |
| `join.successBody` | Vous pouvez maintenant accéder à la communauté depuis votre page Communautés. | Sasa unaweza kufikia jumuiya kutoka ukurasa wako wa Jumuiya. | You can now access the community from your Communities page. |
| `join.invalidTitle` | Données de QR code non valides | Data ya msimbo wa QR si sahihi | Invalid QR code data |
| `join.invalidBody` | Les données scannées ne contiennent pas d'identifiants de communauté valides. | Data iliyochanganuliwa haina vitambulisho halali vya jumuiya. | The scanned data doesn't contain valid community credentials. |
| `join.failed` | Impossible de rejoindre cette communauté : {error} | Imeshindwa kujiunga na jumuiya hii: {error} | Couldn't join this community: {error} |

**Specific concerns flagged at handback:**
- fr `join.scannerPlaceholder` — "Espace réservé du scanner de QR code" is faithful but clunky; a native may
  prefer something shorter (e.g. "Zone de scan du QR code").
- sw `join.manualTitle` — "Kuweka kwa mikono" (lit. "to place by hand") — confirm this reads naturally for
  "manual input" vs. an alternative like "Kuingiza mwenyewe".

### `identityCard.*` — the ID-card dialog chrome (Batch 13, 4 keys)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `identityCard.title` | Carte d'identité | Kadi ya utambulisho | Identity card |
| `identityCard.generating` | Génération… | Inatengeneza… | Generating… |
| `identityCard.download` | Télécharger la carte | Pakua kadi | Download card |
| `identityCard.pdfError` | Impossible de générer le PDF : {error} | Imeshindwa kutengeneza PDF: {error} | Couldn't generate PDF: {error} |

> Note: the **downloadable credential card itself** (`IdentityCardSVG.tsx`) is deliberately kept in
> canonical English (Batch 14 decision) — it is **out of scope** for this pass.

### `identityTrust.*` — the Identity & Trust page (Batch 13, 5 keys)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `identityTrust.title` | Identité et confiance | Utambulisho na uaminifu | Identity & Trust |
| `identityTrust.nonMember` | Vous devez être membre de cette communauté pour accéder aux fonctionnalités d'identité. | Lazima uwe mwanachama wa jumuiya hii ili kufikia vipengele vya utambulisho. | You must be a member of this community to access identity features. |
| `identityTrust.intro` | Gloki utilise une toile de confiance pour vérifier les membres de la communauté. En scannant les QR codes des autres et en confirmant leur identité réelle, vous renforcez le réseau de confiance au sein de votre communauté. Plus vous avez de connexions vérifiées, plus la base démocratique de votre communauté est solide. | Gloki hutumia mtandao wa uaminifu kuthibitisha wanachama wa jumuiya. Kwa kuchanganua misimbo ya QR ya kila mmoja na kuthibitisha utambulisho halisi, unaimarisha mtandao wa uaminifu ndani ya jumuiya yako. Kadri unavyokuwa na miunganisho zaidi iliyothibitishwa, ndivyo msingi wa kidemokrasia wa jumuiya yako unavyoimarika. | Gloki uses a web of trust to verify community members. By scanning others' QR codes and confirming their real identity, you strengthen the trust network within your community. The more verified connections you have, the stronger your community's democratic foundation. |
| `identityTrust.myIdCard` | Ma carte d'identité | Kadi yangu | My ID card |
| `identityTrust.scanMember` | Scanner un membre | Changanua mwanachama | Scan member |

**Specific concern:** `identityTrust.intro` is the longest civic paragraph in either overlay and the most
worth a careful read — it sets the tone for the whole trust feature. Check that "toile de confiance" /
"mtandao wa uaminifu" (web of trust) is the term you want, and that "base démocratique" / "msingi wa
kidemokrasia" reads well.

### `collab.flow.*` / `collab.group.*` / `collab.template.*` — collaboration picker (Batch 12)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `collab.flow.approval` | Vote d'approbation | Kupiga kura ya idhini | Approval vote |
| `collab.flow.quadratic` | Vote quadratique | Kupiga kura ya quadratic | Quadratic vote |
| `collab.flow.concerns` | Résolution des préoccupations | Utatuzi wa wasiwasi | Concerns resolution |
| `collab.flow.discussion` | Discussion | Majadiliano | Discussion |
| `collab.flow.roles` | Attribution des rôles | Ugawaji wa majukumu | Role assignment |
| `collab.group.decisionMaking` | Prise de décision | Kufanya maamuzi | Decision-making |
| `collab.group.teamwork` | Travail d'équipe | Kazi ya pamoja | Teamwork |
| `collab.group.planning` | Planification | Kupanga | Planning |
| `collab.template.discuss.label` | Discussion ouverte | Majadiliano ya wazi | Open discussion |
| `collab.template.discuss.description` | Un espace de dialogue communautaire et de décisions partagées | Nafasi ya mazungumzo ya jumuiya na maamuzi ya pamoja | A space for community dialogue and shared decisions |
| `collab.template.project.label` | Projet communautaire | Mradi wa jumuiya | Community project |
| `collab.template.project.description` | Attribuez des rôles et gardez la conversation au même endroit | Gawa majukumu na uweke mazungumzo mahali pamoja | Assign roles and keep the conversation in one place |
| `collab.template.custom.label` | Espace personnalisé | Nafasi maalum ya kazi | Custom workspace |
| `collab.template.custom.description` | Commencez à vide et ajoutez les outils dont votre communauté a besoin | Anza wazi na uongeze zana ambazo jumuiya yako inahitaji | Start empty and add the tools your community needs |

**Specific concern:** these are the civic-action labels users pick from when starting a collaboration —
worth confirming they read like natural product labels, not literal translations. sw
`collab.flow.quadratic` keeps the English loanword "quadratic" — confirm that's acceptable (it is a
technical term of art; there may be no better Swahili rendering).

### `community.reset*` — reset-demo confirmation (Batch 12)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `community.resetTitle` | Réinitialiser la démo ? | Anzisha upya demo? | Reset the demo? |
| `community.resetBody` | Cela efface toutes les interactions de démo et restaure l'état initial. | Hii itafuta mwingiliano wote wa demo na kurejesha hali ya awali. | This clears all demo interactions and restores the initial state. |
| `community.resetConfirm` | Réinitialiser | Anzisha upya | Reset |

---

## Wave 3 additions (2026-06-21) — country widget, communities list, identity titles

New model-translated keys added during Wave 3. Live, layout-verified (360px light/dark), at full fr/sw +
`{var}` parity. The Swahili **noun-class agreement** items are the priority for the pass.

- ~~**`region.*`** (5: africa/asia/americas/europe/oceania) — continent labels for the country
  quick-picks.~~ **[relocated]** — these continent labels are no longer i18n keys; they now live in
  `src/utils/regions.ts` as data and are out of scope for this overlay pass. (The only live region-label
  i18n key is `mechanisms.qv.regionOther`, reviewed in the Session 5 section.)
- **`country.add` / `country.remove` / `country.other`** — CountryMultiSelect chrome. (~~`country.quickAdd`~~
  **[removed]** — the quick-add section label no longer exists.)
- **`communities.*`** (23: the identity communities list/dashboard) — **Swahili noun-class agreement is the
  main concern.** Check the relative/possessive concord with *jumuiya* (N-class) and *mpango / mipango*
  (M/MI-class) in: `communities.hiddenCount.one/.many` (`Jumuiya 1 iliyofichwa` / `Jumuiya {n} zilizofichwa`),
  `communities.unresolvedTitle.one/.many` (`Mpango 1 haukuweza kutatuliwa…` / `Mipango {n} haikuweza…`),
  `communities.mandates.one/.many` (`Agizo 1` / `Maagizo {n}`), and `communities.description`.
- **`join.title`** (`Jiunge na jumuiya`) and **`profile.title`** (`Wasifu`) — page titles; quick confirm.

(These join the existing **Suluhisho** noun-class caveat already tracked under Cross-cutting decision 1.)

---

## Wave 4 + 5 additions (2026-06-21) — "How it works" disclosures + StageStrip overview label

New model-translated keys from the task-first onboarding (Wave 4) and the StageStrip aria-label work
(Wave 5b). Live, layout-verified (360px light/dark), at full fr/sw + `{var}` parity. **The Swahili
noun-class agreement on the three "How it works" strings is the priority for this pass.**

### `*.howItWorks` / `login.help.title` — the (i) disclosure triggers (Wave 4, 3 keys)

These three label the `(i)` "how it works" disclosures on the two create screens and the login screen. All
three sw renderings use the **`jinsi … -vyo-`** manner-relative ("the way X works"); the concern is the
subject concord on the verb.

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `initiative.howItWorks` | Comment fonctionnent les initiatives | Jinsi mipango inavyofanya kazi | How initiatives work |
| `createCommunity.howItWorks` | Comment fonctionnent les communautés | Jinsi jumuiya zinavyofanya kazi | How communities work |
| `login.help.title` | Comment fonctionne Gloki | Jinsi Gloki inavyofanya kazi | How Gloki works |

**Specific concern (sw, priority):** the verb's subject prefix must match its noun class —
`mipango` (MI-class plural → **i-**: "mipango **i**navyofanya"), `jumuiya` (N-class plural → **zi-**:
"jumuiya **zi**navyofanya"), `Gloki` (proper-noun singular thing → **i-**: "Gloki **i**navyofanya").
Confirm each subject prefix is right (these are the agreements Eston flagged). Note `initiative` is rendered
**mpango/mipango** here, consistent with Cross-cutting decision 1 (not *jitihada*).

### `stage.pipelineOverview` — the StageStrip accessible name (Wave 5b, 1 key)

The read-only 5-stage `StageStrip` `<ol>` now has its own accessible name, distinct from the StageFooter
nav's "Pipeline stages" (`nav.stagesLabel`). Screen-reader-only — never shown visually.

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `stage.pipelineOverview` | Les cinq étapes de gouvernance | Hatua tano za utawala | The 5 governance stages |

**Specific concern (sw):** confirm `Hatua tano za utawala` ("five stages of governance") — the `za`
possessive agrees with `hatua` (N-class plural), and `utawala` is the chosen term for "governance" (vs.
`uongozi` "leadership"). Keep it consistent with `nav.stagesLabel` = `Hatua za mchakato`.

---

## Cross-cutting decision 1 — Swahili civic-vocabulary consistency

The biggest risk in a model-translated overlay is the **same English concept rendering as two different
Swahili words** in different screens. Confirm **one term per concept** across all of `sw.ts`. Current
canonical choices and their occurrence counts:

| concept | intended sw term | occurrences in `sw.ts` |
|---|---|---|
| initiative / plan | **mpango** | 23 |
| mandate / order | **agizo** | 28 |
| vouching / sponsorship | **udhamini** | 4 |
| collaboration | **ushirikiano** | 15 |
| vote | **kura** | 54 |
| solution (Solutions stage + votable items) | **suluhisho** | renamed Wave 2a — agreement needs a native pass |
| proposal (merge motions / edit suggestions / "propose" verb only) | **pendekezo** | merge.* + collab.tabSuggestions + verbs |

**Drift to actively check** (greps that returned *more* than the canonical term — confirm the extras are
genuinely a different concept, not the same concept rendered inconsistently):

- **mandate vs. authority vs. approval:** `agizo` (28) but `agizo|mamlaka|idhini` together hit **49**. So
  ~21 uses of *mamlaka* / *idhini*. These may legitimately mean "authority" / "approval/consent" (distinct
  from "mandate") — but verify none of them are a "mandate" that drifted to *mamlaka*.
- **initiative/effort:** `mpango` (23) but `jitihada|mradi|mpango|kampeni` hit **24** — one stray. Confirm
  whether that one is a deliberate "project/effort" (*mradi*/*jitihada*) or a drifted "initiative".
- **vote:** `kura` (54); confirm the verb form is consistently "piga kura" where a verb is needed.

To re-run any of these:
```
rg -ci "\bmpango" src/i18n/sw.ts        # repeat per term
rg -ci "agizo|mamlaka|idhini" src/i18n/sw.ts
```

## Cross-cutting decision 2 — French register & inclusive writing

Two house-style calls a native fr reviewer should make once, then apply consistently:

- **Formality (tu / vous):** the overlay currently uses **vous** throughout (e.g. `join.intro`: "Vous
  pouvez scanner…", `join.manualHelp`: "Collez…"). Confirm vous is the intended register for a civic /
  democratic-participation product (it likely is), and that no string slipped into tu.
- **Inclusive writing (écriture inclusive):** the overlay currently uses **standard forms, no midpoints**
  (e.g. "membres", "vérifiés" — not "membre·s", "vérifié·e·s"). Decide a single house style — adopt
  inclusive midpoints everywhere, or standard forms everywhere — and apply it consistently. (Recommendation:
  pick one and note it here so future strings follow it.)

---

---

## `funds.*` + `community.menu.funds` — Community Funds feature (Task 7 / 2026-06-24, 96 keys)

95 `funds.*` keys + 1 `community.menu.funds` key added at fr/sw parity. Machine-translated. Live at Task 8 verification. Specific concerns for native review:

**Swahili (sw) priority:**
- **`funds.policyTitle`** = "Sera Yako ya Fedha" ("Your Money Policy") — confirm "sera ya fedha" is natural for "monetary policy" in a community-points context (vs. a more colloquial term like "jinsi pointi zinavyozalishwa").
- **`funds.commonsTreasury`** = "Hazina ya Pamoja" — confirm this reads as a shared pool/treasury, not a national treasury.
- **`funds.ptsAbbrev`** = "pti" (points abbreviation) — there is no standard sw short-form; confirm "pti" is acceptable or propose a better abbreviation.
- **`funds.fundsTitle` / `funds.createFund`** = "Mifuko" / "Unda mfuko" — "mfuko" (N-class) is "bag/fund". Confirm the N-class concord is right throughout: "mifuko {n}" for plural.
- **`funds.mintRateLabel` / `funds.commonsMintLabel`** use "uchimbaji" (mining/digging) for minting points — confirm this metaphor reads naturally for digital points, or propose an alternative (e.g. "kuzalisha").
- **`funds.burnRateLabel`** uses "uchomaji" (burning/incineration) — same question; "kupungua" (reduction) might be more intuitive.

**French (fr) priority:**
- **`funds.policyTitle`** = "Votre politique monétaire" — confirm "politique monétaire" reads naturally in a community/civic context (vs. something like "vos préférences de circulation des points").
- **`funds.mintRateLabel`** = "Taux de frappe" — confirm "frappe" (minting/striking) is the right metaphor here, vs. "émission".
- **`funds.burnRateLabel`** = "Taux de combustion" — confirm "combustion" reads naturally for point burning, vs. "destruction" or "déflation".
- **`funds.commonsTreasury`** = "Trésorerie des biens communs" — confirm this phrasing vs. a shorter "Trésor commun".
- **`funds.fundsTitle`** = "Fonds" — unambiguous.

| Concern level | Namespace | Files |
|---|---|---|
| Medium | `funds.*` | `src/i18n/fr.ts`, `src/i18n/sw.ts` |
| Low | `community.menu.funds` | both |

---

## Session 2 (2026-06-26) — thread/DM/CTA strings + reworded discussion keys

New keys added during Session 2 of the design-consistency + card-redesign work. All are best-effort machine
drafts awaiting fr/sw native review. Full key parity confirmed (fr = sw = 954 keys).

### New keys added (Step 1)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `card.discussProblem` | Discuter de ce problème | Jadili tatizo hili | Open the discussion on this problem (card CTA) |
| `card.suggestToAuthor` | Envoyer une suggestion à l'auteur | Tuma pendekezo kwa mwandishi | Send a private suggestion to the initiative author |
| `problems.thresholdHintShort` | Cela devient un problème commun lorsqu'au moins la moitié de votre communauté est d'accord. | Inakuwa tatizo la pamoja pindi angalau nusu ya jamii yako inakubali. | Short threshold hint on problem cards |
| `deliberation.thread.addPlaceholder` | Ajouter à la discussion… | Changia kwenye majadiliano… | Thread composer placeholder |
| `deliberation.thread.comment` | Commenter | Toa maoni | Post a top-level comment |
| `deliberation.thread.reply` | Répondre | Jibu | Reply to a comment |
| `deliberation.thread.replyPlaceholder` | Répondre à {name}… | Mjibu {name}… | Reply composer placeholder |
| `deliberation.thread.delete` | Supprimer | Futa | Delete a comment |
| `deliberation.thread.like` | J'aime | Penda | Like/heart a comment |
| `deliberation.thread.expand` | Afficher les réponses | Onyesha majibu | Expand collapsed reply thread |
| `deliberation.thread.collapse` | Masquer les réponses | Ficha majibu | Collapse expanded replies |
| `deliberation.thread.sortLabel` | Trier les commentaires | Panga maoni | Sort picker label |
| `deliberation.thread.sortTop` | Populaires | Maarufu | Sort by top/popular |
| `deliberation.thread.sortNewest` | Récents | Mpya | Sort by newest |
| `deliberation.thread.continue` | Continuer ce fil ({n}) → | Endelea na uzi huu ({n}) → | Continue reading nested thread |
| `deliberation.thread.back` | Retour à la discussion complète | Rudi kwenye majadiliano kamili | Back to full discussion |
| `deliberation.thread.emptyTitle` | Pas encore de commentaires | Hakuna maoni bado | Thread empty state title |
| `deliberation.thread.empty` | Lancez la conversation sur ce problème. | Anzisha mazungumzo kuhusu tatizo hili. | Thread empty state body |
| `deliberation.thread.count.one` | 1 commentaire | Maoni 1 | Singular comment count |
| `deliberation.thread.count.many` | {n} commentaires | Maoni {n} | Plural comment count |
| `deliberation.discussion.teaser` | {c} commentaires · {p} personnes | Maoni {c} · watu {p} | Discussion teaser on collapsed card |
| `suggest.eyebrow` | Suggestion | Pendekezo | Eyebrow label on DM suggestion page |
| `suggest.author` | l'auteur | mwandishi | Author reference in empty-state copy |
| `suggest.emptyTitle` | Envoyer une suggestion privée | Tuma pendekezo la faragha | Empty-state title on suggestion DM |
| `suggest.empty` | Votre suggestion est envoyée en privé à {name}. | Pendekezo lako litatumwa kwa faragha kwa {name}. | Empty-state body on suggestion DM |
| `suggest.placeholder` | Écrivez votre suggestion… | Andika pendekezo lako… | Suggestion composer placeholder |
| `suggest.send` | Envoyer la suggestion | Tuma pendekezo | Send button on suggestion DM |

### Reworded keys (Step 2)

| key | fr (old → new) | sw (old → new) | Reason |
|---|---|---|---|
| `deliberation.discussion.open` | "Ouvrir l'espace de co-rédaction" → "Ouvrir la discussion" | "Fungua nafasi ya uandishi wa pamoja" → "Fungua majadiliano" | Discussion is now a thread, not a co-authoring panel |
| `deliberation.settingUp` | "Préparation de l'espace de co-rédaction…" → "Préparation de la discussion…" | "Inaandaa nafasi ya uandishi wa pamoja…" → "Inaandaa majadiliano…" | Same — loading state for the threaded discussion |
| `deliberation.empty.body` | "Soyez le premier à co-rédiger une déclaration commune pour ce problème." → "Soyez le premier à donner votre avis sur ce problème." | "Kuwa wa kwanza kuandika pamoja taarifa ya pamoja kwa tatizo hili." → "Kuwa wa kwanza kutoa maoni kuhusu tatizo hili." | Reflects that the empty state is now for commenting, not co-authoring |

**Native-review concerns for Session 2 strings:**

- **fr `deliberation.thread.*`:** most are functional labels. Confirm `J'aime` (like) reads naturally as a comment action vs. a generic "I like" verb (could be `Aimer` as infinitive or `👍` instead). Confirm `Populaires` vs `Les plus populaires` for the sort label.
- **sw `deliberation.thread.*`:** `Toa maoni` is used for both `deliberation.thread.comment` and `deliberation.thread.reply` is `Jibu` — confirm these are clearly distinct in context. `Maarufu` for "popular/top" — confirm this reads as a sorting criterion, not as "famous".
- **sw `suggest.*`:** `Pendekezo la faragha` ("private suggestion") — confirm `faragha` is the right register (privacy/intimacy) for a private DM context. `Andika pendekezo lako…` ("write your suggestion") — natural as a composer placeholder?
- **fr `suggest.author`:** `l'auteur` (lowercase, with elision) — this appears inline in a sentence like "Envoyer une suggestion à {name} / l'auteur". Confirm the case and article choice read naturally in all contexts.
- **sw `problems.thresholdHintShort`:** `pindi … inakubali` — `pindi` ("when/once") with present tense `inakubali` (she/it accepts) — the subject of `inakubali` should be `nusu ya jamii yako` (N-class singular → `i-` prefix). Confirm the agreement is right: "nusu … **i**nakubali".

---

## Session 3 (2026-06-26) — "Write Together" feature (`writeTogether.*` + `community.menu.writeTogether`)

36 new keys added for the co-authoring draft page (Task 12 / Batch S3). All are machine-translated
(fr + sw) and await a native-speaker pass. Full key parity confirmed (fr = sw = 992 keys after this batch).

> **Note:** The 3-word problem-code wordlist (e.g. `brave-otter-river`, shown in
> `writeTogether.pasteCode`) is **intentionally English** — it is a spoken shared code that users
> read aloud to each other, so no per-word i18n keys were created and the wordlist does not need
> translation.

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `community.menu.writeTogether` | Écrire ensemble | Andika Pamoja | Community menu entry for Write Together page |
| `writeTogether.title` | Écrire ensemble | Andika Pamoja | Page heading |
| `writeTogether.subtitle` | Co-rédigez un problème ou une solution, puis soumettez-le au fil. | Andika tatizo au suluhisho pamoja na wengine, kisha liwasilishe kwenye mtiririko. | Page subtitle |
| `writeTogether.emptyTitle` | Aucun brouillon pour l'instant | Hakuna rasimu bado | Empty state title |
| `writeTogether.empty` | Lancez-en un et rédigez-le ensemble. | Anza moja na mliandike pamoja. | Empty state body |
| `writeTogether.startDraft` | Commencer un brouillon | Anza rasimu | CTA in empty state |
| `writeTogether.startHeading` | Commencer un brouillon | Anza rasimu | Form heading |
| `writeTogether.start` | Commencer le brouillon | Anza rasimu | Form submit button |
| `writeTogether.titleLabel` | Titre | Kichwa | Draft title field label |
| `writeTogether.titlePlaceholder` | Un titre clair en une ligne | Kichwa kifupi na wazi | Title field placeholder |
| `writeTogether.bodyLabel` | Premier brouillon | Rasimu ya kwanza | Body field label |
| `writeTogether.bodyPlaceholder` | Rédigez la première version — les autres peuvent suggérer des modifications. | Andika toleo la kwanza — wengine wanaweza kupendekeza mabadiliko. | Body field placeholder |
| `writeTogether.modeLabel` | Type de brouillon | Aina ya rasimu | Draft mode picker label |
| `writeTogether.modeProblem` | Problème | Tatizo | Draft mode option: Problem |
| `writeTogether.modeSolution` | Solution | Suluhisho | Draft mode option: Solution |
| `writeTogether.tagToProblem` | Associer à un problème | Unganisha na tatizo | Tag-to-problem section heading |
| `writeTogether.pickProblem` | Choisissez un problème… | Chagua tatizo… | Problem picker placeholder |
| `writeTogether.problemCodeLabel` | Code du problème | Msimbo wa tatizo | Problem code input label |
| `writeTogether.pasteCode` | ou collez un code · brave-loutre-rivière | au bandika msimbo · brave-otter-river | Problem code input hint (wordlist example intentionally English) |
| `writeTogether.resolveCode` | Trouver | Tafuta | Resolve problem-code button |
| `writeTogether.codeNotFound` | Aucun problème trouvé pour ce code. | Hakuna tatizo lililopatikana kwa msimbo huo. | Error: no problem found for code |
| `writeTogether.chooseCommunity` | Choisissez une communauté… | Chagua jumuiya… | Community picker placeholder |
| `writeTogether.draftingFor` | Brouillon pour | Rasimu kwa ajili ya | Label showing which community the draft is for |
| `writeTogether.forCommunity` | pour {name} | kwa {name} | Community name suffix |
| `writeTogether.taggedTo` | Associé à {title} | Imeunganishwa na {title} | Shows which problem the draft is tagged to |
| `writeTogether.copyCode` | Copier le code du problème | Nakili msimbo wa tatizo | Copy problem code button |
| `writeTogether.discuss` | Discuter de ce brouillon | Jadili rasimu hii | Discuss CTA in draft detail |
| `writeTogether.discussEmpty` | Discutez ensemble de ce brouillon. | Jadilini rasimu hii pamoja. | Thread empty state body in draft |
| `writeTogether.submitTo` | Soumettre à {name} | Wasilisha kwa {name} | Submit draft to community button |
| `writeTogether.alreadySubmitted` | Soumis à {name}. | Imewasilishwa kwa {name}. | Already-submitted status label |
| `writeTogether.statusDraft` | Brouillon | Rasimu | Status badge: draft |
| `writeTogether.statusSubmitted` | Soumis | Imewasilishwa | Status badge: submitted |
| `writeTogether.startFailed` | Impossible de démarrer le brouillon. Veuillez réessayer. | Haikuweza kuanza rasimu. Tafadhali jaribu tena. | Error starting draft |
| `writeTogether.submitFailed` | Impossible de soumettre. Veuillez réessayer. | Haikuweza kuwasilisha. Tafadhali jaribu tena. | Error submitting draft |
| `writeTogether.explainerTitle` | Comment fonctionne l'écriture collective | Jinsi uandishi wa pamoja unavyofanya kazi | Explainer (i) disclosure title |
| `writeTogether.explainerBody` | Rédigez un problème ou une solution en communauté… | Andika tatizo au suluhisho kwa jumuiya… | Explainer (i) disclosure body |

**Specific native-review concerns:**

- **fr `writeTogether.pasteCode`:** "brave-loutre-rivière" is the French translation of the English example wordlist "brave-otter-river" — reviewer should confirm a French speaker would understand this is just an example code placeholder, not a real instruction. If that risks confusion, revert to `brave-otter-river` (the wordlist is English).
- **sw `writeTogether.explainerTitle`:** "Jinsi uandishi wa pamoja unavyofanya kazi" uses the `-vyo-` relative. The subject is *uandishi* (M/U-class singular → **u-**: "uandishi **u**navyofanya"). Confirm the concord is correct.
- **sw `writeTogether.discussEmpty`:** "Jadilini" uses the -ni imperative plural (inclusive). Confirm this reads naturally as an invitation to all readers, not as a command to multiple people.
- **sw `writeTogether.statusSubmitted`:** "Imewasilishwa" (passive perfect, it-has-been-submitted). Confirm this reads as a status label, not a sentence fragment.
- **fr `writeTogether.subtitle`:** "au fil" (to the feed) — confirm "fil" is the right word here vs. "flux".

---

## Session 4 (2026-06-27) — Solutions board + commitments spine (`problems.scope*` + `mechanisms.approval.*` additions)

26 new keys added for the SolutionsBoard feature (solution authoring, commitments, expert review, merge,
metrics). All are machine-translated (fr + sw) and await a native-speaker pass. Full key parity confirmed.

> **Results-tab keys remain live:** `mechanisms.approval.tabResults`, `mechanisms.approval.noResults`,
> `mechanisms.approval.approvalsCount`, `mechanisms.approval.viewToggle`, and
> `mechanisms.approval.tabProposals` are **still referenced by `ApprovalFlow.tsx`** (the collab-registry
> flow) and were NOT removed. They are tracked under the existing Proposals→Solutions rename concern above.

### `problems.scope*` — problem scope badge (2 keys)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `problems.scopeGlobal` | Problème mondial | Tatizo la kimataifa | "Global problem" badge on a problem card |
| `problems.scopeCommunity` | Problème de la communauté | Tatizo la jamii | "Community problem" badge on a problem card |

**Native-review concern:** sw `Tatizo la jamii` — confirm `jamii` reads as "community" in this civic context
(vs `jumuiya`, the established term used elsewhere). If they are equivalent, pick one for consistency.

### `mechanisms.approval.*` — SolutionsBoard additions (24 keys)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `mechanisms.approval.addSolutionCta` | Ajouter une solution à ce problème | Ongeza suluhisho kwa tatizo hili | Primary CTA to add a solution |
| `mechanisms.approval.addSolutionTitle` | Ajouter une solution | Ongeza suluhisho | Modal/panel heading |
| `mechanisms.approval.solutionPlaceholder` | Décrivez votre solution | Eleza suluhisho lako | Solution text field placeholder |
| `mechanisms.approval.addSolutionSubmit` | Ajouter la solution | Ongeza suluhisho | Submit button in add-solution form |
| `mechanisms.approval.commitmentsPrompt` | Qui et quoi doivent changer ? | Nani na nini lazima vibadilike? | Commitments section heading prompt |
| `mechanisms.approval.commitmentsHint` | Indiquez jusqu'à trois engagements. Au moins un. | Orodhesha hadi ahadi tatu. Angalau moja. | Helper text below commitments |
| `mechanisms.approval.commitmentPlaceholder` | Un engagement nécessaire à cette solution | Ahadi inayohitajika kwa suluhisho hili | Commitment field placeholder |
| `mechanisms.approval.expertReviewed` | examiné par un expert | imekaguliwa na mtaalam | Badge label on an expert-reviewed solution |
| `mechanisms.approval.upvote` | Soutenir | Unga mkono | Upvote / support button label |
| `mechanisms.approval.thresholdSolutions` | Solutions soutenues par la moitié de la communauté | Suluhisho zinazoungwa mkono na nusu ya jamii | Threshold indicator: community support |
| `mechanisms.approval.thresholdExperts` | Experts ayant examiné | Wataalam waliokagua | Threshold indicator: expert reviews |
| `mechanisms.approval.requestReview` | Demander un examen par un expert | Omba ukaguzi wa mtaalam | Request-expert-review button |
| `mechanisms.approval.suggestMerge` | Proposer une fusion | Pendekeza muunganiko | Suggest-merge button |
| `mechanisms.approval.mergePickTarget` | Touchez la solution dans laquelle fusionner celle-ci | Gusa suluhisho la kuunganisha hili ndani yake | Prompt shown when picking a merge target |
| `mechanisms.approval.mergeIntoThis` | Toucher pour fusionner dans celle-ci | Gusa kuunganisha ndani ya hili | Per-card label during merge picking |
| `mechanisms.approval.mergeCancel` | Annuler | Ghairi | Cancel merge button |
| `mechanisms.approval.metricsLabel` | Comment nous saurons que ça marche | Jinsi tutakavyojua inafanya kazi | Metrics section heading |
| `mechanisms.approval.metricsPrompt` | Comment saurons-nous que cela fonctionne ? | Tutajuaje kama hili linafanya kazi? | Metrics section prompt |
| `mechanisms.approval.metricPlaceholder` | Un indicateur mesurable | Kipimo kinachoweza kupimika | Metric field placeholder |
| `mechanisms.approval.addExpertReview` | Ajouter un examen d'expert | Ongeza ukaguzi wa mtaalam | Add-expert-review button |
| `mechanisms.approval.submitReview` | Envoyer l'examen | Wasilisha ukaguzi | Submit expert review button |
| `mechanisms.approval.reviewNotePlaceholder` | Une brève note d'examen (facultatif) | Dokezo fupi la ukaguzi (hiari) | Expert review note placeholder |

**Specific native-review concerns:**

- **sw `mechanisms.approval.expertReviewed`:** "imekaguliwa na mtaalam" is a passive perfect participle
  ("has been reviewed by an expert"). It appears as a badge label — confirm this reads naturally as a short
  label vs. a sentence fragment.
- **sw `mechanisms.approval.thresholdSolutions`:** "Suluhisho **zinazoungwa** mkono" — the subject-relative
  concord on `suluhisho` (N-class plural → `zi-`): "Suluhisho **zi**nazo-ungwa mkono". Confirm the
  agreement is correct (the existing noun-class concern for *suluhisho* applies here too).
- **sw `mechanisms.approval.commitmentsPrompt`:** "Nani na nini lazima **vibadilike**?" — `vi-` prefix
  suggests a VI-class subject, but the expected answer is people (`watu`, `nani`) and things. Confirm
  whether `vibadilike` is grammatically acceptable here or whether a different mood/subject is better.
- **sw `mechanisms.approval.mergeCancel`:** "Ghairi" — confirm this is the preferred short form for
  "Cancel" (vs `Kataa` or `Sitisha`). It is also used elsewhere (`writeTogether.*`) so keep it consistent.
- **fr `mechanisms.approval.expertReviewed`:** lowercase "examiné par un expert" — appears as a badge; if
  the component capitalises the first letter automatically, this is fine. Confirm usage context.
- **fr `mechanisms.approval.thresholdSolutions`:** "Solutions soutenues par **la moitié** de la communauté"
  — confirm "la moitié" is the intended phrasing for the 50% threshold (vs. "au moins la moitié" for
  clarity).
- **fr `mechanisms.approval.suggestMerge`:** "Proposer une fusion" — confirm "fusion" is preferred over
  "fusionnement" for a merge action in a civic/democratic UI context.

---

## Session 5 (2026-06-27) — Vote card redesign (`mechanisms.qv.*` additions)

16 new keys added for the redesigned QV (Quadratic Voting) card in the Solutions stage (Task 5 / Session 5). All are machine-translated (fr + sw) and await a native-speaker pass. Full key parity confirmed (fr = sw).

> **Note:** Region names (e.g. "Autre" / "Nyingine") stay English in the source data layer and are **not i18n keys** — they are rendered via lookup in the countries list. The `regionOther` keys below are UI fallback labels only.

### `mechanisms.qv.*` — QV card status, guidance, and metrics (16 keys)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `mechanisms.qv.statusOpen` | Vote ouvert · {n} solutions | Upigaji kura uko wazi · suluhu {n} | Card heading when vote is open |
| `mechanisms.qv.statusVoted` | Vous avez voté | Umepiga kura | Card heading after user has voted |
| `mechanisms.qv.votedSub` | Résultats en direct ci-dessous · le vote ne peut pas être modifié | Matokeo ya moja kwa moja hapa chini · kura haiwezi kubadilishwa | Subheading shown after voting |
| `mechanisms.qv.guide` | Touchez ♥ pour soutenir ce qui vous tient à cœur — répartir vos cœurs coûte moins que de tout miser sur une seule solution. | Gusa ♥ kuunga mkono unachojali — kueneza mioyo yako kwenye suluhu nyingi kunagharimu kidogo kuliko kuirundika kwenye moja. | Voting guidance text |
| `mechanisms.qv.supportUsedPct` | {pct} % de votre soutien utilisé | Asilimia {pct} ya uungaji mkono wako imetumika | Support budget indicator |
| `mechanisms.qv.solutionN` | Solution {i} sur {n} | Suluhu {i} kati ya {n} | Solution card numbering |
| `mechanisms.qv.commitsLabel` | Ce à quoi cela engage ({n}) | Inachojitolea ({n}) | Commitments section heading (with count) |
| `mechanisms.qv.metricsLabel` | Comment nous saurons que ça marche ({n}) | Jinsi tutakavyojua inafanya kazi ({n}) | Metrics section heading (with count) |
| `mechanisms.qv.commitsMetrics` | Engagements et indicateurs | Ahadi na vipimo | Tab label showing both commitments and metrics together |
| `mechanisms.qv.yourVote` | Votre vote | Kura yako | Results card heading showing user's own votes |
| `mechanisms.qv.leading` | en tête | inaongoza | Badge label for leading solution |
| `mechanisms.qv.turnoutLabel` | Participation de la communauté | Ushiriki wa jamii | Turnout section heading |
| `mechanisms.qv.turnoutValue` | {pct} % sur {target} % requis | Asilimia {pct} kati ya {target} zinazohitajika | Turnout percentage display |
| `mechanisms.qv.turnoutNote` | Le vote se termine lorsque {target} % des membres ont participé. | Upigaji kura unakamilika wakati asilimia {target} ya wanachama wameshiriki. | Turnout completion note |
| `mechanisms.qv.regionOther` | Autre | Nyingine | Fallback label if region name is missing |
| `mechanisms.qv.expertReviewed` | examiné par un expert | imekaguliwa na mtaalam | Badge label on expert-reviewed solution |

**Specific native-review concerns:**

- **sw `mechanisms.qv.guide`:** The string uses the imperative "Gusa ♥" ("Touch ♥") — confirm this reads naturally as guidance, not a command. The rest uses `-nchi-` relatives and gerunds (`kueneza`, `kunagharimu`, `kuirundika`) — confirm these convey the intended meaning about cost optimization.
- **sw `mechanisms.qv.solutionN`:** "Suluhu {i} kati ya {n}" — confirm "kati ya" ("out of / among") reads naturally for numbering, vs. "ya {n}".
- **sw `mechanisms.qv.leading`:** "inaongoza" (present progressive, "it is leading") — confirm this reads as a badge label vs. a full sentence. Capitalization choice: lowercase is intentional here.
- **sw `mechanisms.qv.turnoutLabel` / `mechanisms.qv.turnoutNote`:** "Ushiriki wa jamii" (community participation) and "wanachama" (members) — confirm consistency with existing civic terminology. Note "jamii" vs. "jumuiya": here we use "jamii" (kin/community as collective) in the label but "wanachama" (members) in the explanatory note — confirm this reads as parallel, not contradictory.
- **sw `mechanisms.qv.expertReviewed`:** Same concern as Session 4: passive perfect participle used as a badge label. Confirm readability.
- **fr `mechanisms.qv.guide`:** "touchez ♥ pour soutenir ce qui vous tient à cœur" — confirm register and phrasing are natural (imperative in guidance context). "répartir vos cœurs coûte moins" — confirm "coûte" metaphor works for "costs voting hearts" vs. an alternative phrasing.
- **fr `mechanisms.qv.leading`:** lowercase "en tête" — confirm this is the intended short-form badge label for "leading/in the lead".
- **fr `mechanisms.qv.turnoutNote`:** "Le vote se termine lorsque {target} %" — confirm "lorsque" timing language is clear (vs. "quand").

---

## Session 6 (2026-06-28) — MandateCard redesign strings (`mandate.card.*` additions + reachValue update)

9 new `mandate.card.*` keys added for the redesigned MandateCard component (Task 7 / S6). `mandate.card.reachValue` updated to "across" phrasing. 6 orphaned card keys pruned (`decided`, `ratified`, `ratifiedOn`, `mandateValue`, `oneVote`, `readFull`). All machine-translated (fr + sw). Full key parity confirmed (parity diff empty).

| key | en (inline default) | fr | sw | Intended meaning |
|---|---|---|---|---|
| `mandate.card.brand` | Gloki Mandate | Gloki Mandate | Gloki Mandate | Product eyebrow label on the card |
| `mandate.card.problemLabel` | Problem | Problème | Tatizo | Row label for the problem description |
| `mandate.card.viewFull` | View full | Voir en entier | Tazama kamili | Expand link to read the full mandate text |
| `mandate.card.reachValue` | {people} people across {countries} countries | {people} personnes dans {countries} pays | Watu {people} katika nchi {countries} | Reach stat (changed from "·" separator to "across/dans/katika") |
| `mandate.card.reachNote` | over a year of open deliberation | au fil d'une année de délibération ouverte | kwa mwaka mzima wa majadiliano ya wazi | Note below the reach stat |
| `mandate.card.jurisdictionLabel` | Jurisdiction | Juridiction | Mamlaka | Row label for jurisdiction list |
| `mandate.card.viewAll` | View all | Voir tout | Tazama zote | Expand button for jurisdiction list |
| `mandate.card.viewLess` | View less | Voir moins | Tazama chache | Collapse button for jurisdiction list |
| `mandate.card.showSupport` | Show your support | Apportez votre soutien | Onyesha uungaji mkono wako | Primary CTA button on the card |

**Native-review concerns for Session 6 strings:**

- **fr `mandate.card.reachNote`:** "au fil d'une année" uses the right apostrophe (`'`, U+2019). Confirm "au fil d" reads naturally ("over the course of a year") for a civic context, vs. "au cours d'une année".
- **sw `mandate.card.jurisdictionLabel`:** "Mamlaka" means "authority/jurisdiction" — confirm this is the preferred term for listing the territories/regions a mandate covers (vs. "Eneo la mamlaka").
- **sw `mandate.card.viewLess`:** "Tazama chache" is literally "see fewer" — confirm this reads naturally as a collapse control (vs. "Ficha" / hide).
- **sw `mandate.card.showSupport`:** "Onyesha uungaji mkono wako" (show your support/backing) — confirm register is appropriate for a civic endorsement CTA.
- **fr `mandate.card.showSupport`:** "Apportez votre soutien" (bring/give your support) — confirm this reads as a call-to-action vs. stating a fact.

| Concern level | Namespace | Files |
|---|---|---|
| Medium | `mandate.card.*` | `src/i18n/fr.ts`, `src/i18n/sw.ts` |

---

---

## Session 9 / Task 1 (2026-06-30) — claims-honesty copy reconciliation

Five keys changed or added to reconcile the 1p1v↔QV copy, fix the vouch/identity story, and add ballot + composer disclosure lines.

### Changed keys

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `onboarding.rules.equal` | Une personne, une voix — chacun a le même poids, et personne ne peut en acheter davantage. Au moment de voter, vous répartissez cette voix égale sur les sujets qui vous tiennent à cœur. | Mtu mmoja, sauti moja — kila mtu ana uzito sawa, na hakuna anayeweza kununua zaidi. Unapopiga kura, unagawanya sauti hiyo sawa kwenye masuala unayoyajali. | Onboarding Rules step — equal-voice rule now explains 1p1v+QV link |
| `mechanisms.qv.guide` | Chacun ici dispose du même nombre de cœurs. Touchez ♥ pour soutenir ce qui compte pour vous — les répartir entre les solutions coûte moins cher que de tout miser sur une seule. | Kila mtu hapa ana mioyo sawa. Gusa ♥ kuunga mkono unachokijali — kuigawanya kwenye suluhisho mbalimbali kunagharimu kidogo kuliko kuiweka yote kwenye moja. | QV ballot guide — now leads with equal-budget framing |
| `identityTrust.intro` | Gloki s'appuie sur un réseau de confiance pour garantir que la communauté est composée de vraies personnes, pas de robots. En scannant les QR codes des autres, les membres attestent qu'ils savent que vous êtes une personne réelle — sans papiers d'identité ni reconnaissance faciale. Plus vous avez de cautions, plus le socle démocratique de votre communauté est solide. | Gloki hutumia mtandao wa kuaminiana ili kuhakikisha jamii ina watu halisi, si roboti. Kwa kuskani misimbo ya QR ya wenzao, wanachama wanathibitisha kuwa wanakujua wewe ni mtu halisi — bila vitambulisho wala uchunguzi wa uso. Kadiri unavyokuwa na uthibitisho zaidi, ndivyo msingi wa kidemokrasia wa jamii yako unavyokuwa imara. | Identity & Trust page intro — now says social/peer vouch ("no ID papers, no face scan"), not formal identity verification |

### New keys

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `mechanisms.qv.disclosure` | Vos cœurs sont visibles par la communauté et comptés dans le décompte public. | Mioyo yako inaonekana na jamii na inahesabiwa katika jumla ya wazi. | Muted disclosure line on QV ballot — votes are attributable/public in this demo |
| `deliberation.thread.disclosure` | Les commentaires sont publics au sein de la communauté et conservés dans l'historique de la discussion. | Maoni ni ya wazi kwa jamii na yanahifadhiwa kama sehemu ya kumbukumbu ya majadiliano. | Muted disclosure line below thread composer — comments are public and kept |

**Native-review concerns:**

- **fr `onboarding.rules.equal`:** Long rule-list item — confirm it reads as a crisp civic promise, not a paragraph. "Vous répartissez" (present tense, you distribute) — natural for describing a mechanic? "Qui vous tiennent à cœur" — confirm register is appropriately warm/civic.
- **sw `onboarding.rules.equal`:** "Unagawanya sauti hiyo sawa kwenye masuala unayoyajali" — confirm `unayoyajali` (the ones you care about) concord is correct for *masuala* (N-class plural).
- **fr `mechanisms.qv.guide`:** "Chacun ici dispose du même nombre de cœurs" — confirm "dispose de" reads naturally (lit. "has at their disposal"). "coûte moins cher" — confirm this cost metaphor reads well vs. "coûte moins de cœurs".
- **sw `mechanisms.qv.guide`:** "Unachokijali" — confirm `ki-` prefix agrees with `unachokijali` (the thing you care about; ki-class object pronoun). Should this be `unachoyajali` (ya-class)? The object is abstract so confirm the concord.
- **fr `identityTrust.intro`:** "cautions" (vouches/guarantees) — confirm this civic usage is natural (vs. "parrainages" or "attestations"). "socle démocratique" — confirm this reads as "democratic foundation".
- **sw `identityTrust.intro`:** Changed from `mtandao wa uaminifu` (trust network) to `mtandao wa kuaminiana` (network of mutual trust) — confirm the new form is more idiomatic. "kuskani" (to scan) — confirm this is an accepted Swahili loanword form of "scan".
- **fr `mechanisms.qv.disclosure`:** "décompte public" — confirm "décompte" reads as "tally/count" in a voting context (vs. "résultat" or "comptage").
- **sw `deliberation.thread.disclosure`:** "kumbukumbu ya majadiliano" (record of discussion) — confirm "kumbukumbu" reads as an archival record here, not just "memory".
- **fr `deliberation.thread.posted`:** "Commentaire publié" — confirm this reads as a natural screen-reader announcement after posting (vs. "Votre commentaire a été publié").
- **sw `deliberation.thread.posted`:** "Maoni yamechapishwa" — confirm `yamechapishwa` (ya-class passive perfect of *-chapisha* = publish/print) is natural for "comment posted" as an SR live-region announcement; `yametumwa` (sent) may be a more colloquial alternative.

### S9 Task 5 — a11y micro-fixes (2026-06-30)

| key | fr | sw | Intended meaning |
|---|---|---|---|
| `deliberation.thread.likeCount` | J'aime ({count}) | Penda ({count}) | Like button aria-label including the count — screen readers announce "Like (3)" etc. |
| `app.title` | Gloki — Autogouvernance décentralisée | Gloki — Utawala wa Kujitegemea Uliogatuliwa | Document `<title>` set on locale change (WCAG 2.4.2) |
| `mandate.country.one` | pays | nchi | Singular "country" for pluralization in adoption breakdown |
| `mandate.country.other` | pays | nchi | Plural "countries" for pluralization in adoption breakdown |

**Native-review concerns:**

- **fr `app.title`:** "Autogouvernance décentralisée" — confirm this reads naturally as the app's subtitle; "autogouvernance" vs "gouvernance autonome" preference?
- **sw `app.title`:** "Utawala wa Kujitegemea Uliogatuliwa" — confirm "uliogatuliwa" (decentralized, from -gatua) is idiomatic; "uliosambazwa" may be an alternative.
- **fr `deliberation.thread.likeCount`:** "J'aime ({count})" — confirm this reads naturally as a button label when announced by a screen reader with count (e.g. "J'aime (4), appuyé").
- **sw `deliberation.thread.likeCount`:** "Penda ({count})" — confirm this reads as a natural button name for a screen reader announcement.

### S9 — local multi-model panel concord flags (2026-06-30)

A local review panel (qwen3:30b + qwen3:8b, Swahili/French-aware) flagged these specific points on the new
S9 strings for a native speaker to confirm or correct. Treated as candidates, not corrections:

- **sw `onboarding.rules.equal`** ("…masuala unayoyajali"): confirm the relative concord `unayoyajali` agrees
  with `masuala` (ma-/class-6) — a reviewer flagged a possible concord mismatch.
- **sw `mechanisms.qv.guide`** ("…unachokijali"): confirm the ki-/class-7 relative `unachokijali` is the right
  agreement for the intended object ("what you care about").
- **sw `mechanisms.qv.disclosure`**: "jumla ya wazi" for "public tally" — confirm the "tally/count" word choice.
- **fr `mechanisms.qv.guide`**: "dispose du même nombre de cœurs" — confirm register; "dispose de" was flagged
  as possibly over-formal for the audience.
- **`mandate.country.one` vs `.other`**: fr `pays`/`pays` and sw `nchi`/`nchi` are intentionally identical
  (both nouns are invariant for number) — NOT a bug; included only so the reviewer knows it's deliberate.

### S10 — Navigation & IA strings (2026-06-30)

Three new keys from the P1 nav work. The new `{stage}` token in `stage.goTo` interpolates a stage label
(Problem/Discussion/Solutions/Vote/Mandate) — confirm the preposition + word order read naturally for each.

- **fr/sw `nav.browseByStage`** (the reframed global footer caption + aria): fr "Parcourir par étape", sw
  "Vinjari kwa hatua". Confirm it reads as *cross-community discovery* ("browse initiatives by stage"), not
  "advance through the stages".
- **fr/sw `stage.initiativeStripLabel`** (the per-initiative strip's list aria-label): fr "Étapes de cette
  initiative", sw "Hatua za mpango huu". Confirm "mpango" vs "mradi" for "initiative" (kept consistent with the
  existing initiative vocabulary).
- **fr/sw `stage.goTo`** (strip button aria, e.g. "Go to Mandate"): fr "Aller à {stage}", sw "Nenda kwa
  {stage}". Confirm "Aller à" / "Nenda kwa" + the stage label reads naturally for a screen-reader announcement.

---

## S11 (2026-07-01) — Trust, Privacy & Consent (P2)

New/changed strings from the P2 work. The consent copy and the vote-visibility line are trust-sensitive —
they must read as *honest and non-alarming*, and must not over-claim a secrecy or data guarantee.

- **fr/sw `mechanisms.qv.disclosure`** (CHANGED — ballot + read-only preview): now states the vote is
  *attributable, not secret*. fr "…votre vote est attribuable, pas secret.", sw "…kura yako inahusishwa nawe,
  si ya siri." Confirm "attribuable"/"inahusishwa nawe" reads as *"linked to you / visible to your community"*
  without implying surveillance.
- **fr/sw `mechanisms.qv.explainer.*`** (`inline`, `label`, `title`, `equalSay`, `cost`, `conviction`) — the
  "How this vote works" explainer. `cost` contains the quadratic numbers (1→1, 2→4, 3→9); confirm the number
  phrasing and the "goes further than shouting for one" idiom translate naturally (fr "réclamer", sw "kupigia
  kelele"). `conviction` describes support building over time.
- **fr/sw `mechanisms.qv.preview.header`** — "Preview — sign in and get verified to take part." fr "Aperçu —
  connectez-vous et faites-vous vérifier pour participer.", sw "Onyesho la awali — ingia na uthibitishwe ili
  kushiriki." Confirm "get verified" = the web-of-trust verification, not email/identity verification.
- **fr/sw `profile.displayName.label` / `profile.displayName.hint`** — the profile name field, relabelled
  "Display name" with a hint that it's public and may be a pseudonym. Confirm "nom affiché" / "jina la
  kuonyesha" and "pseudonyme" / "jina bandia" are the natural terms.
- **fr/sw `onboarding.consent.*`** (`collectTitle`, `collect.key`, `collect.profile`, `collect.votes`,
  `collect.server`, `pilotNote`, `privacyLink`, `dataLink`, `placeholder`, `agree`) — the non-skippable consent
  screen. `collect.key` = public key; `pilotNote` = "nothing leaves your browser yet"; confirm the tone is
  plain-language and reassuring, and that "placeholders for the pilot" reads as *not-yet-real terms*, not a
  legal disclaimer.

### S12 — evidence & expertise loop (added 2026-07-01)
- **fr/sw `sources.*`** (`urlPlaceholder`, `urlLabel`, `labelPlaceholder`, `labelFieldLabel`, `remove`, `add`)
  — the repeatable citation composer (URL + optional label). Confirm "Lien source" / "Kiungo cha chanzo" and
  "Libellé (facultatif)" / "Lebo (hiari)" read naturally as form-field labels.
- **fr/sw `mechanisms.approval.credentialsPrompt` / `credentialsHint` / `credentialsPlaceholder`** — an
  expert's self-described affiliation on their review (e.g. "Epidemiologist, WHO"). Confirm "qualifications" /
  "sifa" and "rôle et affiliation" / "wadhifa na taasisi" are natural, and the WHO example reads right.
- **fr/sw `mechanisms.approval.assessmentPrompt` / `assessmentPlaceholder`** — the expert's structured
  judgement. Confirm "évaluation" / "tathmini" and "jugement d'expert" / "hukumu ya kitaalamu".
- **fr/sw `mechanisms.approval.authorMetricsPrompt` / `authorMetricsHint` / `authorMetricsLabel`** — indicators
  a solution *author* proposes (distinct from expert-validated). `authorMetricsLabel` ("Indicators proposed by
  the author") is the on-card heading — confirm it reads as author-proposed, not expert-confirmed.
- **fr/sw `mechanisms.approval.sourcesLabel/Hint`, `reviewSourcesLabel/Hint`, `solutionSources`,
  `reviewSourcesHeading`, `expertReviewHeading`** — evidence/source labels + card headings. "Sources" vs
  "Preuves/Ushahidi" (Evidence) are used deliberately (solution sources vs review evidence); confirm both fit.
- **fr/sw `mechanisms.approval.reviewResolved` / `reviewPending`** — carry `{count}` and (resolved) `{names}`.
  reviewResolved = "Review requested by {count} · reviewed by {names}"; reviewPending = "…awaiting an expert".
  Keep the tokens; confirm the middot/dash punctuation is natural.
- **fr/sw `writeTogether.sourcesLabel/Hint`, `deliberation.thread.sourcesLabel`,
  `deliberation.thread.addSources`** — the same sources field on the write-together + comment composers.
  `addSources` is a "+ Add sources" toggle; confirm the "+ " prefix + phrasing.

### S13 — mandate rigor (added 2026-07-01)
- **fr/sw `mandate.statusPending`** — "Pending ratification", the badge on a mandate whose indicators aren't
  yet complete. Confirm "Ratification en attente" / "Inasubiri kuidhinishwa" reads as *not-yet-ratified*, not
  *rejected*.
- **fr/sw `mandate.turnoutLine`** — "{voters} of {eligible} eligible members voted ({pct}%)". Carries three
  tokens; keep them. Confirm "membres sur … ont voté" / "kati ya … walipiga kura" is the natural turnout
  phrasing, and the `%` placement reads right.
- **fr/sw `mandate.verification.title` / `mandate.verification.body`** — the static Sybil-resistance
  statement. **Highest-value review item**: the body must stay honest and match the app's existing
  web-of-trust / one-person-one-vote copy (no ID papers, no biometrics, no face scans, no one can buy
  influence). Confirm "toile de confiance communautaire" / "mtandao wa kuaminiana wa jamii" and the
  biometric/face-scan disclaimers land accurately and don't overclaim.
- **fr/sw `mandate.indicatorPending`** ("Target not yet set"), **`mandate.indicatorBaseline`** ("From
  {baseline}"), **`mandate.indicatorCadence`** ("Measured {cadence}") — the indicator target/baseline/cadence
  render. Confirm "À partir de" / "Kutoka" (baseline) and "Mesuré" / "Hupimwa" (cadence) read naturally with
  the interpolated value.
- **fr/sw `mandate.verifiedAdopter`** ("Verified") / **`mandate.claimedAdopter`** ("Claimed") — the
  endorsement badges. Confirm "Vérifié"/"Déclaré" and "Imethibitishwa"/"Imedaiwa" convey *confirmed* vs
  *self-asserted*, not *approved* vs *rejected*.
- **fr/sw `mandate.ratify.*`** (`title`, `intro`, `target`, `targetPlaceholder`, `baseline`,
  `baselinePlaceholder`, `cadence`, `cadencePlaceholder`, `ready`, `incomplete`, `save`, `saving`, `saved`) —
  the host/expert "Prepare for ratification" panel. `intro` explains the host/expert sets each indicator's
  target/baseline/cadence; confirm "hôte ou expert" / "mwenyeji au mtaalamu" and the placeholders' example
  values read naturally.

---

## Session 14 (2026-07-01) — Offline banner (`connectivity.offlineBanner.*`)

Two new keys for the global `OfflineBanner` (shown app-wide, `role="status"`, only while the browser reports
no connection). Distinct from the pre-existing `connectivity.offline` (SyncBadge's short "Offline" pill) — this
is the fuller banner title + body.

- **fr/sw `connectivity.offlineBanner.title`** — "You're offline". fr "Vous êtes hors ligne", sw "Uko nje ya
  mtandao". Confirm this reads as a neutral status statement, not an error/alarm.
- **fr/sw `connectivity.offlineBanner.body`** — "Some content may not load until you reconnect." fr "Certains
  contenus peuvent ne pas se charger tant que vous n'êtes pas reconnecté.", sw "Baadhi ya maudhui yanaweza
  yasipakie hadi utakapounganishwa tena." Confirm the tone stays reassuring/informational rather than
  implying data loss.

One new key for the Profile page's new preferences section (wraps the `DataSaverToggle`, which reuses
existing `connectivity.dataSaver`/`connectivity.dataSaverHint` strings already reviewed):

- **fr/sw `profile.prefs`** — "Preferences". fr "Préférences", sw "Mapendeleo". Section `aria-label` only
  (not visibly rendered as a heading) — confirm it still reads naturally as an accessible section name.

---

## Session 15 (2026-07-02) — SolutionsBoard recomposition + P5.5 generalization

**New keys (Phase 0 — SolutionsBoard):**
- **fr/sw `mechanisms.approval.progressBacked`** — "solutions backed". fr "solutions soutenues", sw
  "suluhisho zilizoungwa mkono". Short inline stat label under the "progress to vote" count — confirm it
  reads naturally truncated (no verb).
- **fr/sw `mechanisms.approval.progressReviewed`** — "experts reviewed". fr "experts ayant examiné", sw
  "wataalam waliokagua". Same compact-stat context.
- **fr/sw `mechanisms.approval.evidenceReviewToggle`** — "Evidence & expert review ({n})". fr "Preuves et
  examen par un expert ({n})", sw "Ushahidi na ukaguzi wa mtaalam ({n})". Inline expand toggle label with a
  count — confirm the `{n}` placement reads naturally.
- **fr/sw `mechanisms.approval.evidenceToggle`** — "Evidence & indicators". fr "Preuves et indicateurs", sw
  "Ushahidi na viashiria". Same toggle when there are no expert reviews.

**Reframed keys (Phase 1 — P5.5 generalization, VftC/Africa → global):**
- **fr/sw `onboarding.invite.lead`** — now "{name} invited you to Gloki — where people across the world
  decide together what to do about the challenges they share." fr "{name} vous a invité·e à Gloki — où des
  personnes du monde entier décident ensemble quoi faire face aux défis qu'elles partagent.", sw "{name}
  amekualika kwenye Gloki — ambapo watu kote ulimwenguni huamua pamoja la kufanya kuhusu changamoto
  wanazoshiriki." Confirm the neutralized (no campaign/region) invite still feels warm and welcoming.
- **fr/sw `mandate.provenanceLine`** — dropped the youth framing → "Deliberated by {participants} people
  across {countries} countries over {months} months." fr "Délibéré par {participants} personnes dans
  {countries} pays pendant {months} mois.", sw "Limejadiliwa na watu {participants} kutoka nchi {countries}
  kwa miezi {months}." Confirm "personnes"/"watu" read naturally in place of the former "jeunes"/"vijana".

## Session 16 (2026-07-03) — Discussion-as-function + page-model repairs

**New keys (DiscussionPill — the persistent per-initiative Discussion button):**
- **fr/sw `stage.discussionPill`** — "Discussion". fr "Discussion", sw "Majadiliano". Compact pill button
  label beside the 4-stage strip.
- **fr/sw `stage.discussionPillActive`** — "In discussion". fr "En discussion", sw "Katika majadiliano".
  The pill's active state when the initiative currently sits in its discussion phase — confirm it reads as
  a state ("currently being discussed"), not a command.
- **fr/sw `stage.discussionPillCount`** — "{label} — {n} comments" (aria-label). fr "{label} — {n}
  commentaires", sw "{label} — maoni {n}". Screen-reader only; confirm the sw noun-number order.

**New keys (CommunityView loading/not-found branches — previously hardcoded English):**
- **fr/sw `community.loading`** — "Loading community…". fr "Chargement de la communauté…", sw "Inapakia
  jumuiya…".
- **fr/sw `community.notFound.title`** — "Community not found". fr "Communauté introuvable", sw "Jumuiya
  haipatikani".
- **fr/sw `community.notFound.body`** — "The community doesn't exist or hasn't loaded yet." fr "Cette
  communauté n’existe pas ou n’a pas encore été chargée.", sw "Jumuiya hii haipo au bado haijapakiwa."
- **fr/sw `community.notFound.back`** — "Back to Communities". fr "Retour aux communautés", sw "Rudi
  kwenye jumuiya".

**Changed keys (5-stage → 4-stage / count-neutral copy after the Discussion IA change):**
- **fr/sw `stage.pipelineOverview`** — now "The governance stages". fr "Les étapes de gouvernance" (was
  "Les cinq étapes…"), sw "Hatua za utawala" (was "Hatua tano…").
- **fr/sw `howGloki.pointer.body`** — "five steps" → "four steps". fr "Ces quatre étapes…", sw "Hatua hizi
  nne…".
- **fr/sw `createCommunity.feature.governance.desc`** — "5-stage" → staged. fr "Processus démocratique par
  étapes…", sw "Mchakato wa kidemokrasia wa hatua kwa hatua…". Confirm "hatua kwa hatua" (step-by-step)
  carries the intended "staged process" sense.
- **fr/sw `createCommunity.whatBody2`** — same "5 étapes"/"hatua 5" → "par étapes"/"hatua kwa hatua" swap
  inside the longer tools sentence.

---

## Session 17 (2026-07-03) — turnout plain language

**Changed key (QV vote footer):**
- **fr/sw `mechanisms.qv.turnoutValue`** — was "{pct}% of {target}% needed" (fr "{pct} % sur {target} %
  requis", sw "Asilimia {pct} kati ya {target} zinazohitajika"); now plain "{pct}% have voted". fr
  "{pct} % ont voté", sw "Asilimia {pct} wamepiga kura". The `{target}` token moved out of this string
  entirely — the note below it (`mechanisms.qv.turnoutNote`, unchanged) still explains "the vote
  completes when {target}% of members have taken part". Confirm the sw subject agreement ("wamepiga
  kura" with an implicit "wanachama") reads naturally in the compact footer.

---

## Session 18 / Wave 1 (2026-07-03) — create-initiative confirmation

**New key (community feed, one-shot success banner after starting an initiative):**
- **fr/sw `initiative.createdConfirmation`** — "Your initiative was created — it appears at the
  top of the feed as soon as it's ready." fr "Votre initiative a été créée — elle apparaîtra en
  haut du fil dès qu'elle sera prête.", sw "Mpango wako umeundwa — utaonekana juu ya orodha mara
  tu utakapokuwa tayari." Confirm the sw subject: the banner refers to the *mpango* (initiative)
  appearing, not the person — "utaonekana" should read as "it will appear".

---

## Session 19 / Wave 2 (2026-07-04) — vote-card recomposition + identity eyebrow

**Merged/renamed keys (vote ballot — the two per-solution accordions became one fold):**
- **fr/sw `mechanisms.qv.commitsMetricsN`** — "Commitments & metrics ({n})". fr "Engagements et
  indicateurs ({n})", sw "Ahadi na vipimo ({n})". Replaces the removed `commitsLabel`
  ("What this commits to ({n})"), `metricsLabel` ("How we'll know it's working ({n})") and the
  un-counted `commitsMetrics` — one label now covers both lists with a combined count. Confirm
  the sw pairing "Ahadi na vipimo" still reads naturally when the list mixes commitments AND
  indicators.

**New keys (vote ballot header + results):**
- **fr/sw `mechanisms.qv.guideToggle`** — "How hearts work" (the inline expand that now holds the
  hearts explainer + privacy line; open on a user's first ballot, collapsed after). fr
  "Comment fonctionnent les cœurs", sw "Jinsi mioyo inavyofanya kazi". Short button label — check
  it doesn't wrap awkwardly at 360px next to "{pct}% of your support used".
- **fr/sw `mechanisms.qv.regionKeyToggle`** — "Region colour key" (the fold hiding the region
  legend under the results). fr "Légende des couleurs par région", sw "Ufunguo wa rangi za
  maeneo". Confirm sw "ufunguo" (key/legend) is the natural word here rather than "maelezo".

**New key (identity pages eyebrow):**
- **fr/sw `identity.eyebrow`** — "Account" (the small line above the page title on
  Communities/Profile/Join pages). fr "Compte", sw "Akaunti".

**Removed keys (removed from en+fr+sw together):** `stage.goTo` (the stage strip no longer
navigates), `mechanisms.qv.commitsLabel`, `mechanisms.qv.metricsLabel`,
`mechanisms.qv.commitsMetrics`.

## Session 20 / Wave 3 (2026-07-04) — stage-feed inline expansion

**New key (expanded feed-card footer link):**
- **fr/sw `stagefeed.openInCommunity`** — "Open in community" (the quiet link at the foot of an
  expanded stage-feed card, routing to the hosting community's feed). fr "Ouvrir dans la
  communauté", sw "Fungua katika jumuiya". Confirm sw "Fungua katika" reads naturally for
  "open (this) inside the community" vs e.g. "Fungua kwenye jumuiya".

**Reused (no new translation, new placement):** `stage.discussionPillActive` ("In discussion")
now also appears as a badge on discussion-stage cards in the Problem feed — check fr "En
discussion" / sw the existing value still read as a status label in that meta-row position.

**Removed key (removed from fr+sw together):** `stagefeed.discussion.info` ("Advances once 33%
share a perspective.") — its banner was unreachable dead code since the /stage/discussion
redirect; no user-facing change.

## Session 21 / Wave 4 (2026-07-05) — menu theme toggle + language switcher

**New keys (global-menu settings footer — the theme control and its labels sit in the
hamburger menu on every screen):**
- **fr/sw `menu.theme`** — "Theme" (caption above the Auto/Light/Dark control). fr "Thème",
  sw "Mandhari". Confirm "Mandhari" is the natural word for a UI colour theme (Android uses it).
- **fr/sw `menu.themeAuto`** — "Auto" (segment label; follows the phone's light/dark setting).
  fr "Auto", sw "Otomatiki". Segments are ~72px wide at 360px — flag if a better sw word
  can't fit (e.g. "Kiotomatiki" may clip; we chose the shorter form).
- **fr/sw `menu.themeLight`** — "Light". fr "Clair", sw "Mwangaza". Confirm "Mwangaza"
  (brightness/light) reads as a THEME name here, not a lamp. Candidates the reviewer should
  weigh: **"Angavu"** (bright — Android pairs "Mandhari angavu" with "Mandhari ya giza", so it
  is the platform-conventional counterpart and fits the segment) vs "Mwangaza"; "Nyeupe" felt wrong.
- **fr/sw `menu.themeDark`** — "Dark". fr "Sombre", sw "Giza". Android convention is
  "mandhari ya giza" — confirm bare "Giza" works as the segment label.
- **fr/sw `menu.language`** — "Language" (caption above the en/fr/sw selector; the selector
  itself keeps endonyms English/Français/Kiswahili). fr "Langue", sw "Lugha".

---

## Session 22 (2026-07-06) — dialog convergence (+15 keys, parity 1141)

Two hand-rolled dialogs had raw untranslated English; they gained `t()` during the S22
shared-Modal ports.

- **fr/sw `members.joinErrorTitle`** — "Couldn't join" (alert title for join failures).
  fr "Adhésion impossible", sw "Imeshindwa kujiunga".
- **fr/sw `members.approveTitle`** — "Confirm identity" (approve-member dialog title).
  fr "Confirmer l'identité", sw "Thibitisha utambulisho".
- **fr/sw `members.approveBody`** — "Do you confirm that the person with the public key below
  is named {name} and looks like this?" fr "Confirmez-vous que la personne avec la clé publique
  ci-dessous se nomme {name} et ressemble à ceci ?", sw "Je, unathibitisha kwamba mtu mwenye
  ufunguo wa umma ulio hapa chini anaitwa {name} na anafanana na hivi?" — confirm the sw
  register for a face/photo comparison ("anafanana na hivi").
- **fr/sw `members.disapprove`** — "Disapprove" (destructive button). fr "Désapprouver",
  sw "Kataa" — confirm "Kataa" (refuse/reject) fits declining an identity confirmation.
- **fr/sw `members.approveFailed`** — "Couldn't save your decision. Please try again."
  (error banner in the approve dialog; added in the S22 review fix wave — makes the section's
  total 15 keys, parity 1141). fr "Impossible d'enregistrer votre décision. Veuillez
  réessayer.", sw "Imeshindwa kuhifadhi uamuzi wako. Tafadhali jaribu tena.".
- **fr/sw `identityTrust.scanTitle`** — "Scan Identity Card". fr "Scanner une carte d'identité",
  sw "Changanua kadi ya utambulisho" — matches the existing `identityTrust.scanMember`
  "Changanua"; confirm it reads naturally for QR scanning (vs the loanword "skani").
- **fr/sw `identityTrust.scanValidating`** — "Validating identity card…". fr "Validation de la
  carte d'identité…", sw "Inathibitisha kadi ya utambulisho…".
- **fr/sw `identityTrust.scanAuthenticated`** — "Authenticated Member". fr "Membre authentifié",
  sw "Mwanachama aliyethibitishwa".
- **fr/sw `identityTrust.scanAgent`** — "Agent: {key}". fr "Agent : {key}", sw "Wakala: {key}".
- **fr/sw `identityTrust.scanContract`** — "Contract: {id}". fr "Contrat : {id}",
  sw "Mkataba: {id}".
- **fr/sw `identityTrust.scanInvalid`** — "Invalid Identity". fr "Identité non valide",
  sw "Utambulisho si halali".
- **fr/sw `identityTrust.scanInvalidFormat`** — "Invalid QR code format". fr "Format de QR code
  non valide", sw "Muundo wa msimbo wa QR si halali".
- **fr/sw `identityTrust.scanNotMember`** — "This agent is not a member of this community".
  fr "Cet agent n'est pas membre de cette communauté", sw "Wakala huyu si mwanachama wa
  jumuiya hii".
- **fr/sw `identityTrust.scanInstructions`** — "Point your camera at a printed identity card QR
  code to verify membership." fr "Pointez votre caméra vers le QR code d'une carte d'identité
  imprimée pour vérifier l'adhésion.", sw "Elekeza kamera yako kwenye msimbo wa QR wa kadi ya
  utambulisho iliyochapishwa ili kuthibitisha uanachama."
- **fr/sw `identityTrust.scanAgain`** — "Scan Again". fr "Scanner à nouveau", sw "Changanua tena".

---

## Session 23 (2026-07-06) — header/nav cohesion (no new strings; −6 keys, parity 1134)

**No new fr/sw strings to review.** The header/nav cohesion work relocated existing copy
(page titles/intros into the AppHeader title block, per-section community headers) but added
no new keys — every string reused an existing key.

**Removed keys (removed from fr + sw together, parity holds 1134 = 1134):** the mandate
document's stat trio + provenance line were dropped as duplicates of the hero card, orphaning
`mandate.statParticipants`, `mandate.statCountries`, `mandate.statBackers`,
`mandate.legitimacyLabel`, `mandate.provenanceLine`, `mandate.jurisdictions`. No user-facing
copy change beyond the de-duplication.

## Session 24 (2026-07-08) — UI-polish Waves 1 + 1b (no strings touched)

**Nothing to review.** Both Wave 1 (DS foundation) and Wave 1b (canonical page-container) were
tokens + SCSS (+ one TSX className) + `DESIGN_SYSTEM.md` only — no user-facing strings added,
changed, or removed. fr/sw parity unchanged from S23.

---

## Session 26 (2026-07-10) — W3 discussion-as-function + CTA vocabulary (−4 keys, 4 re-worded; parity 1135 → 1131)

Wave 3 removed the "Discussion is a stage" holdovers and unified the support-CTA vocabulary.
No new keys; four retired, four re-worded in place (same keys).

**Keys retired (removed from fr + sw together; zero remaining consumers verified):**
`stage.discussionPillActive` ("In discussion" — the pill now always reads the neutral
"Discussion"), `home.discussions` (the HomeView section folded into Problems),
`card.discussProblem` (duplicate button deleted), `deliberation.discussion.open` (duplicate
open button deleted). Note `stage.discussion` itself is **kept** — three dynamic
`` t(`stage.${id}`) `` consumers (StageAdvanceBar, InitiativeStagePanel, CreateInitiativePage)
still describe the journey.

**Re-worded keys (fr + sw updated with the new English defaults):**

- **fr/sw `currency.sendTitle`** — now "Send points" (was "Send Support" — it moves community
  points, not mandate support). fr "Envoyer des points", sw "Tuma pointi" — matches the
  existing `currency.symbol` vocabulary ("points"/"pointi").
- **fr/sw `currency.sendButton`** — now just "Send". fr "Envoyer", sw "Tuma".
- **fr/sw `mandate.card.showSupport`** — now "Back this mandate" (individual conviction CTA).
  fr "Soutenir ce mandat", sw "Unga mkono agizo hili" ("agizo" matches `stage.mandate`).
  **⚠ fr register check:** the org-adoption modal title `mandate.adoptModalTitle` is already
  "Soutenez ce mandat" — the individual CTA uses the infinitive to stay distinct. Confirm the
  infinitive-vs-imperative pair reads as two different actions, or propose a sharper verb for
  the individual CTA (e.g. "Appuyer ce mandat").
- **fr/sw `mandate.adoptCta`** — now "Add your organization" (was "Endorse / adopt"). fr
  "Ajoutez votre organisation", sw "Ongeza shirika lako" — confirm "shirika" covers the mixed
  adopter types shown (youth networks, NGOs, government bodies).

---

## Session 27 (2026-07-11) — W4 context restoration + mandate composition (+4 keys, parity 1131 → 1135)

Wave 4 added the `ContextCard` (shows the item a sub-page acts on) and collapsed the mandate
adopter list. Four new keys, added to fr + sw together; English lives inline in `t()` (en.ts
untouched by design). Two are aria-labels (screen-reader only, never visible), two are a visible
toggle pair.

- **fr/sw `context.discussion.aria`** — aria-label on the discussion page's ContextCard (the
  problem body shown under the header). English "The problem under discussion". fr "Le problème en
  discussion", sw "Tatizo linalojadiliwa". Screen-reader only; confirm it reads naturally as a
  region label (not an instruction).
- **fr/sw `context.suggest.aria`** — aria-label on the suggest-to-author ContextCard (the problem
  title+body shown above the private-suggestion composer). English "The problem you are suggesting
  on". fr "Le problème que vous commentez" (lit. "the problem you are commenting on" — the private
  suggestion isn't a public comment; **⚠ confirm** whether a verb like "sur lequel vous faites une
  suggestion" reads better), sw "Tatizo unalotolea maoni" (**⚠ confirm** "maoni"/opinion vs a
  suggestion-specific noun).
- **fr/sw `mandate.adoption.showAll`** — toggle that reveals the full adopter list; carries `{n}`.
  English "Show all {n} organizations". fr "Voir les {n} organisations", sw "Onyesha mashirika yote
  {n}". `{n}` token present in both; confirm "organisations"/"mashirika" agrees with the mixed
  adopter types (youth networks, NGOs, governments) already shown elsewhere.
- **fr/sw `mandate.adoption.hideList`** — the same toggle when expanded. English "Hide the list".
  fr "Masquer la liste", sw "Ficha orodha".

---

## Session 28 (2026-07-11) — W5 kit-first normalization (+1 new key; 2 renamed; net +1, parity 1135 → 1136)

Wave 5 swapped bespoke controls for the shared kit. Mostly reused existing strings; the i18n delta
is one new ProgressBar accessible name and a rename of the SolutionsBoard evidence-toggle pair (the
disclosure now also holds commitments, so "Evidence…" became "Details"). All added to fr + sw
together; English lives inline in `t()`.

- **fr/sw `trust.your.barLabel`** *(new)* — accessible name (aria-label) for `IdentityTrust`'s
  verification `ProgressBar` (the bespoke bar had no name; the kit requires one — an a11y gain).
  Screen-reader only, never visible. English "Verification progress". fr "Progression de la
  vérification", sw "Maendeleo ya uthibitisho". Confirm it reads as a status label, not an action.
- **fr/sw `mechanisms.approval.detailsToggle`** *(renamed from `evidenceToggle`)* — the
  SolutionsBoard per-solution disclosure toggle when there are no expert reviews. Now folds
  commitments + indicators + sources under one label. English "Details". fr "Détails", sw
  "Maelezo". **⚠ confirm** "Maelezo" (explanations/details) is the right register for a tap-to-expand
  affordance holding commitments + evidence.
- **fr/sw `mechanisms.approval.detailsToggleReviewed`** *(renamed from `evidenceReviewToggle`)* —
  the same toggle when expert reviews exist; carries `{n}` (the review count). English "Details
  ({n})". fr "Détails ({n})", sw "Maelezo ({n})". `{n}` token present in both.

**Keys retired (removed from fr + sw together; zero remaining consumers verified):**
`mechanisms.approval.evidenceToggle` → renamed to `detailsToggle`;
`mechanisms.approval.evidenceReviewToggle` → renamed to `detailsToggleReviewed`.

---

## Session 29 / Wave 6 (2026-07-12) — community chrome (1 re-worded + 1 new key; parity 1136 → 1137)

Wave 6 (the final UI-polish wave) re-worded one existing button and added one short caption key; it
reused existing keys everywhere else (the global-menu injection reuses the `community.menu.*` +
`initiative.start` labels, so it added none there).

- **fr/sw `community.menuButton`** *(re-worded — "Menu" → "Community options")* — now the
  **aria-label** (accessible name) of the secondary control on the community hero card
  (`CommunityCard`): a compact icon button that opens the community's slide-out menu. English
  "Community options". fr "Options de la communauté". sw "Machaguo ya jamii". **⚠ confirm** the sw
  register: *Machaguo ya jamii* = "the community's options/choices" (ma-class plural + `ya` concord) —
  check it reads as a menu/settings affordance, not "community elections/choices" (*chaguo* can also
  mean an electoral choice). A shorter alternative: *Menyu ya jamii*.
- **fr/sw `community.menuCaption`** *(new)* — the short **on-screen caption** printed under that icon
  button (a full label won't fit beside the primary "Start an initiative" at 360px, so the visible
  hint is short while the aria-label carries the full name). English "Options". fr "Options". sw
  "Machaguo". **⚠ confirm** the sw short form *Machaguo* ("options/choices") reads as a menu hint.

---

## Session 30 / Wave A (2026-07-13) — card anatomy unification (1 new key; parity 1137 → 1138)

Wave A moved the Problem card's "Suggest" action + the copyable code chip out of the card body and
into the card chin, and needed a short visible label for the pill (the full sentence won't share a
360px chin row with the Discussion pill). Every other string was reused: `card.suggestToAuthor` is
now the pill's **aria-label** (unchanged), and the threshold-hint keys
`problems.thresholdMetHint` / `problems.thresholdHintShort` were relocated in-code (now the vote
bar's caption), not re-worded.

- **fr/sw `card.suggestToAuthorShort`** *(new)* — the short **on-screen label** on the "Suggest"
  pill in the Problem card chin (a DM-the-author action). The full sentence `card.suggestToAuthor`
  ("Send suggestion to author" / "Envoyer une suggestion à l’auteur" / "Tuma pendekezo kwa
  mwandishi") stays as the pill's aria-label — this is only the visible caption. English "Suggest".
  fr "Suggérer". sw "Pendekeza". **⚠ confirm** both read as the imperative verb "suggest" on a
  button (a short call-to-action), not a noun: fr *Suggérer* (infinitive, standard for FR button
  labels) and sw *Pendekeza* (imperative) — check the sw imperative register suits a UI button.

---

## Session 31 / Waves B+C (2026-07-14) — action-button captions (3 new, 1 revived, 4 retired; parity 1138 → 1137)

Wave C gave the SolutionsBoard action buttons short **on-screen captions** stacked under the
icon+count (they were icon-only), and gave ThreadedDiscussion's Heart a visible "Like" label to
match its Reply/Delete neighbors. The captions are now the buttons' **accessible name** (the old
sentence-length aria-labels were dropped — the visible caption satisfies WCAG 2.5.3 / voice control),
so the three `mechanisms.approval.{upvote,requestReview,suggestMerge}` aria keys and the interpolated
`deliberation.thread.likeCount` were **retired**. All captions must stay ≤ ~1 short line (they wrap to
2 lines inside a ~98px button at 360px; verified no overflow in en/fr/sw).

- **fr/sw `mechanisms.approval.upvoteCaption`** *(new)* — visible caption on the "back this solution"
  button (icon = thumbs-up + the backer count). English "Back this". fr "Soutenir". sw "Unga mkono".
  **⚠ confirm** both read as the imperative "support/back this" on a button (these reuse the retired
  upvote aria's wording, which was already in use).
- **fr/sw `mechanisms.approval.requestReviewCaption`** *(new)* — visible caption on the "ask an expert
  to review this solution" button (icon = microscope + request count). English "Request expert".
  fr "Avis d’expert". sw "Omba mtaalam". **⚠ confirm** the fr *Avis d’expert* ("expert opinion") reads
  as *requesting a review of this solution*, not consulting an expert in person; a verb form like
  *Demander un avis* is an alternative if the noun feels off. sw *Omba mtaalam* = "request expert".
- **fr/sw `mechanisms.approval.suggestMergeCaption`** *(new)* — visible caption on the "propose merging
  this solution into another" button (icon = git-merge, no count). English "Suggest merge".
  fr "Fusionner". sw "Unganisha". **⚠ confirm** both read as "merge/combine" as a button action
  (fr infinitive, sw imperative).
- **fr/sw `deliberation.thread.like`** *(revived — already translated, previously unused)* — now the
  visible label on a discussion comment's Heart button, rendered as "Like (n)" with the count in
  parentheses. English "Like". fr "J’aime". sw "Penda". **⚠ confirm** these read as the "like/heart"
  affordance on a comment (they existed already; now they are actually on screen).
- **Retired (removed from fr + sw):** `mechanisms.approval.upvote`, `mechanisms.approval.requestReview`,
  `mechanisms.approval.suggestMerge` (were the icon buttons' aria-labels), and
  `deliberation.thread.likeCount` (the interpolated "Like ({count})" aria-label). No action needed —
  listed so a reviewer doesn't hunt for them.

---

## Session 32 / Wave D (2026-07-14) — mandate-page recompose (1 renamed key; parity 1137 → 1137)

The published-mandate hero card's eyebrow was renamed from the brand label "Gloki Mandate" to a
section label "Mandate summary" (F2/D6), so the hero and the formal document card stop showing the
same words. The **existing fr/sw copy was reused verbatim** — the old `mandate.card.aria` (the hero
section's invisible aria-label) already held these values; it was retired into a new **visible** key
and the section now uses `aria-labelledby` on the visible eyebrow. **No new translation work** — but
the strings are now on screen, so a quick read-in-context is worth it.

- **fr/sw `mandate.card.eyebrow`** *(renamed from `mandate.card.aria`; same values)* — now the
  **visible** eyebrow atop the mandate summary hero (a shield icon sits before it). English
  "Mandate summary". fr "Résumé du mandat". sw "Muhtasari wa agizo". **⚠ confirm** both read as a
  short section heading ("summary of the mandate") when seen as visible text, not only as an
  aria-label — the wording is unchanged, but its role changed from hidden to shown.
- **Retired (removed from fr + sw):** `mandate.card.aria` — its sole use (the hero section's
  aria-label) was replaced by `aria-labelledby` on the visible eyebrow. Listed so a reviewer
  doesn't hunt for it. The shared `mandate.card.brand` ("Gloki Mandate") is untouched — the
  document card + MandateEngage still use it.

---

## Session 33 (2026-08-05) — conviction editing, the author's view, the organization actor

**+53 keys** (parity 1137 → 1190 in both fr and sw). Three families. All were checked at 360px in
fr and sw with no overflow, but the *meaning* still needs a native read — several carry governance
weight, not just chrome.

### 1. Conviction — editing a commitment (`mechanisms.conviction.*`, 10 keys)

Backing a mandate is no longer locked once given: you can change how long you commit, or withdraw.

- **`change`** en "Change how long" · fr "Changer la durée" · sw "Badilisha muda" — a button on
  your existing commitment.
- **`withdraw`** en "Withdraw backing" · fr "Retirer mon soutien" · sw "Ondoa uungaji mkono".
- **`editHeading`** en "Change how long you'll back this" · fr "Changez la durée de votre soutien"
  · sw "Badilisha muda wa kuunga mkono".
- **`saveChange`** en "Save change" · fr "Enregistrer" · sw "Hifadhi mabadiliko".
- **`backingSince`** en "Backing since {date}" · fr "Vous soutenez ceci depuis le {date}" ·
  sw "Unaunga mkono tangu {date}". **⚠ confirm** the fr preposition reads naturally with the
  localized date format produced by `formatDateTime` (e.g. "5 août 2026, 13:02").
- **`howLabel` / `howTitle`** en "How backing works" (an (i) disclosure).
- **`how1` / `how2` / `how3`** — the three explainer lines. **⚠ these are the important ones.**
  They answer "how much conviction do I have?": there is **no bank** — one backing per person, and
  length of commitment is the only lever. `how3` states the rule that committing for longer keeps
  your original backing date while shortening restarts it. **Confirm fr/sw convey "no budget,
  nothing to spend"** — not "you have a limited amount".

### 2. The author's view of their own solution (`mechanisms.approval.author.*`, 14 keys)

New panel shown only on a solution you wrote.

- **`title`** "Your solution" · **`you`** "You" (your own byline) · **`panelLabel`** (the section's
  accessible name).
- **`openCount`** en "{n} waiting on you" · fr "{n} en attente de vous" · sw "{n} yanakusubiri".
  **⚠ confirm** the sw agreement class is right for a mixed count of requests + suggestions.
- **`reviewAsked`** en "{n} people asked for an expert to review your solution".
- **`reviewDone`** "An expert has reviewed your solution."
- **`reviewNote`** — explains the author cannot grant expert review themselves.
- **`mergeAsked`** en "{name} suggested merging your solution into another one".
- **`accept`** "Accept the merge" · **`decline`** en "Keep mine separate" · fr "Garder la mienne à
  part" · sw "Acha langu peke yake". **⚠ confirm** the decline wording reads as a neutral,
  legitimate choice — not as refusing to cooperate.
- **`mergeAccepted` / `mergeDeclined`** — past-tense confirmations quoting the other solution.
- **`nothing`** — the empty state · **`unknownTarget`** "another solution" (fallback).

### 3. The organization actor (`org.*`, `gate.org.*`, `login.org*`, +2 mandate keys, 29 keys)

A new kind of signed-in actor: organizations endorse or subscribe to **finished mandates** and
never deliberate or vote.

- **`login.orgCta`** en "Sign in as an organization" · **`login.orgHint`** · **`login.or`** "or".
- **`org.signIn.title` / `.intro` / `.nameLabel` / `.countryLabel` / `.countryPlaceholder` /
  `.submit`** — the sign-in modal. **⚠ `org.signIn.intro` is the load-bearing one**: it must make
  clear the organization may read everything but only acts on finished mandates, *because* voting
  stays one person one vote.
- **`org.home.title`** en "Mandates to act on" · **`.subtitle` / `.signedInAs` / `.loading` /
  `.emptyTitle` / `.emptyBody` / `.openMandate` / `.footnote` / `.browse`**.
- **`org.badge`** "Organization".
- **`gate.org.title`** en "Organizations don't take part here" · **`.body`** · **`.action`** —
  shown when an organization opens a participation surface. **⚠ confirm the tone**: it should read
  as a principled boundary, not as a punishment or an error.
- **`mandate.adoptCtaOrg`** en "Respond as {name}" — the CTA when an organization is signed in.
- **`mandate.backing.orgNote`** — why an organization sees the backer count but not the control.

### 4. Mandate backing panel (`mandate.backing.*`, 5 keys)

The published mandate page can now take backing in place instead of sending you to the community
page.

- **`title`** "Back this mandate" · **`intro`** · **`count`** en "{n} people are backing this
  mandate" · **`show`** en "Add or change your backing" · **`hide`** "Hide backing".

---

## Session 35 (2026-09-05) — Causes

**+8 keys** (parity 1190 → 1198 in both fr and sw). The Discussion tab becomes a Causes forum:
root comments are candidate causes voted up/down (1p1v); replies are unchanged conversation and
keep the Heart. All eight keys are new under `causes.*`.

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `causes.vote.group` | Vote on this cause | Voter sur cette cause | Piga kura kuhusu sababu hii | `role="group"` label wrapping the up/down pair. |
| `causes.vote.up` | Vote up — a real driver of the problem | Voter pour — un véritable facteur du problème | Piga kura ya ndiyo — sababu halisi ya tatizo | **⚠ confirm** the sw phrasing reads as "vote yes" rather than a literal up/down direction, which may not translate as cleanly. |
| `causes.vote.down` | Vote down — not a real driver | Voter contre — pas un véritable facteur | Piga kura ya hapana — si sababu halisi | Same up/down-as-yes/no framing as above in sw. |
| `causes.vote.score` | Net score {n} | Score net {n} | Alama halisi {n} | `{n}` can be negative; accessible label only (visual chip shows the signed number directly). |
| `causes.rank` | #{n} | #{n} | #{n} | Rank chip text, shown only on root comments with ≥1 vote and rank ≤15 (carried into Solutions). |
| `causes.hint` | Vote up if this is a real driver of the problem, down if it isn't. | Votez pour si c'est un véritable facteur du problème, contre sinon. | Piga kura ya ndiyo ikiwa hii ni sababu halisi ya tatizo, hapana kama sivyo. | First-use dismissible hint (Banner), shown above the comment list until dismissed. |
| `causes.composer.placeholder` | What is causing this problem? | Quelle est la cause de ce problème ? | Ni nini kinachosababisha tatizo hili? | Replaces the generic "Add to the discussion…" placeholder on this surface. |
| `causes.empty` | Name a cause of this problem to start. | Nommez une cause de ce problème pour commencer. | Taja sababu ya tatizo hili ili kuanza. | Empty-state body, replaces `deliberation.thread.empty` at this call site only (that key is kept as the component's own internal fallback and used elsewhere). |

`common.dismiss` (existing key, both languages) is reused for the hint banner's dismiss button
rather than adding a new `causes.hint.dismiss` key.

### Task 7 — Rename surfaces to "Causes" (labels only, D3)

**+1 key, 5 values changed** (parity 1198 → 1199 in both fr and sw). Ruling D3: the per-problem
Discussion function reads "Causes" everywhere its display default named it as a noun — key names,
`stageKey: 'discussion'`, `/discussion` paths, and `discussionContractId` are all unchanged. The five
existing keys below already had an English/fr/sw entry from an earlier session and are shared across
several call sites (see the task report for the full call-site list), so their **values** changed in
place rather than being added as new keys.

| Key | English (new) | fr (new) | sw (new) | Note |
| --- | --- | --- | --- | --- |
| `causes.explainer` | Causes are ranked by votes. The top 15 are carried into Solutions; a solution must address one of the top 5. | Les causes sont classées par votes. Les 15 premières sont transmises aux solutions ; une solution doit traiter l'une des 5 premières. | Sababu zinapangwa kwa kura. Sababu 15 za juu huchukuliwa hadi Suluhisho; suluhisho lazima lishughulikie mojawapo ya sababu 5 za juu. | **New key.** Caption under the `ContextCard` on `DiscussionStageView`. |
| `header.section.discussion` | Causes (was "Discussion") | Causes (was "Discussion") | Sababu (was "Majadiliano") | AppHeader eyebrow on the per-problem Causes page. |
| `stage.discussion` | Causes (was "Discussion") | Causes (was "Discussion") | Sababu (was "Majadiliano") | Shared "full stage label" family — feeds `StageAdvanceBar`, `InitiativeStagePanel`, and `CreateInitiativePage`'s stepper. |
| `stage.discussionPill` | Causes (was "Discussion", en had no dict entry — inline default only) | Causes (was "Discussion") | Sababu (was "Majadiliano") | The chin pill on initiative cards. |
| `stage.discussionPillCount` | {label} — {n} causes (was "… comments", en inline default only) | {label} — {n} causes (was "… commentaires") | {label} — sababu {n} (was "… maoni {n}") | Count aria for the chin pill; `{label}`/`{n}` tokens preserved. |
| `deliberation.empty.title` | No causes yet (was "No discussion yet", en inline default only) | Pas encore de causes (was "Pas encore de discussion") | Bado hakuna sababu (was "Bado hakuna majadiliano") | `DiscussionEngage` empty-state title (the Causes teaser card on the initiative panel). |
| `card.teaserDiscussion` | Name a cause (was "Join the discussion") | Nommer une cause (was "Rejoindre la discussion") | Taja sababu (was "Jiunge na majadiliano") | **Fix round (D3 label-sweep leftover).** `DiscussionActivityCard`'s collapsed-card teaser on the community feed — missed by the original D3 sweep since its default text didn't contain the literal word "Discussion". |

**Left unchanged, out of scope for D3** — see task report for full reasoning:
- `nav.discussion` (en "Discuss") — drives the global StageFooter bottom nav (cross-community
  "browse by stage"), `HowGlokiWorks` onboarding, and a demo fixture label. The controller's grep for
  literal `'Discussion'` defaults did not surface this key (its value is "Discuss", not "Discussion"),
  and renaming it would touch app-wide navigation beyond this task's stated scope. **⚠ flag for a
  future wave** if the bottom nav should also read "Causes" for consistency with the header/pill.
- `collab.flow.discussion` (registry.ts label "Discussion") — a *different* feature: the generic
  "Add Tab" Teamwork flow for collaboration groups, unrelated to the per-problem pipeline stage.
- `deliberation.discussion.teaser` ("{c} comments · {p} people") and `deliberation.empty.body` ("Be
  the first to weigh in on this problem.") — generic, don't name the function; left as-is.
- `context.discussion.aria` ("The problem under discussion") — generic noun use of "discussion",
  not a display default naming the renamed function.
- `initiative.stages.discussion.desc` on `CreateInitiativePage` — describes the participation
  mechanic, not named in the task's file list; left unchanged.

### Task 8 — Discussion status pill (D6, F3–F5)

**+7 keys** (parity 1199 → 1206 in both fr and sw). A five-band read of Causes-discussion
agreement (New / Contested / Divided / Converging / Consensus), shown as a small dot+word
Badge on every initiative card and as the discussion page's header subtitle.

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `causes.status.open` | New | Nouveau | Mpya | Floor band — fewer than 10 total votes or fewer than 3 voted-on root comments. |
| `causes.status.contested` | Contested | Contesté | Inapingwa | agreement < 0.25. |
| `causes.status.divided` | Divided | Divisé | Imegawanyika | 0.25 ≤ agreement < 0.5. |
| `causes.status.converging` | Converging | Convergent | Inakaribiana | 0.5 ≤ agreement < 0.75. |
| `causes.status.consensus` | Consensus | Consensus | Makubaliano | agreement ≥ 0.75. |
| `causes.status.scoped` | Consensus among {n} Gloki participants in {community} | Consensus parmi {n} participants Gloki à {community} | Makubaliano kati ya washiriki {n} wa Gloki katika {community} | Off-app accessible name / tooltip, Consensus band only (F4). `{n}` = distinct voters, `{community}` may be `''` where no name is in scope (e.g. `InitiativeStageCard`'s shared shell). |
| `causes.status.scopedNoCommunity` | Consensus among {n} Gloki participants | Consensus entre {n} participants Gloki | Makubaliano kati ya washiriki {n} wa Gloki | **New key (fix round, F4 walk finding).** `statusAccessibleName` fallback when `communityName` is empty/undefined — fixes the preview bug where the community-feed card pill announced "…in " with a trailing blank. Used instead of `causes.status.scoped` (never with an empty `{community}` interpolation) whenever no community name is in scope. |
| `causes.status.aria` | Causes discussion: {word} | Discussion des causes : {word} | Majadiliano ya sababu: {word} | Off-app accessible name / tooltip for the other four bands; `{word}` is the already-translated status word. |

**⚠ width-risk (F5), not a translation defect:** several sw words exceed the 12-character
en/fr budget the pill's `.word` box is sized to — `Inapingwa` (9), `Imegawanyika` (12, exactly
at the limit), `Inakaribiana` (12, exactly at the limit) fit; none actually overflow at the
current 12ch cap, but they were the words used to build and hand-verify the dot-only overflow
degradation (F5: the word never ellipsizes — on overflow it hides off-screen and the Badge's
dot + accessible name carry the status instead). Re-check this budget if any of the five words
change length in native review.

### Task 10 — TopCausesPanel + required cause alignment (D5, F2)

**+10 keys, 1 value changed** (parity 1207 → 1217 in both fr and sw). Adding a solution now
requires picking which of the top-5 ranked causes it addresses (once any exist); the pre-filled
`SearchableSelect` shows `#{rank} {text}`. The Solutions board gains a collapsible "Top causes"
panel above the Add-solution row, and every solution card now carries a one-line cause-alignment
chip (Addresses cause / Cause no longer ranked / Proposed before any cause was ranked).

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `causes.align.prompt` | Which cause does this address? | Quelle cause cette solution traite-t-elle ? | Suluhisho hili linashughulikia sababu ipi? | Shown above the cause `SearchableSelect` in the add-solution modal, only when ≥1 cause is ranked. |
| `causes.align.hint` | Your metrics and implementation measures should follow from this cause. | Vos indicateurs et mesures de mise en œuvre devraient découler de cette cause. | Viashiria vyako na hatua za utekelezaji zinapaswa kutokana na sababu hii. | Hint line under the prompt above. |
| `causes.align.placeholder` | Choose a cause | Choisir une cause | Chagua sababu | `SearchableSelect` placeholder (not shown once pre-selected). |
| `causes.addresses` | Addresses cause: {text} | Traite la cause : {text} | Inashughulikia sababu: {text} | Per-solution chip first line; `{text}` is the cause comment's own text (already user-authored, not re-translated). |
| `causes.rankNow` | Cause now ranked #{n} | Cause désormais classée #{n} | Sababu sasa imeorodheshwa #{n} | Badge shown when the addressed cause is still in the carried top 15. |
| `causes.unranked` | Cause no longer ranked | Cause qui n'est plus classée | Sababu haiorodheshwi tena | Badge shown when the addressed cause fell below the top 15, or (rarely) was deleted — in the deleted case this badge shows alone, with no `causes.addresses` line, since the text isn't recoverable. |
| `causes.beforeRank` | Proposed before any cause was ranked | Proposée avant qu'aucune cause ne soit classée | Ilipendekezwa kabla ya sababu yoyote kuorodheshwa | Badge shown when the solution has no cause id at all (created before D5 shipped, or the discussion had no ranked causes yet). |
| `causes.panel.title` | Top causes ({n}) | Causes principales ({n}) | Sababu kuu ({n}) | `TopCausesPanel`'s collapsible header; `{n}` is the number of rows shown (capped at 15, the carried boundary). |
| `causes.panel.solutions` | {k} solutions | {k} solutions | Suluhisho {k} | Per-row solution count inside the panel; `{k}` = solutions whose `causeId` matches that row's comment id. |
| `causes.none` | No causes ranked yet — start in the Causes discussion. | Aucune cause classée pour l'instant — commencez dans la discussion Causes. | Hakuna sababu iliyoorodheshwa bado — anza kwenye majadiliano ya Sababu. | `EmptyState` body inside the panel when no root comments exist yet. |

**Value changed in place** — `mechanisms.approval.commitmentsPrompt`: was "Who and what needs to
change?" / fr "Qui et quoi doivent changer ?" / sw "Nani na nini lazima vibadilike?"; now "Implementation
measures — who and what needs to change?" / fr "Mesures de mise en œuvre — qui et quoi doivent changer ?"
/ sw "Hatua za utekelezaji — nani na nini lazima vibadilike?" (disambiguates from the new cause-alignment
prompt directly above it in the same modal; wire key/value stays `commitments`).

`causes.rank` and `causes.vote.score` (both existing keys from the Task 6 causes-voting batch) are
reused as-is inside `TopCausesPanel`'s rows and `SolutionEvidence`'s cause chip — no new keys needed
for those.

### Task 14 — Impact assessment form, card, board CTA, voter surfaces (D7, D12)

**+30 keys, 1 key retired** (parity 1217 → 1246 in both fr and sw). Any of the top-10 writers
(or a wider rung when too few qualify — D12's eligibility ladder) can submit a structured
"impact assessment" on a solution they didn't write: what it targets, whether that's the cause
or a symptom, its mechanism, broader effects, risks, opportunity costs, and time horizon. Up to
3 per solution. Shown as cards on the Solutions board (folded, after the cause chip), and —
because they ride the same approval contract as commitments/metrics — also on the QV ballot,
QV results, the read-only vote preview, and the published Mandate card ("Why we expected this to
work").

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `impact.field.targetLabel` | Target | Cible | Lengo | Form field label + `ImpactAssessmentCard` row label. |
| `impact.field.target` | What cause or mechanism does this solution target? | Quelle cause ou quel mécanisme cette solution vise-t-elle ? | Suluhisho hili linalenga sababu au utaratibu gani? | Helper prompt under the target field (brief's verbatim text). |
| `impact.field.targetsCauseLabel` | Cause or symptom | Cause ou symptôme | Sababu au dalili | SegmentedControl field label + card row label. |
| `impact.field.targetsCause` | Does it target the cause or a symptom? | Vise-t-elle la cause ou un symptôme ? | Je, linalenga sababu au dalili? | Helper prompt above the Cause/Symptom/Both control. |
| `impact.field.mechanismLabel` | Mechanism | Mécanisme | Utaratibu | Form field label + card row label. |
| `impact.field.mechanism` | How is it expected to produce its intended effect? | Comment est-elle censée produire son effet attendu ? | Linatarajiwa kuleta athari yake iliyokusudiwa vipi? | Helper prompt. |
| `impact.field.broaderEffectsLabel` | Broader effects | Effets plus larges | Athari pana zaidi | Form field label + card row label. |
| `impact.field.broaderEffects` | Expected broader effects and consequences | Effets et conséquences plus larges attendus | Athari na matokeo pana zaidi yanayotarajiwa | Helper prompt. |
| `impact.field.risksLabel` | Risks | Risques | Hatari | Form field label + card row label. |
| `impact.field.risks` | Potential risks and trade-offs | Risques potentiels et compromis | Hatari zinazowezekana na mizani ya kubadilishana | Helper prompt. |
| `impact.field.opportunityCostsLabel` | Opportunity costs | Coûts d'opportunité | Gharama za fursa | Form field label + card row label. |
| `impact.field.opportunityCosts` | Opportunity costs — what is given up by choosing this? | Coûts d'opportunité — à quoi renonce-t-on en choisissant cette solution ? | Gharama za fursa — ni nini kinachopotea kwa kuchagua hili? | Helper prompt (brief's verbatim text; repeats the label as a lead-in). |
| `impact.field.timeHorizonLabel` | Time horizon | Horizon temporel | Muda unaotarajiwa | Form field label + card row label. |
| `impact.field.timeHorizon` | Time horizon — how quickly it should work, and how long the effect should last | Horizon temporel — à quelle vitesse elle devrait agir, et combien de temps l'effet devrait durer | Muda unaotarajiwa — litafanya kazi haraka kiasi gani, na athari itadumu kwa muda gani | Helper prompt (brief's verbatim text). |
| `impact.targets.cause` | Cause | Cause | Sababu | SegmentedControl option + the card's rendered word for `targetsCause: 'cause'`. |
| `impact.targets.symptom` | Symptom | Symptôme | Dalili | SegmentedControl option + rendered word. |
| `impact.targets.both` | Both | Les deux | Zote mbili | SegmentedControl option + rendered word. |
| `impact.formTitle` | Assess this solution's impact | Évaluer l'impact de cette solution | Tathmini athari ya suluhisho hili | `ImpactAssessmentForm`'s Modal title. |
| `impact.intro` | Summarise, in plain words, what this solution is meant to change and what it will cost. | Résumez, en mots simples, ce que cette solution est censée changer et ce qu'elle va coûter. | Fupisha, kwa maneno rahisi, kile suluhisho hili linalokusudiwa kubadilisha na gharama itakayosababisha. | Intro line, brief's verbatim text. |
| `impact.submit` | Submit assessment | Envoyer l'évaluation | Tuma tathmini | Form submit button. |
| `impact.nOfMax` | Assessment {i} of {max} | Évaluation {i} sur {max} | Tathmini {i} kati ya {max} | `ImpactAssessmentCard` header; `{max}` is always 3 (`ASSESSORS_PER_SOLUTION`). |
| `impact.count` | Impact assessments · {n}/3 | Évaluations d'impact · {n}/3 | Tathmini za athari · {n}/3 | Board per-solution chin count. |
| `impact.cta` | Assess impact | Évaluer l'impact | Tathmini athari | Board chin CTA pill (outlined, `$radius-full`, shown only when `canAssess`). |
| `impact.rung.noFloor` | Open to the top 10 writers | Ouvert aux 10 premiers rédacteurs | Wazi kwa waandishi 10 bora | Rung copy shown when the eligibility ladder relaxed past `strict` (top 10, no `causeScore>0` floor). |
| `impact.rung.top25` | Open to the top 25 writers | Ouvert aux 25 premiers rédacteurs | Wazi kwa waandishi 25 bora | Rung copy for the `top-25` step. |
| `impact.rung.anyVerified` | Open to any verified member | Ouvert à tout membre vérifié | Wazi kwa mwanachama yeyote aliyethibitishwa | Rung copy for the `any-verified` floor. |
| `impact.foldN` | Impact assessments ({n}) | Évaluations d'impact ({n}) | Tathmini za athari ({n}) | `<details>` fold summary — Solutions board evidence fold, QV ballot + results, VotePreview. |
| `impact.mandateHeading` | Why we expected this to work | Pourquoi nous pensions que cela fonctionnerait | Kwa nini tulitarajia hili lifanye kazi | MandateCard section heading, shown only when the winning solution has ≥1 assessment. |
| `mechanisms.qv.measuresN` | Implementation measures ({n}) | Mesures de mise en œuvre ({n}) | Hatua za utekelezaji ({n}) | New fold (was folded into the retired `commitsMetricsN`) — commitments only, QV ballot + results + VotePreview. |
| `mechanisms.qv.metricsN` | Metrics ({n}) | Indicateurs ({n}) | Vipimo ({n}) | New fold — author-proposed + expert-validated metrics, deduped (`Array.from(new Set([...]))`). |

**Keys retired** — `mechanisms.qv.commitsMetricsN` ("Commitments & metrics ({n})" / fr "Engagements
et indicateurs ({n})" / sw "Ahadi na vipimo ({n})"): the single flattened commitments+metrics fold
it labelled was replaced by the two separate `measuresN`/`metricsN` folds above (plus the new
`impact.foldN` fold) on both the QV ballot and results views — its only two call sites. Confirmed
unused app-wide (`grep -rn "commitsMetricsN" src`) before removing it from both `fr.ts` and `sw.ts`.

`mechanisms.approval.author.you` (existing key) is reused as-is for the "You" byline on
`ImpactAssessmentCard` when the viewer is the assessment's own author — no new key needed.

### Task — Final-review fix wave (2026-09-05)

Keys added while applying the whole-branch review findings for the 2026-09-02 Causes/Impact
prompt (readiness gates, singular/plural counts, strict-rung copy).

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `causes.align.loading` | Loading causes… | Chargement des causes… | Inapakia sababu… | `SolutionsBoard`'s "+ Add a solution" button `title` while `discussionReady` is still false. |
| `causes.panel.solutions.one` | 1 solution | 1 solution | Suluhisho 1 | `TopCausesPanel`'s per-cause solution-count badge, singular case (F9). |
| `causes.panel.solutions.many` | {k} solutions | {k} solutions | Suluhisho {k} | Same badge, plural/zero case — replaces the retired `causes.panel.solutions` below. |
| `impact.rung.strict` | Open to the top 10 writers who have named a cause | Ouvert aux 10 premiers rédacteurs ayant nommé une cause | Wazi kwa waandishi 10 bora waliotaja sababu | `rungCopy`'s `'strict'` case (F10) — previously returned `null` (no rung note shown) even at the strictest, most-common rung. |

**Key retired** — `causes.panel.solutions` ("{k} solutions" / fr "{k} solutions" / sw "Suluhisho
{k}"): replaced by the singular/plural pair above, following the `deliberation.thread.count.one`/
`.many` precedent. Confirmed unused app-wide (`grep -rn "causes.panel.solutions'" src`) before
removing it from both `fr.ts` and `sw.ts`.

### Task — Panel R3 judge MUST fix wave (2026-09-06)

**+2 keys** (parity 1249 → 1251 in both fr and sw at the wave's start; see "How to deliver fixes"
for the re-measured final count). Both are new accessibility/explanation strings from the
adversarial-panel judge ruling — no existing key's value changed.

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `causes.vote.locked` | Voting on causes is open to verified community members. | Le vote sur les causes est réservé aux membres vérifiés de la communauté. | Kupiga kura kuhusu sababu ni kwa wanachama waliothibitishwa wa jumuiya. | `ThreadedDiscussion`'s locked-vote explanation (P15) — visible line + `aria-describedby` on both disabled vote buttons for a viewer who cannot participate (an organization/ministry account is the reachable case, `useCommunityTrust.ts`). Copy states the rule rather than "get verified" because that account type can never satisfy it. |
| `impact.allRequired` | All fields are required. | Tous les champs sont obligatoires. | Sehemu zote zinahitajika. | `ImpactAssessmentForm`'s required-fields note (D5a) — the one string that states why the seven-field Submit button is disabled; previously only a stub-only error string that a working `canSubmit` guard made unreachable. |

**Also fixed in this wave (values changed, no new keys):**
- `causes.status.scoped` (fr) — `'Consensus parmi {n} participants Gloki à {community}'` →
  `'Consensus parmi {n} participants Gloki dans {community}'` (D8: `à` reads wrong before an
  organisation name, which is what every seeded community name is).
- `causes.status.scopedNoCommunity` (fr) — `'Consensus entre {n} participants Gloki'` →
  `'Consensus parmi {n} participants Gloki'` (D8: the sibling function must not switch
  `parmi`/`entre` between its two branches).
- `initiative.stages.discussion.desc` / `initiative.stages.problem.desc` (fr + sw) — rewritten to
  match the renamed "Causes" stage and to drop threshold numbers ("50%"/"33%") that no code
  enforces (P11, D3-companion).

**Explicitly not added** — `causes.status.scoped.one`/`.many` singular forms: the judge ruled a
third status-formula floor (`MIN_PARTICIPANTS = 3`, `src/utils/discussionStatus.ts`) that makes
`status.participants < 3` structurally unreachable inside `computeDiscussionStatus`, so the
singular "Consensus among 1 Gloki participant" string this would have served can never render.
Do not add these keys unless that floor is later lowered.

**Routed to native review, not fixed in this wave** (judge D8/D9/D12, LATER):
- `sw.ts` `impact.field.risks` — "Hatari zinazowezekana na mizani ya kubadilishana" calques
  "trade-offs" literally ("scales of exchanging") where the sibling `impact.field.opportunityCosts`
  glosses the same concept in plain Swahili instead. Proposed native-review alternative: replace
  "mizani ya kubadilishana" with a plain-language gloss consistent with `opportunityCosts`'s style.
- `fr.ts` — gender agreement of `Contesté / Divisé / Convergent` inside `'Discussion des causes :
  {word}'`, and `rédacteurs` → `contributeurs` (the latter blocked on an English "writers" →
  "contributors" product-vocabulary decision that has not been made).
- `fr.ts` `causes.panel.solutions.one`/`.many` — French takes the singular for zero, so a discussion
  with zero solutions renders "0 solution" not "0 solutions"; flag for a native reviewer to confirm
  whether the singular form should special-case zero.

---

## Session 36 (2026-09-06) — Community verification, Wave 1

**+62 keys, −1 retired, 3 values changed in place** (parity 1251 → 1312 in both fr and sw; the whole-branch review's fix wave added three keys and changed three existing values — tables at the end of this section). Prompt 2 Wave 1 ships the platform-wide
verification hub and its request / approve / invite pages under `/identity/verification/*`, plus a dev-only
scenario switcher. All new keys live under `verification.*` and `demo.verification.*`. Spec:
`docs/superpowers/specs/2026-09-06-s36-verification-w1-design.md`.

**Register questions for both reviewers, up front:**
- **fr — the inclusive `·e` forms** (`vérifié·e`, `garant·e`, `parrainé·e`, `invité·e`). These follow the
  overlay's existing habit (`Vérifié·e`) — confirm the house style is to keep the median point everywhere the
  addressee's gender is unknown, or prefer a neutral rewrite ("vous êtes une personne vérifiée").
- **fr — "caution" / "se porter garant" for *vouch*.** The overlay already uses "parrainage" for the trust
  count (`trust.vouched`: "Parrainé·e par {count}"). The new pages mix *garant* (the act) with *parrainé*
  (the state). Please settle on one family.
- **sw — "udhamini" / "kudhamini" for *vouch*** (the overlay already uses "Amedhaminiwa na {count}").
  Confirm this reads as "vouch for a person" rather than "sponsor/guarantee financially" in everyday Swahili.
- **sw — "Thibitishwa" as the page title** (imperative/passive "Be verified"). An alternative is "Pata
  uthibitisho".
- **Both — the "✓" glyph** in `verification.request.sent` / `verification.invite.requested` is part of the
  string; keep it or drop it consistently across the three locales.
- **fr — plural agreement in count templates.** `verification.hub.progress` shipped as "{count} approbations sur
  {threshold} reçues", which renders "1 approbations … reçues" at count = 1 (the hub headline). Rewritten
  agreement-free in the fix wave ("Approbations reçues : {count} sur {threshold}"). Please scan the other fr
  `{count}`/`{n}` strings in this section for the same trap.
- **fr — `verification.request.vouched` = "Garant·e" as a *badge*** on a member row. English "Vouched" means
  "this person vouched for you"; "Garant·e" reads as the person's role — confirm it is not read as "you are
  their guarantor".
- **fr — tense in `verification.approve.asked`** ("vous demande de vous porter garant·e", present) is rendered
  as "{asked} · il y a 5h"; English is past ("asked you to vouch"). Present + "5h ago" is slightly off.
- **sw — `verification.request.vouched` = "Amekudhamini"** is a full clause ("s/he has vouched for you") used as
  a badge — check sense and length in the 360px row's action slot.
- **sw — `verification.hub.goHome` = "Nenda Mwanzo"** — confirm "Mwanzo" matches the app's existing sw Home label.
- **sw — person shift:** `verification.hub.verifiedTitle` = "Umethibitishwa" (2nd person) vs
  `demo.verification.verified` = "Amethibitishwa" (3rd person). Deliberate (scenario labels describe the user
  from outside) — confirm it does not read as an inconsistency.
- **Both — the inclusive midpoint at `$text-sm`:** does "·e" render legibly on a cheap Android, and how do
  fr screen readers pronounce it?

### Task 5 — Hub, pathway cards, approval history (`verification.*`, 25 keys)

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `verification.title` | Get verified | Se faire vérifier | Thibitishwa | AppHeader h1 of the hub; reuses the wording of the existing `gate.getVerified`. |
| `verification.eyebrow` | Verification | Vérification | Uthibitisho | Eyebrow above every verification page title. |
| `verification.hub.progress` | {count} of {threshold} approvals received | {count} approbations sur {threshold} reçues | Umepokea idhini {count} kati ya {threshold} | `{threshold}` is always 4. Heading of the status card. |
| `verification.hub.explain` | Four members vouching that they know you as a real person makes you Verified everywhere on Gloki — no ID papers, no face scans. | Quatre membres attestant qu’ils vous connaissent comme une vraie personne vous rendent Vérifié·e partout sur Gloki — sans papiers d’identité ni reconnaissance faciale. | Wanachama wanne wanaothibitisha kuwa wanakujua kama mtu halisi hukufanya Uthibitishwe kila mahali kwenye Gloki — bila vitambulisho wala uchanganuzi wa uso. | Claims-honesty line; must keep "no ID papers, no face scans". |
| `verification.hub.verifiedTitle` | You’re verified | Vous êtes vérifié·e | Umethibitishwa | |
| `verification.hub.verifiedBody` | Verified members can vote and back mandates in every community they join. | Les membres vérifiés peuvent voter et soutenir des mandats dans chaque communauté qu’ils rejoignent. | Wanachama waliothibitishwa wanaweza kupiga kura na kuunga mkono maagizo katika kila jumuiya wanayojiunga nayo. | "back mandates" = conviction backing; sw "kuunga mkono maagizo" — confirm "maagizo" is the overlay's word for mandate (it is on `nav.mandate`). |
| `verification.hub.goHome` | Go to Home | Aller à l’accueil | Nenda Mwanzo | Button. |
| `verification.hub.pathways` | Ways to get approvals | Comment obtenir des approbations | Njia za kupata idhini | Section h2. |
| `verification.hub.requestsLink` | Requests to vouch | Demandes de caution | Maombi ya udhamini | Navigation row to the approve page. |
| `verification.hub.requestsPending` | {n} waiting | {n} en attente | {n} yanasubiri | Badge; `{n}` ≥ 1 only. |
| `verification.history.title` | Your approvals | Vos approbations | Idhini zako | Section h2. |
| `verification.history.empty` | No approvals yet. Ask a member to vouch for you. | Aucune approbation pour l’instant. Demandez à un membre de se porter garant. | Bado hakuna idhini. Muombe mwanachama akudhamini. | Empty state. |
| `verification.method.direct` | Vouched for you | S’est porté·e garant·e de vous | Alikudhamini | Caption under an approver's name. |
| `verification.method.invitation` | Invited you | Vous a invité·e | Alikualika | Caption for the inviter. |
| `verification.member.online` | Online | En ligne | Mtandaoni | `aria-label` of the presence dot (never visible text). |
| `verification.member.offline` | Offline | Hors ligne | Nje ya mtandao | Same. |
| `verification.pathway.request.title` | Ask a member | Demander à un membre | Muombe mwanachama | Card h3. |
| `verification.pathway.request.body` | Choose verified members who know you and ask them to vouch. | Choisissez des membres vérifiés qui vous connaissent et demandez-leur de se porter garants. | Chagua wanachama waliothibitishwa wanaokujua na uwaombe wakudhamini. | |
| `verification.pathway.request.cta` | Ask a member | Demander à un membre | Muombe mwanachama | Button; deliberately identical to the title. |
| `verification.pathway.invite.title` | Invitations | Invitations | Mialiko | Card h3. |
| `verification.pathway.invite.body` | Get invited by a verified member — or, once verified, invite people you know. | Faites-vous inviter par un membre vérifié — ou, une fois vérifié·e, invitez des personnes que vous connaissez. | Alikwa na mwanachama aliyethibitishwa — au, ukishathibitishwa, waalike watu unaowajua. | |
| `verification.pathway.invite.cta` | Invitations | Invitations | Mialiko | Button. |
| `verification.request.title` | Ask a member to vouch | Demander une caution | Omba udhamini | AppHeader h1 of the request page. |
| `verification.approve.title` | Requests to vouch | Demandes de caution | Maombi ya udhamini | AppHeader h1 of the approve page. |
| `verification.invite.title` | Invitations | Invitations | Mialiko | AppHeader h1 of the invite page. |

### Task 6 — Request page (`verification.request.*`, 10 keys)

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `verification.request.intro` | Members you know can confirm you’re a real person. Each approval counts toward your four. | Les membres qui vous connaissent peuvent confirmer que vous êtes une vraie personne. Chaque approbation compte parmi vos quatre. | Wanachama wanaokujua wanaweza kuthibitisha kuwa wewe ni mtu halisi. Kila idhini inahesabiwa kati ya nne zako. | |
| `verification.request.search` **[removed 2026-12-13]** | Search by name | Rechercher par nom | Tafuta kwa jina | `<label>` of the search field. |
| `verification.request.searchPlaceholder` **[removed 2026-12-13]** | Name | Nom | Jina | Placeholder. |
| `verification.request.cta` | Request | Demander | Omba | 32px-tall row button — keep it one short word. |
| `verification.request.sent` | Requested ✓ | Demandé ✓ | Imeombwa ✓ | Disabled state; see the ✓ question above. |
| `verification.request.vouched` | Vouched | Garant·e | Amekudhamini | Badge on members who already vouched. |
| `verification.request.noResponse` | No response | Sans réponse | Hakuna jibu | Disabled state after a decline (E2). |
| `verification.request.approvedToast` | {name} vouched for you | {name} s’est porté·e garant·e de vous | {name} amekudhamini | Toast; `{name}` is a person. |
| `verification.request.declinedToast` | {name} didn’t respond this time | {name} n’a pas répondu cette fois | {name} hakujibu wakati huu | Toast. |
| `verification.request.empty` **[removed 2026-12-13]** | No members match. | Aucun membre ne correspond. | Hakuna mwanachama anayelingana. | Empty search; also reused by the invite page's list. |

### Task 7 — Approve page (`verification.approve.*`, 7 keys)

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `verification.approve.intro` | Approve only people you know are real. Your vouch counts toward their four. | N’approuvez que des personnes dont vous savez qu’elles sont réelles. Votre caution compte parmi leurs quatre. | Idhinisha tu watu unaojua ni halisi. Udhamini wako unahesabiwa kati ya nne zao. | |
| `verification.approve.asked` | asked you to vouch | vous demande de vous porter garant·e | anakuomba umdhamini | Lower-case fragment after the requester's name: "Wanjiru Kamau · asked you to vouch · 5h ago". |
| `verification.approve.approve` | Approve | Approuver | Idhinisha | Primary button; also the check-state label. |
| `verification.approve.decline` | Decline | Refuser | Kataa | Ghost button. |
| `verification.approve.emptyVerified` | No requests right now. | Aucune demande pour l’instant. | Hakuna maombi kwa sasa. | |
| `verification.approve.emptyUnverified` | Members can ask you to vouch once you’re verified. | Les membres pourront vous demander une caution une fois que vous serez vérifié·e. | Wanachama wataweza kukuomba udhamini ukishathibitishwa. | |
| `verification.approve.approvedToast` | You vouched for {name} | Vous vous êtes porté·e garant·e de {name} | Umemdhamini {name} | Toast. |

### Task 8 — Invite page (`verification.invite.*`, 10 keys)

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `verification.invite.formIntro` | Invite someone you know. Ticking the box counts as your vouch for them. | Invitez quelqu’un que vous connaissez. Cocher la case vaut caution de votre part. | Alika mtu unayemjua. Kutia alama kwenye kisanduku ni udhamini wako kwake. | Verified branch only. |
| `verification.invite.name` | Their name | Son nom | Jina lake | `<label>`. |
| `verification.invite.email` | Their email | Son e-mail | Barua pepe yake | `<label>`. |
| `verification.invite.vouch` | I know this person and vouch for them | Je connais cette personne et je me porte garant·e | Namjua mtu huyu na ninamdhamini | Checkbox label. |
| `verification.invite.send` | Send invitation | Envoyer l’invitation | Tuma mwaliko | Submit button. |
| `verification.invite.sentToast` | Invitation recorded for {name} — this demo sends no email. | Invitation enregistrée pour {name} — cette démo n’envoie aucun e-mail. | Mwaliko umerekodiwa kwa {name} — demo hii haitumi barua pepe. | Claims-honesty: the demo sends nothing; keep that clause. |
| `verification.invite.requestIntro` | Verified members can invite you. Ask someone who knows you. | Les membres vérifiés peuvent vous inviter. Demandez à quelqu’un qui vous connaît. | Wanachama waliothibitishwa wanaweza kukualika. Muombe mtu anayekujua. | Unverified branch. |
| `verification.invite.requestCta` | Request invitation | Demander une invitation | Omba mwaliko | 32px-tall row button — fr is the longest; it fits at 360px today. |
| `verification.invite.requested` | Requested ✓ | Demandé ✓ | Imeombwa ✓ | Disabled state. |
| `verification.invite.requestedToast` | Invitation request sent to {name} | Demande d’invitation envoyée à {name} | Ombi la mwaliko limetumwa kwa {name} | Toast. |

### Task 9 — Dev-only scenario switcher (`demo.verification.*`, 7 keys)

Only reachable in development builds (`import.meta.env.DEV`); low priority for the native pass, listed for parity.

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `demo.verification.menu` | Demo: verification state | Démo : état de vérification | Demo: hali ya uthibitisho | Global-menu item. |
| `demo.verification.title` | Verification demo state | État de vérification (démo) | Hali ya uthibitisho (demo) | Modal title. |
| `demo.verification.body` | Applies a scenario and reloads. | Applique un scénario et recharge la page. | Inaweka hali na kupakia upya ukurasa. | |
| `demo.verification.unverified` | Unverified (0 approvals) | Non vérifié (0 approbation) | Hajathibitishwa (idhini 0) | |
| `demo.verification.partial` | Partly vouched (2 of 4) | Partiellement cautionné (2 sur 4) | Amedhaminiwa kwa sehemu (2 kati ya 4) | |
| `demo.verification.verified` | Verified (4 of 4) | Vérifié (4 sur 4) | Amethibitishwa (4 kati ya 4) | |
| `demo.verification.memberView` | Verified member with requests waiting | Membre vérifié avec des demandes en attente | Mwanachama aliyethibitishwa mwenye maombi yanayosubiri | |

### Fix wave — whole-branch review (2026-09-06)

**+3 keys.**

| Key | English | fr | sw | Note |
| --- | --- | --- | --- | --- |
| `verification.demoNote` | Demo: these members reply automatically. No real person is contacted. | Démo : ces membres répondent automatiquement. Aucune personne réelle n’est contactée. | Demo: wanachama hawa hujibu kiotomatiki. Hakuna mtu halisi anayewasiliana naye. | Claims-honesty line under the intro of the request AND approve pages (review I1). |
| `verification.approve.approved` | Approved | Approuvé·e | Imeidhinishwa | The 300 ms check state after Approve (was reusing the imperative `approve`). |
| `verification.invite.empty` **[removed 2026-12-13]** | No verified members yet. | Aucun membre vérifié pour l’instant. | Bado hakuna mwanachama aliyethibitishwa. | Empty list on the unverified invite page (was reusing the search-empty string). |

**3 values changed in place** (existing keys; English defaults live inline in the components):

| Key | English (new) | fr (new) | sw (new) | Why |
| --- | --- | --- | --- | --- |
| `verification.hub.progress` | *(unchanged)* {count} of {threshold} approvals received | Approbations reçues : {count} sur {threshold} | *(unchanged)* | fr plural bug at count = 1. |
| `trust.your.verified` | You’re verified — this counts in every community. | Vous êtes vérifié·e — cela compte dans chaque communauté. | Umethibitishwa — hii inahesabika katika kila jumuiya. | E1 made the count platform-wide; the old copy said "verified member of this community". |
| `trust.your.progress` | Vouched by {count} of {threshold} needed to verify. Ask members you know to vouch for you. | Parrainé·e par {count} sur {threshold} nécessaires pour être vérifié·e. Demandez à des membres que vous connaissez de se porter garants. | Umedhaminiwa na {count} kati ya {threshold} wanaohitajika ili kuthibitishwa. Waombe wanachama unaowajua wakudhamini. | Old copy said "Meet more members" — the hub, not this community's member list, is now the path. |

**Keys retired this session:** `trust.meetMember` ("Meet a member (demo)") — **[removed]** from fr and sw; the
hub's request flow replaced the demo shortcut on the per-community identity page.

## How to deliver fixes

Edit `src/i18n/fr.ts` and/or `src/i18n/sw.ts` in place. Keep keys and `{var}` tokens identical across the
two files. Run the parity scanner (`RESULT: PARITY OK`) and a 360px fr/sw layout spot-check on any touched
screen. Small commits per family are easiest to review.


---

## Session 37 (2026-09-07) — Community verification, Wave 2: the simulated call

**+46 keys** (parity 1312 → 1358 in both fr and sw; identical key sets, verified by set-diff, and all
`{var}` tokens match). Prompt 2 Wave 2 ships the simulated verification call at
`/identity/verification/call` — verifier picker, waiting room, in-call view (candidate **and** verifier
roles) and call summary — plus the third pathway card on the hub. All new keys live under
`verification.call.*` and `verification.pathway.call.*`. Spec:
`docs/superpowers/specs/2026-09-07-s37-verification-w2-design.md`.

**Register questions for both reviewers, up front:**

- **sw — is `simu` right for a *video* call?** Every call string uses it (`Simu ya uthibitisho`,
  `Anzisha simu na {count}`, `Kwenye simu`). In everyday Swahili *simu* reads first as *phone*. If a
  reader would picture a voice phone call rather than a video call, we need `simu ya video` or
  `mkutano wa video` in the titles at least. This is the single most consequential question in this
  batch: the whole feature is a **video** call, and ruling F10 warns people about camera and data use
  precisely because it is video.
- **fr / sw — OPEN QUESTION: the `{count}` forms read as plural and are wrong at a count of 1.**
  `'{joined} sur {total} ont rejoint'` and `'{verified} sur {total} ont confirmé'` were written on the
  belief that they use an invariant verb, citing `mandate.turnoutLine` as precedent. That belief does
  not hold up: "ont" is the PLURAL form of *avoir*, and at `joined = 1` French wants "a rejoint," not
  "ont rejoint" — the cited precedent is not actually parallel, since it keeps a plural noun
  (`membres`) anchoring the phrase, which these strings drop. The sw strings have the same shape
  (`wamejiunga` / `wamethibitisha` are plural-agreement forms). This matters concretely: a count of 1
  is exactly the state that enables the Start button, so the incorrect form is not an edge case.
  **We have not changed the fr/sw strings** — that decision needs the native speaker this packet
  exists to reach. Please give us a phrasing that is correct at every count. One option already in
  the house style: a fixed noun-phrase label ahead of the numbers, so no verb needs to agree with the
  runtime count at all — `hub.progress` does this (`'Approbations reçues : {count} sur {threshold}'`).
  Whether that pattern, a genuinely invariant construction, or something else reads best here is your
  call.
- **fr — `garant` continues to sit next to S36's `parrainé`.** The waiting room says
  `En attente des garants`; S36's open question about settling on ONE family (*garant* vs *parrainage*)
  now spans two waves. A decision here would let us normalise both at once.
- **sw — `kudhamini` / `Amethibitishwa` vs `wamethibitisha`.** The count strings switch noun-class
  agreement between singular (`Amejiunga`, `Amethibitishwa`) on a row badge and plural
  (`wamejiunga`, `wamethibitisha`) in the running count. That is believed correct — please confirm.
- **Both — the honesty lines are load-bearing, not boilerplate.** `verification.call.demoNote` and
  `verification.call.demoNoteVerifier` are the only text telling a user that no real call happens, the
  camera and mic stay off, and (for a verifier) that the person they are judging is a sample profile.
  They must read as plainly, obviously true to a non-technical reader — not as a disclaimer people skim.
  Two separate strings exist deliberately: the candidate's version would be FALSE for a verifier, who
  verifies by hand rather than watching members verify automatically.
- **fr — `Démo :` keeps the French space before the colon.** Intentional; confirm it matches house
  typography across the overlay.

**Copy that changed meaning during the session** (all from review findings, noted so a reviewer does
not read them as drafting churn): `demoNote` gained the microphone (it previously disclosed only the
camera); `verifiedCount` counts *joined* verifiers rather than invited, so a call with a non-joining
member cannot announce "3 of 4 verified" as complete; and the summary gained
`summaryVerifiedName` / `summaryLeftEarly` because the shared candidate-framed copy read as
self-verification in the verifier role.

| Key | English | French | Swahili |
|---|---|---|---|
| `verification.call.availableNow` | Available now | Disponibles maintenant | Wanaopatikana sasa |
| `verification.call.backToHub` | Back to verification | Retour à la vérification | Rudi kwenye uthibitisho |
| `verification.call.bandwidth` | Uses your camera and mobile data. | Utilise votre caméra et vos données mobiles. | Inatumia kamera yako na data ya simu. |
| `verification.call.bandwidthLink` | No camera? Ask a member to vouch for you instead. | Pas de caméra ? Demandez plutôt à un membre de se porter garant pour vous. | Huna kamera? Mwombe mwanachama akudhamini badala yake. |
| `verification.call.camera` | Turn off camera | Désactiver la caméra | Zima kamera |
| `verification.call.cameraOff` | Turn on camera | Activer la caméra | Washa kamera |
| `verification.call.completeBody` | This call has finished. Thanks for taking part. | Cet appel est terminé. Merci d’y avoir participé. | Simu hii imekamilika. Asante kwa kushiriki. |
| `verification.call.completeTitle` | Verification complete | Vérification terminée | Uthibitisho umekamilika |
| `verification.call.demoNote` | — | Démo : aucun appel réel n’est passé — votre caméra et votre micro restent éteints, et ces membres rejoignent et vérifient automatiquement. | Demo: hakuna simu halisi inayopigwa — kamera na mikrofoni yako zinabaki zimezimwa, na wanachama hawa hujiunga na kuthibitisha kiotomatiki. |
| `verification.call.demoNoteVerifier` | — | Démo : aucun appel réel n’est passé — votre caméra et votre micro restent éteints, et la personne ci-dessus est un profil d’exemple : la vérifier ne change rien en dehors de cette démo. | Demo: hakuna simu halisi inayopigwa — kamera na mikrofoni yako zinabaki zimezimwa, na mtu aliye hapo juu ni wasifu wa mfano, hivyo kumthibitisha hakubadilishi chochote nje ya demo hii. |
| `verification.call.deselect` | Deselect | Désélectionner | Ondoa uchaguzi |
| `verification.call.inCallTitle` | On the call | En appel | Kwenye simu |
| `verification.call.joined` | Joined | A rejoint | Amejiunga |
| `verification.call.joinedCount` | {joined} of {total} joined | {joined} sur {total} ont rejoint | {joined} kati ya {total} wamejiunga |
| `verification.call.leave` | Leave call | Quitter l’appel | Ondoka kwenye simu |
| `verification.call.mute` | Mute | Couper le micro | Zima mikrofoni |
| `verification.call.pickerEmpty` | No one is available right now. | Personne n’est disponible pour le moment. | Hakuna mtu anayepatikana kwa sasa. |
| `verification.call.pickerEmptyCta` | Ask a member to vouch instead | Demander à un membre de se porter garant | Mwombe mwanachama akudhamini |
| `verification.call.refresh` | Refresh | Actualiser | Sasisha |
| `verification.call.returningIn` | Returning to verification in {n}s | Retour à la vérification dans {n} s | Unarudi kwenye uthibitisho baada ya sekunde {n} |
| `verification.call.selected` | Select | Sélectionner | Chagua |
| `verification.call.start` | Start | Démarrer | Anza |
| `verification.call.startWith` | Start call with {count} | Démarrer l’appel avec {count} | Anzisha simu na {count} |
| `verification.call.statusCameraOff` | Camera off | Caméra désactivée | Kamera imezimwa |
| `verification.call.statusMuted` | Muted | Micro coupé | Mikrofoni imezimwa |
| `verification.call.summaryLeftEarly` | You left before verifying {name}. | Vous avez quitté l’appel avant de vérifier {name}. | Umeondoka kabla ya kumthibitisha {name}. |
| `verification.call.summaryNext` | Ask a member to vouch | Demander à un membre de se porter garant | Mwombe mwanachama akudhamini |
| `verification.call.summaryNone` | Nobody confirmed on this call. | Personne n’a confirmé pendant cet appel. | Hakuna aliyethibitisha kwenye simu hii. |
| `verification.call.summaryTitle` | Call summary | Résumé de l’appel | Muhtasari wa simu |
| `verification.call.summaryVerifiedName` | You verified {name}. | Vous avez vérifié {name}. | Umemthibitisha {name}. |
| `verification.call.summaryVerifiers` | Verifiers who confirmed | Garants qui ont confirmé | Waliothibitisha |
| `verification.call.timeoutBody` | — | Cela fait quelques minutes et personne de nouveau n’a rejoint. Vous pouvez démarrer avec les personnes présentes, ou annuler et réessayer plus tard. | Imepita dakika kadhaa na hakuna mtu mpya aliyejiunga. Unaweza kuanza na waliopo, au ughairi na ujaribu tena baadaye. |
| `verification.call.timeoutEmpty` | Nobody joined this time. Cancel and ask a member to vouch for you instead. | Personne n’a rejoint cette fois. Annulez et demandez à un membre de se porter garant pour vous à la place. | Hakuna aliyejiunga wakati huu. Ghairi na umwombe mwanachama akudhamini badala yake. |
| `verification.call.timeoutTitle` | Nobody else is joining | Personne d’autre ne rejoint | Hakuna mwingine anayejiunga |
| `verification.call.title` | — | Appel de vérification | Simu ya uthibitisho |
| `verification.call.unmute` | Unmute | Réactiver le micro | Washa mikrofoni |
| `verification.call.verifiedCount` | {verified} of {total} verified | {verified} sur {total} ont confirmé | {verified} kati ya {total} wamethibitisha |
| `verification.call.verifyConfirmed` | Verified | Vérifié | Imethibitishwa |
| `verification.call.verifyFailed` | — | La vérification n’a pas abouti. Réessayez. | Uthibitisho haukufanikiwa. Jaribu tena. |
| `verification.call.verifyIdle` | Verify | Vérifier | Thibitisha |
| `verification.call.verifyLoading` | Verifying… | Vérification… | Inathibitisha… |
| `verification.call.waiting` | Waiting | En attente | Anasubiri |
| `verification.call.waitingTitle` | Waiting for verifiers | En attente des garants | Inasubiri wanachama |
| `verification.pathway.call.body` | Get verified live by video with members who join your call. | Faites-vous vérifier en direct par vidéo avec des membres qui rejoignent votre appel. | Thibitishwa moja kwa moja kwa video na wanachama wanaojiunga na simu yako. |
| `verification.pathway.call.cta` | Start a call | Démarrer un appel | Anzisha simu |
| `verification.pathway.call.title` | Video call | Appel vidéo | Simu ya video |

## Session 38 — daily verification (machine draft; native review required)

The daily route adds scheduled-session, selection, observer and result copy. The French and Swahili
entries below preserve interpolation tokens and passed the repository parity checker, but have not
been approved by native speakers. Please review the volunteer/candidate distinction, the neutral
observer wording, and whether the count phrases remain natural at 0, 1 and 4. The S38 reminder
sentence below is retained as a struck historical snapshot; S39 replaced it with a real tab-lifetime
in-app reminder and the current review target appears in the Session 39 section.

| Key | English | French | Swahili |
|---|---|---|---|
| `verification.daily.title` | Daily verification | Vérification quotidienne | Uthibitisho wa kila siku |
| `verification.daily.schedule` | Every day at 21:00 UTC ({localTime} your time) | Chaque jour à 21 h 00 UTC ({localTime} chez vous) | Kila siku saa 21:00 UTC ({localTime} kwa saa yako) |
| `verification.daily.startsIn` | Session starts in {time} | La session commence dans {time} | Kikao kinaanza baada ya {time} |
| `verification.daily.selectingIn` | Selecting verifiers in {time} | Sélection des garants dans {time} | Wathibitishaji watachaguliwa baada ya {time} |
| `verification.daily.timeHours` | {hours}h {minutes}m {seconds}s | {hours} h {minutes} min {seconds} s | saa {hours}, dk {minutes}, sek {seconds} |
| `verification.daily.timeMinutes` | {minutes}m {seconds}s | {minutes} min {seconds} s | dk {minutes}, sek {seconds} |
| `verification.daily.demoNote` | Demo: this session uses sample profiles and simulated selection and calls. | Démo : cette session utilise des profils d’exemple, ainsi qu’une sélection et des appels simulés. | Demo: kikao hiki kinatumia wasifu wa mfano pamoja na uchaguzi na simu zilizoigwa. |
| `verification.daily.reminder` | Set reminder (demo) | Définir un rappel (démo) | Weka ukumbusho (demo) |
| ~~`verification.daily.reminderHelp`~~ **[superseded S39]** | ~~This demo saves your choice while this tab stays open; it sends no reminder.~~ | ~~Cette démo mémorise votre choix tant que cet onglet reste ouvert ; elle n’envoie aucun rappel.~~ | ~~Demo hii huhifadhi chaguo lako wakati kichupo hiki kipo wazi; haitumi ukumbusho.~~ |
| `verification.daily.joinedCount` | People in this session: {count} | Présence dans cette session : {count} | Waliojiunga na kikao hiki: {count} |
| `verification.daily.candidateTitle` | Your verification group is ready | Votre groupe de vérification est prêt | Kundi lako la uthibitisho liko tayari |
| `verification.daily.selectedTitle` | You've been selected to help verify {name} | Vous avez été sélectionné·e pour aider à vérifier {name} | Umechaguliwa kusaidia kumthibitisha {name} |
| `verification.daily.observerTitle` | Other volunteers were selected | D’autres volontaires ont été sélectionnés | Wajitolea wengine wamechaguliwa |
| `verification.daily.observerBody` | The selected group is verifying the sample member now. You can leave at any time. | Le groupe sélectionné vérifie maintenant le membre d’exemple. Vous pouvez partir à tout moment. | Kundi lililochaguliwa linamthibitisha mwanachama wa mfano sasa. Unaweza kuondoka wakati wowote. |
| `verification.daily.unavailableTitle` | No verification group is available | Aucun groupe de vérification disponible | Hakuna kundi la uthibitisho linalopatikana |
| `verification.daily.partialProgress` | The approvals from this session were recorded, but nobody crossed four yet. | Les approbations de cette session ont été enregistrées, mais personne n’a encore atteint quatre. | Idhini za kikao hiki zimerekodiwa, lakini bado hakuna aliyefikisha nne. |
| `verification.daily.verifiedCount` | New members verified in this demo session: {count} | Nouveaux membres vérifiés dans cette session de démonstration : {count} | Wanachama wapya waliothibitishwa katika kikao hiki cha demo: {count} |
| `verification.pathway.daily.body` | Join the scheduled daily group and receive approvals from selected verified volunteers. | Rejoignez le groupe quotidien programmé et recevez des approbations de volontaires vérifiés sélectionnés. | Jiunge na kundi la kila siku lililopangwa na upokee idhini kutoka kwa wajitolea waliothibitishwa waliochaguliwa. |
| `verification.hub.dailyVolunteer` | Join the daily session to help verify a member | Rejoindre la session quotidienne pour aider à vérifier un membre | Jiunge na kikao cha kila siku ili kusaidia kumthibitisha mwanachama |
| `verification.method.call` | Vouched by video call | Caution reçue par appel vidéo | Alikudhamini kupitia simu ya video |
| `verification.method.daily` | Vouched in the daily session | Caution reçue pendant la session quotidienne | Alikudhamini katika kikao cha kila siku |

Also review the short action/status family in `src/i18n/fr.ts` and `src/i18n/sw.ts` under the
`Daily verification (S38 Wave 3)` marker: pre-session, join/back/leave, lobby presence, selected
roster, call entry, result dismissal/stay, error/retry context, pathway labels, and the eight
development walkthrough labels. These are conventional UI labels; the table above contains the
meaning-bearing claims and every new interpolation.

## Session 39 (2026-09-15) — Notification centre and bell

**+36 keys and 1 reframed key** (parity 1413 → 1449 in both fr and sw; identical key sets and
matching interpolation tokens). The centre presents seven event families and independently
controlled read state. Existing `notifications.title`, `notifications.empty`,
`notifications.markAllRead` and `notifications.anotherInitiative` are reused unchanged.

**Register questions for both reviewers:**

- **Bell-count grammar:** `notifications.bellUnread` must work unchanged at 1, 9 and 100; the UI
  deliberately uses one agreement-free string rather than singular/plural branches.
- **Read state:** confirm that "read/unread" clearly means message state, especially French feminine
  agreement with *notification* and Swahili noun-class agreement with *arifa*.
- **Demo expiry:** `callInvite.bodyEnded` and `verifierSelected.bodyEnded` must clearly say the old
  demo event ended and is no longer actionable, without implying a real person waited.
- **Call-invite register:** confirm that the short invitation title/action sounds natural for an
  in-app video verification call, continuing S37's open `simu` vs `simu ya video` question.
- **Reminder disclosure:** `verification.daily.reminderHelp` changed meaning. It must say the demo
  can notify elsewhere inside Gloki only while the current tab remains open; reload or tab closure
  clears it. It must not imply browser/OS or background delivery.

| Key | English | French | Swahili |
|---|---|---|---|
| `notifications.subtitle` | Updates from your verification activity and communities. | Les mises à jour de vos activités de vérification et de vos communautés. | Taarifa mpya kutoka kwenye shughuli zako za uthibitisho na jumuiya. |
| `notifications.emptyBody` | Vouch requests, calls and community updates will appear here. | Les demandes de caution, les appels et les mises à jour des communautés apparaîtront ici. | Maombi ya udhamini, simu na taarifa mpya za jumuiya zitaonekana hapa. |
| `notifications.unread` | Unread | Non lue | Haijasomwa |
| `notifications.markRead` | Mark as read | Marquer comme lue | Weka imesomwa |
| `notifications.markUnread` | Mark as unread | Marquer comme non lue | Weka haijasomwa |
| `notifications.status.read` | Notification marked as read. | Notification marquée comme lue. | Arifa imewekwa kuwa imesomwa. |
| `notifications.status.unread` | Notification marked as unread. | Notification marquée comme non lue. | Arifa imewekwa kuwa haijasomwa. |
| `notifications.status.allRead` | All notifications marked as read. | Toutes les notifications ont été marquées comme lues. | Arifa zote zimewekwa kuwa zimesomwa. |
| `notifications.memberFallback` | a member | un membre | mwanachama |
| `notifications.mergeAccepted.body` | An initiative you supported merged into {title}. | Une initiative que vous souteniez a fusionné avec {title}. | Mpango uliouunga mkono umeunganishwa na {title}. |
| `notifications.mergeAccepted.action` | View initiative | Voir l’initiative | Ona mpango |
| `notifications.verificationRequest.title` | Vouch request | Demande de caution | Ombi la udhamini |
| `notifications.verificationRequest.body` | A vouch request from {name} is waiting for you. | Demande de caution envoyée par {name}. | Ombi la udhamini kutoka kwa {name} linakusubiri. |
| `notifications.verificationRequest.bodyEnded` | This vouch request from {name} is no longer pending. | La demande de caution envoyée par {name} n’est plus en attente. | Ombi hili la udhamini kutoka kwa {name} halisubiri tena. |
| `notifications.verificationRequest.action` | Review request | Examiner la demande | Kagua ombi |
| `notifications.approvalReceived.title` | Vouch received | Caution reçue | Udhamini umepokelewa |
| `notifications.approvalReceived.body` | A vouch from {name} was added to your verification. | Caution accordée par {name}. | Udhamini kutoka kwa {name} umeongezwa kwenye uthibitisho wako. |
| `notifications.approvalReceived.action` | View verification | Voir la vérification | Ona uthibitisho |
| `notifications.dailyReminder.title` | Daily verification is opening | La vérification quotidienne va commencer | Uthibitisho wa kila siku unakaribia kuanza |
| `notifications.dailyReminder.body` | Your daily verification session is ready to join. | Votre session de vérification quotidienne est prête. | Kikao chako cha uthibitisho wa kila siku kiko tayari. |
| `notifications.dailyReminder.action` | Join daily session | Rejoindre la session | Jiunge na kikao |
| `notifications.callInvite.title` | Verification call invitation | Invitation à un appel de vérification | Mwaliko wa simu ya uthibitisho |
| `notifications.callInvite.body` | A verification call with {name} is ready to join. | Un appel de vérification avec {name} est prêt à démarrer. | Simu ya uthibitisho na {name} iko tayari kuanza. |
| `notifications.callInvite.bodyEnded` | This demo call invitation from {name} has ended. | L’invitation de démonstration associée à {name} a expiré. | Mwaliko huu wa simu ya demo kutoka kwa {name} umeisha. |
| `notifications.callInvite.action` | Join call | Rejoindre l’appel | Jiunge na simu |
| `notifications.verifierSelected.title` | You were selected | Vous avez été sélectionné·e | Umechaguliwa |
| `notifications.verifierSelected.body` | {name}'s daily verification session is ready. | La session de vérification quotidienne avec {name} est prête. | Kikao cha uthibitisho wa kila siku na {name} kiko tayari. |
| `notifications.verifierSelected.bodyEnded` | This demo verifier selection for {name} has ended. | La sélection de garant·e de démonstration avec {name} a expiré. | Uchaguzi huu wa mdhamini wa demo kwa {name} umeisha. |
| `notifications.verifierSelected.action` | Open daily session | Ouvrir la session quotidienne | Fungua kikao cha kila siku |
| `notifications.sessionThanks.title` | Thanks for taking part | Merci pour votre participation | Asante kwa kushiriki |
| `notifications.sessionThanks.body` | Thanks for taking part in today’s daily verification session. | Merci d’avoir participé à la session de vérification quotidienne. | Asante kwa kushiriki katika kikao cha leo cha uthibitisho wa kila siku. |
| `notifications.sessionThanks.bodyCandidate` | Thanks for completing today’s daily verification session. | Merci d’avoir terminé la session de vérification quotidienne. | Asante kwa kukamilisha kikao cha leo cha uthibitisho wa kila siku. |
| `notifications.sessionThanks.bodyCandidateVerified` | Thanks for completing today’s session. You’re now verified. | Merci d’avoir terminé la session. Votre compte est maintenant vérifié. | Asante kwa kukamilisha kikao cha leo. Akaunti yako sasa imethibitishwa. |
| `notifications.sessionThanks.bodyVerifier` | Thanks for helping verify a candidate in today’s daily session. | Merci d’avoir aidé à vérifier une personne lors de la session quotidienne. | Asante kwa kusaidia kumthibitisha mshiriki katika kikao cha leo. |
| `notifications.sessionThanks.bodyObserver` | Thanks for staying with today’s daily verification session. | Merci d’être resté·e pendant la session de vérification quotidienne. | Asante kwa kubaki katika kikao cha leo cha uthibitisho wa kila siku. |
| `notifications.bellUnread` | Notifications, {count} unread | Notifications, non lues : {count} | Arifa, {count} hazijasomwa |
| `verification.daily.reminderHelp` *(reframed)* | This demo can remind you elsewhere in Gloki while this tab stays open. Reloading or closing the tab clears it. | Cette démo peut vous rappeler ailleurs dans Gloki tant que cet onglet reste ouvert. Le rechargement ou la fermeture de l’onglet efface le rappel. | Demo hii inaweza kukukumbusha mahali pengine ndani ya Gloki wakati kichupo hiki kipo wazi. Kupakia upya au kufunga kichupo huondoa ukumbusho. |

All 37 cited keys were cross-checked against both overlays at S39 HEAD. The 360px browser pass
covered English, French and Swahili with no horizontal overflow or exposed interpolation tokens;
native register and idiom remain intentionally open for human review.

## Session 40 (2026-09-16) — conviction strength accrual

**9 changed/new keys.** The repository parity checker reports `fr = sw = 1455` keys, with identical
key sets and matching interpolation tokens (`RESULT: PARITY OK`). English remains the inline fallback.
The 360px browser pass covered English, French and Swahili in light and dark modes; the strings below
wrapped without clipping, and the duration controls retained their 44px minimum height.

Please answer these three meaning questions before polishing style:

1. Do French *force* and Swahili *nguvu* read as civic support strength rather than physical force?
2. Does “applied immediately” clearly distinguish the immutable legacy model without sounding like
   an error or warning?
3. Does the modern shortening sentence unmistakably say that accrued strength returns to `1`?

| Key | English | French | Swahili |
|---|---|---|---|
| `mechanisms.conviction.intro` | Every backing starts at 1 strength and gains 1 point for every 30 days it is held, up to the maximum for your commitment. | Chaque soutien commence avec une force de 1 et gagne 1 point tous les 30 jours où il est maintenu, jusqu’au maximum de votre engagement. | Kila uungaji mkono huanza na nguvu 1 na huongezeka kwa pointi 1 kwa kila siku 30 unapoendelea, hadi kiwango cha juu cha ahadi yako. |
| `mechanisms.conviction.maxStrength` | Maximum strength: {strength} | Force maximale : {strength} | Nguvu ya juu zaidi: {strength} |
| `mechanisms.conviction.currentStrength` | Current strength: {current} of {max} | Force actuelle : {current} sur {max} | Nguvu ya sasa: {current} kati ya {max} |
| `mechanisms.conviction.legacyIntro` | This community uses the earlier model: the full strength of your chosen commitment applies immediately. | Cette communauté utilise le modèle précédent : la force maximale de l’engagement choisi s’applique immédiatement. | Jumuiya hii inatumia mfumo wa awali: nguvu yote ya ahadi uliyochagua hutumika mara moja. |
| `mechanisms.conviction.legacyNotice` | This community uses the earlier instant-strength model. | Cette communauté utilise l’ancien modèle de force immédiate. | Jumuiya hii inatumia mfumo wa awali wa nguvu ya papo hapo. |
| `mechanisms.conviction.legacyStrength` | Current strength: {strength} (applied immediately) | Force actuelle : {strength} (appliquée immédiatement) | Nguvu ya sasa: {strength} (imetumika mara moja) |
| `mechanisms.conviction.how2` | Strength starts at 1 and gains 1 point for every 30 days you keep backing, up to the maximum for your chosen commitment. | La force commence à 1 et gagne 1 point tous les 30 jours pendant lesquels vous maintenez votre soutien, jusqu’au maximum de l’engagement choisi. | Nguvu huanza kwa 1 na huongezeka kwa pointi 1 kwa kila siku 30 unapoendelea kuunga mkono, hadi kiwango cha juu cha ahadi uliyochagua. |
| `mechanisms.conviction.how3` | You can change or withdraw at any time. Committing for longer keeps your original start date; shortening restarts your strength at 1. | Vous pouvez modifier ou retirer votre soutien à tout moment. Un engagement plus long conserve la date de départ ; le raccourcir ramène la force à 1. | Unaweza kubadilisha au kuondoa uungaji mkono wakati wowote. Kuongeza muda huhifadhi tarehe ya mwanzo; kupunguza muda hurudisha nguvu hadi 1. |
| `mechanisms.conviction.legacyHow3` | You can change or withdraw at any time. Committing for longer keeps your original backing date; shortening restarts that date. | Vous pouvez modifier ou retirer votre soutien à tout moment. Un engagement plus long conserve la date de départ ; le raccourcir réinitialise cette date. | Unaweza kubadilisha au kuondoa uungaji mkono wakati wowote. Kuongeza muda huhifadhi tarehe ya mwanzo; kupunguza muda huanzisha tarehe hiyo upya. |

## Session 42 (2026-10-23) — the beta trim

**52 new keys, all under `beta.*`.** The repository parity checker reports `fr = sw = 1507` keys with
identical key sets and matching interpolation tokens (`RESULT: PARITY OK`). English stays the inline
fallback. These strings only render in the beta build (`npm run build:beta`); the demo build never
shows them. No existing key changed.

Please answer these meaning questions before polishing style:

1. "Vouch" — French uses *se porter garant·e* and Swahili *kudhamini*, as in earlier sessions. Does
   "people who know you vouch for you" still read as a personal confirmation rather than a financial
   guarantee?
2. "Node" (French *nœud*, Swahili *nodi*) — is there a plainer everyday word for a small server that
   a volunteer runs? The English sentence explains it; the translation should not need to.
3. The key copy says it "works like a password" and "whoever types it in is you". Is the warning as
   blunt in French and Swahili as it is in English? It is meant to be.
4. "Declared, not checked" for an organisation — does the translation make clear that nothing
   verifies the claim yet, without sounding like an accusation?

| Key | English | French | Swahili |
|---|---|---|---|
| `beta.doors.title` | Gloki | Gloki | Gloki |
| `beta.doors.lead1` | Gloki is a network of people who vouch for each other, with a key instead of a password and no company in the middle. | Gloki est un réseau de personnes qui se portent garantes les unes des autres, avec une clé à la place d’un mot de passe et aucune entreprise au milieu. | Gloki ni mtandao wa watu wanaodhaminiana, wenye ufunguo badala ya nenosiri na bila kampuni katikati. |
| `beta.doors.lead2` | This test version is the network only: get a key, have people who know you vouch for you, and talk in one shared forum. | Cette version de test, c’est le réseau seulement : obtenez une clé, faites-vous recommander par des personnes qui vous connaissent, et discutez dans un forum commun. | Toleo hili la majaribio ni mtandao tu: pata ufunguo, dhaminiwe na watu wanaokujua, na uzungumze katika jukwaa moja la pamoja. |
| `beta.doors.groupLabel` | How do you want to join? | Comment voulez-vous rejoindre ? | Unataka kujiunga vipi? |
| `beta.doors.person` | Join as a person | Rejoindre en tant que personne | Jiunge kama mtu binafsi |
| `beta.doors.person.hint` | One account, vouched for by people who know you. | Un compte, recommandé par des personnes qui vous connaissent. | Akaunti moja, inayodhaminiwa na watu wanaokujua. |
| `beta.doors.organisation` | Join as an organisation | Rejoindre en tant qu’organisation | Jiunge kama shirika |
| `beta.doors.organisation.hint` | Speak for a group. Declared, not checked, in this test. | Parler au nom d’un groupe. Déclaré, non vérifié, dans ce test. | Zungumza kwa niaba ya kikundi. Katika jaribio hili ni tamko tu, halithibitishwi. |
| `beta.doors.contributor` | Contribute a node | Contribuer un nœud | Changia nodi |
| `beta.doors.contributor.hint` | Host a small server that keeps a copy of the network. | Hébergez un petit serveur qui garde une copie du réseau. | Hudumia seva ndogo inayohifadhi nakala ya mtandao. |
| `beta.doors.haveKey` | I already have a key | J’ai déjà une clé | Tayari nina ufunguo |
| `beta.keys.title` | Your key | Votre clé | Ufunguo wako |
| `beta.keys.lead` | Gloki has no passwords. Generate a key to start, or paste one you saved before. | Gloki n’a pas de mots de passe. Générez une clé pour commencer, ou collez une clé enregistrée auparavant. | Gloki haina manenosiri. Tengeneza ufunguo ili kuanza, au bandika ule uliohifadhi awali. |
| `beta.step.backup` | Key | Clé | Ufunguo |
| `beta.step.kind` | Kind | Type | Aina |
| `beta.backup.title` | Save your key | Enregistrez votre clé | Hifadhi ufunguo wako |
| `beta.backup.lead` | This key is the only way back into your account. Gloki cannot reset it, and anyone who has it can sign in as you. | Cette clé est le seul moyen de retrouver votre compte. Gloki ne peut pas la réinitialiser, et quiconque la possède peut se connecter à votre place. | Ufunguo huu ndiyo njia pekee ya kurudi kwenye akaunti yako. Gloki haiwezi kuuweka upya, na yeyote aliye nao anaweza kuingia kama wewe. |
| `beta.backup.keyLabel` | Your key | Votre clé | Ufunguo wako |
| `beta.backup.copy` | Copy key | Copier la clé | Nakili ufunguo |
| `beta.backup.download` | Download as text | Télécharger en texte | Pakua kama faili ya maandishi |
| `beta.backup.fileHeading` | Your Gloki key | Votre clé Gloki | Ufunguo wako wa Gloki |
| `beta.backup.copied` | Copied to the clipboard. | Copiée dans le presse-papiers. | Imenakiliwa kwenye ubao wa kunakili. |
| `beta.backup.honest` | Right now the key works like a password: whoever types it in is you. Keep it somewhere private. | Pour l’instant, la clé fonctionne comme un mot de passe : quiconque la saisit, c’est vous. Gardez-la en lieu privé. | Kwa sasa ufunguo hufanya kazi kama nenosiri: yeyote anayeuandika ndiye wewe. Uweke mahali pa faragha. |
| `beta.backup.confirm` | I have saved my key somewhere safe | J’ai enregistré ma clé en lieu sûr | Nimehifadhi ufunguo wangu mahali salama |
| `beta.kind.title` | Who is this account for? | Pour qui est ce compte ? | Akaunti hii ni ya nani? |
| `beta.kind.lead` | Pick the one that fits. | Choisissez ce qui vous correspond. | Chagua kinachokufaa. |
| `beta.kind.person` | Person | Personne | Mtu binafsi |
| `beta.kind.person.desc` | One account for one person. | Un compte pour une personne. | Akaunti moja kwa mtu mmoja. |
| `beta.kind.person.note` | People who know you vouch for you. That, and nothing you pay or upload, is what makes your voice count. | Des personnes qui vous connaissent se portent garantes de vous. C’est cela, et rien que vous payez ou téléversez, qui donne du poids à votre voix. | Watu wanaokujua wanakudhamini. Hilo, na si chochote unacholipa au kupakia, ndilo linalofanya sauti yako ihesabike. |
| `beta.kind.organisation` | Organisation | Organisation | Shirika |
| `beta.kind.organisation.desc` | An account that speaks for a group. | Un compte qui parle au nom d’un groupe. | Akaunti inayozungumza kwa niaba ya kikundi. |
| `beta.kind.organisation.note` | In this test an organisation is declared, not checked: you say who you are, and nothing verifies it yet. | Dans ce test, une organisation est déclarée, non vérifiée : vous dites qui vous êtes, et rien ne le vérifie encore. | Katika jaribio hili shirika hutamkwa tu, halithibitishwi: unasema wewe ni nani, na hakuna kinachokithibitisha bado. |
| `beta.kind.contributor` | Node contributor | Contributeur·rice de nœud | Mchangiaji wa nodi |
| `beta.kind.contributor.desc` | Someone who hosts a node for the network. | Une personne qui héberge un nœud pour le réseau. | Mtu anayehudumia nodi kwa ajili ya mtandao. |
| `beta.kind.contributor.note` | A node is a small server that keeps a copy of the network, so no single company holds it. The node software is not ready yet. Choosing this records your interest, and we will tell you when there is something to run. | Un nœud est un petit serveur qui garde une copie du réseau, pour qu’aucune entreprise ne le détienne seule. Le logiciel du nœud n’est pas encore prêt. Ce choix enregistre votre intérêt, et nous vous dirons quand il y aura quelque chose à faire tourner. | Nodi ni seva ndogo inayohifadhi nakala ya mtandao, ili kampuni moja isiumiliki. Programu ya nodi bado haijawa tayari. Kuchagua hili kunarekodi nia yako, na tutakujulisha kutakapokuwa na kitu cha kuendesha. |
| `beta.agent.orgName` | Organisation name | Nom de l’organisation | Jina la shirika |
| `beta.agent.orgNamePlaceholder` | The name people know it by | Le nom sous lequel on la connaît | Jina ambalo watu wanalijua |
| `beta.ready.verify` | Get verified | Se faire vérifier | Thibitishwa |
| `beta.alreadyDone.lead` | Your account is ready. Open the forum, or start the welcome guide over. | Votre compte est prêt. Ouvrez le forum, ou recommencez le guide de bienvenue. | Akaunti yako iko tayari. Fungua jukwaa, au anza upya mwongozo wa karibu. |
| `beta.menu.forum` | Forum | Forum | Jukwaa |
| `beta.menu.verification` | Get verified | Se faire vérifier | Thibitishwa |
| `beta.forum.title` | Forum | Forum | Jukwaa |
| `beta.forum.subtitle` | One conversation, shared by everyone in this test. | Une seule conversation, partagée par tout le monde dans ce test. | Mazungumzo moja, yanayoshirikiwa na kila mtu katika jaribio hili. |
| `beta.forum.open` | Open the forum | Ouvrir le forum | Fungua jukwaa |
| `beta.forum.placeholder` | What do you want to say? | Que voulez-vous dire ? | Unataka kusema nini? |
| `beta.forum.post` | Post | Publier | Chapisha |
| `beta.forum.disclosure` | Posts are public to everyone on Gloki and kept as part of the forum record. | Les messages sont publics pour tout le monde sur Gloki et conservés dans l’historique du forum. | Machapisho ni ya wazi kwa kila mtu kwenye Gloki na huhifadhiwa kama sehemu ya kumbukumbu ya jukwaa. |
| `beta.forum.locked` | Sign in to post in the forum. | Connectez-vous pour publier dans le forum. | Ingia ili kuchapisha kwenye jukwaa. |
| `beta.forum.emptyTitle` | No posts yet | Aucun message pour l’instant | Hakuna machapisho bado |
| `beta.forum.empty` | Be the first to post. | Soyez la première personne à publier. | Kuwa wa kwanza kuchapisha. |
| `beta.verification.explain` | Four people who know you vouching that you are a real person makes you Verified everywhere on Gloki — no ID papers, no face scans. | Quatre personnes qui vous connaissent et attestent que vous êtes une vraie personne : voilà ce qui vous rend Vérifié·e partout sur Gloki — sans papiers d’identité, sans scan du visage. | Watu wanne wanaokujua wakidhamini kuwa wewe ni mtu halisi hukufanya uthibitishwe kila mahali kwenye Gloki — bila vitambulisho, bila skani ya uso. |
| `beta.verification.verifiedBody` | Four people who know you have confirmed you are a real person. That is what your account stands on. | Quatre personnes qui vous connaissent ont confirmé que vous êtes une vraie personne. C’est sur cela que repose votre compte. | Watu wanne wanaokujua wamethibitisha kuwa wewe ni mtu halisi. Hicho ndicho akaunti yako inasimamia. |

## Session 43 (2026-10-23) — forum bylines, account kind on the profile

**3 new keys, 1 changed.** Parity checker: `fr = sw = 1510`, `RESULT: PARITY OK`. English stays the
inline fallback. `beta.*` keys render only in the beta build; `profile.kind.*` renders on the profile
edit modal in the beta, and in the demo build only for an account that already carries a kind.

Meaning questions first:

1. `beta.kind.lead` now promises the kind can be changed from the profile page. Does "profil" /
   "wasifu" read as the account's own page, not a public description of someone?
2. `profile.kind.unset` is the placeholder option in a select when no kind was ever stated. It
   should read as "not given", with no suggestion that something is missing or wrong.

| Key | English | French | Swahili |
|---|---|---|---|
| `beta.kind.lead` (changed) | Pick the one that fits. You can change it later from your profile. | Choisissez ce qui vous correspond. Vous pourrez le changer plus tard depuis votre profil. | Chagua kinachokufaa. Unaweza kukibadilisha baadaye kutoka kwenye wasifu wako. |
| `beta.keys.hint` | A 64-character code that's yours alone. New here? Tap generate. | Un code de 64 caractères qui n’appartient qu’à vous. Nouveau ici ? Touchez générer. | Msimbo wa herufi 64 ulio wako pekee. Wewe ni mgeni? Gusa tengeneza. |
| `profile.kind.label` | Account kind | Type de compte | Aina ya akaunti |
| `profile.kind.unset` | Not stated | Non précisé | Haijatajwa |

## Session of 2026-12-05: one-click trust, what signing in means

**1 new key, 2 changed.** Parity checker: `fr = sw = 1439`, `RESULT: PARITY OK`. English stays the
inline fallback. Machine draft; native review required. The English is Eston's to edit first.

Since ibc 0.2.0, signing in is also the one approval that lets a person's node sign for them without
asking again. Only a few acts still ask for the passkey. These strings say so before the click.

Meaning questions first:

1. "Trust Gloki" / "faire confiance à Gloki" / "uiamini Gloki": does it read as a permission the
   person gives, and not as a claim that Gloki is trustworthy?
2. "Acts in your name" / "agit en votre nom" / "inatenda kwa niaba yako": is the register plain
   enough for someone reading in their third language?
3. The list of acts that still ask (final vote, backing a mandate, a vouch): the French mixes nouns
   and an infinitive ("se porter garant·e de quelqu’un"). A smoother list is welcome.

| Key | English | French | Swahili |
|---|---|---|---|
| `login.trust.note` (new) | Your node will ask you once to trust Gloki. After that, Gloki acts in your name without asking. Your final vote, backing a mandate, a vouch and a few other acts still ask for your passkey. | Votre nœud vous demandera une seule fois de faire confiance à Gloki. Ensuite, Gloki agit en votre nom sans redemander. Votre vote final, le soutien à un mandat, se porter garant·e de quelqu’un et quelques autres actes demandent toujours votre clé d’accès (passkey). | Nodi yako itakuomba mara moja tu uiamini Gloki. Baada ya hapo, Gloki inatenda kwa niaba yako bila kuuliza. Kura yako ya mwisho, kuunga mkono agizo, kumdhamini mtu na vitendo vingine vichache bado vinahitaji ufunguo wako wa kuingia (passkey). |
| `login.help.node` (changed) | Gloki has no passwords. Your node, your own digital agent on the network, keeps your identity. When you sign in, your node asks you once to trust Gloki. After that, Gloki can post, join and comment in your name without asking again. Your final vote, backing a mandate, moving an initiative to its next stage, vouching for someone and a few other acts still ask for your passkey each time. New here? Your node creates your identity. | Gloki n’a pas de mots de passe. Votre nœud, votre propre agent numérique sur le réseau, garde votre identité. Quand vous vous connectez, votre nœud vous demande une seule fois de faire confiance à Gloki. Ensuite, Gloki peut publier, commenter et rejoindre des communautés en votre nom sans redemander. Votre vote final, le soutien à un mandat, le passage d’une initiative à l’étape suivante, le fait de vous porter garant·e de quelqu’un et quelques autres actes demandent à chaque fois votre clé d’accès (passkey). Nouveau ici ? Votre nœud crée votre identité. | Gloki haina nywila. Nodi yako, wakala wako wa kidijitali kwenye mtandao, inahifadhi utambulisho wako. Unapoingia, nodi yako inakuomba mara moja tu uiamini Gloki. Baada ya hapo, Gloki inaweza kuchapisha, kujiunga na kutoa maoni kwa niaba yako bila kuuliza tena. Kura yako ya mwisho, kuunga mkono agizo, kusogeza mpango hadi hatua inayofuata, kumdhamini mtu na vitendo vingine vichache bado vinahitaji ufunguo wako wa kuingia (passkey) kila mara. Mgeni hapa? Nodi yako inaunda utambulisho wako. |
| `approval.prompt.body` (changed) | Your node will open and ask for your passkey. Gloki never does this without you. | Votre nœud va s’ouvrir et demander votre clé d’accès (passkey). Gloki ne le fait jamais sans vous. | Nodi yako itafunguka na kuomba ufunguo wako wa kuingia (passkey). Gloki haifanyi hivi kamwe bila wewe. |

## Session of 2026-12-12: secret vote

**87 new keys** (`mechanisms.secret.*`). Parity checker: `fr = sw = 1526`, `RESULT: PARITY OK`. English
stays the inline fallback. Machine draft; native review required. The English is Eston's to edit first.

These strings show in the Vote stage of an issue that votes by secret ballot, and only in a build
that knows ballot boxes (`VITE_BALLOT_NETWORK`). A member first takes a "ballot paper" (a signed,
public act), then fills in and hands in a ballot that names nobody. The totals stay sealed until the
closing time. The words lean on a polling station on purpose: ballot paper, ballot box, voter list,
count.

Meaning questions first:

1. "Ballot paper" / "bulletin" / "karatasi ya kura" is what a member takes before voting. "Ballot" is
   the filled-in vote. French uses "bulletin" for both. Is that clear, or should the first be
   "bulletin vierge"? In Swahili "kura" is both the vote and the ballot: do `inBoxTitle` and
   `notSentTitle` read as "your ballot", not "your choice"?
2. "Ballot box" / "urne" / "sanduku la kura" names a server that carries ballots. Does the plural
   ("urnes", "masanduku ya kura") read naturally for something a member never sees?
3. "Voter list" / "liste électorale" / "orodha ya wapiga kura": too official for a community vote?
4. "Count the ballots" / "Dépouiller les bulletins" / "Hesabu kura": "dépouiller" is the exact word
   in French elections but may be hard for a third-language reader. "Compter les bulletins"?
5. `enrolBody` compares taking a ballot paper to a polling station ("bureau de vote", "kituo cha
   kupigia kura"). Does the comparison land where voting is by show of hands or by queueing?
6. `disclosure`, `offerTitle`: "who voted for what" became "nani alichagua nini" (who chose what) in
   Swahili. Is that the plain way to say it?
7. `setupSummary` puts two numbers in one sentence. Check the Swahili noun classes
   ("Wanachama {voters} wanaweza kupigia kura suluhisho {solutions}").
8. `usedTitle`, `usedBody`: one ballot paper, two devices. French says "bulletin" for the paper and
   for the ballot handed in with it, so `usedBody` reads "Un bulletin a déjà été déposé avec lui".
   Is that understandable, or does it need "avec ce même bulletin"?
9. `sentBody`, `lostBody`: "arrived" / "arrivé" / "imefika" stands for "is on the public record".
   The word "ledger" is avoided on purpose. Does "haionekani miongoni mwa kura zilizopigwa" read as
   "does not show among the ballots cast"?
10. `keyOutBody`: "whoever has it can cast your ballot" became "quiconque la détient peut voter à
    votre place" and "mwenye ufunguo huu anaweza kupiga kura yako". Strong enough as a warning?

| Key | English | French | Swahili |
|---|---|---|---|
| `mechanisms.secret.admit` | Add them | Les ajouter | Waongeze |
| `mechanisms.secret.admitBody` | They joined, or became eligible, after the vote was set up. | Ces membres ont rejoint la communauté, ou sont devenus éligibles, après la mise en place du vote. | Walijiunga, au walistahili, baada ya kura kuandaliwa. |
| `mechanisms.secret.admitFailed` | The voter list could not be changed. Try again. | La liste électorale n’a pas pu être modifiée. Réessayez. | Orodha ya wapiga kura haikuweza kubadilishwa. Jaribu tena. |
| `mechanisms.secret.admitTitle` | {n} members are not on the voter list | {n} membres ne sont pas sur la liste électorale | Wanachama {n} hawamo kwenye orodha ya wapiga kura |
| `mechanisms.secret.boxN` | Ballot box {n} | Urne {n} | Sanduku la kura {n} |
| `mechanisms.secret.byHandBody` | Copy this ballot code and paste it into the page of any ballot box. Open that page in Tor Browser if you do not want the box to see where you connect from. | Copiez ce code de bulletin et collez-le dans la page de n’importe quelle urne. Ouvrez cette page dans Tor Browser si vous ne voulez pas que l’urne voie d’où vous vous connectez. | Nakili msimbo huu wa kura na uubandike kwenye ukurasa wa sanduku lolote la kura. Fungua ukurasa huo kwa Tor Browser ikiwa hutaki sanduku lione unakounganishia. |
| `mechanisms.secret.byHandToggle` | Hand it in yourself | Le déposer vous-même | Iwasilishe mwenyewe |
| `mechanisms.secret.castFailed` | Your ballot could not be made. Check your connection and try again. | Votre bulletin n’a pas pu être préparé. Vérifiez votre connexion et réessayez. | Kura yako haikuweza kuandaliwa. Angalia muunganisho wako kisha ujaribu tena. |
| `mechanisms.secret.closedBody` | The ballots can be opened from {date}. The ballot boxes then count them. | Les bulletins pourront être ouverts à partir du {date}. Les urnes les compteront alors. | Kura zitaweza kufunguliwa kuanzia {date}. Kisha masanduku ya kura yatazihesabu. |
| `mechanisms.secret.closedLate` | The ballot boxes have not counted yet. Any member can start the count. | Les urnes n’ont pas encore compté. Tout membre peut lancer le dépouillement. | Masanduku ya kura bado hayajahesabu. Mwanachama yeyote anaweza kuanzisha hesabu. |
| `mechanisms.secret.closedNote` | Voting closed {date}. | Le vote s’est clos le {date}. | Upigaji kura ulifungwa {date}. |
| `mechanisms.secret.closedTitle` | Voting has closed | Le vote est clos | Upigaji kura umefungwa |
| `mechanisms.secret.closesLabel` | Voting closes | Clôture du vote | Upigaji kura unafungwa |
| `mechanisms.secret.closesNote` | Voting closes {date}. | Le vote se clôt le {date}. | Upigaji kura unafungwa {date}. |
| `mechanisms.secret.codeLabel` | Your ballot code | Votre code de bulletin | Msimbo wa kura yako |
| `mechanisms.secret.copied` | Copied | Copié | Imenakiliwa |
| `mechanisms.secret.copy` | Copy the code | Copier le code | Nakili msimbo |
| `mechanisms.secret.count` | Count the ballots | Dépouiller les bulletins | Hesabu kura |
| `mechanisms.secret.countFailed` | The ballots could not be counted from here. Try again in a minute. | Le dépouillement n’a pas pu se faire d’ici. Réessayez dans une minute. | Kura hazikuweza kuhesabiwa kutoka hapa. Jaribu tena baada ya dakika moja. |
| `mechanisms.secret.countingBody` | {done} of {cast} ballots are counted. The others could not be opened yet. If that stays so, the result stands from {date}. | {done} bulletins comptés sur {cast}. Les autres n’ont pas encore pu être ouverts. Si cela ne change pas, le résultat sera acquis le {date}. | Kura {done} kati ya {cast} zimehesabiwa. Nyingine bado hazijaweza kufunguliwa. Hali hiyo ikiendelea, matokeo yatakuwa ya mwisho kuanzia {date}. |
| `mechanisms.secret.disclosure` | This vote is secret. Your ballot carries no name and stays sealed until the vote closes. Everyone can see who took a ballot paper. Nobody can see who voted for what. | Ce vote est secret. Votre bulletin ne porte aucun nom et reste scellé jusqu’à la clôture. Tout le monde peut voir qui a pris un bulletin. Personne ne peut voir qui a voté pour quoi. | Kura hii ni ya siri. Kura yako haina jina na inabaki imefungwa hadi upigaji kura ufungwe. Kila mtu anaweza kuona nani alichukua karatasi ya kura. Hakuna anayeweza kuona nani alichagua nini. |
| `mechanisms.secret.elsewhereBody` | Vote from the device and browser where you took it, or bring its ballot key here. | Votez depuis l’appareil et le navigateur où vous l’avez pris, ou apportez ici sa clé de bulletin. | Piga kura kutoka kwenye kifaa na kivinjari ulipoichukulia, au leta ufunguo wake wa kura hapa. |
| `mechanisms.secret.elsewhereTitle` | Your ballot paper is in another browser | Votre bulletin est dans un autre navigateur | Karatasi yako ya kura iko kwenye kivinjari kingine |
| `mechanisms.secret.enrol` | Get my ballot paper | Prendre mon bulletin | Chukua karatasi yangu ya kura |
| `mechanisms.secret.enrolBody` | First get your ballot paper. Everyone can see that you took one, as at a polling station. Nobody can see what you then do with it. | Prenez d’abord votre bulletin. Tout le monde peut voir que vous en avez pris un, comme dans un bureau de vote. Personne ne peut voir ce que vous en faites ensuite. | Kwanza chukua karatasi yako ya kura. Kila mtu anaweza kuona kwamba umeichukua, kama kwenye kituo cha kupigia kura. Hakuna anayeweza kuona unachoifanyia baadaye. |
| `mechanisms.secret.enrolDevice` | It is kept in this browser on this device, so vote from here. | Il est conservé dans ce navigateur, sur cet appareil : votez donc d’ici. | Inahifadhiwa kwenye kivinjari hiki katika kifaa hiki, kwa hivyo piga kura kutoka hapa. |
| `mechanisms.secret.enrolFailed` | Your ballot paper could not be issued. Try again. | Votre bulletin n’a pas pu être délivré. Réessayez. | Karatasi yako ya kura haikuweza kutolewa. Jaribu tena. |
| `mechanisms.secret.enrolTitle` | This vote is secret | Ce vote est secret | Kura hii ni ya siri |
| `mechanisms.secret.heldBody` | It goes into the box together with other ballots, so that the time it arrives says nothing about you. That will be by {date} at the latest, and this page will show it. | Il entre dans l’urne en même temps que d’autres bulletins, pour que son heure d’arrivée ne dise rien de vous. Ce sera fait au plus tard le {date}, et cette page l’indiquera. | Inaingia sandukuni pamoja na kura nyingine, ili muda wa kufika kwake usifichue chochote kukuhusu. Hilo litafanyika kufikia {date}, na ukurasa huu utaonyesha. |
| `mechanisms.secret.againDirect` | Sending again gives your ballot to each ballot box directly. A box can then see where you connect from together with the ballot. | Le renvoi remet votre bulletin directement à chaque urne. Une urne peut alors voir d’où vous vous connectez en même temps que le bulletin. | Kutuma tena kunapeleka kura yako moja kwa moja kwa kila sanduku la kura. Sanduku linaweza hapo kuona unakounganishia pamoja na kura yenyewe. |
| `mechanisms.secret.heldTitle` | The ballot boxes are holding your ballot | Les urnes gardent votre bulletin | Masanduku ya kura yanashikilia kura yako |
| `mechanisms.secret.inBoxBody` | Nobody can read it before the vote closes, and nothing on it says it is yours. Results appear after {date}. | Personne ne peut le lire avant la clôture, et rien n’indique qu’il est le vôtre. Les résultats paraîtront après le {date}. | Hakuna anayeweza kuisoma kabla upigaji kura haujafungwa, na hakuna kinachoonyesha kuwa ni yako. Matokeo yataonekana baada ya {date}. |
| `mechanisms.secret.inBoxTitle` | Your ballot is in the box | Votre bulletin est dans l’urne | Kura yako imo sandukuni |
| `mechanisms.secret.keyLabel` | Ballot key from your other device | Clé de bulletin de votre autre appareil | Ufunguo wa kura kutoka kifaa chako kingine |
| `mechanisms.secret.keyOutBody` | Your ballot paper is kept in this browser. To vote from another device, copy this ballot key and enter it there, on this same page. Keep it to yourself: whoever has it can cast your ballot. | Votre bulletin est conservé dans ce navigateur. Pour voter depuis un autre appareil, copiez cette clé de bulletin et saisissez-la là-bas, sur cette même page. Gardez-la pour vous : quiconque la détient peut voter à votre place. | Karatasi yako ya kura imehifadhiwa kwenye kivinjari hiki. Ili kupiga kura kutoka kifaa kingine, nakili ufunguo huu wa kura na uuweke huko, kwenye ukurasa huu huu. Usimpe mtu yeyote: mwenye ufunguo huu anaweza kupiga kura yako. |
| `mechanisms.secret.keyOutCopy` | Copy the key | Copier la clé | Nakili ufunguo |
| `mechanisms.secret.keyOutLabel` | Your ballot key | Votre clé de bulletin | Ufunguo wako wa kura |
| `mechanisms.secret.keyOutToggle` | Vote from another device | Voter depuis un autre appareil | Piga kura kutoka kifaa kingine |
| `mechanisms.secret.keyRefused` | That is not a ballot key. | Ce n’est pas une clé de bulletin. | Huo si ufunguo wa kura. |
| `mechanisms.secret.keyToggle` | Bring my ballot key here | Apporter ma clé de bulletin ici | Leta ufunguo wangu wa kura hapa |
| `mechanisms.secret.keyUse` | Use this key | Utiliser cette clé | Tumia ufunguo huu |
| `mechanisms.secret.keyWrong` | That key does not belong to your ballot paper for this vote. | Cette clé n’est pas celle de votre bulletin pour ce vote. | Ufunguo huu si wa karatasi yako ya kura kwa kura hii. |
| `mechanisms.secret.lostBody` | A ballot box took it, but it does not show among the ballots cast. Send it again, or hand it in yourself before {date}. | Une urne l’a pris, mais il n’apparaît pas parmi les bulletins déposés. Renvoyez-le, ou déposez-le vous-même avant le {date}. | Sanduku la kura liliipokea, lakini haionekani miongoni mwa kura zilizopigwa. Itume tena, au iwasilishe mwenyewe kabla ya {date}. |
| `mechanisms.secret.lostTitle` | Your ballot has not arrived yet | Votre bulletin n’est pas encore arrivé | Kura yako bado haijafika |
| `mechanisms.secret.makeOnly` | Make my ballot without sending it | Préparer mon bulletin sans l’envoyer | Andaa kura yangu bila kuituma |
| `mechanisms.secret.makeOnlyHint` | For handing it in yourself, for example through Tor Browser. | Pour le déposer vous-même, par exemple avec Tor Browser. | Ili uiwasilishe mwenyewe, kwa mfano kupitia Tor Browser. |
| `mechanisms.secret.minRollHint` | Voting opens once this many members have taken a ballot paper. More protects the first voters better. Too many can keep the vote from opening. | Le vote s’ouvre quand ce nombre de membres ont pris un bulletin. Un nombre plus élevé protège mieux les premiers votants. Trop élevé, il peut empêcher le vote de s’ouvrir. | Upigaji kura unafunguliwa wanachama wengi hivi wakishachukua karatasi ya kura. Idadi kubwa zaidi inawalinda vizuri wapiga kura wa kwanza. Idadi kubwa mno inaweza kuzuia upigaji kura kufunguliwa. |
| `mechanisms.secret.minRollLabel` | Members needed before voting opens | Membres requis avant l’ouverture du vote | Wanachama wanaohitajika kabla upigaji kura haujafunguliwa |
| `mechanisms.secret.missedBody` | The vote has closed, so it cannot be counted. | Le vote est clos, il ne peut donc plus être compté. | Upigaji kura umefungwa, kwa hivyo haiwezi kuhesabiwa. |
| `mechanisms.secret.missedTitle` | Your ballot did not reach a ballot box in time | Votre bulletin n’est pas arrivé à temps dans une urne | Kura yako haikufika kwenye sanduku la kura kwa wakati |
| `mechanisms.secret.notCounted` | The ballots were not counted in the time set for it, so this vote has no result. | Les bulletins n’ont pas été comptés dans le délai prévu : ce vote n’a donc pas de résultat. | Kura hazikuhesabiwa ndani ya muda uliowekwa, kwa hivyo kura hii haina matokeo. |
| `mechanisms.secret.notListedBody` | The organizer of this vote adds members to it. Ask them to add you. | La personne qui organise ce vote y ajoute les membres. Demandez-lui de vous ajouter. | Mwandaaji wa kura hii ndiye anayeongeza wanachama. Mwombe akuongeze. |
| `mechanisms.secret.notListedTitle` | You are not on the voter list yet | Vous n’êtes pas encore sur la liste électorale | Bado humo kwenye orodha ya wapiga kura |
| `mechanisms.secret.notSentBody` | It is kept on this device. Send it from here, or hand it in yourself before {date}. | Il est conservé sur cet appareil. Envoyez-le d’ici, ou déposez-le vous-même avant le {date}. | Imehifadhiwa kwenye kifaa hiki. Itume kutoka hapa, au iwasilishe mwenyewe kabla ya {date}. |
| `mechanisms.secret.notSentTitle` | Your ballot is made but not handed in yet | Votre bulletin est prêt mais pas encore déposé | Kura yako imeandaliwa lakini bado haijawasilishwa |
| `mechanisms.secret.offer` | Make it secret | Le rendre secret | Ifanye ya siri |
| `mechanisms.secret.offerBody` | As an author you can make it a secret ballot, as long as nobody has voted. | En tant qu’auteur, vous pouvez en faire un vote à bulletin secret tant que personne n’a voté. | Ukiwa mwandishi unaweza kuifanya kura ya siri, mradi hakuna aliyepiga kura bado. |
| `mechanisms.secret.offerTitle` | This vote is open: everyone can see who voted for what | Ce vote est public : tout le monde peut voir qui a voté pour quoi | Kura hii ni ya wazi: kila mtu anaweza kuona nani alichagua nini |
| `mechanisms.secret.resultsBody` | {counted} of {cast} ballots counted. | {counted} bulletins comptés sur {cast}. | Kura {counted} kati ya {cast} zimehesabiwa. |
| `mechanisms.secret.resultsTitle` | The vote is counted | Le vote est dépouillé | Kura zimehesabiwa |
| `mechanisms.secret.sendAgain` | Send it again | Le renvoyer | Itume tena |
| `mechanisms.secret.sendNow` | Send it now | L’envoyer maintenant | Itume sasa |
| `mechanisms.secret.sentBody` | This page checks within a minute that it has arrived. | Cette page vérifie d’ici une minute qu’il est bien arrivé. | Ukurasa huu utahakikisha ndani ya dakika moja kwamba imefika. |
| `mechanisms.secret.sentTitle` | A ballot box took your ballot | Une urne a pris votre bulletin | Sanduku la kura limepokea kura yako |
| `mechanisms.secret.setup` | Set up the secret vote | Mettre en place le vote secret | Andaa kura ya siri |
| `mechanisms.secret.setupBody` | Members vote with a ballot that names nobody. The totals stay sealed until the closing time, then anyone can check the count. The closing time and the solutions on the ballot cannot be changed afterwards. | Les membres votent avec un bulletin qui ne nomme personne. Les totaux restent scellés jusqu’à l’heure de clôture, puis chacun peut vérifier le décompte. L’heure de clôture et les solutions soumises au vote ne peuvent plus être modifiées ensuite. | Wanachama wanapiga kura kwa karatasi isiyomtaja mtu yeyote. Jumla zinabaki zimefungwa hadi wakati wa kufunga, kisha yeyote anaweza kukagua hesabu. Wakati wa kufunga na suluhisho zilizo kwenye kura haviwezi kubadilishwa baadaye. |
| `mechanisms.secret.setupFailed` | The secret vote could not be set up. Nothing about this issue has changed. Try again. | Le vote secret n’a pas pu être mis en place. Rien n’a changé pour cette initiative. Réessayez. | Kura ya siri haikuweza kuandaliwa. Hakuna kilichobadilika kwenye mpango huu. Jaribu tena. |
| `mechanisms.secret.setupSummary` | {voters} members can vote on {solutions} solutions. | {voters} membres peuvent voter sur {solutions} solutions. | Wanachama {voters} wanaweza kupigia kura suluhisho {solutions}. |
| `mechanisms.secret.setupTitle` | Set up a secret vote | Mettre en place un vote secret | Andaa kura ya siri |
| `mechanisms.secret.spoiled` | {n} could not be opened and count for nothing. | {n} n’ont pas pu être ouverts et ne comptent pas. | {n} hazikuweza kufunguliwa na hazihesabiwi. |
| `mechanisms.secret.statusOpen` | Secret vote open · {n} solutions | Vote secret ouvert · {n} solutions | Kura ya siri iko wazi · suluhu {n} |
| `mechanisms.secret.stepAdmitting` | Writing the voter list… | Écriture de la liste électorale… | Inaandika orodha ya wapiga kura… |
| `mechanisms.secret.stepBoxes` | Asking the ballot boxes to carry it… | Demande aux urnes de le prendre en charge… | Inaomba masanduku ya kura yaibebe… |
| `mechanisms.secret.stepCreating` | Creating the ballot on your node… | Création du scrutin sur votre nœud… | Inaunda kura kwenye nodi yako… |
| `mechanisms.secret.stepLinking` | Linking it to this issue… | Rattachement à cette initiative… | Inaiunganisha na mpango huu… |
| `mechanisms.secret.stepOpening` | Opening the vote… | Ouverture du vote… | Inafungua upigaji kura… |
| `mechanisms.secret.stepPreparing` | Making your ballot. This can take a few seconds… | Préparation de votre bulletin. Cela peut prendre quelques secondes… | Inaandaa kura yako. Hii inaweza kuchukua sekunde chache… |
| `mechanisms.secret.stepSending` | Handing it to the ballot boxes… | Dépôt dans les urnes… | Inaiwasilisha kwenye masanduku ya kura… |
| `mechanisms.secret.tooFew` | A secret vote needs at least {n} members who can vote. | Un vote secret nécessite au moins {n} membres pouvant voter. | Kura ya siri inahitaji angalau wanachama {n} wanaoweza kupiga kura. |
| `mechanisms.secret.unreachable` | This issue votes by secret ballot, and the ballot cannot be reached right now. | Cette initiative vote à bulletin secret, et le scrutin est injoignable pour le moment. | Mpango huu unapiga kura ya siri, na kura haipatikani kwa sasa. |
| `mechanisms.secret.unsafeBody` | It names ballot boxes or closing times this app does not accept, so the app will not make a ballot for it. Tell the organizer. | Il désigne des urnes ou des heures de clôture que cette application n’accepte pas : elle ne préparera donc pas de bulletin. Prévenez la personne qui organise le vote. | Inataja masanduku ya kura au nyakati za kufunga ambazo programu hii haizikubali, kwa hivyo programu haitaandaa kura. Mjulishe mwandaaji. |
| `mechanisms.secret.unsafeTitle` | This vote cannot be trusted from here | Ce vote n’est pas fiable depuis cette application | Kura hii haiwezi kuaminiwa kutoka hapa |
| `mechanisms.secret.unusable` | This issue votes by secret ballot, and this app cannot open its ballot. No vote can be cast here. | Cette initiative vote à bulletin secret, et cette application ne peut pas ouvrir son scrutin. Aucun vote ne peut être exprimé ici. | Mpango huu unapiga kura ya siri, na programu hii haiwezi kufungua kura yake. Hakuna kura inayoweza kupigwa hapa. |
| `mechanisms.secret.usedBody` | A ballot was handed in with it from another device. That ballot counts. The one made here cannot. | Un bulletin a déjà été déposé avec lui depuis un autre appareil. C’est lui qui compte. Celui préparé ici ne peut pas compter. | Kura iliwasilishwa kwa karatasi hii kutoka kifaa kingine. Kura hiyo ndiyo inayohesabiwa. Iliyoandaliwa hapa haiwezi kuhesabiwa. |
| `mechanisms.secret.usedTitle` | This ballot paper was already used | Ce bulletin a déjà été utilisé | Karatasi hii ya kura tayari imetumika |
| `mechanisms.secret.waitingBody` | Voting opens once {min} members have theirs, so that no ballot can be traced to the first few. So far: {n}. | Le vote s’ouvre quand {min} membres ont le leur, afin qu’aucun bulletin ne puisse être rattaché aux premiers. Pour l’instant : {n}. | Upigaji kura unafunguliwa wanachama {min} wakishapata zao, ili kura yoyote isiweze kuhusishwa na wachache wa kwanza. Hadi sasa: {n}. |
| `mechanisms.secret.waitingTitle` | You have your ballot paper | Vous avez votre bulletin | Una karatasi yako ya kura |

## Session of 2026-12-13: members-only communities

**20 new keys, 1 changed.** Parity checker: `fr = sw = 1546`, `RESULT: PARITY OK`. English stays the
inline fallback. Machine draft; native review required. The English is Eston's to edit first.

Where they show: the "Who can read it" choice on the Create Community form; the "Let someone in" box
on a members-only community's member page; the panel a person sees when such a community refuses
their join; and the message for a community made with an earlier version of the app.

For the reviewer:

1. "Let in" is the everyday act of opening a door to a named person, not "invite" (the invite is the
   credential a person already holds). French uses "laisser entrer", Swahili "kuruhusu kuingia".
2. "A link or a code": the code is the person's id, a long string starting with `0x`.
3. `members.letIn.help` carries a warning that must stay plain: from the moment a person is let in
   they can read everything, for good.

| Key | English | French | Swahili |
|---|---|---|---|
| `createCommunity.form.accessLabel` | Who can read it | Qui peut la lire | Nani anaweza kuisoma |
| `createCommunity.form.access.members` | Members only | Membres seulement | Wanachama pekee |
| `createCommunity.form.access.open` | Anyone | Tout le monde | Mtu yeyote |
| `createCommunity.form.accessHint.members` | Only members can read its problems, solutions and comments, and see who its members are. A person can join once a member has let them in. | Seuls les membres peuvent lire ses problèmes, solutions et commentaires, et voir qui en fait partie. Une personne peut la rejoindre une fois qu’un membre l’a laissée entrer. | Wanachama pekee ndio wanaoweza kusoma matatizo, suluhisho na maoni yake, na kuona wanachama wake ni nani. Mtu anaweza kujiunga baada ya mwanachama kumruhusu kuingia. |
| `createCommunity.form.accessHint.open` | Anyone who has a link can read its problems, solutions and comments, and see who its members are. Anyone who is given an invite can join. | Toute personne qui a un lien peut lire ses problèmes, solutions et commentaires, et voir qui en fait partie. Toute personne qui reçoit une invitation peut la rejoindre. | Mtu yeyote mwenye kiungo anaweza kusoma matatizo, suluhisho na maoni yake, na kuona wanachama wake ni nani. Mtu yeyote anayepewa mwaliko anaweza kujiunga. |
| `createCommunity.form.accessHint.forGood` | You cannot change this later. | Ce choix ne peut plus être modifié ensuite. | Huwezi kubadilisha chaguo hili baadaye. |
| `members.membersOnlyNote` | Only members can read this community: its problems, solutions and comments, and this list. | Seuls les membres peuvent lire cette communauté : ses problèmes, solutions et commentaires, et cette liste. | Wanachama pekee ndio wanaoweza kusoma jumuiya hii: matatizo, suluhisho na maoni yake, na orodha hii. |
| `members.letIn.title` | Let someone in | Laisser entrer quelqu’un | Mruhusu mtu aingie |
| `members.letIn.help` | A person who wants to join sends you a link or a code. Paste it here. Let in only someone you know, who sent it to you themselves. Once you let them in they can read everything in this community, and this cannot be undone. | Une personne qui veut rejoindre la communauté vous envoie un lien ou un code. Collez-le ici. Ne laissez entrer qu’une personne que vous connaissez et qui vous l’a envoyé elle-même. Dès que vous la laissez entrer, elle peut tout lire dans cette communauté, et c’est définitif. | Mtu anayetaka kujiunga anakutumia kiungo au msimbo. Ubandike hapa. Mruhusu tu mtu unayemjua, aliyekutumia yeye mwenyewe. Ukishamruhusu, anaweza kusoma kila kitu katika jumuiya hii, na hilo haliwezi kutenduliwa. |
| `members.letIn.label` | Their link or code | Son lien ou son code | Kiungo au msimbo wake |
| `members.letIn.cta` | Let them in | Laisser entrer | Mruhusu aingie |
| `members.letIn.invalid` | This is not a request to join this community. | Ce n’est pas une demande pour rejoindre cette communauté. | Hili si ombi la kujiunga na jumuiya hii. |
| `members.letIn.already` | This person is already a member. | Cette personne est déjà membre. | Mtu huyu tayari ni mwanachama. |
| `members.letIn.done` | They can join now. Ask them to press Join Community again. | Cette personne peut maintenant rejoindre la communauté. Demandez-lui d’appuyer de nouveau sur Rejoindre la communauté. | Sasa anaweza kujiunga. Mwambie abonyeze tena Jiunge na jumuiya. |
| `members.letIn.failed` | Couldn't let them in: {error} | Impossible de laisser entrer cette personne : {error} | Imeshindwa kumruhusu aingie: {error} |
| `join.askIn.title` | A member has to let you in first | Un membre doit d’abord vous laisser entrer | Mwanachama lazima akuruhusu kuingia kwanza |
| `join.askIn.body` | This community lets in only people a member has named. Send this link to the member who invited you. When they tell you it is done, press Join Community again. | Cette communauté ne laisse entrer que les personnes qu’un membre a désignées. Envoyez ce lien au membre qui vous a invité. Quand cette personne vous dit que c’est fait, appuyez de nouveau sur Rejoindre la communauté. | Jumuiya hii inaruhusu tu watu ambao mwanachama amewataja. Mtumie kiungo hiki mwanachama aliyekualika. Akikuambia amemaliza, bonyeza tena Jiunge na jumuiya. |
| `join.askIn.copy` | Copy link | Copier le lien | Nakili kiungo |
| `join.askIn.copied` | Copied | Copié | Imenakiliwa |
| `join.olderVersion` | This community was created with an earlier version of the app, and can no longer take new members. Ask its founder to create it again. | Cette communauté a été créée avec une version antérieure de l’application et ne peut plus accueillir de nouveaux membres. Demandez à la personne qui l’a fondée de la créer à nouveau. | Jumuiya hii iliundwa kwa toleo la awali la programu, na haiwezi tena kupokea wanachama wapya. Mwombe mwanzilishi wake aiunde upya. |
| `createCommunity.formIntro` (changed) | To create a community, we need three things: | Pour créer une communauté, il nous faut trois choses : | Kuanzisha jumuiya, tunahitaji vitu vitatu: |

## Session of 2026-12-13 (later): the list of verified people is closed

**15 new keys, 1 changed, 4 removed.** Parity checker: `fr = sw = 1557`, `RESULT: PARITY OK`. English
stays the inline fallback. Machine draft; native review required. The English is Eston's to edit first.

Where they show: the "Link or code from a verified person" box on the request page and in the
sequential phase; the "Help someone get verified" card on a verified person's hub; the invitations
page of a person who is not verified. "Requests to vouch" inside two of the strings is the existing
label `verification.hub.requestsLink` (fr "Demandes de caution", sw "Maombi ya udhamini"): keep them
the same. Removed with the directory: `verification.request.search`, `.searchPlaceholder`, `.empty`,
and `verification.invite.empty`. **[removed]**

| Key | English | French | Swahili |
|---|---|---|---|
| `verification.ask.label` | Link or code from a verified person | Lien ou code d’une personne vérifiée | Kiungo au msimbo kutoka kwa mtu aliyethibitishwa |
| `verification.ask.help` | The list of verified people is not public. Ask a verified person you know for their link, then open it or paste it here. | La liste des personnes vérifiées n’est pas publique. Demandez son lien à une personne vérifiée que vous connaissez, puis ouvrez-le ou collez-le ici. | Orodha ya watu waliothibitishwa si ya wazi kwa wote. Mwombe mtu aliyethibitishwa unayemjua kiungo chake, kisha kifungue au kibandike hapa. |
| `verification.ask.invalid` | This is not a link or code from a verified person. | Ce n’est pas le lien ou le code d’une personne vérifiée. | Hiki si kiungo wala msimbo wa mtu aliyethibitishwa. |
| `verification.ask.self` | This is your own link. Ask another person. | C’est votre propre lien. Demandez à une autre personne. | Hiki ni kiungo chako mwenyewe. Mwombe mtu mwingine. |
| `verification.ask.notVerified` | This person is not verified, so they cannot vouch for you. | Cette personne n’est pas vérifiée : elle ne peut pas se porter garante pour vous. | Mtu huyu hajathibitishwa, kwa hiyo hawezi kukudhamini. |
| `verification.ask.already` | You have already asked this person. | Vous avez déjà demandé à cette personne. | Tayari umemwomba mtu huyu. |
| `verification.ask.cta` | Ask them to vouch for you | Lui demander de se porter garant·e | Mwombe akudhamini |
| `verification.ask.sent` | Your request is sent. They will see it under Requests to vouch. | Votre demande est envoyée. Cette personne la verra dans Demandes de caution. | Ombi lako limetumwa. Ataliona chini ya Maombi ya udhamini. |
| `verification.ask.verified` | You are already verified. Nothing to ask for. | Vous êtes déjà vérifié·e. Vous n’avez rien à demander. | Tayari umethibitishwa. Huna cha kuomba. |
| `verification.ask.listTitle` | People you asked | Personnes à qui vous avez demandé | Watu uliowaomba |
| `verification.ask.none` | You have not asked anyone yet. | Vous n’avez encore demandé à personne. | Bado hujamwomba mtu yeyote. |
| `verification.sequential.start` | Gloki has fewer than four verified people, so everyone already verified must vouch for you. Start with one of them: the others show here once that person has vouched for you. | Gloki compte moins de quatre personnes vérifiées : chacune d’elles doit se porter garante pour vous. Commencez par l’une d’elles : les autres s’affichent ici dès que cette personne s’est portée garante pour vous. | Gloki ina watu waliothibitishwa wasiozidi watatu, kwa hiyo kila mmoja wao lazima akudhamini. Anza na mmoja wao: wengine wataonekana hapa mara mtu huyo atakapokudhamini. |
| `verification.ownLink.title` | Help someone get verified | Aider quelqu’un à être vérifié | Msaidie mtu athibitishwe |
| `verification.ownLink.body` | The list of verified people is not public. Send this link to a person you know: they use it to ask you, and you confirm under Requests to vouch that they are a real person. | La liste des personnes vérifiées n’est pas publique. Envoyez ce lien à une personne que vous connaissez : elle s’en sert pour vous demander, et vous confirmez dans Demandes de caution qu’il s’agit d’une vraie personne. | Orodha ya watu waliothibitishwa si ya wazi kwa wote. Mtumie kiungo hiki mtu unayemjua: atakitumia kukuomba, nawe utathibitisha chini ya Maombi ya udhamini kwamba ni mtu halisi. |
| `verification.invite.emptyAsked` | People you have asked for a vouch show here. The list of verified people is not public. | Les personnes à qui vous avez demandé une caution s’affichent ici. La liste des personnes vérifiées n’est pas publique. | Watu uliowaomba udhamini huonekana hapa. Orodha ya watu waliothibitishwa si ya wazi kwa wote. |
| `verification.pathway.request.body` (changed) | Ask verified members who know you for their link, then ask them to vouch. | Demandez leur lien à des membres vérifiés qui vous connaissent, puis demandez-leur de se porter garants. | Waombe wanachama waliothibitishwa wanaokujua kiungo chao, kisha uwaombe wakudhamini. |

## Session of 2026-12-13 (evening): ballot papers first, then voting; fixes from the review

**15 new keys, 2 changed.** Parity checker: `fr = sw = 1572`, `RESULT: PARITY OK`. English stays the
inline fallback. Machine draft; native review required. The English is Eston's to edit first.

Where they show: the organizer's "Set up a secret vote" card (a new "Voting opens" time), the
member's notice on the Vote stage before voting opens and for someone who comes after it, the line
under the turnout bar, the message when an author tries to move an issue on before its secret vote
is counted, and the join page when a community cannot be reached. "Ballot paper" is fr "bulletin",
sw "karatasi ya kura", as in the strings of 12 December: keep them the same. For the reviewer: the
date in `enrolBy`, `waitingUntil` and `opensNote` is a full date and time ("13 déc. 2026, 19:54"),
so the French "avant le {date}" and "le {from}" must read well with a time after the date.

| Key | English | French | Swahili |
|---|---|---|---|
| `dashboard.advance.secretVoteOpen` | This issue votes by secret ballot, and the result is not out yet. It can move on once the votes are counted. | Cette initiative vote à bulletin secret et le résultat n’est pas encore connu. Elle pourra avancer une fois les votes comptés. | Mpango huu unapiga kura ya siri, na matokeo bado hayajatoka. Utaweza kuendelea kura zikishahesabiwa. |
| `join.unreachable` | The community could not be reached to finish joining. Try again in a moment. | La communauté n’a pas pu être jointe pour terminer l’adhésion. Réessayez dans un instant. | Jumuiya haikupatikana ili kukamilisha kujiunga. Jaribu tena baada ya muda mfupi. |
| `mechanisms.secret.papersClosedTitle` | Ballot papers are no longer given out | Les bulletins ne sont plus distribués | Karatasi za kura hazitolewi tena |
| `mechanisms.secret.papersClosedBody` | Voting has opened. The members who took a ballot paper before that are voting now, and nobody can be added. This keeps every ballot secret. | Le vote est ouvert. Les membres qui avaient pris un bulletin avant l’ouverture votent maintenant, et personne ne peut plus être ajouté. C’est ce qui garde chaque bulletin secret. | Upigaji kura umefunguliwa. Wanachama waliochukua karatasi ya kura kabla ya hapo wanapiga kura sasa, na hakuna anayeweza kuongezwa. Hii inalinda siri ya kila kura. |
| `mechanisms.secret.enrolBy` | Take it before {date}. Voting opens then, and no more ballot papers are given out. | Prenez-le avant le {date}. Le vote s’ouvre alors, et plus aucun bulletin n’est distribué. | Ichukue kabla ya {date}. Upigaji kura unafunguliwa wakati huo, na karatasi za kura hazitolewi tena. |
| `mechanisms.secret.enrolSoon` | Take it now. Voting opens as soon as {min} members have theirs, and no more are given out after that. | Prenez-le maintenant. Le vote s’ouvre dès que {min} membres ont le leur, et plus aucun n’est distribué ensuite. | Ichukue sasa. Upigaji kura unafunguliwa mara wanachama {min} wakishapata zao, na baada ya hapo hazitolewi tena. |
| `mechanisms.secret.waitingUntil` | Voting opens {date}. Come back then, on this device, to vote. {n} members have a ballot paper so far, and it takes {min}. | Le vote s’ouvre le {date}. Revenez à ce moment-là, sur cet appareil, pour voter. {n} membres ont un bulletin pour l’instant, et il en faut {min}. | Upigaji kura unafunguliwa {date}. Rudi wakati huo, kwenye kifaa hiki, ili kupiga kura. Hadi sasa wanachama {n} wana karatasi ya kura, na wanahitajika {min}. |
| `mechanisms.secret.openingBody` | Voting is opening. This takes a moment. | Le vote s’ouvre. Cela prend un instant. | Upigaji kura unafunguliwa. Hii inachukua muda mfupi. |
| `mechanisms.secret.thinTitle` | Too few members hold a ballot paper | Trop peu de membres ont un bulletin | Wanachama wenye karatasi ya kura ni wachache mno |
| `mechanisms.secret.thinBody` | Only {n} of the ballot papers belong to members of this community who may vote, and it takes {min} to keep a ballot secret. No more are given out, so this app will not make a ballot here. Tell the organizer. | Seuls {n} des bulletins appartiennent à des membres de cette communauté autorisés à voter, et il en faut {min} pour qu’un bulletin reste secret. Plus aucun n’est distribué : l’application ne préparera donc pas de bulletin ici. Prévenez la personne qui organise le vote. | Ni karatasi {n} tu za kura zilizo za wanachama wa jumuiya hii wanaoruhusiwa kupiga kura, na zinahitajika {min} ili kura ibaki siri. Hazitolewi tena, kwa hivyo programu hii haitaandaa kura hapa. Mjulishe mwandaaji. |
| `mechanisms.secret.opensNote` | Voting opens {from} and closes {date}. | Le vote s’ouvre le {from} et se clôt le {date}. | Upigaji kura unafunguliwa {from} na unafungwa {date}. |
| `mechanisms.secret.statusSoon` | Secret vote · not open yet · {n} solutions | Vote secret · pas encore ouvert · {n} solutions | Kura ya siri · bado haijafunguliwa · suluhu {n} |
| `mechanisms.secret.opensLabel` | Voting opens | Ouverture du vote | Upigaji kura unafunguliwa |
| `mechanisms.secret.opensHint` | Until then members take their ballot paper. Whoever has none by then cannot vote in this vote, so leave people enough time. | D’ici là, les membres prennent leur bulletin. Qui n’en a pas à ce moment-là ne peut pas voter cette fois : laissez donc assez de temps. | Hadi wakati huo wanachama wanachukua karatasi zao za kura. Asiye nayo kufikia hapo hawezi kupiga kura katika kura hii, kwa hivyo wape watu muda wa kutosha. |
| `mechanisms.secret.timesRefused` | Leave at least 5 minutes for ballot papers before voting opens, and at least 10 minutes for voting. | Laissez au moins 5 minutes pour les bulletins avant l’ouverture du vote, et au moins 10 minutes pour voter. | Acha angalau dakika 5 za kuchukua karatasi za kura kabla upigaji kura haujafunguliwa, na angalau dakika 10 za kupiga kura. |
| `mechanisms.secret.setupBody` (changed) | Members first take a ballot paper. When voting opens, no more are given out, and members vote with a ballot that names nobody. The totals stay sealed until the closing time, then anyone can check the count. The times and the solutions on the ballot cannot be changed afterwards. | Les membres prennent d’abord un bulletin. À l’ouverture du vote, plus aucun n’est distribué, et les membres votent avec un bulletin qui ne nomme personne. Les totaux restent scellés jusqu’à l’heure de clôture, puis chacun peut vérifier le décompte. Les horaires et les solutions soumises au vote ne peuvent plus être modifiés ensuite. | Wanachama kwanza wanachukua karatasi ya kura. Upigaji kura ukifunguliwa, hazitolewi tena, na wanachama wanapiga kura kwa karatasi isiyomtaja mtu yeyote. Jumla zinabaki zimefungwa hadi wakati wa kufunga, kisha yeyote anaweza kukagua hesabu. Nyakati na suluhisho zilizo kwenye kura haviwezi kubadilishwa baadaye. |
| `mechanisms.secret.minRollHint` (changed) | Voting does not open before this many members have a ballot paper. More protects every voter better. Too many can keep the vote from opening. | Le vote ne s’ouvre pas avant que ce nombre de membres aient un bulletin. Un nombre plus élevé protège mieux chaque votant. Trop élevé, il peut empêcher le vote de s’ouvrir. | Upigaji kura haufunguliwi kabla wanachama wengi hivi hawajapata karatasi ya kura. Idadi kubwa zaidi inamlinda vizuri kila mpiga kura. Idadi kubwa mno inaweza kuzuia upigaji kura kufunguliwa. |

## Session of 2026-12-14: one ballot paper per community

**18 new keys, 8 changed, 25 removed.** Parity checker: `fr = sw = 1565`, `RESULT: PARITY OK`. English
stays the inline fallback. Machine draft; native review required. The English is Eston's to edit first.

What changed: a member no longer takes a ballot paper for each vote before a deadline. They get one
for the community the first time they open it as a member, and every later secret vote there uses
it, so a vote is one visit. The strings about taking a paper for a vote, waiting for voting to open
and the organizer's "Voting opens" time are gone.

Where the new ones show: a notice on the community page and on the Vote stage when the member's
ballot paper is kept in another browser (bring the key, or take a new paper), the notice for a
member who is not on a vote's voter list, a warning when the list holds people the device does not
know as members, and the organizer's "Set up a secret vote" card. Terms as before: "ballot paper" is
fr "bulletin", sw "karatasi ya kura"; "voter list" is fr "liste électorale", sw "orodha ya wapiga
kura"; "your node" is fr "votre nœud", sw "nodi yako". For the reviewer: in `strangersBody` the
French "elles ne concordent pas" refers to the list and the ballot papers together; check that it
reads naturally. `castRepeated` tells a member of something that should never happen (the vote's details repeat an earlier vote's, so a ballot could be matched with their earlier one): "mark" is fr "marque", sw "alama", and a plainer word is welcome. In Swahili, `leftOutTitle` ("Humo kwenye orodha ya wapiga kura ya kura hii") has
"kura" twice in a row and may want a better turn.

| Key | English | French | Swahili |
|---|---|---|---|
| `mechanisms.secret.elsewhereCommunity` | Secret votes in this community go by it. Vote from the device and browser where you took it, or bring its ballot key here. | Les votes secrets de cette communauté s’appuient sur lui. Votez depuis l’appareil et le navigateur où vous l’avez pris, ou apportez ici sa clé de bulletin. | Kura za siri katika jumuiya hii zinaitegemea. Piga kura kutoka kwenye kifaa na kivinjari ulipoichukulia, au leta ufunguo wake wa kura hapa. |
| `mechanisms.secret.leftOutTitle` | You are not on the voter list of this vote | Vous n’êtes pas sur la liste électorale de ce vote | Humo kwenye orodha ya wapiga kura ya kura hii |
| `mechanisms.secret.leftOutBody` | The list was made when the vote was set up, from the members who could vote and had a ballot paper then. Nobody can be added afterwards: that keeps every ballot secret. A vote set up from now on has you on its list, if you can vote in this community. | La liste a été établie à la préparation du vote, à partir des membres qui pouvaient voter et avaient alors un bulletin. Personne ne peut y être ajouté ensuite : c’est ce qui garde chaque bulletin secret. Tout vote préparé à partir de maintenant vous comptera sur sa liste, si vous pouvez voter dans cette communauté. | Orodha iliandaliwa kura ilipoandaliwa, kutoka kwa wanachama walioweza kupiga kura na waliokuwa na karatasi ya kura wakati huo. Hakuna anayeweza kuongezwa baadaye: hilo ndilo linalofanya kila kura ibaki siri. Kura itakayoandaliwa kuanzia sasa itakuwa na wewe kwenye orodha yake, ikiwa unaweza kupiga kura katika jumuiya hii. |
| `mechanisms.secret.newPaper` | Take a new ballot paper here | Prendre un nouveau bulletin ici | Chukua karatasi mpya ya kura hapa |
| `mechanisms.secret.newPaperBody` | Take a new ballot paper in this browser. Your node asks you to confirm. It counts for every vote set up from now on. A vote that is already running still goes by the old one. | Prenez un nouveau bulletin dans ce navigateur. Votre nœud vous demande de confirmer. Il vaut pour tous les votes préparés à partir de maintenant. Un vote déjà en cours s’appuie encore sur l’ancien. | Chukua karatasi mpya ya kura kwenye kivinjari hiki. Nodi yako inakuomba uthibitishe. Itatumika kwa kila kura itakayoandaliwa kuanzia sasa. Kura inayoendelea tayari bado inatumia ile ya zamani. |
| `mechanisms.secret.newPaperFailed` | The new ballot paper could not be taken. Try again. | Le nouveau bulletin n’a pas pu être pris. Réessayez. | Karatasi mpya ya kura haikuweza kuchukuliwa. Jaribu tena. |
| `mechanisms.secret.newPaperLater` | The new ballot paper you took in this browser counts from the next vote on. This vote was set up before it. | Le nouveau bulletin que vous avez pris dans ce navigateur vaut à partir du prochain vote. Ce vote a été préparé avant. | Karatasi mpya ya kura uliyochukua kwenye kivinjari hiki itatumika kuanzia kura ijayo. Kura hii iliandaliwa kabla yake. |
| `mechanisms.secret.newPaperToggle` | I cannot get to that browser | Je n’ai plus accès à ce navigateur | Siwezi kufikia kivinjari hicho |
| `mechanisms.secret.noPapers` | This community has no ballot papers: it was created before secret votes. A secret vote needs a community created since. | Cette communauté n’a pas de bulletins : elle a été créée avant les votes secrets. Un vote secret nécessite une communauté créée depuis. | Jumuiya hii haina karatasi za kura: iliundwa kabla ya kura za siri. Kura ya siri inahitaji jumuiya iliyoundwa tangu hapo. |
| `mechanisms.secret.strangersTitle` | {n} voters on the list are not members this device knows | {n} personnes sur la liste ne sont pas des membres que cet appareil connaît | Wapiga kura {n} kwenye orodha si wanachama ambao kifaa hiki kinawajua |
| `mechanisms.secret.strangersBody` | The organizer wrote the voter list. This device compared it with the ballot papers of the members who may vote here, and these do not match. Your ballot stays secret either way, but they can vote too. Ask the organizer before you rely on the result. | La personne qui organise le vote a écrit la liste électorale. Cet appareil l’a comparée aux bulletins des membres autorisés à voter ici, et elles ne concordent pas. Votre bulletin reste secret dans tous les cas, mais ces personnes peuvent voter aussi. Interrogez la personne qui organise le vote avant de vous fier au résultat. | Mwandaaji ndiye aliyeandika orodha ya wapiga kura. Kifaa hiki kimeilinganisha na karatasi za kura za wanachama wanaoruhusiwa kupiga kura hapa, na hazilingani. Kura yako inabaki siri kwa vyovyote, lakini nao wanaweza kupiga kura. Muulize mwandaaji kabla ya kuyategemea matokeo. |
| `mechanisms.secret.withoutPaper` | {n} more could vote but have no ballot paper yet, and would be left out of this vote. They get one the next time they open this community. | {n} autres pourraient voter mais n’ont pas encore de bulletin, et seraient laissés hors de ce vote. Ils en reçoivent un à leur prochaine visite dans cette communauté. | Wengine {n} wangeweza kupiga kura lakini bado hawana karatasi ya kura, na wangeachwa nje ya kura hii. Wanaipata watakapofungua jumuiya hii tena. |
| `mechanisms.secret.shortTitle` | Most members who may vote are not on the voter list | La plupart des membres autorisés à voter ne sont pas sur la liste électorale | Wanachama wengi wanaoruhusiwa kupiga kura hawamo kwenye orodha ya wapiga kura |
| `mechanisms.secret.shortBody` | Only {n} of the {m} members who may vote here are on it. The fewer the voters, the easier it is to guess who voted for what. Members who joined or were verified after the vote was set up are left out, and that is as it should be. If that does not explain it, ask the organizer before you vote. | Seuls {n} des {m} membres autorisés à voter ici y figurent. Moins il y a de votants, plus il est facile de deviner qui a voté pour quoi. Les membres arrivés ou vérifiés après la préparation du vote n’y figurent pas, et c’est normal. Si cela n’explique pas l’écart, interrogez la personne qui organise le vote avant de voter. | Ni {n} tu kati ya wanachama {m} wanaoruhusiwa kupiga kura hapa waliomo. Kadiri wapiga kura wanavyokuwa wachache, ndivyo inavyokuwa rahisi kukisia nani alichagua nini. Wanachama waliojiunga au kuthibitishwa baada ya kura kuandaliwa hawamo, na ndivyo inavyopaswa kuwa. Ikiwa hilo halielezi tofauti hii, muulize mwandaaji kabla ya kupiga kura. |
| `mechanisms.secret.castRepeated` | This vote carries the same mark as an earlier vote you took part in, which must never happen: a ballot made here could be matched with your earlier one. This app will not make it. Tell the organizer. | Ce vote porte la même marque qu’un vote précédent auquel vous avez participé, ce qui ne doit jamais arriver : un bulletin préparé ici pourrait être rapproché de votre bulletin précédent. L’application ne le préparera pas. Prévenez la personne qui organise le vote. | Kura hii ina alama ileile ya kura ya awali uliyoshiriki, jambo ambalo halipaswi kutokea kamwe: kura itakayoandaliwa hapa ingeweza kuhusishwa na kura yako ya awali. Programu hii haitaiandaa. Mjulishe mwandaaji. |
| `mechanisms.secret.listNote` | On the voter list: {n} of the {m} members who may vote. | Sur la liste électorale : {n} des {m} membres autorisés à voter. | Kwenye orodha ya wapiga kura: {n} kati ya wanachama {m} wanaoruhusiwa kupiga kura. |
| `mechanisms.secret.newPaperNoMore` | You have taken a new ballot paper as often as a community allows. Bring the key of your last one here instead. | Vous avez pris un nouveau bulletin autant de fois qu’une communauté le permet. Apportez plutôt ici la clé du dernier. | Umechukua karatasi mpya ya kura mara nyingi kadiri jumuiya inavyoruhusu. Badala yake, leta hapa ufunguo wa ile ya mwisho. |
| `mechanisms.secret.papersFailed` | The ballot papers of this community could not be read. | Les bulletins de cette communauté n’ont pas pu être lus. | Karatasi za kura za jumuiya hii hazikuweza kusomwa. |
| `mechanisms.secret.setupBody` (changed) | Members vote with a ballot that names nobody, whenever they like until the closing time. The voter list is made now, from the members who can vote and have a ballot paper, and nobody can be added later. The totals stay sealed until the closing time, then anyone can check the count. The closing time and the solutions on the ballot cannot be changed afterwards. | Les membres votent avec un bulletin qui ne nomme personne, quand ils le souhaitent jusqu’à l’heure de clôture. La liste électorale est établie maintenant, à partir des membres qui peuvent voter et ont un bulletin, et personne ne peut y être ajouté ensuite. Les totaux restent scellés jusqu’à l’heure de clôture, puis chacun peut vérifier le décompte. L’heure de clôture et les solutions soumises au vote ne peuvent plus être modifiées ensuite. | Wanachama wanapiga kura kwa karatasi isiyomtaja mtu yeyote, wakati wowote wanaotaka hadi wakati wa kufunga. Orodha ya wapiga kura inaandaliwa sasa, kutoka kwa wanachama wanaoweza kupiga kura na wenye karatasi ya kura, na hakuna anayeweza kuongezwa baadaye. Jumla zinabaki zimefungwa hadi wakati wa kufunga, kisha yeyote anaweza kukagua hesabu. Wakati wa kufunga na suluhisho zilizo kwenye kura haviwezi kubadilishwa baadaye. |
| `mechanisms.secret.tooFew` (changed) | A secret vote needs at least {n} members who can vote and have a ballot paper. | Un vote secret nécessite au moins {n} membres qui peuvent voter et ont un bulletin. | Kura ya siri inahitaji angalau wanachama {n} wanaoweza kupiga kura na wenye karatasi ya kura. |
| `mechanisms.secret.timesRefused` (changed) | Leave at least 10 minutes for voting. | Laissez au moins 10 minutes pour voter. | Acha angalau dakika 10 za kupiga kura. |
| `mechanisms.secret.keyWrong` (changed) | That key does not belong to your ballot paper in this community. | Cette clé n’est pas celle de votre bulletin dans cette communauté. | Ufunguo huu si wa karatasi yako ya kura katika jumuiya hii. |
| `mechanisms.secret.keyOutBody` (changed) | Your ballot paper for this community is kept in this browser. To vote from another device, copy this ballot key and enter it there, on this same page. Keep it to yourself: whoever has it can cast your ballot. | Votre bulletin pour cette communauté est conservé dans ce navigateur. Pour voter depuis un autre appareil, copiez cette clé de bulletin et saisissez-la là-bas, sur cette même page. Gardez-la pour vous : quiconque la détient peut voter à votre place. | Karatasi yako ya kura ya jumuiya hii imehifadhiwa kwenye kivinjari hiki. Ili kupiga kura kutoka kifaa kingine, nakili ufunguo huu wa kura na uuweke huko, kwenye ukurasa huu huu. Usimpe mtu yeyote: mwenye ufunguo huu anaweza kupiga kura yako. |
| `mechanisms.secret.thinTitle` (changed) | Too few members are on the voter list | Trop peu de membres sont sur la liste électorale | Wanachama walio kwenye orodha ya wapiga kura ni wachache mno |
| `mechanisms.secret.thinBody` (changed) | Only {n} of the voters on the list are members who may vote here with the ballot paper they hold now, as far as this device can tell, and it takes {min} to keep a ballot secret. The list cannot change, so this app will not make a ballot here. Tell the organizer. | Seules {n} des personnes sur la liste sont des membres autorisés à voter ici avec le bulletin qu’ils détiennent aujourd’hui, d’après ce que cet appareil peut vérifier, et il en faut {min} pour qu’un bulletin reste secret. La liste ne peut plus changer : l’application ne préparera donc pas de bulletin ici. Prévenez la personne qui organise le vote. | Ni wapiga kura {n} tu kwenye orodha walio wanachama wanaoruhusiwa kupiga kura hapa kwa karatasi ya kura waliyo nayo sasa, kwa kadiri kifaa hiki kinavyoweza kuona, na wanahitajika {min} ili kura ibaki siri. Orodha haiwezi kubadilika, kwa hivyo programu hii haitaandaa kura hapa. Mjulishe mwandaaji. |
| `mechanisms.secret.disclosure` (changed) | This vote is secret. Your ballot carries no name and stays sealed until the vote closes. Who is on the voter list can be seen. Nobody can see who voted for what. | Ce vote est secret. Votre bulletin ne porte aucun nom et reste scellé jusqu’à la clôture. On peut voir qui est sur la liste électorale. Personne ne peut voir qui a voté pour quoi. | Kura hii ni ya siri. Kura yako haina jina na inabaki imefungwa hadi upigaji kura ufungwe. Inaweza kuonekana nani yumo kwenye orodha ya wapiga kura. Hakuna anayeweza kuona nani alichagua nini. |

**Removed** (rows for these keys in the sections of 12 and 13 December no longer apply):
`mechanisms.secret.admit`, `mechanisms.secret.admitBody`, `mechanisms.secret.admitFailed`, `mechanisms.secret.admitTitle`, `mechanisms.secret.enrol`, `mechanisms.secret.enrolBody`, `mechanisms.secret.enrolBy`, `mechanisms.secret.enrolDevice`, `mechanisms.secret.enrolFailed`, `mechanisms.secret.enrolSoon`, `mechanisms.secret.enrolTitle`, `mechanisms.secret.minRollHint`, `mechanisms.secret.minRollLabel`, `mechanisms.secret.notListedBody`, `mechanisms.secret.notListedTitle`, `mechanisms.secret.openingBody`, `mechanisms.secret.opensHint`, `mechanisms.secret.opensLabel`, `mechanisms.secret.opensNote`, `mechanisms.secret.papersClosedBody`, `mechanisms.secret.papersClosedTitle`, `mechanisms.secret.statusSoon`, `mechanisms.secret.waitingBody`, `mechanisms.secret.waitingTitle`, `mechanisms.secret.waitingUntil`.

## Session of 2026-12-14 (later): last review before the handover

New strings for the secret vote: the boxes' check of the vote before a ballot is made, and the recount on each device. Context per row: castDiffer warns that the boxes see another vote (should alarm without blaming anyone); castUnchecked and castUnsent are plain retries; recountAgrees is a small reassuring line under the turnout; recountDiffers is a red warning.

| Key | English | French | Swahili |
|---|---|---|---|
| `mechanisms.secret.castDiffer` | Something about this vote does not add up: it does not look the same here as to the ballot boxes, or it was not set up the way the ballot sets votes up. No ballot was made. Someone may be trying to pick out voters. Tell the organizer and the box stewards. | Quelque chose ne va pas dans ce vote : il ne se présente pas ici comme aux urnes, ou il n’a pas été préparé comme le bulletin prépare les votes. Aucun bulletin n’a été préparé. Quelqu’un essaie peut-être de repérer des votants. Prévenez la personne qui organise le vote et les gardiens des urnes. | Kuna jambo lisiloeleweka kuhusu kura hii: haionekani hapa jinsi inavyoonekana kwa masanduku ya kura, au haikuandaliwa jinsi kura huandaliwa. Hakuna kura iliyoandaliwa. Huenda mtu anajaribu kuwatambua wapiga kura. Mjulishe mwandaaji na walinzi wa masanduku. |
| `mechanisms.secret.castUnchecked` | The ballot boxes could not confirm this vote just now, so no ballot was made. Try again in a minute. | Les urnes n’ont pas pu confirmer ce vote pour l’instant, donc aucun bulletin n’a été préparé. Réessayez dans une minute. | Masanduku ya kura hayakuweza kuthibitisha kura hii kwa sasa, kwa hiyo hakuna kura iliyoandaliwa. Jaribu tena baada ya dakika moja. |
| `mechanisms.secret.castUnsent` | No ballot box took your ballot just now. Check your connection and try again. | Aucune urne n’a pris votre bulletin pour l’instant. Vérifiez votre connexion et réessayez. | Hakuna sanduku la kura lililopokea kura yako kwa sasa. Angalia muunganisho wako kisha ujaribu tena. |
| `mechanisms.secret.recountAgrees` | Counted again on this device: every ballot checks out and the totals match. | Recompté sur cet appareil : chaque bulletin est valable et les totaux concordent. | Imehesabiwa upya kwenye kifaa hiki: kila kura ni halali na jumla zinalingana. |
| `mechanisms.secret.recountDiffers` | This device counted the ballots again and got a different result from the one shown here. Do not rely on it. Tell the organizer and the box stewards. | Cet appareil a recompté les bulletins et obtient un autre résultat que celui affiché ici. Ne vous y fiez pas. Prévenez la personne qui organise le vote et les gardiens des urnes. | Kifaa hiki kimehesabu kura upya na kupata matokeo tofauti na yanayoonyeshwa hapa. Usiyategemee. Mjulishe mwandaaji na walinzi wa masanduku. |

## Session of 2026-12-14 (afternoon): consent wording

The sign-up screen's list of what is collected, made true for secret votes and for the real network (Eston's go, 14 Dec 2026). Names of the box stewards stay as written.

| Key | English | French | Swahili |
|---|---|---|---|
| `onboarding.consent.collect.votes` (changed) | What you post, and how you vote: your community sees it in an open vote, no one sees it in a secret vote | Ce que vous publiez, et comment vous votez : votre communauté le voit lors d’un vote ouvert, personne ne le voit lors d’un vote secret | Unachochapisha, na jinsi unavyopiga kura: jamii yako inaona katika kura ya wazi, hakuna anayeona katika kura ya siri |
| `onboarding.consent.collect.boxes` | Secret votes pass through two ballot boxes, one run by Eston McKeague and one by Ouri Poupko. Neither can tell alone who cast which ballot; the two together could | Les votes secrets passent par deux urnes, l’une gérée par Eston McKeague, l’autre par Ouri Poupko. Aucune des deux ne peut savoir seule qui a déposé quel bulletin ; les deux ensemble le pourraient | Kura za siri hupitia masanduku mawili ya kura, moja linaendeshwa na Eston McKeague na jingine na Ouri Poupko. Hakuna sanduku linaloweza peke yake kujua nani alipiga kura ipi; yakiwa pamoja yangeweza |
| `onboarding.consent.pilotNote` (changed) | This is an early pilot. What you share is kept on the servers your community runs on. | Ceci est un pilote préliminaire. Ce que vous partagez est conservé sur les serveurs de votre communauté. | Hii ni majaribio ya awali. Unachoshiriki kinahifadhiwa kwenye seva ambazo jamii yako inatumia. |
