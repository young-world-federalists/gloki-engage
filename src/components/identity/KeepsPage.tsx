import React from 'react';
import { useT } from '../../i18n';
import { CONTACT_EMAIL } from './projectLinks';
import { pushOffered } from '../../services/push/config';
import { hasPeople } from '../../features';
import styles from './InfoPage.module.scss';

/**
 * "What Gloki keeps" (council plan, 25 Dec 2026): what is stored, where, and who can read it.
 *
 * EVERY SENTENCE HERE IS CHECKED. The comment beside each names the code that makes it true; when that
 * code changes, change the sentence or take it out. Add none without its reference. `sol/` is
 * src/assets/contracts/sol/; "node" is the node software, https://github.com/ouripoupko/ibc-go.
 *
 * It is not a privacy notice and names no person or organisation. The first and the last line are fixed.
 * What concerns public pages and messages stands behind `hasPeople`: a build without them says nothing
 * of them, and one with them must not keep a sentence they make untrue.
 */
const KeepsPage: React.FC = () => {
  const t = useT();
  // Whether this build has a notification server (services/push/config.ts).
  const push = pushOffered();
  const pages = hasPeople('profiles');
  const messages = hasPeople('messages');
  /** A sentence only where the build has the part it speaks of. */
  const when = (part: boolean, sentence: string): string[] => (part ? [sentence] : []);

  const sections: { id: string; title: string; items: string[] }[] = [
    {
      id: 'stored',
      title: t('council.c.keeps.stored', 'What is stored'),
      items: [
        // The agent id: `Member.agent` in sol/GlokiEngageCommunity.sol; `owner` in sol/DigitalAgent.sol.
        t('council.c.keeps.number', 'A number that identifies your account.'),
        // `struct Profile` in sol/DigitalAgent.sol.
        t('council.c.keeps.profile', 'Your profile: the name you chose, your photo, country and language.'),
        // `set_page` in sol/PersonCard.sol.
        ...when(pages, t('people.keeps.page', 'Your public page, if you add one: a few lines about you and your links.')),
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
        // `struct Msg` (`sender`, `at`, `envelope`) in sol/Conversation.sol and `Intro` in sol/Inbox.sol; the text
        // is encrypted first: services/messages/inner.ts and crypto.ts.
        ...when(messages, t('people.keeps.sent', 'Messages and message requests you send, encrypted before they leave your phone, with who sent them and when.')),
        // `put_notes` in sol/PersonCard.sol; `sealNotes` in services/messages/crypto.ts.
        ...when(messages, t('people.keeps.blocks', 'Whom you blocked and whose requests you deleted, encrypted.')),
        // sol/Backup.sol, filled by services/messages/copy.ts only after the choice in SaveCode.tsx or the settings.
        ...when(messages, t('people.keeps.backup', 'An encrypted copy of your messages, if you chose to keep one.')),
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
        // `Inbox` is deployed by its owner and `Conversation` by the person who accepts, each on their own node
        // (`turnOn` and `accept` in services/messages/engine.ts); neither takes partners.
        ...when(messages, t('people.keeps.where', 'A message request is kept on the node of the person it is for. A conversation is kept on the node of the person who accepted it.')),
        // `STORAGE_KEY` in i18n/index.ts; services/drafts.ts (this tab's storage); services/lastSeen.ts and
        // services/homeSeen.ts (what an issue page and home last showed, per person); services/countSeen.ts (whose count was seen out); services/pledgeDue.ts (the day
        // your next pledge update is due, per person); `keyName` in
        // services/contracts/secretBallot.ts. The receipts there (`gloki.ballot.receipts`) hold the choices.
        // All are the browser's own storage for this site.
        t('council.c.keeps.browser', "In this browser: your language, drafts you have not sent, what you last saw (so Gloki can show what changed), when your next pledge update is due, your ballot paper for secret votes, and what you chose in them. Anyone who can use this browser can find it. Clearing the browser's data removes them."),
        // Starred and hidden: store/slices/preferencesSlice.ts, a list for each person, which signing out leaves.
        // Node addresses: `serverUrlHistory` in pages/LoginPage.tsx, written after a sign-in and never removed.
        // Asked to join: `gloki.askedToJoin` and `gloki.knockedToJoin` (person, community, the inviter's door) in
        // utils/inviteMessage.ts, taken off the list by `noteAskedToJoin` when the join is through; signing out leaves them.
        // The invitation, its key included: `rememberInvite` in utils/inviteMessage.ts; `forgetInvite` runs when the
        // person joins and in `logout` (contexts/AuthContext.tsx). Its address in the tab's history: utils/inviteHistory.ts,
        // which `logout` tells; the random number is `gloki.lastSignOut` there. The browser's own list of visited pages is out of any site's reach.
        t('council.c.keeps.browserMore', 'This browser also keeps the communities you starred, hid or asked to join, the addresses of the nodes you signed in on, and an invitation you opened and have not used yet. Signing out removes the invitation, not the rest. A random number, changed at each sign-out, keeps the Back button from opening an earlier invitation again. The invitation’s link can stay in your browser’s own history, which Gloki cannot clear.'),
        // `register` and `wipe` in services/push/device.ts; the 60 days are tools/push-relay's.
        ...(push ? [t('council.j.keeps.stored', "If you turn notifications on: a notification server keeps this device's notification address and which of your communities it listens for, until you turn them off or for 60 days. This browser then also keeps the names of your communities and their issues, for the notices.")] : []),
        // services/messages/store.ts (IndexedDB `gloki-messages`); signing out leaves it, `forgetHere`
        // (components/messages/MessagesSettings.tsx) removes it.
        ...when(messages, t('people.keeps.browser', 'If you turn on messages, this browser also keeps the messages you sent and opened here, your message keys, the names and keys of the people you write to, and what is waiting to go. Someone who holds your unlocked phone can read them. Signing out does not remove them. Message settings can.')),
      ],
    },
    {
      id: 'readers',
      title: t('council.c.keeps.readers', 'Who can read it'),
      items: [
        // Node: docs/keys.md, section 10, "The node's operator can read everything stored on the node". The app sends
        // its texts as they are (`write` in services/ibc.ts); services/crypto/ is not used by the app.
        // With messages, their words and the notes are the exception: services/messages/crypto.ts.
        messages
          ? t('people.keeps.operator', 'Whoever runs a node can read what is stored on it, except the words of messages and your block list. The rest is not encrypted yet.')
          : t('council.c.keeps.operator', 'Whoever runs a node can read what is stored on it. It is not encrypted yet.'),
        // `introduce` in sol/Inbox.sol and `send` in sol/Conversation.sol keep the sender, the time and the
        // length of each envelope in the open; `padding` in services/messages/crypto.ts hides the exact length.
        ...when(messages, t('people.keeps.traffic', 'The servers cannot open your messages, but they can see who writes to whom, when, and about how long a message is.')),
        // `get_card` in sol/PersonCard.sol answers anyone (the key record says messages are on); a guest of an
        // Inbox is sent an event for each record (sol/Inbox.sol, `approve_guest`).
        // Any signed-in agent may be a guest of an Inbox (`approve_guest`): not only people in a shared community.
        ...when(messages, t('people.keeps.takes', 'Anyone who can find your profile can see that you take messages, and can see when someone leaves you a request, not who.')),
        // A conversation is read through its host's node, signed by the reader: at each app start
        // (`takeInAll`) and when the page is open (`readConversation`), services/messages/engine.ts.
        ...when(messages, t('people.keeps.opens', 'The server that keeps a conversation can see when you open Gloki and when you open that conversation.')),
        // `got` in the message, services/messages/inner.ts. There is no read mark.
        ...when(messages, t('people.keeps.got', 'A message you send tells the other person how far you have received theirs. It never says whether you read them.')),
        // components/messages/ReportSheet.tsx: a `mailto:` to CONTACT_EMAIL with the chosen texts.
        ...when(messages, t('people.keeps.report', 'If you report messages, you send their words as readable text, by email, to the Gloki volunteers.')),
        // `get_profile` in sol/DigitalAgent.sol asks for nothing, and the contract is public.
        ...when(pages, t('people.keeps.profileReaders', 'Anyone who has the address of your profile can read your name, photo, country and language, without signing in.')),
        // `get_card` in sol/PersonCard.sol; the card is deployed public (services/contractSources.ts).
        ...when(pages, t('people.keeps.pageReaders', 'Your public page is not private: your server shows it to anyone who asks for it, without signing in.')),
        // `isPublic: true` for an open community, `false` for a members-only one: `createCommunityOnChain` in
        // services/contracts/glokiEngageCommunity.ts; `insiders` on every read in sol/GlokiEngageCommunity.sol.
        t('council.c.keeps.community', "An open community can be read by anyone who has its link. A members-only community by its members, and by the people who run its members' nodes."),
        // `get_status` answers verified people only; `get_mine` shows the list to a candidate someone has vouched for,
        // and there is a candidate only while fewer than four are verified: sol/GlokiVerification.sol.
        t('council.c.keeps.verifiedList', 'The list of verified people is shown to verified people. While fewer than four people are verified, the person being verified sees it too, once one of them has vouched for that person.'),
        // The relay holds registrations by mailbox and sees sends; messages are sealed (services/push/seal.ts) with a
        // key it never gets, and it encrypts them to each device (tools/push-relay).
        ...(push ? [
          t('council.j.keeps.readers', "Whoever runs the notification server can see which devices share a community and when a message goes out and when a vote is due to close, not what the message says. Apple, Google or your browser's maker sees that this device got one."),
          // Where the relay is installed: docs/PUSH.md, "Where the relay runs". Take it out if the relay moves.
          t('council.j.keeps.machine', "The notification server runs on the same computer as one of Gloki's nodes and one of its ballot boxes. Whoever runs that computer could compare the times and network addresses each of them sees."),
          // `afterIssueWrite` and `afterIssueCreated` in services/push/onWrite.ts; services/push/send.ts sends it
          // whether or not the sender's own switch is on, and names no one. It sends `except` (the sender's own registration),
          // and its gap and scheduled time differ by kind of message.
          t('council.j.keeps.sends', 'When you raise an issue, add a solution or run a vote in a members-only community, your browser tells the notification server to send a notice. It is not told your name or what you wrote. It sees your network address, and which registered device is yours if notifications are on, and can often guess what kind of step you took.'),
        ] : []),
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
        // `set_page` in sol/PersonCard.sol overwrites; the node keeps every record.
        ...when(pages, t('people.keeps.pageHidden', 'You can hide your public page. Your server keeps the old text in its records, and copies people saved stay.')),
        // The root is in this browser and in the code only: services/messages/store.ts, `openWithCode` and
        // `startAgain` in services/messages/engine.ts. What comes back: `restoreCopy` in services/messages/copy.ts.
        ...when(messages, t('people.keeps.code', 'On a new phone or browser, your old messages come back only from a copy you chose to keep, and only with your message code.')),
        // `block` in services/messages/engine.ts writes the own card only.
        ...when(messages, t('people.keeps.block', 'A block hides a person from you. It does not hide you from them or remove what they sent.')),
        // Neither sol/Inbox.sol nor sol/Conversation.sol removes what a node has recorded.
        ...when(messages, t('people.keeps.copy', 'Nothing can be deleted from the records of a server, and the person you write to can copy what you send.')),
      ],
    },
    {
      id: 'not',
      title: t('council.c.keeps.not', 'What Gloki does not do'),
      items: [
        // No advertising or analytics code in src/, index.html or package.json. The app talks to nodes and to its
        // ballot boxes only (services/ibc.ts, services/contracts/secretBallot.ts).
        t('council.c.keeps.noAds', 'No advertising and no tracking of what you do.'),
        // No email address is asked for (`struct Profile`) and there is no mail code here or in the node. Push exists
        // only in a build with a notification server, and only after `turnOn` in services/push/device.ts.
        push
          ? t('council.j.keeps.noMail', 'It sends you no email. It sends notifications only if you turn them on.')
          : t('council.c.keeps.noMail', 'It sends you no email and no notification.'),
        // docs/MESSAGES.md, the limits; services/crypto/README.md: not reviewed.
        ...when(messages, t('people.keeps.unchecked', 'The encryption code for messages comes from Matrix. No outside expert has checked how Gloki uses it yet, and you also have to trust your phone, your own server and this website.')),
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
