import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useDemoLink } from '../../hooks/useDemoMode';
import { useListRereads } from '../../hooks/useListRereads';
import { useCountPending } from '../../hooks/useCountPending';
import { useVoters } from '../../hooks/useVoters';
import { useAppSelector } from '../../store/hooks';
import type { ListedStep } from '../../services/pathway/listRereads';
import { isAmong } from '../../services/pathway/voters';
import { useNowNextLine } from './nowNext/useNowNextLine';
import { formatTimeAgo } from '../../utils/formatTimeAgo';
import { msgText } from '../../services/pathway/progressMessages';
import type { IssueCardProps, Step } from '../../types/pathway';
import { stageLabel } from '../community/stageMeta';
import { cardSteps } from './IssueCard.facts';
import { useIssueCardFacts } from './IssueCard.counts';
import { issueLinkState, issuePath } from './IssueCard.links';
import { rememberFeedSpot } from './IssueCard.scroll';
import styles from './IssueCard.module.scss';

// Cards start their reads this far before they scroll into view.
const NEAR = '300px 0px';

/**
 * A new issue's step is read again until its dates are in (useListRereads; a vote's close is the list's own
 * to watch, useCloseWatch). Whether it is a pilot round, which has no steps.
 */
function useListedStep(id: string, createdAt: number | undefined, listed: boolean): { round: boolean } {
  const stage = useAppSelector((s) => s.communities.initiativeStages[id]);
  const short = useAppSelector((s) => s.communities.initiativeShort[id]);
  const round = useAppSelector((s) => s.communities.initiativeRounds[id]);
  useListRereads(useMemo(
    (): ListedStep[] => (listed ? [{ id, createdAt, stage, short, round }] : []),
    [listed, id, createdAt, stage, short, round],
  ));
  return { round: listed && round === true };
}

/** True once the element has come near the screen; it stays true. */
function useSeen(ref: React.RefObject<Element | null>, watch: boolean): boolean {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!watch || seen || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: NEAR },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, watch, seen]);
  return seen;
}

/** The meta line's count for the step, as a fragment ("4 causes"); '' when there is none to show. */
function countText(
  tn: ReturnType<typeof useI18n>['tn'],
  step: Step,
  n: number | null,
  canVote: number | null | undefined,
  short: boolean,
): string {
  if (n === null) return '';
  switch (step) {
    case 'problem':
      if (short) return n > 0 ? tn('council.p.card.matters', n, { one: 'It matters to 1 member', other: 'It matters to {n} members' }) : '';
      return n > 0 ? tn('pathway.feed.seconded', n, { one: 'Seconded by 1 member', other: 'Seconded by {n} members' }) : '';
    case 'discussion':
      return n > 0 ? tn('pathway.feed.causes', n, { one: '1 cause', other: '{n} causes' }) : '';
    case 'proposals':
      return n > 0 ? tn('pathway.feed.solutions', n, { one: '1 solution', other: '{n} solutions' }) : '';
    case 'vote':
      if (typeof canVote === 'number' && canVote > 0) {
        return tn('pathway.feed.votedOf', n, { one: '{n} of {v} voted', other: '{n} of {v} voted' }, { v: canVote });
      }
      return n > 0 ? tn('pathway.feed.voted', n, { one: '1 person voted', other: '{n} people voted' }) : '';
    case 'mandate':
      return n > 0 ? tn('pathway.feed.backers', n, { one: '1 person agrees with the result', other: '{n} people agree with the result' }) : '';
  }
}

/** The card's last row for this reader: what they can do, else what comes next, else the card's own line. */
const ReaderLine: React.FC<{ issueId: string; communityId: string; fallback: string | null; id: string }> = ({
  issueId,
  communityId,
  fallback,
  id,
}) => {
  const text = useNowNextLine(issueId, communityId) ?? fallback;
  if (!text) return null;
  return (
    <div className={styles.last}>
      <span id={id} className={styles.lastWords}>{text}</span>
      <ArrowRight size={18} aria-hidden="true" className={styles.arrow} />
    </div>
  );
};

/**
 * An issue in a feed (community page, stage feeds, home): one link to its page.
 * Step line, title, two lines of its text, one meta line, and the reader's
 * line at the bottom. No chips, strip or pills, and no control inside. Reads
 * nothing until it comes near the screen, then at most the overview and one
 * count (IssueCard.counts.ts).
 */
