// The pilot's research configuration as content (W6; docs/PILOT.md, decisions
// 11 and 12): the consent text, the survey that goes with it and the address
// of the researchers' own form. DRAFT: a skeleton for the university to start
// from, not approved by anyone. What only the university can say stands in
// [square brackets].
//
// To switch research on: add the approved text to TEXTS under its own version
// with `status: 'approved'`, its survey version and the form's address, its
// French and Swahili in the reflect area files. A round started with that build
// takes the version into its settings by itself, if it is the only approved one
// (`approvedConsentVersion`, newRound.ts); a round that exists already never
// changes. A draft is always shown as a draft and never switches research on in
// the real layer; nor does a version this build does not carry.
import { SURVEY_VERSION, type Phrase } from './survey.ts';

export interface ConsentSection {
  /** Stable id. */
  id: string;
  heading: Phrase;
  /** Short paragraphs, in order. */
  paragraphs: Phrase[];
}

/** One of the two separate choices. All start unticked. */
export interface ConsentChoice {
  /** The field of `ResearchConsent` it sets. */
  id: 'ballots' | 'survey';
  label: Phrase;
  detail: Phrase;
}

export interface ConsentText {
  version: string;
  /** `draft`: not approved by the researchers or their ethics commission. */
  status: 'draft' | 'approved';
  /** What is asked, in one sentence. Stands above the choices. */
  question: Phrase;
  /** The hardest thing to know before saying yes. Stands above the choices. */
  warning: Phrase;
  /** Everything else, in order. */
  sections: ConsentSection[];
  choices: ConsentChoice[];
  /** The person confirms this before any choice can be saved. */
  ageLine: Phrase;
  /** The survey items that go with this text (`survey.ts`). */
  surveyVersion: string;
  /** The researchers' own form for handing over a record; null when there is none. */
  form: ResearchForm | null;
}

export interface ResearchForm {
  /** An https address at the researchers' own tool. */
  address: string;
  /** The parameter of the address that fills in the form's field for the record; null when the tool has none. */
  prefill: string | null;
}

/** The version this build shows when a round names none (the demo, and a draft preview). */
export const DRAFT_CONSENT_VERSION = 'draft-2';

