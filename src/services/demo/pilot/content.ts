// The sample round's words: its question, its draft resolutions and its
// discussion. All invented for the demo. Times are days since the kickoff
// call; people are numbers in people.ts. Pure.

export const COMMUNITY_NAME = 'Young World Federalists';
export const ROUND_TITLE = 'Which resolution do we take to the World Federalist Movement Congress?';
export const ROUND_BRIEF =
  'We write draft resolutions together, choose one, and take it to the Congress in our name. '
  + 'This is a sample round: the people, drafts, comments and votes in it are invented.';

export interface SampleProposal {
  id: number;
  author: number;
  day: number;
  /** The proposal this one revises. */
  replaces: number | null;
  cosigners: number[];
  title: string;
  body: string;
}

const UNPA_NOTING = `Noting that the United Nations speaks for governments, and that no body in it is chosen by the people of the world;

Noting that parliaments and citizens in many countries have supported a parliamentary body at the United Nations for decades;`;

const VETO_NOTING = `Noting that any one of five states can stop the Security Council from acting, even when mass atrocities are under way;

Noting that since 2022 the General Assembly meets within ten working days whenever a veto is cast, and that this has made each veto more visible without making it harder to use;`;

/** Ids are the order of writing, as on the contract: 6 revises 1, and 9 revises 3. */
export const PROPOSALS: readonly SampleProposal[] = [
  {
    id: 1, author: 1, day: 0.4, replaces: null, cosigners: [2, 17],
    title: 'A Parliamentary Assembly at the United Nations',
    body: `${UNPA_NOTING}

The Congress calls on:

1. All member states to support a United Nations Parliamentary Assembly, set up by a vote of the General Assembly.

2. The General Assembly to give this body the right to question senior officials and to give advice on the budget.

3. National parliaments to send members who reflect all parties, with equal numbers of women and men.

4. World federalist organizations to make this their main shared campaign for the next two years.`,
  },
  {
    id: 2, author: 14, day: 0.7, replaces: null, cosigners: [8, 19],
    title: 'A seat for future generations',
    body: `Noting that decisions made today on climate, debt and technology will bind people who are not yet born and cannot vote;

Noting that states adopted a Declaration on Future Generations in 2024, and that a declaration alone gives nobody the duty to speak up when it is ignored;

Noting that several countries and regions have tried an ombudsperson or commissioner for future generations, and that we can learn from what worked and what was closed down;

The Congress calls on:

1. The Secretary-General to appoint a High Representative for Future Generations with a fixed term and an independent office.

2. The General Assembly to give this person the right to speak in every main committee and to publish an opinion on any draft resolution with effects beyond thirty years.

3. Member states to choose the candidate through an open process, with hearings that include young people from every region.

4. Our member organizations to propose the same office in their own countries, and to report to the next Congress on what they achieved.`,
  },
  {
    id: 3, author: 9, day: 0.9, replaces: null, cosigners: [5],
    title: 'Limit the veto in the Security Council',
    body: `${VETO_NOTING}

The Congress calls on:

1. The five permanent members to give up the veto in cases of genocide, crimes against humanity and war crimes.

2. All other member states to raise this demand in every General Assembly debate on the Council.

3. Our member organizations to publish, once a year, a short list of every veto cast and what it stopped.

4. Candidates for elected seats on the Council to say in public whether they support this limit.`,
  },
  {
    id: 4, author: 0, day: 1.2, replaces: null, cosigners: [1, 15, 20],
    title: 'A global citizens’ initiative',
    body: `Noting that a person can petition a town council or a parliament in many countries, and has no formal way to put a question to the United Nations;

Noting that the European Union already lets one million citizens ask for a new law, and that this shows both the promise of such a tool and its limits when institutions may ignore the answer;

Noting that people without steady internet access or an identity document are the ones most easily left out of online petitions;

The Congress calls on:

1. The General Assembly to place a proposal on its agenda when it is signed by five million people from at least ten countries in every world region.

2. The United Nations to offer signing on paper and by basic phone as well as online, in all official languages.

3. Member states to protect everyone who signs or collects signatures from pressure and punishment.

4. The General Assembly to give a public answer within one year, with reasons, whether or not it agrees.

5. Our member organizations to run a trial initiative on one question before the next Congress.`,
  },
  {
    id: 5, author: 4, day: 1.4, replaces: null, cosigners: [10, 6, 5],
    title: 'An international anti-corruption court',
    body: `Noting that when leaders steal public money, the courts of their own country are often the least able to judge them;

Noting that almost every state has joined the United Nations Convention against Corruption, and that no international court can act when a state does not keep its promise;

Noting that stolen money usually crosses several borders, and that the countries where it is hidden share the responsibility;

The Congress calls on:

1. A group of willing states from every region to begin talks on a treaty for an international anti-corruption court.

2. These states to give the court power over heads of state and senior officials when national courts are unwilling or unable to act.

3. The treaty to return recovered money to the people it was taken from, under public oversight, and never through the same officials.

4. The treaty to protect witnesses, journalists and whistleblowers, including help to move to another country.

5. Our member organizations to ask their governments for a clear yes or no before the next Congress.`,
  },
  {
    id: 6, author: 1, day: 1.9, replaces: 1, cosigners: [2, 17, 11, 3],
    title: 'A Parliamentary Assembly at the United Nations',
    body: `${UNPA_NOTING}

Noting that such an assembly can begin as an advisory body under Article 22 of the Charter, without changing the Charter itself;

The Congress calls on:

1. All member states to support a United Nations Parliamentary Assembly, set up by a vote of the General Assembly.

2. The General Assembly to give this body the right to question senior officials, to give advice on the budget and to propose items for debate.

3. National parliaments to send members who reflect all parties, with equal numbers of women and men, and at least one member under thirty five from each country.

4. The assembly to give small states a fair voice and large populations a fair weight, and to publish how seats are shared.

5. The assembly to prepare a plan for direct elections within ten years, beginning with the countries that are ready.`,
  },
  {
    id: 7, author: 19, day: 2.1, replaces: null, cosigners: [16, 7],
    title: 'Binding global rules for advanced AI',
    body: `Noting that the most powerful AI systems are built by a few companies in a few countries, while their effects reach everyone;

Noting that states have agreed on principles for AI many times, and that principles without inspection depend on the good will of those who are being asked to slow down;

Noting that many countries have little computing power of their own and are at risk of being only a market and a source of data;

The Congress calls on:

1. Member states to begin talks on a binding treaty for the most capable AI systems, open to every state on equal terms.

2. The treaty to create an international agency that can inspect large training runs and publish what it finds.

3. The treaty to ban weapons that choose and attack human targets without meaningful human control.

4. States and companies to pay into a shared fund, so that researchers in every region can study these systems and use them for public good.

5. Our member organizations to bring workers, students and people affected by automated decisions into the talks.`,
  },
  {
    id: 8, author: 12, day: 2.5, replaces: null, cosigners: [],
    title: 'A protocol for people displaced by climate change',
    body: `Noting that people already leave their homes because of floods, drought and rising seas, and that most of them move within their own country;

Noting that the 1951 Refugee Convention was not written for them, so those who cross a border often have no clear legal status;

Noting that the countries that did least to cause the crisis are sheltering many of the people it displaces;

The Congress calls on:

1. Member states to agree on a protocol that gives people displaced across borders by climate change a legal status and the right to stay while return is unsafe.

2. The protocol to share responsibility between states according to their past emissions and their means.

3. States to include people displaced inside their own borders in national adaptation plans, with a say in where and how they resettle.

4. The international fund for loss and damage to pay directly to the towns and districts that receive displaced people.`,
  },
  {
    id: 9, author: 9, day: 2.8, replaces: 3, cosigners: [5, 13, 18],
    title: 'Limit the veto in the Security Council',
    body: `${VETO_NOTING}

Noting that ending the veto needs a change to the Charter, which the five permanent members can block, while a promise not to use it needs nobody’s permission;

The Congress calls on:

1. The five permanent members to give up the veto in cases of genocide, crimes against humanity and war crimes, and to say so in writing.

2. The Secretary-General to tell the Council when a case meets this test, so that the states involved do not judge themselves.

3. The General Assembly to recommend action of its own whenever a veto blocks the Council in such a case.

4. Candidates for elected seats on the Council to say in public whether they support this limit.

5. Our member organizations to publish, once a year, a short list of every veto cast and what it stopped.`,
  },
];