const IssueCard: React.FC<IssueCardProps> = ({
  issueId,
  communityId,
  host,
  agent,
  title,
  text,
  stage,
  meta,
  nowLine,
  communityName,
  createdAt,
  canVote,
  stepKnown = true,
  sample = false,
  starred = false,
  headingLevel = 3,
  short = false,
}) => {
  const { t, tn } = useI18n();
  const demoLink = useDemoLink();
  const ref = useRef<HTMLElement | null>(null);
  const seen = useSeen(ref, !sample && stepKnown);
  const { round } = useListedStep(issueId, createdAt, !sample);
  const facts = useIssueCardFacts(issueId, stepKnown && !sample ? stage : null, seen && !sample, short === true);
  // "7 of 12 voted": who may vote (hooks/useVoters.ts), from the community's members and rules (no read of its own
  // beyond the community's rules and members' trust, shared by every card of the community).
  const atVote = stage === 'vote' && stepKnown && seen && !sample && canVote == null;
  const voters = useVoters(atVote ? issueId : undefined, atVote ? communityId : undefined);
  // A members vote counts the ballots of the people on its list alone.
  const voted = voters.who === 'members' ? (voters.ids && facts.voters ? facts.voters.filter((id) => isAmong(voters.ids, id)).length : null) : facts.count;
  const ids = useId();
  const titleId = `${ids}-title`;
  const stepId = `${ids}-step`;
  const metaId = `${ids}-meta`;
  const lastId = `${ids}-last`;

  const shownTitle = title || t('community.untitled', 'Untitled issue');
  // Not known yet, or not readable (null): no bars and no number, so no card shows five steps and then three.
  // A pilot round stays at the first stage for good and has no steps: it is named, without a number or a count.
  const steps = cardSteps(stage, stepKnown && !round ? short : null);
  const stageName = round ? t('council.f.issue.round', 'Round') : stageLabel(stage, short === true, t);
  // A closed secret vote whose ballots may still be being opened is not called a result yet.
  const pending = useCountPending(issueId);
  const counting = stage === 'mandate' && stepKnown ? pending : null;
  const stepLine = counting
    ? t('council.v.countingTitle', 'Voting has closed')
    : steps.number === null
    ? stageName
    : short
    ? t('council.p.step.card', '{stage} · step {n} of 3', { stage: stageName, n: steps.number })
    : t('pathway.feed.step', '{stage} · step {n} of 5', { stage: stageName, n: steps.number });
  const parts = [
    communityName ?? '',
    meta,
    round ? '' : countText(tn, stage, atVote ? voted : facts.count, canVote ?? voters.ids?.length ?? null, short === true),
    createdAt ? formatTimeAgo(t, createdAt) : '',
  ].filter(Boolean);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  // The reader's line (useNowNextLine), read once the card is near; else this card's own line after an
  // open vote. A caller's `nowLine` takes its place. Not at the Mandate, where it has nothing to say.
  const afterVote = facts.afterVote ? msgText(t, tn, facts.afterVote) : null;
  const ownLine = nowLine === undefined && seen && stepKnown && stage !== 'mandate';
  const countLine = counting === 'counting'
    ? t('council.v.listCountingLine', 'The result shows once the ballots are counted.')
    : counting && t('council.v.listClosedLine', 'Open it to see if the result is out.');
  const last = nowLine ?? countLine ?? afterVote;

  const body = (
    <>
      <p id={stepId} className={styles.step}>
        {steps.bars.length > 0 && (
          <span className={styles.segments} aria-hidden="true">
            {steps.bars.map((on, i) => (
              <span key={i} className={on ? styles.done : styles.todo} />
            ))}
          </span>
        )}
        {stepKnown ? <span>{stepLine}</span> : <span className={styles.waiting} />}
      </p>
      <Heading id={titleId} className={styles.title}>{shownTitle}</Heading>
      {text && <p className={styles.text}>{text}</p>}
      {parts.length > 0 && (
        <p id={metaId} className={styles.meta}>
          {starred && communityName && (
            <Star size={12} className={styles.star} aria-label={t('home.starred', 'Starred community')} />
          )}
          {parts.map((part, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              <span className={styles.part}>{part}</span>
            </React.Fragment>
          ))}
        </p>
      )}
    </>
  );

  if (sample) {
    return (
      <article className={`${styles.card} ${styles.sample}`} aria-labelledby={titleId}>
        <div className={styles.body}>{body}</div>
      </article>
    );
  }

  return (
    <Link
      ref={(el) => {
        ref.current = el;
      }}
      to={demoLink(issuePath(host, agent, communityId, issueId))}
      state={issueLinkState(issueId, title, text, createdAt)}
      className={styles.card}
      data-issue-card={issueId}
      aria-labelledby={titleId}
      aria-describedby={[stepKnown ? stepId : '', parts.length > 0 ? metaId : '', last || ownLine ? lastId : ''].filter(Boolean).join(' ') || undefined}
      onClick={(e) => rememberFeedSpot(issueId, e.currentTarget)}
    >
      <div className={styles.body}>{body}</div>
      {ownLine ? (
        <ReaderLine issueId={issueId} communityId={communityId} fallback={afterVote} id={lastId} />
      ) : last && (
        <div className={styles.last}>
          <span id={lastId} className={styles.lastWords}>{last}</span>
          <ArrowRight size={18} aria-hidden="true" className={styles.arrow} />
        </div>
      )}
    </Link>
  );
};

export default IssueCard;