const DRAFT_2: ConsentText = {
  version: DRAFT_CONSENT_VERSION,
  status: 'draft',
  question: { textKey: 'pilot.reflect.consent.question', text: 'Will you share your two ballots, or your answers to a short survey, with university researchers?' },
  warning: { textKey: 'pilot.reflect.consent.warning', text: 'A person who reads your record could learn how you voted, because it holds your choices.' },
  sections: [
    {
      id: 'about',
      heading: { textKey: 'pilot.reflect.consent.about', text: 'What this research is' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.about.why', text: 'Researchers at [name of the university] want to learn how a group chooses between texts it wrote itself, and whether two ways of voting lead to the same choice.' },
        { textKey: 'pilot.reflect.consent.about.who', text: '[Name of the university and department] is the controller of the research data: it decides why and how the data is used, and it answers for it. The researcher in charge is [name]. With any question, write to [name and email address of the contact]. The data protection officer is [name and email address].' },
        { textKey: 'pilot.reflect.consent.about.review', text: '[Name of the ethics commission, and the date and number of its approval.]' },
      ],
    },
    {
      id: 'legal',
      heading: { textKey: 'pilot.reflect.consent.legal', text: 'The legal basis' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.legal.basis', text: '[Legal basis, to be confirmed by the university’s data protection officer. A Danish university may rely on research in the public interest, with your consent on this page as the ethical safeguard, or on your consent itself.]' },
        { textKey: 'pilot.reflect.consent.legal.special', text: 'How you vote on a political resolution may reveal your political opinions. The law gives such data special protection. [The condition under which the university may use it, to be confirmed by the data protection officer.]' },
      ],
    },
    {
      id: 'free',
      heading: { textKey: 'pilot.reflect.consent.free', text: 'You are free to say no' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.free.round', text: 'Taking part in the round never depends on taking part in the research. You can write, co-sign, vote and see the result whatever you answer here.' },
        { textKey: 'pilot.reflect.consent.free.organizers', text: 'The organizers of the round cannot see in the app what you answer here. Your answer is kept on this device only.' },
        { textKey: 'pilot.reflect.consent.free.pay', text: 'Nobody is paid for taking part in the research, and you lose nothing by saying no.' },
      ],
    },
    {
      id: 'choices',
      heading: { textKey: 'pilot.reflect.consent.choices', text: 'You make two separate choices' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.choices.how', text: 'You can say yes to both, to one or to none. You can change your mind until you hand over your record.' },
        { textKey: 'pilot.reflect.consent.choices.interview', text: 'The researchers may invite participants to an interview through the organizer. Your record says nothing about interviews. Whether you say yes to one is a separate matter between you and them.' },
      ],
    },
    {
      id: 'holds',
      heading: { textKey: 'pilot.reflect.consent.holds', text: 'What your record holds' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.holds.always', text: 'Always: a random code, the address of this round, the order in which you saw the two ballots, the language of the app, and the versions of this text, of the survey and of the record.' },
        { textKey: 'pilot.reflect.consent.holds.ballots', text: 'If you share your ballots: the drafts you approved, the votes you gave to each draft, a rough time for each ballot (for example “2 to 5 minutes”), how many times you came back to a ballot from the last check, whether you then changed a choice, and whether you opened the explanation of quadratic voting. All but the choices themselves is noted only from the moment you agree.' },
        { textKey: 'pilot.reflect.consent.holds.survey', text: 'If you share your survey answers: the answers you picked. One question asks which draft you most wanted to win, so these answers can also show how you voted.' },
      ],
    },
    {
      id: 'holdsNot',
      heading: { textKey: 'pilot.reflect.consent.holdsNot', text: 'What it does not hold' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.holdsNot.list', text: 'It does not hold your name, your account, your age, your gender, your country, your kind of device, the date or time you did anything, or any text you wrote. It holds none of the codes that belong to your ballots.' },
      ],
    },
    {
      id: 'link',
      heading: { textKey: 'pilot.reflect.consent.link', text: 'What could still point to you' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.link.pseudonymous', text: 'No name is attached to your record. Still, it could be possible to work out that it is yours. Researchers call such data pseudonymous.' },
        { textKey: 'pilot.reflect.consent.link.pattern', text: 'After voting closes, every ballot can be read on the public ledger, without a name. If you share your two ballots, your pattern of choices can be matched to two of those unnamed ballots.' },
        { textKey: 'pilot.reflect.consent.link.author', text: 'The members of the round can see who wrote a draft, who co-signed it and who commented. If you approved your own draft, or say you most wanted it to win, that narrows down whose record it is.' },
        { textKey: 'pilot.reflect.consent.link.small', text: 'This is a small group. If one of your answers points to you, a person who reads your record could then learn how you voted.' },
      ],
    },
    {
      id: 'ledger',
      heading: { textKey: 'pilot.reflect.consent.ledger', text: 'The public ballot record' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.ledger.stays', text: 'The ballots, without names, stay on a public ledger. They belong to the round and not to the research. They cannot be erased, even if you take your research record back. [Who is responsible for the public ballot record, and how to reach them.]' },
        { textKey: 'pilot.reflect.consent.ledger.timing', text: 'Your two ballots are sent at about the same time. A person who watches the public ledger closely might guess from the timing that two ballots belong together, even if you share nothing here.' },
      ],
    },
    {
      id: 'handover',
      heading: { textKey: 'pilot.reflect.consent.handover', text: 'When it leaves your device' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.handover.self', text: 'Your record leaves this device only when you hand it over yourself, and only once the result is known. The app shows you the whole record. A button then opens the researchers’ own form with the record filled in, or you copy it there yourself.' },
        { textKey: 'pilot.reflect.consent.handover.kept', text: 'The researchers keep the records for [how long data is kept, and what happens to it then].' },
        { textKey: 'pilot.reflect.consent.handover.access', text: '[Who can read the records, where they are stored, and whether and in what form data is published or shared with other researchers.]' },
      ],
    },
    {
      id: 'abroad',
      heading: { textKey: 'pilot.reflect.consent.abroad', text: 'If you live outside the EU' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.abroad.direct', text: 'Your record goes from your device directly to the researchers in Denmark. The law of the country you live in may also apply to you. [What the university wants participants outside the EU to know.]' },
      ],
    },
    {
      id: 'withdraw',
      heading: { textKey: 'pilot.reflect.consent.withdraw', text: 'How to take it back' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.withdraw.before', text: 'Before you hand over: change your choices here, or remove the research data from this device. The researchers then have nothing from you.' },
        { textKey: 'pilot.reflect.consent.withdraw.code', text: 'After you hand over: your record has a random code of eight characters. Write it down. Send this code to [contact for withdrawals] before [withdrawal deadline], and the researchers delete your record.' },
        { textKey: 'pilot.reflect.consent.withdraw.lost', text: 'Without the code, the researchers may not be able to find your record. [What happens to a record after the deadline, for example when results are already published.]' },
      ],
    },
    {
      id: 'rights',
      heading: { textKey: 'pilot.reflect.consent.rights', text: 'Your rights' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.rights.list', text: 'You can ask the researchers [to see your data, to correct it, to erase it, to limit its use, or to stop using it. The data protection officer confirms which of these rights apply]. Give your code when you ask, because your record does not hold your name.' },
        { textKey: 'pilot.reflect.consent.rights.complain', text: 'You can complain to [the data protection authority. In Denmark this is Datatilsynet].' },
      ],
    },
    {
      id: 'age',
      heading: { textKey: 'pilot.reflect.consent.ageTitle', text: 'Age' },
      paragraphs: [
        { textKey: 'pilot.reflect.consent.age.rule', text: 'You must be 18 or over to take part in the research. The round itself has its own rule on age, and this one does not change it.' },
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
      detail: { textKey: 'pilot.reflect.consent.choice.survey.detail', text: 'Twelve short questions after voting and five after the result. You can skip any of them.' },
    },
  ],
  ageLine: { textKey: 'pilot.reflect.consent.age', text: 'I am 18 or over.' },
  surveyVersion: SURVEY_VERSION,
  // An example, so the sample round can show the step. `.invalid` names never lead anywhere.
  form: { address: 'https://form.researchers.invalid/record', prefill: 'record' },
};

const TEXTS: Record<string, ConsentText> = { [DRAFT_CONSENT_VERSION]: DRAFT_2 };

/**
 * The consent text of a version. An unknown version answers the draft, with
 * the draft's own version and status: a draft never passes for approved.
 */
export function consentText(version: string): ConsentText {
  return Object.hasOwn(TEXTS, version) ? TEXTS[version] : DRAFT_2;
}

/** Whether this build carries that version and it is approved. */
export function consentIsApproved(version: string): boolean {
  return Object.hasOwn(TEXTS, version) && TEXTS[version].status === 'approved';
}

/** The one approved consent text this build carries, or '' when it has none or more than one. A draft never counts. */
export function approvedConsentVersion(texts: Readonly<Record<string, Pick<ConsentText, 'status'>>> = TEXTS): string {
  const approved = Object.keys(texts).filter((version) => texts[version].status === 'approved' && !version.startsWith('draft'));
  return approved.length === 1 ? approved[0] : '';
}

/** Whether a version of the text is known to be a draft, also one this build no longer carries. */
export const consentIsDraft = (version: string): boolean => version.startsWith('draft') || (Object.hasOwn(TEXTS, version) && TEXTS[version].status === 'draft');

export interface FormLink {
  /** Where the button leads. */
  href: string;
  /** Whose form it is, as the address says: shown beside the button. */
  host: string;
  /** Whether the record is already in the form. */
  filled: boolean;
}

/** The link to the researchers' form for one record's text; null without a plain https address. */
export function formLink(form: ResearchForm | null, text: string): FormLink | null {
  if (!form) return null;
  let url: URL;
  try {
    url = new URL(form.address);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (form.prefill) url.searchParams.set(form.prefill, text);
  return { href: url.href, host: url.host, filled: !!form.prefill };
}
