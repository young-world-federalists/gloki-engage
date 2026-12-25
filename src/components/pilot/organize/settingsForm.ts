// The organizer's form for a round's rules, as plain strings, and its way to
// and from `RoundSettings`. Shared by the page that starts a round and the
// organize page. Pure but for the clock passed in.
import type { BallotKind, Moment, RoundSettings } from '../../../services/pilot';
import { moments, newRoundSettings, rules } from '../../../services/pilot';

/** The four live moments the form asks for, in order. */
export const LIVE_MOMENTS = ['kickoff', 'clinic', 'voteOpens', 'reveal'] as const;
export type LiveMoment = (typeof LIVE_MOMENTS)[number];

export const NUMBER_RULES = ['minCosigners', 'maxDraftsPerPerson', 'textLimit', 'credits'] as const;
export type NumberRule = (typeof NUMBER_RULES)[number];

/** Dates are what an `<input type="datetime-local">` holds: the organizer's own time, to the minute. */
export interface SettingsForm {
  joinBy: string;
  voteCloses: string;
  decides: BallotKind;
  moments: Record<LiveMoment, { at: string; link: string }>;
  numbers: Record<NumberRule, string>;
}

/** What is wrong, by field: `joinBy`, `voteCloses`, `kickoff.at`, `kickoff.link`, `credits`, … */
export type FormProblem = 'missing' | 'past' | 'after-close' | 'before-writing-ends' | 'before-close' | 'link' | 'link-alone' | 'number';
export type FormProblems = Record<string, FormProblem | undefined>;

/** An ISO time as the input's value, in this device's time zone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The input's value as an ISO time with its zone; empty when it is no time yet. */
export function toIso(local: string): string {
  const d = new Date(local);
  return local && !Number.isNaN(d.getTime()) ? d.toISOString() : '';
}

const byRule = <T,>(value: (rule: NumberRule) => T) =>
  Object.fromEntries(NUMBER_RULES.map((rule) => [rule, value(rule)])) as Record<NumberRule, T>;

export function formFrom(settings: RoundSettings): SettingsForm {
  const momentOf = (key: LiveMoment) => settings.moments.find((m) => m.key === key);
  return {
    joinBy: toLocalInput(settings.joinBy),
    voteCloses: toLocalInput(settings.voteCloses),
    decides: settings.decides,
    moments: Object.fromEntries(LIVE_MOMENTS.map((key) => {
      const moment = momentOf(key);
      return [key, { at: moment ? toLocalInput(moment.at) : '', link: moment?.link ?? '' }];
    })) as SettingsForm['moments'],
    numbers: byRule((rule) => String(settings[rule])),
  };
}

/** A new round's form: the default rules, no dates. */
export const emptyForm = (): SettingsForm => formFrom(newRoundSettings());

/**
 * The settings the form says. What the form does not show (a moment's length,
 * the organizer's own moments, the research part) stays as it is in `base`,
 * and so does a time that was not touched, to the second. Without `base` it is
 * a new round, which takes the build's approved consent text if there is one.
 */
export function settingsFrom(form: SettingsForm, base: RoundSettings = newRoundSettings()): RoundSettings {
  const time = (local: string, before: string) => (before && toLocalInput(before) === local ? before : toIso(local));
  const own = base.moments.filter((m) => !(LIVE_MOMENTS as readonly string[]).includes(m.key));
  const live = LIVE_MOMENTS.flatMap((key): Moment[] => {
    const { at, link } = form.moments[key];
    if (!at) return [];
    const before = base.moments.find((m) => m.key === key);
    const moment: Moment = { ...before, key, at: time(at, before?.at ?? '') };
    delete moment.link;
    if (link.trim()) moment.link = link.trim();
    return [moment];
  });
  return {
    ...base,
    joinBy: time(form.joinBy, base.joinBy),
    voteCloses: time(form.voteCloses, base.voteCloses),
    decides: form.decides,
    ...byRule((rule) => Number(form.numbers[rule])),
    moments: [...live, ...own],
  };
}

/**
 * What keeps the form from being saved. `editing`: the end of writing may lie
 * in the past, as it does in a round that is under way.
 */
export function formProblems(form: SettingsForm, now: number, editing = false): FormProblems {
  const found: FormProblems = {};
  const ms = (local: string) => Date.parse(toIso(local));
  const joinBy = ms(form.joinBy);
  const closes = ms(form.voteCloses);
  if (Number.isNaN(joinBy)) found.joinBy = 'missing';
  else if (!editing && joinBy <= now) found.joinBy = 'past';
  if (Number.isNaN(closes)) found.voteCloses = 'missing';
  else if (closes <= now) found.voteCloses = 'past';
  else if (closes <= joinBy) found.voteCloses = 'before-writing-ends';

  for (const key of LIVE_MOMENTS) {
    const link = form.moments[key].link.trim();
    const at = ms(form.moments[key].at);
    if (link && !moments.httpsLink(link)) found[`${key}.link`] = 'link';
    if (link && Number.isNaN(at)) found[`${key}.at`] = 'link-alone';
    // A deadline that is wrong itself is said once, not again at every moment.
    if (key === 'voteOpens' && !found.joinBy && at < joinBy) found[`${key}.at`] = 'before-writing-ends';
    if (found.voteCloses) continue;
    if (key === 'reveal' ? at < closes : at >= closes) found[`${key}.at`] = key === 'reveal' ? 'before-close' : 'after-close';
  }
  for (const rule of NUMBER_RULES) {
    const [least, most] = rules.SETTING_LIMITS[rule];
    const text = form.numbers[rule].trim();
    if (!/^\d+$/.test(text) || Number(text) < least || Number(text) > most) found[rule] = 'number';
  }
  return found;
}

export const hasProblems = (problems: FormProblems): boolean => Object.values(problems).some(Boolean);

const DAY = 86_400_000;

/** Two things that are allowed and that the hosting page advises against: a short vote, and a close on a weekend. */
export function closeAdvice(form: SettingsForm): ('short' | 'weekend')[] {
  const joinBy = Date.parse(toIso(form.joinBy));
  const closes = Date.parse(toIso(form.voteCloses));
  if (Number.isNaN(closes)) return [];
  const day = new Date(closes).getUTCDay();
  return [
    ...(closes > joinBy && closes - joinBy < 2 * DAY ? ['short' as const] : []),
    ...(day === 0 || day === 6 ? ['weekend' as const] : []),
  ];
}
