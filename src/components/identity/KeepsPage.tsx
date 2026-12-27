import React from 'react';
import { useT } from '../../i18n';
import { CONTACT_EMAIL } from './projectLinks';
import styles from './InfoPage.module.scss';

/**
 * "What Gloki keeps" (council plan, 25 Dec 2026): what is stored, where, and who can read it.
 *
 * EVERY SENTENCE HERE IS CHECKED. The comment beside each names the code that makes it true; when that
 * code changes, change the sentence or take it out. Add none without its reference. `sol/` is
 * src/assets/contracts/sol/; "node" is the node software, https://github.com/ouripoupko/ibc-go.
 *
 * It is not a privacy notice and names no person or organisation. The first and the last line are fixed.
 */
const KeepsPage: React.FC = () => {
  const t = useT();

  const sections: { id: string; title: string; items: string[] }[] = [
    {
      id: 'stored',
      title: t('council.c.keeps.stored', 'What is stored'),
      items: [
        // The agent id: `Member.agent` in sol/GlokiEngageCommunity.sol; `owner` in sol/DigitalAgent.sol.
        t('council.c.keeps.number', 'A number that identifies your account.'),
        // `struct Profile` in sol/DigitalAgent.sol.
        t('council.c.keeps.profile', 'Your profile: the name you chose, your photo, country and language.'),
        // `Details`, `Comment` (a cause is one with a category) and `Proposal` in sol/GlokiEngageInitiative.sol.
        t('council.c.keeps.writing', 'What you write: problems, causes, solutions, comments.'),
        // `Comment` in sol/GlokiEngageInitiative.sol: a pledge, its updates and changes are comments with the
        // categories in services/pathway/pledges.ts.
        t('council.r.keeps.pledges', 'Your pledges on a result, and the updates and changes on them.'),
        // `struct Stake` (`voter`, `country`) in sol/GlokiEngageInitiative.sol; `get_stakes` answers every reader of the
        // issue (`seen(pass)`: in a members-only community its members).
        t('council.r.keeps.agree', 'Which results you agree with, with your country. Anyone who can read the issue can see that.'),
        // `struct Member` (`agent`, `at`) in sol/GlokiEngageCommunity.sol.
        t('council.c.keeps.communities', 'Which communities you belong to, and when you joined.'),
        // Open: `Ballot.voter` and `get_allocations` (any reader of the issue) in sol/GlokiEngageInitiative.sol.
        // Secret: `struct Ballot` in sol/ballot/SecretBallot.sol has no voter, and `cast` never looks at the sender.
        t('council.c.keeps.votes', 'How you voted. In an open vote, anyone who can read the issue can see who voted for what. In a secret vote your ballot carries no name.'),
        // `Verified.vouchers` and `struct Vouch` in sol/GlokiVerification.sol.
        t('council.c.keeps.vouches', 'Who vouched for whom.'),
      ],
    },
    {
      id: 'where',
      title: t('council.c.keeps.where', 'Where it is stored'),
      items: [
        // The profile is deployed on the person's own node: sol/DigitalAgent.sol, `approve_partner`.
        t('council.c.keeps.node', 'On your node, the small server that keeps your account.'),
        // Members join as partners: `joinCommunity` in services/contracts/glokiEngageCommunity.ts; a partner's node
        // holds the contract. An issue takes guests only: `approve_partner` in sol/GlokiEngageInitiative.sol.
        t('council.c.keeps.copies', 'A community is copied to the node of each of its members. An issue is kept on the node of the person who raised it.'),
        // `STORAGE_KEY` in i18n/index.ts; services/drafts.ts (this tab's storage); services/lastSeen.ts and
        // services/homeSeen.ts (what an issue page and home last showed, per person); services/pledgeDue.ts (the day
        // your next pledge update is due, per person); `keyName` in
        // services/contracts/secretBallot.ts. The receipts there (`gloki.ballot.receipts`) hold the choices.
        // All are the browser's own storage for this site.
        t('council.c.keeps.browser', "In this browser: your language, drafts you have not sent, what you last saw (so Gloki can show what changed), when your next pledge update is due, your ballot paper for secret votes, and what you chose in them. Anyone who can use this browser can find it. Clearing the browser's data removes them."),
      ],
    },
    {
      id: 'readers',
      title: t('council.c.keeps.readers', 'Who can read it'),
      items: [
        // Node: docs/keys.md, section 10, "The node's operator can read everything stored on the node". The app sends
        // its texts as they are (`write` in services/ibc.ts); services/crypto/ is not used by the app.
        t('council.c.keeps.operator', 'Whoever runs a node can read what is stored on it. It is not encrypted yet.'),
        // `isPublic: true` for an open community, `false` for a members-only one: `createCommunityOnChain` in
        // services/contracts/glokiEngageCommunity.ts; `insiders` on every read in sol/GlokiEngageCommunity.sol.
        t('council.c.keeps.community', "An open community can be read by anyone who has its link. A members-only community by its members, and by the people who run its members' nodes."),
        // `get_status` answers verified people only; `get_mine` shows the list to a candidate someone has vouched for,
        // and there is a candidate only while fewer than four are verified: sol/GlokiVerification.sol.
        t('council.c.keeps.verifiedList', 'The list of verified people is shown to verified people. While fewer than four people are verified, the person being verified sees it too, once one of them has vouched for that person.'),
      ],
    },
    {
      id: 'undone',
      title: t('council.c.keeps.undone', 'What cannot be undone'),
      items: [
        // Node: docs/open-issues.md, "Recovering an identity whose passkey is lost: future work".
        t('council.c.keeps.passkey', 'A lost passkey cannot be recovered yet.'),
        // `delete_comment` in sol/GlokiEngageInitiative.sol blanks the text in the contract; the node keeps every
        // record of a contract (ibc-go docs/architecture.md, docs/api.md `get_ledger`).
        t('council.c.keeps.record', "What you write in an issue stays in that issue's record, on the node of the person who raised it. You can delete a comment you wrote: it leaves the page, but Gloki has no way to erase it from the record today."),
        // `allocate` in sol/GlokiEngageInitiative.sol; `cast` in sol/ballot/SecretBallot.sol.
        t('council.c.keeps.ballot', 'In the Vote step, a ballot cannot be changed after you send it.'),
      ],
    },
    {
      id: 'not',
      title: t('council.c.keeps.not', 'What Gloki does not do'),
      items: [
        // No advertising or analytics code in src/, index.html or package.json. The app talks to nodes and to its
        // ballot boxes only (services/ibc.ts, services/contracts/secretBallot.ts).
        t('council.c.keeps.noAds', 'No advertising and no tracking of what you do.'),
        // No email address is asked for (`struct Profile`), there is no mail code here or in the node, and no push:
        // no service worker, no Notification API.
        t('council.c.keeps.noMail', 'It sends you no email and no notification.'),
      ],
    },
  ];

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        {/* The title renders in the AppHeader block (D3), or in SignedOutInfo. */}
        <p className={styles.text}>
          {t('council.c.keeps.intro', 'This page says what Gloki stores and who can read it. It is not a privacy notice. A full notice is being written.')}
        </p>

        {sections.map((section) => (
          <section key={section.id} className={styles.block} aria-labelledby={`keeps-${section.id}`}>
            <h2 id={`keeps-${section.id}`} className={styles.blockTitle}>{section.title}</h2>
            <ul className={styles.list}>
              {section.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        ))}

        <p className={styles.text}>
          {t('council.c.keeps.questions', 'Questions, or a request about your data:')}{' '}
          <a className={styles.link} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </div>
    </div>
  );
};

export default KeepsPage;
