import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, MessageCircle, PenLine } from 'lucide-react';
import { Badge, Button, Card, EmptyState } from '../../shared';
import { listComments, listDrafts, paths, rules, type Draft, type Signer as SignerType } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useI18n } from '../../../i18n';
import { Countdown, FlagStrip, LoadState, Section, whenText } from '../shared';
import Closed from './Closed';
import Signer from './Signer';
import Standing from './Standing';
import { cosignedEarlier, readKept, savedTwin, standingDrafts, useKeptName, useRoundList, useWritingOpen, useMe } from './writing';
import styles from './write.module.scss';

const NAMES_SHOWN = 3;

/** The round's current drafts in the order of first writing, never ranked, and the way to add one. */
const DraftsList: React.FC = () => {
  const { t, locale } = useI18n();
  const { ref: address, round, ballots } = useRound();
  const open = useWritingOpen();
  const drafts = useRoundList(listDrafts);
  const { minCosigners, joinBy } = round.settings;

  let rule: string;
  if (minCosigners === 0) rule = t('pilot.write.rule.none', 'Every draft goes on the ballot, in the order the drafts were started.');
  else if (minCosigners === 1) rule = t('pilot.write.rule.one', 'A draft goes on the ballot when at least one other member co-signs it. The ballot keeps the order the drafts were started in.');
  else rule = t('pilot.write.rule.many', 'A draft goes on the ballot when at least {n} other members co-sign it. The ballot keeps the order the drafts were started in.', { n: minCosigners });

  return (
    <Section title={t('pilot.write.list.title', 'Draft resolutions')}>
      {open ? (
        <div className={styles.intro}>
          <p>{rule}</p>
          <p className={styles.meta}>
            <Countdown className={styles.strong} prefix={t('pilot.write.closes', 'Writing closes')} to={joinBy} />
            {', '}{whenText(joinBy, locale)}
          </p>
        </div>
      ) : (
        <Closed>{t('pilot.write.list.frozen', 'This list is now frozen for the vote. You can still read every draft.')}</Closed>
      )}
      <LoadState state={drafts} message={t('pilot.write.list.loading', 'Loading the drafts…')}>
        {(all) => {
          const current = standingDrafts(all, open ? null : ballots?.approval?.draftIds ?? null);
          return (
            <>
              {current.length === 0 && (
                <EmptyState
                  compact
                  icon={<PenLine size={48} aria-hidden />}
                  title={open ? t('pilot.write.list.empty.title', 'No drafts yet') : t('pilot.write.list.emptyClosed.title', 'No drafts were written')}
                  message={open
                    ? t('pilot.write.list.empty.body', 'Someone has to begin, and it can be you. A rough draft is enough: you can revise it, and others will help.')
                    : t('pilot.write.list.emptyClosed.body', 'Writing closed before anyone added a draft. Ask the organizer what happens next.')}
                />
              )}
              {open && <Add drafts={all} />}
              <TalkLink to={paths.roundPath(address, 'talk')} />
              {current.length > 0 && (
                <>
                  <Together drafts={current} />
                  <ul className={styles.list}>
                    {current.map((draft) => <DraftCard key={draft.rootId} draft={draft} all={all} open={open} />)}
                  </ul>
                </>
              )}
            </>
          );
        }}
      </LoadState>
    </Section>
  );
};

/** "Write a draft", or why not. */
const Add: React.FC<{ drafts: Draft[] }> = ({ drafts }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { ref: address, round: { settings } } = useRound();
  const me = useMe();
  const kept = readKept(useKeptName('new'));
  const most = settings.maxDraftsPerPerson;
  if (!rules.mayAddDraft(drafts, me, settings)) {
    return (
      <p className={styles.meta}>
        {most === 1
          ? t('pilot.write.list.fullOne', 'You have written your draft. This round allows one each. You can still revise yours.')
          : t('pilot.write.list.full', 'You have {n} drafts, the most this round allows. You can still revise them.', { n: most })}
      </p>
    );
  }
  return (
    <Button size="lg" fullWidth leftIcon={<PenLine size={18} />} onClick={() => navigate(paths.roundPath(address, 'draft/new'))}>
      {kept && !savedTwin(drafts, me, kept) ? t('pilot.write.list.continue', 'Continue your draft') : t('pilot.write.list.add', 'Write a draft')}
    </Button>
  );
};

