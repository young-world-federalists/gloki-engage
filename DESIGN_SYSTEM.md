# Gloki Design System

Standards for consistent UI across the app. Reference this when building or modifying components.

> ## The one rule: **no ad-hoc values**
>
> Every colour, space, radius, shadow, font size, and transition comes from a token in
> `src/styles/variables.scss`. **Never** write a raw hex (`#3b82f6`), a raw pixel/rem
> (`padding: 13px`), or a one-off `rgba(...)` in component styles. If you need a value that
> doesn't exist, add a token first, then use it. Tinted/alpha variants derive from a token
> with Sass colour functions (e.g. `rgba($primary, 0.1)`) — that is allowed; a literal
> `rgba(59, 130, 246, 0.1)` is not.
>
> This is what lets seven parallel sessions produce a coherent product. Reviewers reject diffs
> with ad-hoc values.

The shared component kit (`src/components/shared/`) already encodes these tokens — prefer
`<Card>`, `<Button>`, `<Modal>`, `<EmptyState>`, `<Banner>`, `<Badge>`, etc. over re-styling
from scratch. All user-facing strings go through the i18n layer (`src/i18n/`, `t('key')`).

## The look: one figure, one person (18 Dec 2026)

Since 18 December 2026 the app wears the look of its parent site (the gloki-site `DESIGN.md`,
"One figure, one person"). Eston approved it. In short:

