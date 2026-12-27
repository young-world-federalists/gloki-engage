// The two demo issues on the short pathway (docs/SHORT_PATHWAY.md), both started
// by the demo reader so the starter's side can be walked: one whose members have
// agreed and whose date has passed (ready to open solutions), one whose solutions
// are in (ready to start the vote). Everyone else in them is a persona. No link,
// organisation or real person is named.

import { countMetrics, otherCauseId } from '../../pathway/solutionFields';

interface ShortCause {
  id: string;
  author: string;
  text: string;
  minutesAgo: number;
  up: string[];
  down?: string[];
  reply?: { author: string; text: string };
}

interface ShortSolution {
  author: string;
  text: string;
  causeId: string;
  commitments: string[];
  metrics: string[];
  /** Who backs it, its writer included. */
  backers: string[];
  hoursAgo: number;
}

export interface ShortIssueSeed {
  /** Also the end of its address: `demo-init-<key>-<generation>`. */
  key: string;
  community: string;
  stage: 'problem' | 'proposals';
  title: string;
  description: string;
  countries: string[];
  /** Who says it matters, besides the starter. */
  seconds: string[];
  notForMe: string[];
  causes: ShortCause[];
  solutions: ShortSolution[];
}

const DAY_MIN = 24 * 60;

export const SHORT_ISSUES: ShortIssueSeed[] = [
  {
    key: 'schoolapps',
    community: 'digital',
    stage: 'problem',
    title: 'School Apps That Track Pupils',
    description:
      'Schools ask pupils to use learning apps that record where they are, what they read and how long they stay. Most families were never asked, and nobody can say where the records go.',
    countries: ['IN', 'BR', 'PL', 'GH'],
    seconds: [
      'demo-user-in-priya', 'demo-user-br-lucas', 'demo-user-pl-marta', 'demo-user-gh-kwame',
      'demo-user-it-sofia', 'demo-user-pk-aisha', 'demo-user-de-anika',
    ],
    notForMe: ['demo-user-cn-mei'],
    causes: [
      {
        id: 'sa1', author: 'demo-user-br-lucas', minutesAgo: 2 * DAY_MIN,
        text: 'Schools take the free apps because there is no budget for anything else. The records are the price.',
        up: ['demo-user-in-priya', 'demo-user-pl-marta', 'demo-user-pk-aisha', 'demo-user-gh-kwame'],
        reply: { author: 'demo-user-pk-aisha', text: 'At my school the choice was this app or no app. Nobody showed us a third one.' },
      },
      {
        id: 'sa2', author: 'demo-user-pl-marta', minutesAgo: 2 * DAY_MIN - 180,
        text: 'Nobody at a school has the job of reading the privacy terms before an app is switched on.',
        up: ['demo-user-it-sofia', 'demo-user-de-anika', 'demo-user-br-lucas'],
      },
      {
        id: 'sa3', author: 'demo-user-in-priya', minutesAgo: DAY_MIN,
        text: 'Parents hear about an app once the homework is already in it, so saying no means falling behind.',
        up: ['demo-user-gh-kwame', 'demo-user-pk-aisha'],
        down: ['demo-user-cn-mei'],
      },
    ],
    solutions: [],
  },
  {
    key: 'onlineonly',
    community: 'digital',
    stage: 'proposals',
    title: 'Public Services That Only Work Online',
    description:
      'Clinic bookings, school places and benefits now need a smartphone and a steady connection. People without either wait the longest, or give up.',
    countries: ['ZA', 'NG', 'ID', 'EG'],
    seconds: [
      'demo-user-ng-amina', 'demo-user-za-thabo', 'demo-user-id-putri', 'demo-user-eg-fatima',
      'demo-user-gh-kwame', 'demo-user-in-priya', 'demo-user-ph-maria', 'demo-user-mx-diego',
    ],
    notForMe: [],
    causes: [
      {
        id: 'oo1', author: 'demo-user-za-thabo', minutesAgo: 9 * DAY_MIN,
        text: 'Offices closed their counters when the website opened, so there is no other way in.',
        up: ['demo-user-ng-amina', 'demo-user-eg-fatima', 'demo-user-in-priya', 'demo-user-mx-diego', 'demo-user-ph-maria'],
      },
      {
        id: 'oo2', author: 'demo-user-ng-amina', minutesAgo: 9 * DAY_MIN - 240,
        text: 'The forms time out on a slow connection, and everything typed is lost.',
        up: ['demo-user-gh-kwame', 'demo-user-za-thabo', 'demo-user-id-putri'],
      },
      {
        id: 'oo3', author: 'demo-user-eg-fatima', minutesAgo: 8 * DAY_MIN,
        text: 'Help lines answer in office hours only, when most people are at work.',
        up: ['demo-user-ph-maria'],
      },
    ],
    solutions: [
      {
        author: 'demo-user-za-thabo', hoursAgo: 6 * 24, causeId: 'oo1',
        text: 'Keep one staffed counter in every district, where anything on the website can also be done in person.',
        commitments: [
          'Our members list the counters that closed in their districts',
          'We take the list to each district office and ask for one counter back',
        ],
        metrics: countMetrics('Districts with a staffed counter', '3 of 14 districts'),
        backers: ['demo-user-za-thabo', 'demo-user-in-priya', 'demo-user-eg-fatima', 'demo-user-mx-diego'],
      },
      {
        author: 'demo-user-ng-amina', hoursAgo: 5 * 24, causeId: 'oo2',
        text: 'Make every public form work on a basic phone and save what is typed as people go.',
        commitments: [
          'Our network tests the ten most used forms on basic phones',
          'We send each office the list of what failed',
        ],
        metrics: countMetrics('Forms that work on a basic phone', '2 of 10 forms'),
        backers: ['demo-user-ng-amina', 'demo-user-gh-kwame', 'demo-user-ph-maria'],
      },
      {
        author: 'demo-user-id-putri', hoursAgo: 3 * 24, causeId: otherCauseId('Older people are afraid of pressing the wrong thing'),
        text: 'Train volunteers to sit with people at the library while they fill in a form.',
        commitments: ['Two of our members are at the library one afternoon a week'],
        metrics: countMetrics('People helped each month', 'None yet'),
        // Its writer alone: not enough for the ballot, so the start sheet has one to leave off.
        backers: ['demo-user-id-putri'],
      },
    ],
  },
];