export interface SampleComment {
  id: number;
  author: number;
  day: number;
  parentId: number;
  about: number | null;
  text: string;
}

/** The discussion. A comment shows only once its day has come in the round. */
export const COMMENTS: readonly SampleComment[] = [
  { id: 1, author: 2, day: 0.15, parentId: 0, about: null, text: 'Thank you all for the kickoff call. It was good to put faces to names from so many places.' },
  { id: 2, author: 6, day: 0.3, parentId: 0, about: null, text: 'Do we want one big idea for the Congress, or something small that could really pass?' },
  { id: 3, author: 5, day: 0.5, parentId: 2, about: null, text: 'I would like a big idea with a small step in it that people can start on right away.' },
  { id: 4, author: 17, day: 0.6, parentId: 0, about: 1, text: 'I like this one. Could it say how the assembly would start without changing the Charter?' },
  { id: 5, author: 3, day: 0.8, parentId: 0, about: 1, text: 'Please add something about young members. Most parliaments have very few people our age.' },
  { id: 6, author: 8, day: 1.0, parentId: 0, about: 2, text: 'We talk about future generations all the time in our local group. Someone should have the job of speaking for them.' },
  { id: 7, author: 13, day: 1.3, parentId: 0, about: 3, text: 'In eastern Congo we have seen what it means when the Council cannot agree. Who would decide that a case is serious enough?' },
  { id: 8, author: 15, day: 1.5, parentId: 0, about: 4, text: 'Five million signatures sounds like a lot, but spread over every region it feels fair.' },
  { id: 9, author: 11, day: 1.7, parentId: 8, about: 4, text: 'It works only if people can sign on paper. Many villages near me have no steady connection.' },
  { id: 10, author: 10, day: 1.8, parentId: 0, about: 5, text: 'This is the draft my friends outside the movement understood at once.' },
  { id: 11, author: 1, day: 1.95, parentId: 4, about: 6, text: 'Good point, thank you. I wrote a new version that names Article 22 and adds a member under thirty five.' },
  { id: 12, author: 16, day: 2.3, parentId: 0, about: 7, text: 'Point two is the important one for me. Rules that nobody can inspect are only a wish.' },
  { id: 13, author: 9, day: 2.85, parentId: 7, about: 9, text: 'I changed it so the Secretary-General says when the test is met. Does that answer your question?' },
  { id: 14, author: 12, day: 3.0, parentId: 0, about: 8, text: 'My draft on climate displacement still needs a co-signer. Tell me what you would change and I will work on it.' },
  { id: 15, author: 7, day: 4.1, parentId: 0, about: null, text: 'The draft clinic helped a lot. Reading a draft aloud shows you which sentences nobody will remember.' },
  { id: 16, author: 14, day: 5.4, parentId: 0, about: 2, text: 'For those who asked, the thirty year test is there so that it covers climate and debt but not every small decision.' },
  { id: 17, author: 20, day: 6.6, parentId: 0, about: null, text: 'Last day for writing tomorrow. I am glad that no two drafts say the same thing.' },
];