- **A white sheet.** The page (`$ground`, #ffffff), things on it (`$surface`, #ffffff), ink words
  (`$text`, #111418), soft ink for secondary words (`$text-soft`, #3b424b), a 1px line (`$line`,
  #d5dae1) for borders, and one cool field tint (`$field`, #f1f5fb) for tinted panels and selected
  grounds. Since 21 Dec 2026 these six names follow the theme by themselves (see Colors).
- **Dark has three layers:** page #111418, things on it #1b2027, fields #262d37.
- **Flat.** No box-shadows, no gradients, no blur. Depth comes from the 1px hairline, the field tint
  and ink rules. The `$shadow-*` tokens still exist so old uses compile, but each is `none`.
- **One corner.** 6px for buttons, inputs, cards and modals, and 4px (`$radius-sm`) for small chips
  and the focus outline. Pills stay pills.
- **Two typefaces.** Jost (500, 600) speaks: headings, buttons, nav and tab labels, the wordmark.
  Atkinson Hyperlegible (400, 700) is for everything read in sentences. Both are self-hosted.
- **Ink buttons.** The primary button is an ink slab with a white label (see Buttons).
- **Blue means in.** Brand blue marks you and the people who are in (see the rule below).
- **No caps.** No uppercase or letter-spaced labels anywhere (see Typography).

## Colors

Use SCSS tokens from `src/styles/variables.scss`. Never hardcode hex values.

### Theme-following tokens (21 Dec 2026)

The neutral colours are CSS custom properties, set in `src/styles/index.scss` `:root` and flipped
there for dark. **A rule that uses only theme-following tokens needs no dark block.** Use these in
every new rule.

| Token | Light | Dark | Use |
|---|---|---|---|
| `$text` | #111418 | #f1f5f9 | words, icons, strong 1px or 2px lines |
| `$text-soft` | #3b424b | #a9b3c1 | secondary words, meta, captions |
| `$line` | #d5dae1 | #4a525e | card borders, separators |
| `$ground` | #ffffff | #111418 | the page |
| `$surface` | #ffffff | #1b2027 | anything that sits on the page: card, sheet, bar, modal |
| `$field` | #f1f5fb | #262d37 | tinted panel, well, selected ground |
| `$control-border` | #7b8591 | #737d8d | edge of inputs, selects, checkboxes, off tracks (3:1 on every ground) |
| `$track` | #d5dae1 | #343c47 | the empty part of a bar or meter |
| `$error-text` | #b91c1c | #f87171 | red words on `$ground`, `$surface` or `$field` |
| `$success-text` | #065f46 | #34d399 | green words on those grounds |
| `$warning-text` | #92400e | #fbbf24 | amber words on those grounds |
| `$state-hover` | #f1f5fb | rgba(255,255,255,.06) | hover ground of a row |
| `$state-press` | #dfe7f4 | rgba(255,255,255,.14) | pressed ground |
| `$state-line` | #111418 | #a9b3c1 | border of a hovered card |
| `$disabled-bg` | = `$field` | | ground of a disabled control |
| `$disabled-text` | = `$text-soft` | | label of a disabled control |
| `$carrier-ochre` | #b97a08 | same | a constant; only for `PersonFigure hue="carrier"` |

Old names keep working and follow the theme too: `$ink-soft` = `$text-soft`; `$hairline` = `$line`;
`$gray-50` = `$ground`; `$gray-100` = `$field`; `$gray-200`, `$gray-300` = `$line`; `$gray-500`,
`$gray-600` = `$text-soft`; `$gray-700`, `$gray-800`, `$gray-900` = `$text`; `$info-surface` =
`$field`; `$info-on-surface` = `$text`; `$stage-problem` to `$stage-mandate` = `$text`.

Constants that do NOT follow the theme: `$paper`, `$ink`, `$ink-hover`, `$primary`, `$word-blue`,
`$success`, `$warning`, `$error`, `$error-dark`, every `*-surface` and `*-on-surface` status pair,
every `$dark-*` token, `$gray-400`. `$paper` and `$ink` are for fixed grounds only. For Sass colour
functions there are three raw constants: `$ink-soft-raw` #3b424b, `$hairline-raw` #d5dae1,
`$field-raw` #f1f5fb.

**Four rules for new CSS:**

1. Words: `$text` or `$text-soft`. Never `color: $ink` unless the ground is a fixed light colour (a
   status surface, `$warning`, a QR code).
2. Grounds: `$surface` for a thing, `$ground` for the page, `$field` for a tint. Never
   `background: $paper` except under a QR code.
3. Never pass a theme-following token to `rgba()`, `color.adjust()`, `mix()` or `darken()`. Sass lets
   `rgba($text, .2)` through and the browser then drops the whole declaration. Use `rgba($ink, .2)`
   and add a dark rule, or use a state token.
4. Existing `@include dark` blocks still win and may stay. Do not add new ones for neutrals.

### Other colour tokens

| Token | Usage |
|-------|-------|
| `$paper` | A constant white, for fixed grounds (under a QR code). Not the page: that is `$ground` |
| `$ink` | A constant ink, for fixed light grounds and for Sass colour functions. Words use `$text` |
| `$ink-soft` | Old name of `$text-soft` |
| `$ink-hover` | Hover ground of ink buttons |
| `$hairline` | Old name of `$line` |
| `$field` | Tinted ground: info panels, the inset card, selected grounds (follows the theme) |
| `$field-wash` / `$hairline-wash` | The same two as translucent values, for grounds that must also read on the dark theme without their own dark rule |
| `$action` / `$action-hover` / `$on-action` | The primary button: ink ground, paper label. Custom properties that flip to a light slab with an ink label in dark mode, so a button needs no dark rule of its own. Never pass them to Sass colour functions |
| `$word-blue` | Blue WORDS: links, text buttons, the focus ring, selection (6.7:1 on paper, 6.1:1 on the field). `$primary-dark` now has the same value |
| `$focus-ring` / `$focus-ring-width` | The one focus ring: 3px, `$word-blue` on light, `$primary-on-dark` on dark |
| `$primary` | Brand blue `#3b82f6`, a graphics colour only: hearts, your own choice, verified marks. Its value is fixed. Never text, never a button ground. The logo device has its own blue, `$logo-blue` |
| `$success` | Positive outcomes, thresholds met, completion |
| `$warning` | Caution states, unresolved concerns, pending actions |
| `$error` | Destructive actions, failures, blocking errors |
| `$gray-50` … `$gray-900` | Old names, mapped onto the theme-following tokens (see above): 50 = ground, 100 = field, 200 and 300 = line, 500 and 600 = soft text, 700 to 900 = text. `$gray-400` stays a constant mid grey for decoration only |
| `$dark-tint-subtle/-raised/-strong` | White-alpha hover/raised surfaces on dark backgrounds (S22) |
| `$overlay-bg` / `$scrim-light` | Modal backdrop / lighter sheet-dimmer scrim |

**Rule (blue means in, 18 Dec 2026):** brand blue `$primary` marks you and the people who are
in: the hearts on the vote screen, a selected or own-choice mark (your star, your stake), verified
marks, the logo device. It never decorates, never tints a section, never colours a heading or an
icon. Blue WORDS (links, text buttons) use `$word-blue`, never `$primary` on white. If it's not an
error, it's not red.

### Dark mode palette

**Write dark-mode styles ONLY through the `dark` mixin** (`@include dark { … }`,
defined in `variables.scss` — S21): never a raw `prefers-color-scheme` media query.
The mixin honours the 3-state Auto/Light/Dark theme control in the global menu
(`data-theme` on `<html>`, absent = Auto = follow the OS; localStorage
`gloki.theme`; managed by `src/hooks/useTheme.ts` + the zero-flash `index.html`
head snippet). Its `:where()` wrappers add zero specificity, so in Auto the
cascade behaves exactly like a raw media query. For blocks whose subject IS the
root element (`:root` custom-property overrides) use `dark-self`. Forced themes
also override `color-scheme` on `:root` (`index.scss`) so native widgets follow.

**The `$dark-*` tokens below are for the dark blocks that already exist and for things that are
dark on purpose in both themes (21 Dec 2026).** New work uses the theme-following names and writes
no dark block for neutrals; a dark block is still right for a status surface pair or a fixed colour.

Existing component modules layer their dark treatments using these tokens:

| Token | Usage |
|-------|-------|
| `$dark-surface` | App background (deepest layer) |
| `$dark-bg` | Raised surface (cards, sheets) on dark |
| `$dark-border` | Borders/dividers on dark |
| `$dark-text` | Primary text on dark |
| `$dark-text-secondary` | Muted text on dark |
| `$primary-on-dark` | Blue TEXT in dark mode (links). `$primary-dark` is a light-mode hover tone — as dark-scheme text it measured 2.8–3.5:1 (S16); this blue-400 clears AA on both dark surfaces. |
| `$success-on-dark` | Green TEXT on a plain dark surface (the vote "second it" button) — green-400 `#34d399` ≈7.6:1 on `$dark-bg`. |
| `$warning-on-dark` | Amber TEXT on a plain dark surface — amber-400 `#fbbf24`. |
| `$error-on-dark` | Red / destructive TEXT on a plain dark surface (Leave/Logout, the vote "oppose" button) — red-400 `#f87171`, AA on both dark surfaces. |

**On-dark vs on-surface — do not confuse them.** Semantic TEXT sitting on a *plain
dark surface* (`$dark-bg` / `$dark-surface`) MUST use a `*-on-dark` token. Never use
a `*-on-surface` value (those are dark green/amber/red meant as text on the *light*
tinted chips of the table below) and never the raw brand/semantic colour
(`$primary`/`$success`/`$warning`/`$error`) — all of those fail AA as text on the
dark app background.

**Dark-authoring rule.** Any `@include dark` block that re-themes an element's
*background* MUST also re-declare that element's *text/icon* colour on the new
surface. Re-theming only the background silently strips contrast — this is exactly
how the vote buttons shipped ≈1.9–2.3:1 (`.voteBtn` got `$dark-bg` while `.upBtn`/
`.downBtn` kept their light-chip green/red) and `Button.secondary` shipped ≈3.98:1
(S24).

### Semantic surfaces

Tinted background + readable text pairs for badges, banners, and inline messages. Use these
instead of hardcoding tinted hex. Dark variants pair with `$dark-text`. `$warning-surface-dark` is a
quiet dark amber (#3a2a12 since 21 Dec 2026); give it a 1px `$warning-dark` edge.

| Surface | Text | Dark surface | Meaning |
|---------|------|--------------|---------|
| `$success-surface` | `$success-on-surface` | `$success-surface-dark` | Success / threshold met |
| `$warning-surface` | `$warning-on-surface` | `$warning-surface-dark` | Caution / pending |
| `$error-surface` | `$error-on-surface` | `$error-surface-dark` | Error / blocked |
| `$info-surface` | `$info-on-surface` | `$info-surface-dark` | Neutral info / active |

Overlays/scrims (modal backdrops): `$overlay-bg`.

### Stage colours

Five canonical tokens for the five governance-stage accents. **Single source of truth** —
used by both `StageStrip` (the read-only pipeline marker) and the `CreateInitiativePage`
stepper circles. Always pair a stage colour with the stage icon + label; never use it
alone to convey meaning.

**Rule:** Colour means only "stage" or "status". Stage colours must not be reused for
unrelated UI elements.

| Token | Value | Stage |
|-------|-------|-------|
| `$stage-problem` | `$text` | Problem |
| `$stage-discussion` | `$text` | Discussion |
| `$stage-solutions` | `$text` | Solutions |
| `$stage-vote` | `$text` | Vote |
| `$stage-mandate` | `$text` | Mandate |

**Since 18 Dec 2026 all five stages are ink** (on dark: `$stage-on-dark`). The icon and the
label carry the stage. Strip markers are ink rings around an ink icon, no fill. The current
stage is shown by weight and an ink underline, never by colour (the Issues page's stage switch; the main bar marks its section the same way; `IssueSteps` uses weight
and ink without an underline, so the step names do not read as tabs).
Every stage name chip is `<Badge tone="stage">` (21 Dec 2026): ink on the field tint with a line
edge, in both themes. `stageMeta.ts` holds the icon and label only.

`$warning-dark` (`#d97706`) was added alongside this set to complete the `-dark`
companion pattern (`$primary-dark`, `$success-dark`, `$error-dark`).

### Region colours (vote results)

Six geopolitical regions — **Africa, Asia & Pacific, Europe, Latin America & Caribbean, North America, Middle East & North Africa** — plus an `other` fallback. Used exclusively in the vote-card results breakdown (region-coloured bar chart). The `other` region renders when a solution's voter has no country metadata.

**Rule:** the region key is always rendered so colour is never the only signal. Region names stay English (not i18n).

| Token | Light | Dark | Region |
|-------|-------|------|--------|
| `$region-africa` | `#d98a2b` | `#e8a33d` | Africa |
| `$region-asia-pacific` | `#1f9e94` | `#2bb8ac` | Asia & Pacific |
| `$region-europe` | `#4f63d2` | `#6f81e8` | Europe |
| `$region-latam` | `#d94f6a` | `#e86d84` | Latin America & Caribbean |
| `$region-north-america` | `#9b5de0` | `#a78bfa` | North America |
| `$region-mena` | `#2f9e57` | `#3fb86c` | Middle East & North Africa |
| `$region-other` | `#8a909c` | `#a0a6b2` | Other (fallback) |

These are deployed as SCSS tokens in `src/styles/variables.scss` and as CSS custom properties (`--region-africa`, `--region-asia-pacific`, etc.) in both light and dark modes in `src/styles/index.scss`.

**API:** `src/utils/regions.ts` exports:
- `REGIONS` — array of the 6 visible regions (not `other`); each has `id` and `label`.
- `regionOf(countryCode)` — maps ISO 3166-1 alpha-2 country codes to region IDs; returns `'other'` for unmapped/missing codes.
- `regionColorVar(id)` — returns the CSS custom property string (e.g. `'var(--region-africa)'`) for a region ID.
- `type RegionId` — the 7 region IDs: `'africa' | 'asiaPacific' | 'europe' | 'latam' | 'northAmerica' | 'mena' | 'other'`.

## Typography

Two self-hosted typefaces (18 Dec 2026), both under the SIL Open Font Licence. The woff2
files and licences sit in `public/fonts/`; the `@font-face` rules are in `src/styles/index.scss`
and use root paths that Vite prefixes with the build's base path.

- **`$font-display`: Jost** (500, 600). Headings (every `h1` to `h6`, set in `globals.scss`),
  buttons, nav and menu labels, tab and segment labels, the stage labels, the "Gloki" wordmark.
- **`$font-body`: Atkinson Hyperlegible** (400, 700). Everything read in sentences. Never set a
  paragraph in Jost.

**500 and 600 exist only in Jost; reading text is 400 or 700** (21 Dec 2026). A weight of 500 on the
reading font renders as 400, so never write a bare `font-weight: $font-medium`: a label that wants
it uses `@include control-label` (Jost 500). `$body-strong` (700) is the only bold of the reading
font. Links inherit their weight; a raw `<button>` is 400.

Jost has no 700, so a 700 heading renders at 600. Intentional code and identifier text may use
monospace.

**The no-caps rule.** No uppercase labels and no letter-spaced kickers ("SOLUTION 1 OF 3",
"BROWSE BY STAGE", "OR" now read in sentence case). Never add `text-transform: uppercase` or
positive `letter-spacing`. Strings stay as written; a string that is typed in capitals in an
i18n file is a copy question, not a style one.

**No AI design tells (22 Dec 2026).** Eston asked for the stock marks of generated interfaces to
go, in the app and the pilot. Never add: a coloured or ink bar down one side of a box, row, notice,
quote or current item (`border-left`/`inline-start` wider than 1px, an inset side shadow, a
pseudo-element bar), or a thick top edge on a rounded card; a small label on its own line above a
heading (kicker or eyebrow; put the words in the heading or the line under it); an icon in its own
tile stacked above a heading; a box inside a box; decorative gradients, glows or pulsing dots.
Instead: a notice is `@include notice-box(tone)`; a current row is `@include selected-row`; a quote
or a document's text is set off by spacing and the reading font, no bar; a note panel is a `$field`
ground with no border; rows inside a card are divided by a hairline. Check a change with the
Impeccable detector (`npx impeccable detect --json <files>`, and a rendered page with `--viewport
390x844 <url>`); it cannot read SCSS variables, so grep for side borders too.

**The scale (21 Dec 2026).** Sizes are rem, so text follows the reader's browser setting. **No px
font sizes, and nothing under 12 px.**

| Token | Value | px | Use |
|---|---|---|---|
| `$text-2xs` | 0.75rem | 12 | smallest allowed: stage tab labels, a badge count |
| `$text-xs` | 0.8125rem | 13 | captions, meta, timestamps |
| `$text-sm` | 0.9375rem | 15 | labels, secondary lines, dense lists |
| `$text-base` | 1.0625rem | 17 | reading text, inputs |
| `$text-lg` | 1.25rem | 20 | section headings, card titles on a detail page |
| `$text-xl` | 1.25rem | 20 | alias of `$text-lg`; do not use in new rules |
| `$text-2xl` | 1.75rem | 28 | page title on a phone, large numerals |
| `$text-3xl` | 2.125rem | 34 | page title from 768 px, hero numerals |

**Two sets of roles.** The table below is the app's. Pathway screens (the issue page) use six roles
of their own and no others: see *Pathway screens*.

Line heights: `$leading-title` 1.15 (page titles), `$leading-heading` 1.25 (headings, card titles),
`$leading-ui` 1.4 (controls, labels, captions), `$leading-read` 1.55 (reading text). `body` sets the
line height but no font size: text with no size of its own is the browser's 16 px, so give reading text
`$text-base`.

| Level | How | Use |
|-------|-----|-----|
| Page title | `$page-title-size` (= `$text-2xl`, 28px; `$text-3xl`, 34px, from 768px) at `$page-title-weight` (600, Jost), `$leading-title` | Every page `<h1>` (the AppHeader title block), with `$heading-gap` (8px) below it. It wraps; it is never cut off. Sanctioned exceptions: onboarding step heroes, the MandateCard document title, and the item title below. |
| Item title | `$text-lg` (20px) under 768px, `$text-2xl` (28px) from 768px, Jost 600 (`type-title`) | Only an item page's `<h1>` when it is text a person wrote (an issue's title): at 28px it takes three or four lines on a phone. It wraps; it is never cut off. |
| Section heading | `@include section-heading` (Jost 600, `$text-lg`, `$leading-heading`, `$text`, margin 0) | Section dividers within a page, the EmptyState title |
| Card title | `@include card-title` (Jost 600, `$text-base`, `$leading-heading`, `$text`) | The title of a card or a row |
| Control label | `@include control-label` (Jost 500) | Labels of controls, tabs, chips, nav rows, kickers. Set the size yourself |
| Body | `$text-base` (17px), 400, `$leading-read` | Reading text. This is the body default |
| Secondary | `$text-sm` (15px), 400 | Labels, secondary lines, dense lists |
| Caption | `@include caption` (reading font 400, `$text-xs`, `$leading-ui`, `$text-soft`) | Metadata, timestamps, helper text. **Do not use `$gray-400` for text**: it is `#9ca3af`, 2.54:1 on white. |

## Pathway screens (22 Dec 2026)

The issue page, its cards in the community and stage feeds, and the sheets and confirmations it
opens. The mandate document page, the community header and the create flows are not pathway
screens and keep their styles.

### Six type roles

Each is a mixin in `variables.scss`. Include one per text element; the computed family, size and
weight inside `<main>` then come to six at most, on every screen at 360, 390 and 1280px wide.

| Role | Mixin | Set in | Colour | Use |
|------|-------|--------|--------|-----|
| Title | `@include type-title` | Jost 600, `$text-lg` (20px), `$text-2xl` (28px) from 768px | `$text` | the issue's `<h1>` only |
| Heading | `@include type-heading` | Jost 600, `$text-base` (17px) | `$text` | every `h2` and `h3` (section headings are this size, not 20px, so the title stays largest), card titles, a large number that stands alone |
| Label | `@include type-label` | Jost 600, `$text-sm` (15px) | the control's own | buttons, pills, text buttons, the step row, field labels, disclosure rows |
| Body | `@include type-body` | Atkinson 400, `$text-base` (17px), `$leading-read` | `$text` | the problem, causes, solutions, ballot options, the decision |
| Note | `@include type-note` | Atkinson 400, `$text-sm` (15px) | `$text-soft`; `$text` inside the now-and-next box; `$warning-text` or `$error-text` for a warning or an error | any sentence that explains: rules, counts in a sentence, errors |
| Meta | `@include type-meta` | Atkinson 400, `$text-xs` (13px) | `$text-soft`; `$link` for a link | fragments only (a name, a time, the title's caption), never a sentence |

A colour override goes after the `@include`. A shared component that would bring a seventh style
(an `EmptyState` title at 20px, say) gets an opt-in prop for these screens. Never restyle it for
the whole app: the pilot and other pages use it too.

**Not used on pathway screens:** 12px (`$text-2xs`), except the browse bar's tab labels; Atkinson
700 (`$body-strong`), and bold for emphasis (use word order, a heading, or `note-fact` for a
count or a label: see "Text on a screen"); Jost 500 inside
`<main>` (`control-label`); px font sizes; uppercase; letter spacing; monospace.

*No AI design tells* (under Typography) applies in full: no bar down the side of the decision
text or of a live notice, and no label on its own line above the title. A warning that is one
sentence is a Note in `$warning-text`; a boxed notice is `@include notice-box(tone)`.

### Text on a screen (26 Dec 2026)

Eston, on his phone: "walls of text and little hierarchy". Ouri: "too many text styles". Hierarchy
comes from less text and from where the weight falls, never from a new style.

- **Say a fact once per screen.** If the now-and-next box says the count, the section below shows
  the names and the bar, not the count again. If "How far this result reaches" lists who voted,
  nothing above it says it in a sentence.
- **Lead with the fact.** A count in the box's status line, and the label before a short colon in a
  list of facts ("Who voted: 16."), are set with `@include note-fact`: the Label role in ink. That is
  the only weight inside a note, and it adds no style. `FactList` does it for a list;
  `utils/leadText.ts` splits the label off in any language.
- **One fact per line** when a person reads them before acting (what a vote shows, that it is final).
  Use `FactList`, not one paragraph.
- **What to do stays in view; why goes behind "Why?"** (`WhyFold`). A notice says what is true and
  what to do in one or two sentences. Its reasons fold. Never fold a fact needed before acting:
  that a vote cannot be changed, whether it is secret, what the ballot boxes can and cannot see.
- **Explain a mechanism once.** "How hearts work" opens on the first visit and stays folded after it
  (`welcomeHints`); do the same for any other explainer a person reads once.

### The issue page

- **Five steps.** The page shows where the issue stands among five: Problem, Causes, Solutions,
  Vote, Mandate ("Step 2 of 5 · Causes"). The browse bar and the rail stay four.
- **A short issue counts three steps** (one with a timetable, docs/SHORT_PATHWAY.md): Problem, Solutions, Vote
  ("Step 1 of 3"). Its result has no number.
- **No browse bar under 1024px.** The bar browses every community by stage; on one issue it reads
  as that issue's steps. From 1024px the rail stays.
- **One sticky bottom bar: the vote bar.** It shows only at the Vote step, to a person who can vote
  and has not sent a vote. Nothing else is stuck to the bottom of a pathway screen.
- **No submit in a fixed bar.** A form's submit button follows its last field. The vote bar sends
  the ballot, which has no text field, and it hides while any field has focus.
- **Long forms are full-height sheets** (`Modal` with `fullScreen`: the whole height under 640px,
  its own scroll, a "Cancel" word button at the top left).
- **A backdrop never discards.** A dialog or sheet that holds typed text passes
  `closeOnBackdrop={false}`. Closing it any other way with text in it asks before discarding.
- **The step's own items come first** (22 Dec 2026, layout budgets). From Causes on, the problem's
  countries, sources and "edited" line fold with its text under "Show all" (they stay in the page).
  In a step's section the list comes first; its add button, rule line, counts and "Recorded under
  your account" follow it (the composer still opens above the list), and the sort sits in the
  heading row. A note about recording goes in the form that records.

### The desktop shell (22 Dec 2026)

From 1024px the issue page takes the 1000px shell (`--page-col: $shell-col`), so the header bar, title
and content share it. Once its own column is 56rem wide (a container query on the page) it is a main
column (616px) and a 320px (`20rem`) side column, 2rem apart. The side column holds the box, then
"About this issue" (shown only here), and is sticky when the window is at least 40rem tall. The box does
not stick by itself. Below that width it is one column, box after the steps. In print nothing sticks.

### Pathway components

| Component | Rules |
|-----------|-------|
| `IssueSteps` | The five steps. Narrow: one 44px row, "Step 2 of 5 · Causes", five segments and a chevron, opening the five lines in place. From 36rem: "Step 4 of 5" and the five names, the current one in ink and the Label role, with no underline. Segments are decorative. Nothing navigates |
| `IssueSection` | A section (`h2`, one control on the right such as the sort or the pill) or, with `contextRow`, one 48px row "Causes (4) · Show" that opens a past step's list in place. The heading id is `{id}-heading` |
| `IssueCard` | An issue in a feed: **one link**, no control inside. Step line with five short bars, title (`h3`), two lines of text, one meta line (community, author, one count, time), then the reader's line on a `$field` row. A sample card has a dashed edge and is no link |
| `NowNextBox` | One per page, on a `$field` ground (not a card in a card), padding 12/16 (12px sides under 390px). Heading, one sentence for this person, one primary action, one status paragraph; "Remind {name}" is a text button at its end (44px hit area). "Since you last looked" follows the status, so the action keeps its place. Authors add, after a hairline (4px either side), one paragraph (who moves it on, why not yet, "More for authors" as a text button at its end) and the move button (md); a message to the members is a text button that opens it in a sheet, never the whole message in the box. At most one strip above the heading (a stage change, else live updates off) |
| `StageGate` | On the issue page with `pathway`: no title (its sentence says who may take part) and a secondary button, so it brings no type style of its own. Other pages keep the titled banner |
| `NowNextLine` | The card's last line, words only: "Your turn: …" or what comes next. No frame, no control |
| `VoteBar` | "Points: {used} of {pool}", "Not secret. You cannot change it after.", "Send my vote". The one sticky bottom bar of a pathway screen, open ballots only; static in a window under 35em, hidden while a field has focus. Where `VoteSendSlot` is laid out (the desktop box) the row moves there. The full sentence about who can see stays once above it (`describedBy`) |
| `NewItemsPill` | "New causes: 2 · Show", in the flow above the list's first item: a 1px `$control-border` pill, 44px, no shadow or motion. A rise in the count is said once through the status region |
| `DiscardDraftDialog` | "Discard what you wrote?". "Keep writing" has focus and is what Escape, the close button and the backdrop do. Only "Discard" loses the text |

## Spacing

Use the spacing scale from variables. No ad-hoc pixel values.

| Token | Value | Use |
|-------|-------|-----|
| `$spacing-xs` | 4px | Tight gaps (icon to text) |
| `$spacing-sm` | 8px | Within components (label to input, items in a group) |
| `$spacing-md` | 12px | Comfortable internal padding |
| `$spacing-lg` | 16px | Between sibling components, card padding |
| `$spacing-xl` | 24px | Between sections |
| `$spacing-2xl` | 32px | Major section breaks |

### Header-gutter law & title-block rhythm

**One horizontal gutter, app-wide.** The AppHeader title block, the brand bar, and
every page content column share ONE horizontal edge = **`$content-gutter` (16px)**.
Set it once on each content column's base rule; **no ad-hoc per-file or per-breakpoint
horizontal padding** — a mobile media query may tighten *vertical* padding only, never
re-specify the horizontal gutter. (Root cause of the "every subpage header hangs left
of its content" complaint: the header title block sat at 12px while bodies ran 12–24px.
S24.) Where an inner content wrapper is nested inside a column that already provides the
gutter (a view's `.main` inside `Container .content`), the inner wrapper
adds **zero** horizontal padding — the outer column is the sole gutter.

**Canonical page column** (`@mixin page-column` in `variables.scss`, S24/W1b). The gutter
law is enforced by ONE mixin — `max-width: $content-max-width` (640) + `margin-inline: auto`
+ `padding-inline: $content-gutter` — `@include`d by the AppHeader `.bar` + `.titleBlock`
AND every page's outer scroll wrapper. So on desktop (>640px) the header and content share
one **centred 640px column**; at 360px the `max-width` is a cap and nothing changes. Rules:
- **The outer scroll wrapper under the AppHeader owns the column; inner wrappers fill it.**
  An inner (a mini-app, a sub-view, a flow) must NOT re-declare `max-width` / `margin: auto` /
  a horizontal gutter — one canonical width app-wide (no 600/680/720/800 divergence).
- **The sticky brand bar's background + rule stay full-width;** only its `.bar` *content* is
  constrained + centred, so the bar reads edge-to-edge while its controls align to the column.
- **Scroll regions clear the fixed StageFooter with `$footer-clearance`** (one value; no
  64/72/80 drift). A bespoke bottom is only for a page's own sticky action (e.g. CreateCommunity;
  on pathway screens only the vote bar, see *Pathway screens*).

**Title-block vertical rhythm** (`AppHeader.module.scss` `.titleBlock`): top air
**`$spacing-lg` (16px)**, bottom **`$heading-gap` (8px)** so the `<h1>` clears the
content it introduces, and the gap between the `<h1>`, its caption and the subtitle on the spacing
scale (**`$spacing-xs`**, 4px) — never a raw `2px`.

## Components

### Cards
- Padding: `$spacing-lg`
- Border radius: `$radius-lg` (6px)
- Shadow: none (flat; the `raised` and `flat` variants look the same)
- Border: 1px solid `$hairline` (light) / `$dark-border` (dark). Card borders must be the visible
  hairline, never `$gray-100` (that is now the field tint and vanishes on white)
- Inset variant: `$field` ground
- Hover (interactive cards): `@include pressable-card`: the border turns `$state-line`, transition
  `$transition-fast`; pressed adds the `$state-hover` ground
- **Feed cards** (`IssueCard`, 22 Dec 2026): padding 12/16, gaps 4, 12px between cards. The whole card
  is one link; hover underlines the title. See *Pathway components*.
- **A card with more than one control** (a community on "Your communities"): the card is a plain
  box, its title is the button that opens it (`::after` stretched over the card so a tap anywhere
  opens it), and the other controls (Star, Hide) sit above that with `position: relative; z-index: 1`.
  Never put `role="button"` on a card that holds buttons.

### Card chin / footer

Since 22 Dec 2026 no feed card has an engage row: `IssueCard` is one link, and its last line
(`NowNextLine`) is words on a `$field` ground under a `$line` rule, 44px tall. What remains of the chin
is the provenance chin below. Its tokens are the one home for a card footer: `$footer-surface(-dark)` and
`$footer-border(-dark)`, never a re-hardcoded gray. A chin that sets a background re-declares background
and border in `@include dark`; `$footer-surface-dark` stays the `.06` tint (`$dark-tint-subtle`), the
sibling `.08`/`.10` tints drop text below AA. The `MandateCard` hero keeps a plain `.actions` row.

#### Provenance / utility chin (S32)

A card's **terminal footer strip that carries provenance or utility content
rather than an engage row**. Same two-tone vocabulary (`$footer-surface(-dark)` fill, `$footer-
border(-dark)` hairline top rule, dark-authoring re-declaration), with two points of its own:

- **Content:** it MAY carry non-action content: a short provenance line, a disclosure `(i)`, a view
  toggle. Don't force a `SegmentedControl` or an `(i)` into a pill.
- **Padded-card bleed variant (the one exception to "no negative-margin hacks"):** a card that deliberately keeps a **uniform inset** (e.g. the mandate document card's `$spacing-lg`,
  kept per W4 4.5) instead bleeds its terminal chin to the card edges with
  `margin: 0 (-$inset) (-$inset)` + its own `padding: $spacing-md $content-gutter` + matching
  `border-bottom-{left,right}-radius: $radius-lg`. The flex `gap` above still supplies the top
  separation. Any non-terminal content the chin absorbs (e.g. the old turnout pill) drops its own
  surface — the chin is the surface now.

Reference implementation: `MandateDocument` `.provChin` (turnout line + Sybil-resistance `(i)` +
plain/spec `SegmentedControl` at the document card's foot — S32 F4/F5, D7).

### Buttons

| Variant | Background | Text | Border |
|---------|-----------|------|--------|
| Primary | `$action` (ink #111418; hover `$action-hover` #2a3038) | `$on-action` (white) | none |
| Secondary | `$surface` (hover `$field-wash`) | `$text` | 1px `$text` |
| Destructive | `$error-dark` | white | none |
| Ghost | transparent (hover `$state-hover`) | `$text-soft` | none |

Labels are Jost 600. In dark mode the primary button inverts: a light slab (`$action-dark`,
#e8ecf1) with an ink label (15.6:1); the secondary becomes a `$dark-text` outline. Bespoke buttons
that used white on `$primary` now use `$action` / `$on-action` too, and so invert on their own.

**Ink buttons replace blue buttons (Eston's decision, 18 Dec 2026).** This replaces the old
accepted deviation of white labels on brand blue (3.68:1). `$primary` keeps its value; it is no
longer a button ground.

Sizes: sm (at least 32px), md (at least **44px**, the touch floor), lg (at least 48px). Border
radius: `$radius-md`.

**Labels wrap (21 Dec 2026).** A long label (French, Swahili, large text) wraps inside the button
and the button grows taller, in every size (`sm` too, since 22 Dec 2026). In a row of buttons add
`align-items: stretch` where unequal heights show. A bespoke button follows the same rule: no
`white-space: nowrap` and no fixed height on a control that carries words.

**Disabled is a pale slot, not a faded slab:** `$disabled-bg` ground, `$disabled-text` label
(9.3:1 in light, 6.5:1 in dark), a `$line` edge, `cursor: not-allowed`, no opacity. A `loading`
button keeps the ink slab with its spinner. It is **not** `disabled`: it stays focusable with
`aria-busy` and `aria-disabled="true"`, and ignores clicks, so the keyboard does not lose its place
while the app waits (22 Dec 2026). A hand-made button that waits does the same; do not pass
`disabled` together with `loading`. Under a disabled primary action, say in words what is missing.

**When to reach for `<Button>` vs. keep a bespoke `<button>`.** `<Button>` is the canonical
*action* button — use it for standard CTAs and dialog actions (and prefer Button's `loading`
prop over hand-rolled spinners). A few legitimately-bespoke patterns intentionally stay
hand-rolled because they don't fit the four pill variants, and forcing them in degrades the
design:
- (Section-themed buttons are gone: CollabList's "Start a workspace" is the shared primary
  `Button` since 22 Dec 2026. There is no teal.)
- **Icon-only square buttons** — e.g. chat send / top-bar back (44×44, the touch floor). `<Button>`
  sizes are pills (fixed height + horizontal padding), not squares.
- **List-row / indicator buttons** — e.g. CollabList's collab rows, ChatTopicList's topic
  rows, the `Stepper` step dots. These are navigation rows and step indicators, not actions.
- **No-matching-variant subtle/link controls** (W5): `MandateDocument`'s `copyBtn` (a subtle
  `$primary-dark`-on-tint pill). No `<Button>` variant reproduces it without a contrast regression
  (`secondary` is bordered `$primary` at 3.68:1, `ghost` is gray). It stays bespoke; W5 fixed only its
  44px + 8px floors.
  **When a bespoke control is a `$token`-on-tint text (createBtn, copyBtn), it MUST carry a dark
  override** (`$x-on-dark`) — `$primary-dark` alone drops to ~3.4:1 on the dark tint (DS §241).

There is **no a11y cost** to keeping these bespoke: a global `button:focus-visible` rule
(`src/styles/index.scss`) already gives every `<button>` the 3px `$focus-ring`. So
consolidating them to `<Button>` would be consistency-only — not worth the design regression.
_(Batch 14 finding; the identity-area action buttons + IdentityCardDialog→Modal were the clean
wins and are done.)_

**Icon+caption action buttons (S31).** An action button that carries an icon (and maybe a count)
gets a short **visible caption** — icon-only is a decode-tax for the ≥70%-unaided, English-as-a-
third-language user. Two forms:
- **Board actions stack** — `flex-direction: column`, an icon+count row on top and the caption
  beneath (SolutionsBoard's back / request-expert / merge row). `min-height: 44px` is a *floor*, not
  a fixed height — the button grows for the caption.
- **Thread/inline actions label inline** — the caption sits after the icon on one line, matching its
  neighbors (ThreadedDiscussion's Heart now reads "Like (n)" beside the labeled Reply/Delete).

The **visible caption is the accessible name** — do NOT also set a sentence-length `aria-label` that
differs from it (WCAG 2.5.3 Label-in-Name; a voice-control user must be able to say what they see).
Toggle buttons carry `aria-pressed`. Captions use short i18n keys (precedent `community.menuCaption`,
`card.suggestToAuthorShort`); fr/sw may wrap to two lines inside a ~98px button at 360px but must not
overflow — measure in the live preview per the width law.

**Legacy classes removed.** Eight global button-style classes (`.save-button`, `.cancel-button`,
`.submit-button`, `.action-button`, `.primary-button`, `.secondary-button`, `.delete-button`,
`.back-button`) were deleted as dead CSS — no component referenced them. The bespoke-`<button>`
exceptions listed above are intentional departures, not remnants of these removed classes.

### Form Inputs

One look for every input, textarea and select (21 Dec 2026), through three mixins in
`variables.scss`:

- `@include text-field`: full width, at least 44px tall, `$spacing-sm $spacing-md` padding, the
  reading font at `$text-base` (17px), `$text` on `$surface`, a 1px `$control-border` edge (3:1 on
  every ground, both themes), `$radius-md`. Hover darkens the edge to `$text-soft`; focus turns it
  `$text` under the shared 3px focus ring; `aria-invalid="true"` gives a 2px `$error-text` edge;
  disabled is `$disabled-bg` with `$disabled-text` and a `$line` edge.
- `@include field-label`: the label above a field (`control-label`, `$text-sm`, `$text`, block,
  `$spacing-xs` below).
- `@include field-hint`: help text under a field (`caption`, `$spacing-xs` above).

`index.scss` makes every `input`, `textarea` and `select` inherit the reading font at 17px, and
sets `::placeholder` to `$text-soft`. Cards and separators stay on `$line`; only controls take
`$control-border`. The global `.input-field` class is the same mixin.

### Modals
- Centered overlay on the flat `$overlay-bg` dimmer (no blur since 18 Dec 2026)
- Background: `$surface`, 1px `$line` border, no shadow; at most the visible height (`100dvh`) minus `$spacing-2xl`
- Border radius: `$radius-xl`
- Padding: `$spacing-xl`
- Max width: 480px
- Structure: header (title + close) → body → footer (actions, right-aligned)
- Long forms: `fullScreen` (opt-in) makes a full-height sheet under 640px, with its own scroll and a
  "Cancel" word button at the top left. No other dialog changes
- A backdrop never discards: a dialog holding typed text passes `closeOnBackdrop={false}`
- **Law (S22): every dialog uses the shared `<Modal>`** — no hand-rolled
  overlays. It carries the focus trap, Escape, focus-restore, body-scroll lock,
  `aria-modal`, `aria-labelledby` (from `title`), and the `$overlay-bg`
  backdrop; alerts/confirms go through `useAlert`. (The one sanctioned
  non-Modal overlay is CommunityView's bottom-sheet `.optionsOverlay`,
  dimmed with `$scrim-light`.)

### Loading States

Use `<LoadingState>` (21 Dec 2026), the one loading look. Props: `variant?: 'inline' | 'cards'`
(inline is a small spinner and the label on one line; cards is `count` quiet card outlines),
`count?: number` (cards only, default 3), `label?: string` (default `common.loading`; always present
for screen readers), `className`. It is `role="status"`. No shimmer: the sheet is flat.

### Error States

Use `<ErrorState>` (21 Dec 2026) for every failed load or save. Props: `title?: string` (default
`common.errorTitle`), `message?: string` (plain words; never a raw exception text), `onRetry?`
(shows a secondary button), `retryLabel?` (default `common.retry`), `compact?` (inline in a card: no
border, no padding), `className`. Left aligned, `role="alert"`, the error notice box
(`@include notice-box(error)`: a 1px edge all round and the error surface; 22 Dec 2026), the same
look as `<Banner tone="error">`.

**A page that could not be read is not "Page not found" (22 Dec 2026).** When an issue or a
mandate cannot be reached (the network, the node, a signed-out session), the route shows
`PageUnreachable`: an `ErrorState` that says so, with "Try again". "Page not found" is only for an
answer that says the thing is not there (`useInitiativeFound` returns `'missing'` for `notFound` and
`refused`, `'error'` for everything else).

### Empty States

Use `<EmptyState>`. Left aligned by default since 21 Dec 2026 (a hero that wants it centred passes
a `className`); the title is a real heading (`headingLevel?: 2 | 3`, default 2) set with
`section-heading`; the message is `$text-sm` in `$text-soft`, at most 36ch wide; the icon is
`$text-soft` (32px recommended). It has no side padding of its own, so it starts on the page
column's edge, in line with the page title (`compact`, for inside a card, keeps `$spacing-lg`). Other props as before: `icon`, `title`, `message`, `action`,
`compact`, `className`.

### App shell, disclosure & pipeline primitives

Shipped with the hierarchy/a11y redesign (Waves 0–5). Reuse these instead of
hand-rolling page chrome — they encode the one-header / one-`<h1>` / disclosure /
inline-numbers rules the redesign is built on.

**`AppHeader`** (`src/components/AppHeader.tsx`) — the single light top bar and the
app's only `banner` landmark; render **exactly one per page**. Self-manages (callers
never pass them) the "Skip to content" link → `#main`, the `GlokiMark` + "Gloki"
wordmark (rendered once, at the centre of the bar: Eston, 26 Dec 2026), the notifications bell,
and the account menu. The bar is three cells, back (or nothing), brand, bell and menu; the two
outer cells share what is left equally, so the brand stays at the centre with or without a back
button. Below 308px it falls back to a row from the left. Props:
`showBack`/`onBack` (icon back button; `onBack` defaults to `useBack()`: one step back, or home when the page was opened from a link),
`title` (the page's single `<h1>` — **omit** on top-level pages and standalone
artifact pages like the published mandate, where an in-content heading is the `<h1>`),
`caption` (a short line under the title, in the Meta or Note role, that can carry a link, e.g. to
the community; never a kicker above the title), `subtitle` (the page's
intro line, inside the same title block under the `<h1>` — S23). **The
subtitle law (S23):** a page's intro/description renders in the AppHeader title
block via `subtitle`, never as a floating paragraph or info card at the top of the
content. **No page-CTA prop by design** — primary actions live in content / the
thumb zone, never the header. Each page wraps its content in
`<main id="main" tabIndex={-1}>` (the skip-link target).

**The account menu is context-aware (W6).** The one hamburger present on every page
(`HomepageMenu`, opened from the AppHeader) prepends the current community's
section-nav — Start an initiative, Write together, Collab, Chat, Community Funds,
Members, Identity & Trust, Settings (reusing the `community.menu.*` keys), divided
from the global items — whenever the route is `/community/:id/*`. This is what makes
every mini-app reachable from every community **section** page (collab/chat/members/…)
without a second header or a left drawer — both of which are deleted and locked. The
community menu's *stateful* actions (Share / Invite / Leave / demo reset) stay
exclusive to the community menu opened from the community home.

**`InfoDisclosure`** (`src/components/shared/InfoDisclosure.tsx`) — the `(i)` →
focus-trapped `Modal` disclosure standard. A ≥44px `(i)` icon-button (tap-only, no
auto-open; `aria-haspopup="dialog"`, `aria-expanded` reflects state) that opens
rules/how-it-works/explainer prose in a `Modal` (focus moves in, Escape closes,
focus restores to the trigger). **The rule:** put *prose* behind the `(i)`, but keep
the *number* — threshold, tally, meter, stake, source count — inline and visible.
Props: `label` (translated trigger aria-label), `title` (modal heading, defaults to
`label`), `children` (the prose), `size`, `className`.

**`ContextCard`** (`src/components/shared/ContextCard.tsx`, W4) — the item a
sub-page acts ON, kept visible so it never disappears. A presentational `<section>`
with an optional `<h2>` title + a line-clamped body — no interactivity, no data.
**The context-header rule (campaign §5 rule 11):** any sub-page that acts ON an item
— the discussion page, suggest-to-author — renders a `ContextCard` (title + body) so
the user always sees *what* they are discussing / suggesting on. **Placement is
context-dependent (S31, D1):** the discussion page renders it between the `AppHeader`
and the working surface (it reads top-down: context → conversation); the
suggest-to-author page **pins it as a persistent "you're responding to" bar directly
above the composer** — a sibling of `<main>` above `.inputBar`, carrying
`@include page-column` — so on a long thread the problem never scrolls away and hugs
the primary act (the input). `title` is **optional**: a page whose header `<h1>`
already carries the item title passes **body-only** to avoid a double-title (the
discussion page does this — the `<h1>` is the initiative title, S23); a page whose
header names something else (suggest-to-author's `<h1>` is the recipient) passes
**title + body**. Renders nothing when empty. Props: `title?`, `body?`, `ariaLabel?`,
`titleAs?` (`h2` default, `h3`/`p` inside a sheet), `lines?` (clamp, default 4), `className?`.

**Writing in answer to something (26 Dec 2026):** every text a person writes in answer to
another idea opens as a full-screen writing sheet (`Modal fullScreen`) whose first thing is a
`ContextCard` of that idea, with the field ("Your cause", "Your reply", "Your solution") right
under it, so a phone's keyboard leaves the idea in sight: the problem above a new cause, the
cause above a reply, the chosen cause above a solution (the list of causes folds into it after a
tap; "Change" opens it again), the solution above an expert review. No explainer text goes
between the idea and the field. The button that opens a sheet says "Add a …"; the one that
sends says "Post …", and sits in the sheet's footer, above the keyboard. A kept draft never
reopens a sheet by itself: its button says "Continue your …".

**"Open the full item" affordance is intentionally per-context** (campaign §6 #7).
The control that opens an item's full surface is a *solid `Button` CTA* on dense
dashboards / hero cards (where acting is the point) but a *quiet inline link* in the
stage feed and the mandate document's "View full" (where reading flow is the point).
This difference is deliberate — **do not unify them to one variant** to "fix" the
inconsistency.

**`StageStrip`** (`src/components/shared/StageStrip.tsx`) — a compact, read-only
`<ol>` of the **five** steps of an issue (Problem → Causes → Solutions → Vote → Mandate;
since 22 Dec 2026, see *Causes is step 2 of an issue* below). A
glanceable pipeline anchor — **not navigation, not the explainer**. Token-pure
stage marks: since 18 Dec 2026 an ink ring around an ink icon, no fill. Default `aria-label` =
`pathway.feed.stripLabel` ("The five steps"), deliberately distinct from the two nav landmarks
below so no two share an accessible name. Used on the task-first create + login screens. Props:
`ariaLabel`, `className`.

**Causes is step 2 of an issue** (22 Dec 2026, replaces the discussion button of W3 / campaign §5
rule 10). Issue cards, the issue page's steps and the stage badges show **five** steps: Problem,
Causes, Solutions, Vote, Mandate, and so does the read-only `StageStrip`. The **browse bar and the rail
stay four** (locked). Causes are a section of the issue page, never a place to browse; `…/discussion`
opens the page at that section. Enforced rules: a component must not:
- render the **banned status wordlist** ("In discussion") anywhere a user reads it;
- give the discussion step any name but **Causes** (`STAGE_META.discussion`,
  `stage.discussion`), or add it to the browse bar or the rail;
- surface a **Discussion admin-permission row** (`CommunitySettings` renders the four
  other stages only; the stored rule round-trips untouched) or a **"discussion"
  sample-feed stage** (sample constants use `problem`);
- add a discussion button or a second way into the causes on a card: the card is one link.

**Discussion status** (`src/utils/discussionStatus.ts`, S35 D6/F3 to F5): a five-band read of how much
agreement a problem's causes have reached: **New → Contested → Divided → Converging → Consensus**.
Computed over **root** comments only (replies aren't votable, D4). Sample = the ≤10 root comments with
the most total votes; `agreement = Σ|up−down| / Σ(up+down)` over that sample, banded at
`0.25 / 0.5 / 0.75`. **Floors** below which the band is always `open` ("New"): fewer than 10 total
votes, fewer than 3 voted-on root comments, or fewer than 3 distinct voters. And because `agreement`
is sign-blind, a sample whose **net** score is not positive is capped at `Divided`: a unanimously
*rejected* causes list must never read "Consensus" (F4). Since 22 Dec 2026 real pages show no band; the
Causes section hands it up on demo pages only (`onStatus`).

**`CountryMultiSelect`** (`src/components/shared/CountryMultiSelect.tsx`) — removable
selected chips + a search over **all 197 countries** (composes `SearchableSelect`,
plus an "Other" catch-all). Replaces hardcoded 4–5 country-chip rows so a
global-democracy app never excludes 190+ countries. `role="group"`; country proper
nouns render canonical-English (only the chrome is `t()`-wired). Props: `value`
(ISO alpha-2 codes), `onChange`, `ariaLabel`, `includeOther` (default `true`),
`disabled`.

## Mobile Patterns

- **Touch targets:** minimum 44x44px (Apple HIG). Compact controls reach it with an
  invisible `::after` hit-area extension (`MandateCard .linkBtn`, HomeView `.seeAll`) or
  a real 44×44 box (AppHeader icon buttons). **Sanctioned exceptions (S17):**
  - `StageFooter` tabs: no longer an exception. Since 21 Dec 2026 each tab is at least 3rem
    (48px) tall, with 12px labels; since 26 Dec 2026 there are three, so each is a third of the bar.
  - Inline links in running text and card meta lines (source chips, community/initiative
    name links): the WCAG inline exception applies; meta-line links additionally keep a
    ≥24px min-height floor. A feed card holds no link of its own: the card is the link.
- **Primary actions:** bottom-anchored when possible (thumb zone). Not on pathway screens, where
  the vote bar is the only sticky bottom bar and no form submits from a fixed bar
- **Content padding:** 16px from screen edges
- **No hover-only interactions:** everything must be tap-accessible
- **Swipe:** only where already implemented (community tabs, pipeline stages). No new swipe gestures.

## Desktop: the rail (21 Dec 2026)

From `$breakpoint-lg` (1024px) the main bar stands as a rail on the left, `$rail-width` (13rem)
wide: the same three links, the same `<nav>`, moved by CSS only
(`StageFooter.module.scss`, behind `@supports selector(:has(*))`; older browsers keep the bottom
bar). While the footer is a child of `#root`, `#root` gets `padding-left: $rail-width` and
`--gloki-footer-clearance` shrinks to `$spacing-xl`, so `padding-bottom: $footer-clearance` needs no
change. The same rule sets `--gloki-rail` to the rail's width; a fixed element that must line up with
the content column uses `left: var(--gloki-rail, 0px)` (the toast region does). Pages without the
footer (first run, the beta build) have no rail and no padding. It is not
a second menu and not the left drawer that was removed. Do not position anything against the
viewport's left edge. A phone on its side lays each tab out icon beside label.

**The main bar's three sections (26 Dec 2026).** Home (`/`), Issues (`/stage/:stage`, the stage
shown last in that browser tab) and Communities (`/identity/communities`). Until then the bar held
the four stages, so Home was reachable only by the logo and Communities only by the menu; the four
stages are now the segmented switch at the top of the Issues page, one address each. On a phone the
bar slides down out of view while the page scrolls down and comes back on any scroll up, at the top
and at the end of the page, on a new page, and while it holds the keyboard focus (a tapped tab does not
hold it); with reduced motion it moves without sliding. The rail never moves. The tab of the page a
person is on goes to its top. A new page opens at its top (`ScrollReset`); Back and Forward put a page back where it was left (`pagePlaces.ts`).
Do not add a fourth tab without a product decision:
the account, verification and every community's own pages stay in the menu.

To widen one page, set `--page-col` on an element that wraps both `<AppHeader>` and `<main>`:
`page-column` reads `max-width: var(--page-col, #{$content-max-width})`, so the header bar, the
title block and the content share the new width.

**One left edge beside the rail (22 Dec 2026).** Beside the rail every page column starts where
the widest one (`$shell-col`, 1000px) would start, and the header bar always has that width, so
the logo, the back arrow and the menu button stand still from page to page. The rail rule sets
`--gloki-shell-col`, `--gloki-col-start` (read by `page-column` as its left margin) and
`--gloki-fixed-col-start` (for a fixed element, the toast region). A page narrower than the shell
is left aligned in it, not centred. Pages without the rail stay centred. The rail is never wider
than a quarter of the window (`min($rail-width, 25vw)`), which matters at large text.

## Print (22 Dec 2026)

Paper is light whatever the theme. `installPrintTheme()` (`hooks/useTheme.ts`, called once in
`main.tsx`) sets the light theme before printing and puts the chosen one back after, for every
page, so printing from forced dark never loses words. The header, the stage bar and the demo link
do not print; `@page` margins are 18mm by 16mm. On the mandate the summary's title is the only
title on paper, the responses follow the text on the same sheet, and one organisation is never
split across two sheets. A forced theme also sets both `theme-color` metas, so the phone's browser
bar matches the page.

## Progress Bars

**Law (S22): all determinate bars render through the shared `<ProgressBar>`**
(`src/components/shared/ProgressBar.tsx` — the m6 kit extraction; QVFlow,
AdoptionFramework, SharedStatement, and — since W5 — `SolutionsBoard`'s two
threshold bars (`size="sm"`, side-by-side) and `IdentityTrust`'s verify bar
(`size="md"`) converged onto it):
- `value`/`max` drive `aria-valuenow/max`; `label` (translated) is required
- `fillPct` overrides the visual fill when it differs from value/max
  (e.g. QV turnout fills progress toward the interim target)
- Sizes: `sm` 6px (default), `md` 8px; radius `$radius-full`
- Track: `$track` (21 Dec 2026; it follows the theme, so there is no dark rule)
- Variants: `primary`, `success`, `neutral` (`$text-soft`); callers flip
  `primary → success` on completion and the background transition animates it
- Transition: width/background `$transition-base`; reduced-motion aware
- Sanctioned exceptions (S22 review): QVFlow's `.regbar` stacked results strip
  and ConvictionStaking's `.countryBar` share bars are `role="img"`-style
  distribution visuals, not progress bars; ProblemVoteFlow's threshold bar
  needs a marker overlay `<ProgressBar>` can't express yet — its convergence
  (plus its missing `role="progressbar"`) is logged in MASTER_TODO §7

## Token reference

The remaining scales, for completeness. Use the token, not the value.

### Border radius
| Token | Value |
|-------|-------|
| `$radius-sm` | 4px (small chips, the focus outline) |
| `$radius-md` | 6px (default for buttons, inputs) |
| `$radius-lg` | 6px (cards) |
| `$radius-xl` | 6px (modals, sheets) |

Since 18 Dec 2026 there is one corner, 6px, and 4px for small chips and the focus outline. The tokens stay separate so a component keeps its role.
| `$radius-full` | pill / circle |

### Shadows
All five tokens (`$shadow-sm` to `$shadow-xl`) are `none` since 18 Dec 2026: the sheet is flat.
They stay so existing uses compile. Do not add a shadow; give the element a `$hairline` or `$ink`
border or the `$field` ground instead.

### Transitions
| Token | Value | Use |
|-------|-------|-----|
| `$transition-fast` | 0.1s | Press feedback |
| `$transition-base` | 0.2s | Default (hover, color, width) |
| `$transition-slow` | 0.3s | Enter/exit, expand/collapse |

### Breakpoints
Mobile-first. The flagship target is a **360px-wide** Android; every layout must hold there.
| Token | Min width |
|-------|-----------|
| `$breakpoint-sm` | 640px |
| `$breakpoint-md` | 768px |
| `$breakpoint-lg` | 1024px |
| `$breakpoint-xl` | 1280px |

### Layout
| Token | Value | Use |
|-------|-------|-----|
| `$footer-height` | 4rem | Global `StageFooter` on phones and tablets, in rem so it grows with the text |
| `$rail-width` | 13rem (208px) | The stage rail from 1024px (see Desktop: the stage rail) |
| `$content-max-width` | 640px | Single-column content column, centred on wider screens |
| `$content-gutter` | 16px (`$spacing-lg`) | THE app-wide horizontal content edge — see the header-gutter law under Spacing |
| `$footer-clearance` | `var(--gloki-footer-clearance, calc(4rem + 1rem))` | Unified bottom pad for any scroll region so content clears the fixed StageFooter. A custom property: it becomes `$spacing-xl` by itself beside the rail. Never use it in Sass arithmetic |
| `$sticky-scroll-offset` | 76px | Scroll margin for anything scrolled to under the sticky header; `html` and `body` have `scroll-padding-block: $sticky-scroll-offset $footer-clearance`, so a control reached by Tab stops clear of the header and the stage bar |
| `@mixin page-column` | | `max-width: var(--page-col, $content-max-width)` + `margin-inline: auto` + `padding-inline: $content-gutter`; the AppHeader `.bar`/`.titleBlock` + every outer scroll wrapper `@include` it (canonical centred column on desktop) |

## Shared component inventory

Import from `src/components/shared` (barrel `index.ts`). **Prefer these over re-styling from
scratch** — they already encode the tokens above.

| Component | Use |
|-----------|-----|
| `Button` | The canonical *action* button. Variants: primary / secondary / destructive / ghost; sizes sm / md / lg. Use for CTAs and dialog actions; a few themed / icon-only / list-row buttons stay bespoke — see Buttons → "When to reach for `<Button>`". |
| `SegmentedControl` | Single-select toggle between a few views (e.g. Proposals / Results). Active segment reads like a primary button; AA-readable in light + dark. Use instead of hand-rolled tabs. WAI-ARIA radio-group semantics (S22): one tab stop, arrow keys move selection, `aria-checked`. Since 21 Dec 2026 the track is `$field`; in dark the selected segment is a raised grey (`$track`) with a 1px `$dark-text-secondary` edge, not a white slab; a `fullWidth` control lets long labels wrap and, below 400px, puts an icon above its label. |
| `Card` | Content container (padding, radius, shadow per the Cards spec). |
| `ContextCard` | Presentational title + body panel showing the item a sub-page acts on (discussion, suggest-to-author) — the context-header pattern (§5 rule 11). See the primitives subsection. |
| `Modal` | Centered overlay dialog (header → body → footer). The mandatory shell for EVERY dialog — see Components → Modals for the S22 law. When its text is taller than the dialog and holds no control, the body is a Tab stop, so the arrow keys can scroll it. |
| `ProgressBar` | Canonical determinate bar (see Progress Bars). |
| `Banner` | Inline full-width message; every tone is `@include notice-box(tone)` from `styles/_notice.scss`: a 1px edge in the tone's colour on all four sides and the tone's surface (22 Dec 2026). Bakes in `role` — `alert` for the error tone, `status` otherwise. |
| `InfoDisclosure` | The `(i)` → focus-trapped `Modal` disclosure standard (prose behind the `(i)`, numbers stay inline). See **App shell, disclosure & pipeline primitives**. |
| `StageStrip` | Read-only `<ol>` of the five steps (Problem, Causes, Solutions, Vote, Mandate), all ink; default `aria-label` `pathway.feed.stripLabel`. See the primitives subsection. |
| `IssueSteps` / `IssueSection` | The issue page's five steps and its sections. See *Pathway components*. |
| `IssueCard` | An issue in a feed, one link. See *Pathway components*. |
| `NowNextBox` / `NowNextLine` | The issue's box and a card's line (`initiative/nowNext/`). See *Pathway components*. |
| `VoteBar` | The send row of an open ballot (`components/initiative`). See *Pathway components*. |
| `NewItemsPill` / `DiscardDraftDialog` | Others' new items wait; ask before losing typed text. See *Pathway components*. |
| `UserIdentity` | Inline person identity: `[flag] Name [verified person]`. A verified member gets a small blue `PersonFigure` after the name (blue means in; it replaced the green shield on 21 Dec 2026), named "Verified" for screen readers. Use in feed/card bylines and author lines. Props: `name`, `countryCode`, `trustState`, `size` (`sm`/`md`). |
| `TrustBadge` | A member's trust state as a quiet `stage` pill with a figure and a word: solid blue figure for verified, an outline for vouched and unverified. On the verification pages. |
| `PersonFigure` | One person, the parent site's figure. Props: `state?: 'in' \| 'counted' \| 'notYet'` (solid blue, solid `$text`, outline; default `counted`), `size?: number` (width in px, default 12; height is 2 x size; use 8, 10, 12, 14, 18, 20 or 28), `hue?: 'member' \| 'carrier'` (carrier is `$carrier-ochre`, a person carrying a mandate), `className`. Always `aria-hidden`. See the figure rules below. |
| `PeopleCount` | A counted crowd, one figure per person, twenty to a row with a wider gap after the tenth. Props: `total`, `solid` (how many are counted; includes you when `youState` is `in`), `youState?: 'in' \| 'notYet'` (the first figure is you, in blue), `size?: 10 \| 12` (12 on a page, 10 in a card), `label?` (the full translated sentence; with it the crowd is `role="img"`, without it `aria-hidden` and the same fact must be in text beside it), `className`. Above 100 people it draws nothing: show the number. The figures are grouped in tens and the row wraps between tens, so a crowd never runs out of a narrow card. |
| `VouchFigure` | You in the middle, up to four people around you, a blue line from each one who has vouched. Props: `received` (0 to 4, real data only), `required?` (default 1, true today), `verified?` (default `received >= required`), `label?` (as in PeopleCount), `className`. |
| `ErrorState` / `LoadingState` | The one error look and the one loading look. See Components. |
| `CountryMultiSelect` | Chips + search over all 197 countries. Use instead of hardcoded country chips. |
| `Badge` | Small status or count label. Tones: neutral, primary, success, warning, error, info, and `stage` (the quiet field pill for every stage name chip and the trust pills). |
| `EmptyState` | Icon + heading + message + CTA for empty lists/feeds. Left aligned; the title is a real heading. |
| `ErrorBoundary` | Wraps a subtree to catch render errors. |
| `SearchableSelect` | Searchable dropdown. Props: `options`, `value`, `onChange`, `placeholder?`, `disabled?`, and since 21 Dec 2026 `id?` (on the trigger, for a `<label htmlFor>`), `ariaLabelledBy?` (id of the visible label; pass this where there is one), `ariaLabel?` (when there is none), `invalid?`. The trigger is a button with `aria-haspopup="listbox"` and `aria-expanded`; the list is a `listbox` of `option`s. Keys: Enter opens, type to search, ArrowDown and ArrowUp move, Enter chooses, Escape closes; focus returns to the trigger. |
| `Stepper` | Multi-step progress indicator, for onboarding and create-initiative only, not stage views. A completed step that can be pressed is named "{label}, done" (`stepper.done`), the current one by its label; a step button's target is 44px. |
| `ToastProvider` / `useToast` | The one transient message. One look for every tone (21 Dec 2026): it inverts against the page (`$action` ground, `$on-action` words), the icon tells the tone, an error adds a 1px `$error` edge all round and a red icon (22 Dec 2026). `show({ message, tone?: 'info' \| 'success' \| 'error', durationMs? })`; it stays 4 s, an error 8 s, and longer while the pointer is on it or focus is inside it; when the toast that holds focus goes, focus returns to where it was; errors are announced as `role="alert"`, the rest as `role="status"`. It sits above the stage bar, and beside the rail on a wide screen. While a toast shows on a page that scrolls, the page gets room under its last line (`--gloki-toast-room`), so the toast never covers the last control for good. Dismiss is a 44px target. |
| `StageFooter` | The global main bar, "Main sections": Home, Issues, Communities (26 Dec 2026). A bottom bar on phones and tablets that slides away while the page scrolls down, a left rail from 1024px (see Desktop: the rail). The four browseable stages (Problem/Solutions/Vote/Mandate; Discussion is per-post) are the switch on the Issues page. Not shown on the issue page under 1024px, where the vote bar is the one bottom bar (see Pathway screens); on the issue page the rail marks Issues. |
| `SlideOutMenu` | The one slide-out menu. The whole panel scrolls (header kept at the top, the footer rows after the items), so every row can be reached on a short screen and at large text. Items are a list; an item with `current: true` gets `aria-current="page"` and the selected-row look. `variant: 'danger'` still exists for a destructive row; log out does not use it. |
| `DemoNotice` | The slim strip at the top of every demo page (a shorter sentence on a phone). Above the header it is a full strip and starts with its own "Skip to content" link; inside a page's `main` it is a bordered box with `$spacing-lg` under it. On paper the sentence stays and the link goes. `leaveTo`: where its link goes when the page does not exist outside the demo. |
| `LanguageSwitcher` | i18n language picker. |
| `NotificationsBell` | Notifications indicator. |
| `CountryFlag` / `CountryPresence` | Country flag glyph / presence display. |
| `GlokiMark` | The Gloki device (a person under a broadcast arc), alone in the logo blue `$logo-blue` `#165a99` (`$logo-blue-on-dark` `#6ba5dc` on dark), no square round it (Eston, 26 Dec 2026). Beside the wordmark in every header. `tile` gives the app icon (white device on the blue square), only where the mark stands alone: the onboarding invite step. |
| `RoleChip` / `RoleDisplay` | Role label chip / role display. |
| `ExpertEndorseButton` | Expert endorsement action. |
| `AITools` | `ShowInMyLanguage` (seeded translations, demo). |

Subfolders: `connectivity/`, `presence/`.

### The figure rules (21 Dec 2026)

- **Figures count people only.** Never a figure for a vote, a credit, a community or a thing.
- **One figure is one person.** Never scale a crowd (no "one figure = ten people").
- **Blue only for people who are in:** you, a verified person, a person who has acted. Everyone
  else who is counted is ink.
- **No grey figures.** A person is either there (solid) or an open place (an outline).
- **Above 100 people, show the number.** `PeopleCount` draws nothing there.
- The numbers a figure row shows must come from the same data as the sentence beside it.

### Vote card (QVFlow pattern)

Quadratic voting at the Vote step (`src/components/collaboration/flows/voting/QVFlow.tsx`). The ballot is
the one frozen in the issue's `vote_plan`; an issue without a plan keeps the ballot it had before (22 Dec
2026; `docs/FOR_OURI_seam.md`).

**Dual interface:** votable until the person sends their vote, then the results (no toggle). Under
`resultsAfterVoting` nobody sees totals before voting or before the end. An open vote is "voted" from
`get_my_allocation`; a secret one from this device's own receipts.

**Votable state:**
- A header block: "Voting open · {n} solutions", the closing time when there is one, the points bar,
  "{left} of {pool} points left" and a folded "How hearts work"
- Hearts on each solution (quadratic cost: *h* hearts cost *h*² points from a shared pool), named "Add a
  heart to: …" / "Take a heart from: …"
- Solution text and author, its cause line, and folded measures, metrics and impact assessments
- The plus and minus are `$surface` with a 1px `$text` edge while live, and the pale disabled slot when
  they cannot be pressed: the two never look the same
- "Who can see this" once, above **"Send my vote"** (open vote: in `VoteBar`; secret: a button after the
  ballot)
- Turnout: `PeopleCount` (one figure per person who can vote, solid for those who voted) up to 100, a
  plain bar above that, over people who can vote (the voter list for a secret vote)

**Results state:**
- Sorted by total, compared as the whole numbers shown: equal numbers are "tied", never one "ahead";
  region counts are whole and add up to the total. A solution keeps its ballot number after sorting
- Focus moves to the "You've voted" heading after sending
- "Your vote" (hearts, or a dash)
- Region-coloured horizontal bar per solution (`regbar`, `regionColorVar()`), with a folded region key

**Rules:**
- Region key is always rendered so colour is never the only signal for vote distribution.
- Heart icons stay filled/empty in both votable and results states (no state-dependent icon swap).
- A fixed closing time removes the ballot at that moment on a page left open. Otherwise the contract's
  `allocate` decides (already voted, or voting not open).
- A plan the app cannot read shows no ballot, never a guess. A vote planned as secret shows no open
  ballot while it is set up.
- i18n keys: `mechanisms.qv.*`, `pathway.vote.*`.

## Component states

One state system (21 Dec 2026): tokens in `variables.scss`, applied through mixins. Every
interactive component defines all of these.

| State | How |
|-------|-----|
| Hover (a row, an option, an icon button) | `@include pressable-row`: `$state-hover` ground, only where the device can hover |
| Pressed (the same) | `pressable-row` again: `$state-press` ground |
| Hover and pressed (a whole-card target) | `@include pressable-card`: `$state-line` border on hover; pressed adds the `$state-hover` ground |
| Selected / current (`aria-current`, `aria-selected`) | `@include selected-row`: `$state-press` ground (deeper than hover) and a semibold label, `$text` words, no bar (22 Dec 2026). Distinct from hover |
| Disabled | `@include disabled-control`: emits `&:disabled, &[aria-disabled='true']` with `$disabled-bg`, `$disabled-text`, a `$line` edge, no opacity, `cursor: not-allowed` |
| Focus-visible | The global 3px `$focus-ring` (`$word-blue`; `$primary-on-dark` on dark), 2px offset, on **every** focusable element. `@include focus-ring` only where the global rule is overridden. Never remove the outline without replacing it |
| Loading | `<LoadingState>`, or Button's `loading` (the slab stays, `aria-busy`); disable interaction; keep layout stable |

**A hover rule may not use `$shadow-*`, `$gray-50` or `$gray-300`: they draw nothing.** Disabled
controls use `disabled-control` (22 Dec 2026: the faded `opacity` rules in the collaboration flows,
the solutions board and chat are gone); do not fade a control or a card with `opacity`, it takes
the text under 4.5:1.

**The two answers on the problem vote** ("Second it", "Not for me") look the same at rest: neither
is the primary. The chosen one gets a blue rule and a check, and `aria-pressed`.

**Edges in dark.** A text field, and a labelled button with only an outline, takes
`$control-border` (3:1 against the ground). `$dark-border` is for rules and card edges only. A
field marked `aria-invalid` keeps its red edge under the pointer.

**Number discs and initials in dark** are not light slabs (that look is the primary button's): a
number disc is an outline (`$control-border`), initials sit on `$track`.

## Accessibility

Target **WCAG 2.1 AA**:

- **Contrast:** body text ≥ **4.5:1** against its background; large text (≥ 24px, or ≥ 18.66px bold) and UI components / focus indicators ≥ **3:1**. This is why low-contrast gray text on tinted tabs (e.g. the Proposals/Results toggles) fails — fix with a token pair that meets the ratio.
- **Brand blue stays; buttons are ink (Eston's decision, 18 Dec 2026).** The old accepted deviation (white labels on `$primary` buttons at 3.68:1, kept at the Batch-8 and Batch-9b gates) is replaced: primary buttons are ink with a white label (18.5:1). `$primary` keeps its value `#3b82f6` and is a graphics colour only (blue means in). Do **not** darken `$primary`. Blue words use `$word-blue` `#1d4ed8` (6.7:1); `$primary-dark` has the same value.
- **Caption colour gate:** `$gray-400` (#9ca3af) is **2.54:1 on white** — below AA for text. Use **`$gray-500`** for any caption/metadata/helper text on a light surface. Regression gate: `grep -rn 'color: $gray-400' src --include='*.module.scss'` should match **only** decorative (`border-`/`background`) and `::placeholder` uses — never standalone `color:` text.
- **Don't rely on colour alone** — pair status colour with an icon or text label.
- **Focus:** visible focus ring on all interactive elements (see Component states).
- **Focus follows the page (22 Dec 2026):** after a move to another page, `AppHeader` puts focus on
  the new page title (or `#main`) when the control that had it is gone. A page that replaces an
  error with content (`ErrorState` unmounting after "Try again") sends focus to `#main`. A control
  that goes into its waiting state keeps focus (see Buttons).
- **Hidden text:** `@include visually-hidden` for words that are read out and not shown.
- **Small and large:** every screen is checked at 320px and with text at 200%. Rows of controls
  wrap; a table-like row stacks when its container is narrower than its text needs (a container
  query in rem, as in the funds allocation rows and the header wordmark).
- **Touch targets:** ≥ 44×44px (see Mobile Patterns).
- **Labels:** every icon-only control needs an `aria-label`; inputs need associated labels.
- **Focus traps (21 Dec 2026):** a dialog's trap counts only controls Tab can land on
  (`el.tabIndex >= 0 && el.offsetParent !== null`). A roving `tabindex="-1"` (the radio buttons of a
  `SegmentedControl`) must not be the trap edge, or Tab leaves the dialog. `Modal` and `SlideOutMenu`
  do this; a new trap must too.
- **Page titles:** `AppHeader` sets `document.title` to `"<page title> | Gloki"`, so the browser tab
  names the page in the reader's language. Pages without it show the static "Gloki".
- **Full-height boxes** write `100vh` and then the same line with `100dvh`, so a phone whose
  browser bar collapses does not cut off the bottom button.
- **Zoom and reflow:** text sizes are rem, `body` has no minimum width, button labels and page
  titles wrap. A page must hold at 320px wide (400% zoom of a 1280px window) with no sideways scroll.
- **Contrast gates the token sweep is measured by** (the `check.cjs` script of the 21 Dec 2026
  foundations work): no Sass colour function on a custom property; dark text at 4.5:1 or more on a
  card where no dark rule exists; no pale word on a pale ground and no dark word on a dark ground
  inside one rule; a control edge at 3:1 (`$control-border`).