/** Everyone whose name stands on a current draft, once each, as countries. */
const Together: React.FC<{ drafts: Draft[] }> = ({ drafts }) => {
  const { t } = useI18n();
  const people = new Map<string, { country: string }>();
  for (const d of drafts) {
    for (const p of [{ agent: d.author, country: d.country }, ...d.cosigners]) people.set(p.agent.toLowerCase(), p);
  }
  return (
    <div className={styles.together}>
      <p className={styles.meta}>{t('pilot.write.list.together', 'These drafts carry the names of')}</p>
      <FlagStrip people={[...people.values()]} compact />
    </div>
  );
};

const DraftCard: React.FC<{ draft: Draft; all: Draft[]; open: boolean }> = ({ draft, all, open }) => {
  const { t } = useI18n();
  const { ref: address } = useRound();
  const me = useMe();
  const mine = rules.sameAgent(draft.author, me);
  return (
    <Card as="li" interactive className={styles.card}>
      <h3 className={styles.cardTitle} dir="auto">
        <Link className={styles.cardLink} to={paths.roundPath(address, `draft/${draft.id}`)}>{draft.title}</Link>
      </h3>
      <p className={styles.by}>
        <span className={styles.meta}>{t('pilot.write.by', 'Written by')}</span>
        <Signer agent={draft.author} name={draft.authorName} country={draft.country} size="sm" />
        {mine && <Badge tone="primary">{t('pilot.write.yours', 'Your draft')}</Badge>}
      </p>
      <p className={styles.preview} dir="auto">{draft.body}</p>
      <Cosigners people={draft.cosigners} me={me} />
      <Standing draft={draft} />
      {open && cosignedEarlier(all, draft, me) && (
        <p className={styles.again}>{t('pilot.write.list.again', 'You co-signed an earlier version. The text has changed since.')}</p>
      )}
    </Card>
  );
};

/** The names in one row: the reader first, then a few, then how many more. */
const Cosigners: React.FC<{ people: SignerType[]; me: string }> = ({ people, me }) => {
  const { t } = useI18n();
  if (people.length === 0) return null;
  const isMe = (p: SignerType) => rules.sameAgent(p.agent, me);
  const ordered = [...people.filter(isMe), ...people.filter((p) => !isMe(p))];
  // "and 1 more" takes the room of the name it hides.
  const shown = ordered.length === NAMES_SHOWN + 1 ? ordered : ordered.slice(0, NAMES_SHOWN);
  const more = ordered.length - shown.length;
  return (
    <p className={styles.names}>
      <span className={styles.meta}>{t('pilot.write.cosignedBy', 'Co-signed by')}</span>
      {shown.map((p) => <Signer key={p.agent} {...p} size="sm" />)}
      {more > 0 && <span className={styles.meta}>{t('pilot.write.more', 'and {n} more', { n: more })}</span>}
    </p>
  );
};

/** The way to the discussion. The number is left out when it cannot be read; the link still works. */
const TalkLink: React.FC<{ to: string }> = ({ to }) => {
  const { t } = useI18n();
  const { data } = useRoundList(listComments);
  const n = data?.length;
  return (
    <Link to={to} className={styles.talk}>
      <MessageCircle size={20} aria-hidden />
      <span className={styles.talkWords}>
        <span className={styles.strong}>{t('pilot.write.talk.title', 'Discussion')}</span>
        {n !== undefined && (
          <span className={styles.meta}>
            {n === 0 ? t('pilot.write.talk.zero', 'No comments yet') : n === 1 ? t('pilot.write.talk.one', '1 comment') : t('pilot.write.talk.count', '{n} comments', { n })}
          </span>
        )}
      </span>
      <ChevronRight size={20} aria-hidden className={styles.chevron} />
    </Link>
  );
};

export default DraftsList;
