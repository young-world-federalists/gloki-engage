// "Who needs to do what" on a result: the winning solution's steps, each with the pledges made on
// it under it, so that a step is said once; pledges on the result as a whole in a group of their
// own; and the sheets that add to a pledge. Pledges are comments of the issue; `usePledges` holds
// them for the whole page, so the counts and this list name the same people the same way.
//
// Privacy: a pledge stands here as it is shown and as nothing more. Pledges are counted as pledges,
// never as people, and nothing says that two of them are one person's: next to a named one, that
// would tell whose "A member" is. (Under a step each writer's first one comes before anyone's second,
// which the page does not say.) A pledge from an account that is not a member stands apart, folded,
// and counts nowhere.
import React, { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { isStanding, myNextDue, onePerWriterFirst, pledgesInOrder, type Pledge } from '../../services/pathway/pledges';
import { Button, LoadingState, WhyFold } from '../shared';
import PledgeCard from './PledgeCard';
import UpdateSheet from './UpdateSheet';
import ChangePledgeSheet from './ChangePledgeSheet';
import { RESPOND_ID } from './respondId';
import { PLEDGES_ID } from './resultIds';
import styles from './pledges.module.scss';

export interface PledgesSectionProps {
  issueId: string;
  data: UseMandateResult;
  pledges: UsePledges;
  /** The winning solution's steps, in its own order: a pledge names one by its place. */
  steps: readonly string[];
  /** What the result counts (`data.count.count`); '' when it names nothing. */
  what: string;
}

/** Pledges in view under each step, beside the reader's own, which always are: every step keeps in reach. */
const SHOWN = 1;

const PledgesSection: React.FC<PledgesSectionProps> = ({ issueId, data, pledges: held, steps, what }) => {
  const { t } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const { hash } = useLocation();
  const headingId = `${useId()}-heading`;
  const wholeId = `${useId()}-whole`;
  const section = useRef<HTMLElement>(null);
  const [sheet, setSheet] = useState<{ kind: 'update' | 'change'; id: string } | null>(null);
  // Pledges the reader opened a sheet on in this visit: they stay in view when an update ends their quiet.
  const [touched, setTouched] = useState<readonly string[]>([]);
  const { pledges, outside, ready, failed, now, nameOf } = held;
  const isMine = (author: string) => !!me && author.toLowerCase() === me.toLowerCase();

  // The browser looked for "#pledges" before the result was read: go there once it is here, to the
  // reader's own pledge with the next update when they have one.
  const wanted = hash === `#${PLEDGES_ID}`;
  const gone = useRef(false);
  const next = useRef<HTMLLIElement>(null);
  const due = myNextDue(pledges, me);
  const nextId = due === null ? null : pledges.find((p) => isMine(p.author) && isStanding(p) && p.nextDue === due)?.id ?? null;
  useEffect(() => {
    if (!wanted || gone.current || !(ready || failed)) return;
    gone.current = true;
    (next.current ?? section.current)?.scrollIntoView({ block: 'start' });
  }, [wanted, ready, failed]);

  const ordered = pledgesInOrder(pledges, me);
  const onStep = (i: number) => onePerWriterFirst(ordered.filter((p) => p.part === i), me);
  const whole = onePerWriterFirst(ordered.filter((p) => steps[p.part] === undefined), me);
  const open = sheet && [...pledges, ...outside].find((p) => p.id === sheet.id);
  const closeSheet = () => setSheet(null);
  const openSheet = (kind: 'update' | 'change', id: string) => {
    setSheet({ kind, id });
    setTouched((was) => (was.includes(id) ? was : [...was, id]));
  };

  const card = (p: Pledge, level: 3 | 4, isMover: boolean) => (
    <PledgeCard
      key={p.id}
      ref={p.id === nextId ? next : undefined}
      level={level}
      pledge={p}
      nameOf={nameOf}
      personName={held.personName}
      mine={isMine(p.author)}
      isMover={isMover}
      now={now}
      onUpdate={() => openSheet('update', p.id)}
      onChange={() => openSheet('change', p.id)}
    />
  );
  // Whoever follows up on quiet pledges has them in view; for every other reader they stay where they are.
  const inReach = (p: Pledge) => isMine(p.author) || (held.isMover && p.quiet !== null) || touched.includes(p.id);
  const group = (list: Pledge[], labelledBy?: string, level: 3 | 4 = 3) => (
    <PledgeGroup pledges={list} labelledBy={labelledBy} inReach={inReach} card={(p) => card(p, level, held.isMover)} />
  );

  // The gate stands there: whoever may not pledge reads why.
  const toRespond = () => {
    const heading = document.getElementById(RESPOND_ID);
    heading?.scrollIntoView({ block: 'center' });
    heading?.focus({ preventScroll: true });
  };

  return (
    <section ref={section} id={PLEDGES_ID} className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>{t('council.r.steps.heading', 'Who needs to do what')}</h2>

      {steps.length > 0 ? (
        <ol className={styles.steps}>
          {steps.map((step, i) => {
            const list = onStep(i);
            return (
              <li key={i} className={styles.step}>
                <p id={`${headingId}-${i}`} className={styles.stepText}>{step}</p>
                {/* Unread pledges are not "no pledge"; with none at all, one line below says it. */}
                {ready && ordered.length > 0 && (list.length > 0
                  ? group(list, `${headingId}-${i}`)
                  : <p className={`${styles.note} ${styles.screenOnly}`}>{t('council.r.steps.noPledge', 'No pledge yet')}</p>)}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.note}>{t('pathway.mandate.stepsNone', 'Its writer listed no steps.')}</p>
      )}

      {whole.length > 0 && (
        <div className={`${styles.whole} ${styles.screenOnly}`}>
          <h3 id={wholeId} className={styles.heading}>{t('council.r.steps.whole', 'For the result as a whole')}</h3>
          {group(whole, wholeId, 4)}
        </div>
      )}

      {failed && (
        <div className={`${styles.unread} ${styles.screenOnly}`}>
          <p className={styles.note}>{t('council.r.pledges.unread', 'The pledges did not load.')}</p>
          <Button variant="secondary" onClick={data.refresh}>{t('common.retry', 'Try again')}</Button>
        </div>
      )}
      {!failed && !ready && <div className={styles.screenOnly}><LoadingState /></div>}
      {ready && ordered.length === 0 && (
        <div className={`${styles.row} ${styles.screenOnly}`}>
          <p className={styles.note}>{t('council.r.pledges.none', 'No pledges yet.')}</p>
          <button type="button" className={styles.textButton} onClick={toRespond}>{t('council.r.pledges.toAct', 'Make the first pledge')}</button>
        </div>
      )}

      <div className={styles.notes}>
        {steps.length > 0 && (
          <p className={styles.note}>
            {t('council.r.steps.outside', 'Steps that name someone outside the community are asks. They have not answered in Gloki.')}
          </p>
        )}
        {pledges.some(isStanding) && (
          <p className={`${styles.note} ${styles.screenOnly}`}>
            {held.starterIsMe
              ? t('council.r.pledges.youFollow', 'You follow up on pledges that go quiet.')
              : t('council.r.pledges.follows', '{starter} follows up on pledges that go quiet.', { starter: held.starterOpening })}
          </p>
        )}
        <p className={`${styles.note} ${styles.screenOnly}`}>
          {t('council.r.orgs.line', 'Organisations cannot pledge yet.')}
        </p>
      </div>
      {outside.length > 0 && (
        <div className={styles.screenOnly}>
          <WhyFold label={t('council.r.pledges.outside', 'Pledges from accounts that are not members ({n})', { n: outside.length })}>
            <p className={styles.note}>{t('council.r.pledges.outsideNote', 'They are not counted anywhere.')}</p>
            <ol className={styles.list}>{pledgesInOrder(outside, me).map((p) => card(p, 3, false))}</ol>
          </WhyFold>
        </div>
      )}
      {/* Paper leaves the group, and a pledge changes: it has their number and nobody's name. */}
      {ready && (
        <p className={styles.paperOnly}>
          {t('council.r.print.pledges', 'Open pledges when this was printed: {n}. Names and updates are on the page of this result.', {
            n: pledges.filter(isStanding).length,
          })}
        </p>
      )}

      {open && sheet?.kind === 'update' && (
        <UpdateSheet
          issueId={issueId}
          pledge={open}
          name={nameOf(open, { midSentence: true })}
          forOther={!isMine(open.author)}
          what={what}
          membersOnly={held.membersOnly}
          onClose={closeSheet}
          onSend={(value) => held.sendUpdate(open.id, value)}
        />
      )}
      {open && sheet?.kind === 'change' && (
        <ChangePledgeSheet
          issueId={issueId}
          pledge={open}
          now={now}
          membersOnly={held.membersOnly}
          onClose={closeSheet}
          onSend={(value) => held.sendChange(open.id, value)}
        />
      )}
    </section>
  );
};

interface PledgeGroupProps {
  /** In the order they are shown, the reader's own first. */
  pledges: Pledge[];
  labelledBy?: string;
  /** Always in view: the reader's own, and what they look after. */
  inReach: (p: Pledge) => boolean;
  card: (p: Pledge) => React.ReactNode;
}

/** The pledges of one step: the first and those in the reader's reach, the others behind one row that says how many. */
const PledgeGroup: React.FC<PledgeGroupProps> = ({ pledges, labelledBy, inReach, card }) => {
  const { tn } = useI18n();
  const list = useRef<HTMLOListElement>(null);
  const [all, setAll] = useState(false);
  const first = pledges.filter((p, i) => i < SHOWN || inReach(p));
  // A row that hides one pledge takes as much room as the pledge.
  const inView = pledges.length - first.length > 1 ? first : pledges;
  const hidden = pledges.length - inView.length;

  // The row goes away when pressed: the first pledge it brought takes the focus.
  const firstNew = useRef(0);
  useEffect(() => {
    if (all) (list.current?.children[firstNew.current] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [all]);

  return (
    <div className={styles.screenOnly}>
      <ol ref={list} className={styles.list} aria-labelledby={labelledBy}>
        {(all ? pledges : inView).map(card)}
      </ol>
      {!all && hidden > 0 && (
        <button
          type="button"
          className={styles.textButton}
          aria-describedby={labelledBy}
          onClick={() => {
            firstNew.current = inView.length;
            setAll(true);
          }}
        >
          {tn('council.r.pledges.more', hidden, { one: 'Show {n} more pledge', other: 'Show {n} more pledges' }, { n: hidden })}
        </button>
      )}
    </div>
  );
};

export default PledgesSection;
