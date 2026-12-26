// "Pledges and updates" on a result: every pledge as a row, the reader's own first, and the
// sheets that add to one. Pledges are comments of the issue; `usePledges` holds them for the
// whole page, so the steps, the counts and this list name the same people the same way.
import React, { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { isStanding, pledgesInOrder } from '../../services/pathway/pledges';
import { Button, LoadingState } from '../shared';
import PledgeCard from './PledgeCard';
import UpdateSheet from './UpdateSheet';
import ChangePledgeSheet from './ChangePledgeSheet';
import styles from './pledges.module.scss';

export interface PledgesSectionProps {
  issueId: string;
  communityId: string;
  data: UseMandateResult;
  pledges: UsePledges;
  /** The winning solution's steps, in its own order: a pledge names one by its place. */
  steps: readonly string[];
  /** What the result counts (`data.count.count`); '' when it names nothing. */
  what: string;
}

/** The section's id: home's "your next update" links here. */
const PLEDGES_ID = 'pledges';
const SHOWN = 5;

const PledgesSection: React.FC<PledgesSectionProps> = ({ issueId, data, pledges: held, steps, what }) => {
  const { t } = useI18n();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const { hash } = useLocation();
  const headingId = `${useId()}-heading`;
  const section = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [all, setAll] = useState(false);
  const [sheet, setSheet] = useState<{ kind: 'update' | 'change'; id: string } | null>(null);
  const { pledges, ready, failed, now, nameOf } = held;

  // The browser looked for "#pledges" before the result was read: go there once it is here.
  const wanted = hash === `#${PLEDGES_ID}`;
  const gone = useRef(false);
  useEffect(() => {
    if (!wanted || gone.current || !(ready || failed)) return;
    gone.current = true;
    section.current?.scrollIntoView({ block: 'start' });
  }, [wanted, ready, failed]);

  // "Show all" goes away when pressed: the first row it brought takes the focus.
  useEffect(() => {
    if (all) (list.current?.children[SHOWN] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [all]);

  const ordered = pledgesInOrder(pledges, me);
  const shown = all ? ordered : ordered.slice(0, SHOWN);
  const isMine = (author: string) => !!me && author.toLowerCase() === me.toLowerCase();
  const open = sheet && pledges.find((p) => p.id === sheet.id);
  const closeSheet = () => setSheet(null);

  return (
    <section ref={section} id={PLEDGES_ID} className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>{t('council.r.pledges.heading', 'Pledges and updates')}</h2>

      {failed && (
        <div className={styles.unread}>
          <p className={styles.note}>{t('council.r.pledges.unread', 'The pledges did not load.')}</p>
          <Button variant="secondary" onClick={data.refresh}>{t('common.retry', 'Try again')}</Button>
        </div>
      )}
      {!failed && !ready && <LoadingState />}
      {ready && ordered.length === 0 && <p className={styles.note}>{t('council.r.pledges.none', 'No pledges yet.')}</p>}

      {shown.length > 0 && (
        <ol ref={list} className={styles.list}>
          {shown.map((p) => (
            <PledgeCard
              key={p.id}
              pledge={p}
              nameOf={nameOf}
              personName={held.personName}
              mine={isMine(p.author)}
              isMover={held.isMover}
              steps={steps}
              now={now}
              onUpdate={() => setSheet({ kind: 'update', id: p.id })}
              onChange={() => setSheet({ kind: 'change', id: p.id })}
            />
          ))}
        </ol>
      )}
      {ordered.length > shown.length && (
        <div>
          <Button variant="secondary" onClick={() => setAll(true)}>
            {t('council.r.pledges.showAll', 'Show all {n} pledges', { n: ordered.length })}
          </Button>
        </div>
      )}
      {pledges.some(isStanding) && (
        <p className={styles.note}>
          {held.starterIsMe
            ? t('council.r.pledges.youFollow', 'You follow up on pledges that go quiet.')
            : t('council.r.pledges.follows', '{starter} follows up on pledges that go quiet.', { starter: held.starterOpening })}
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

export default PledgesSection;
