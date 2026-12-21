// The pilot's research consent text as content (W6; docs/PILOT.md, decisions
// 11 and 12). DRAFT: the researchers' data policy and ethics text do not exist
// yet. What only they can say stands in [square brackets].
//
// To switch research on: add the approved text to TEXTS under its own version
// with `status: 'approved'`, its French and Swahili in the reflect area files,
// and name that version in the round's settings. A draft is always shown as a
// draft and never switches research on in the real layer; nor does a version
// this build does not carry.
import type { Phrase } from './survey.ts';

export interface ConsentSection {
  /** Stable id. */
  id: string;
  heading: Phrase;
  /** Short paragraphs, in order. */
  paragraphs: Phrase[];
}

/** One of the three separate choices. All start unticked. */
export interface ConsentChoice {
  /** The field of `ResearchConsent` it sets. */
  id: 'ballots' | 'survey' | 'interview';
  label: Phrase;
  detail: Phrase;
}

export interface ConsentText {
  version: string;
  /** `draft`: not approved by the researchers or their ethics commission. */
  status: 'draft' | 'approved';
  /** What is asked and what happens to it, in order. */
  sections: ConsentSection[];
  choices: ConsentChoice[];
  /** The person confirms this before any choice can be saved. */
  ageLine: Phrase;
}

/** The version this build shows when a round names none (the demo, and a draft preview). */
export const DRAFT_CONSENT_VERSION = 'draft-1';

const DRAFT_1: ConsentText = {
  version: DRAFT_CONSENT_VERSION,
  status: 'draft',
  sections: [
    {
      id: 'about',
      heading: { textKey: 'pilot.reflect.consent.about', text: 'What this research is' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.about.why', text: 'Researchers at [name of the university] want to learn how a group chooses between texts it wrote itself, and whether two ways of voting lead to the same choice.' },
        { textKey: 'pilot.reflect.consent.about.who', text: '[Name of the controller] is responsible for the data. Write to [name and email address of the contact] with any question. The data protection officer is [name and email address].' },
      ],
    },
    {
      id: 'free',
      heading: { textKey: 'pilot.reflect.consent.free', text: 'You are free to say no' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.free.round', text: 'Taking part in the round never depends on taking part in the research. You can write, co-sign, vote and see the result whatever you answer here.' },
        { textKey: 'pilot.reflect.consent.free.organizers', text: 'The organizers of the round cannot see in the app what you answer here. Your answer is kept on this device only.' },
      ],
    },
    {
      id: 'choices',
      heading: { textKey: 'pilot.reflect.consent.choices', text: 'You make three separate choices' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.choices.how', text: 'You can say yes to all of them, to some or to none. You can change your mind until you hand over your record.' },
      ],
    },
    {
      id: 'holds',
      heading: { textKey: 'pilot.reflect.consent.holds', text: 'What your record holds' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.holds.always', text: 'Always: a random code, the address of this round, the order in which you saw the two ballots, the language of the app, the kind of device (phone, tablet or computer), whether you agree to an interview, and the versions of this text, of the survey and of the record.' },
        { textKey: 'pilot.reflect.consent.holds.ballots', text: 'If you share your ballots: the drafts you approved, the votes you gave to each draft, a rough time for each ballot (for example “2 to 5 minutes”), how many times you changed a choice, and whether you opened the explanation of quadratic voting. Time and changes are noted only from the moment you agree.' },
        { textKey: 'pilot.reflect.consent.holds.survey', text: 'If you share your survey answers: the answers you picked.' },
      ],
    },
    {
      id: 'holdsNot',
      heading: { textKey: 'pilot.reflect.consent.holdsNot', text: 'What it does not hold' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.holdsNot.list', text: 'It does not hold your name, your account, your age, your gender, your country, the date or time you did anything, or any text you wrote. It holds none of the codes that belong to your ballots.' },
      ],
    },
    {
      id: 'link',
      heading: { textKey: 'pilot.reflect.consent.link', text: 'What could still point to you' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.link.pseudonymous', text: 'No name is attached to your record. Still, it could be possible to work out that it is yours. Researchers call such data pseudonymous.' },
        { textKey: 'pilot.reflect.consent.link.pattern', text: 'After voting closes, every ballot can be read on the public ledger, without a name. If you share your two ballots, your pattern of choices can be matched to two of those unnamed ballots.' },
        { textKey: 'pilot.reflect.consent.link.small', text: 'This is a small group. If one of your answers points to you, a person who reads your record could then learn how you voted.' },
      ],
    },
    {
      id: 'handover',
      heading: { textKey: 'pilot.reflect.consent.handover', text: 'When it leaves your device' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.handover.self', text: 'Your record leaves this device only when you hand it over yourself, and only after voting has closed. The app shows you the whole record. You copy it and paste it into [the researchers’ own form].' },
        { textKey: 'pilot.reflect.consent.handover.kept', text: 'The researchers keep the records for [how long data is kept]. [Who can read them, and whether and in what form data is published.]' },
      ],
    },
    {
      id: 'withdraw',
      heading: { textKey: 'pilot.reflect.consent.withdraw', text: 'How to take it back' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.withdraw.code', text: 'Your record has a random code of eight characters. Write it down. To take your record back, send this code to [contact for withdrawals] before [withdrawal deadline]. The researchers then delete your record.' },
        { textKey: 'pilot.reflect.consent.withdraw.lost', text: 'Without the code, the researchers may not be able to find your record. [What happens to a record after the deadline.]' },
        { textKey: 'pilot.reflect.consent.withdraw.rights', text: '[Your rights over your data, and where you can complain.]' },
      ],
    },
    {
      id: 'credit',
      heading: { textKey: 'pilot.reflect.consent.credit', text: 'Your name on the result' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.credit.separate', text: 'The people who take part are co-authors of the resolution. How you are named on the result is a separate choice, on its own page. It has no effect on the research, and the research has no effect on it.' },
      ],
    },
  ],
  choices: [
    {
      id: 'ballots',
      label: { textKey: 'pilot.reflect.consent.choice.ballots', text: 'Share my two ballots, side by side' },
      detail: { textKey: 'pilot.reflect.consent.choice.ballots.detail', text: 'The researchers see that the same person cast both, and how.' },
    },
    {
      id: 'survey',
      label: { textKey: 'pilot.reflect.consent.choice.survey', text: 'Share my survey answers' },
      detail: { textKey: 'pilot.reflect.consent.choice.survey.detail', text: 'Ten short questions. You can skip any of them.' },
    },
    {
      id: 'interview',
      label: { textKey: 'pilot.reflect.consent.choice.interview', text: 'The researchers may ask me for an interview' },
      detail: { textKey: 'pilot.reflect.consent.choice.interview.detail', text: 'Your record says only yes or no. [How the researchers will reach you, apart from the record.]' },
    },
  ],
  ageLine: { textKey: 'pilot.reflect.consent.age', text: 'I am 18 or over.' },
};

const TEXTS: Record<string, ConsentText> = { [DRAFT_CONSENT_VERSION]: DRAFT_1 };

/**
 * The consent text of a version. An unknown version answers the draft, with
 * the draft's own version and status: a draft never passes for approved.
 */
export function consentText(version: string): ConsentText {
  return Object.hasOwn(TEXTS, version) ? TEXTS[version] : DRAFT_1;
}

/** Whether this build carries that version and it is approved. */
export function consentIsApproved(version: string): boolean {
  return Object.hasOwn(TEXTS, version) && TEXTS[version].status === 'approved';
}
