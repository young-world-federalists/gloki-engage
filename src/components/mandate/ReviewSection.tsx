// "Review": the day the result is looked at again, six months after the vote closed unless an
// author moved it, earlier or later. From that day on the authors can start a follow-up issue from here.
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, DiscardDraftDialog, Modal, WhyFold } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { usePersonNames } from '../../hooks/usePersonNames';
import { usePledgeForm } from '../../hooks/usePledgeForm';
import { dayOf, dayWords } from '../../services/pathway/pledges';
import { newReviewDate, reviewDayMax, reviewOf, voteClosedAt, type ReviewChange, type ReviewDate } from '../../services/pathway/resultDates';
import { saveIssueProperty } from '../../services/contracts/pledges';
import { coded } from '../../services/errorText';
import { Field } from './PledgeFields';
import { dayAfter } from './pledgeDays';
import { REVIEW_ID } from './resultIds';
import styles from './result.module.scss';

const NO_CHANGES: ReviewChange[] = [];

interface ReviewSectionProps {
  issueId: string;
  communityId: string;
  data: UseMandateResult;
  pledges: UsePledges;
}

const ReviewSection: React.FC<ReviewSectionProps> = ({ issueId, communityId, data, pledges }) => {
  const { t, tn, locale } = useI18n();
  const [moving, setMoving] = useState(false);
  const { record, properties } = data;
  const closed = record ? voteClosedAt(record.closesAt, record.ending?.at ?? null) : null;
  const review = useMemo(() => reviewOf(properties, closed), [properties, closed]);
  const day = (d: string) => dayWords(d, locale, pledges.now);
  const due = review !== null && dayOf(pledges.now) >= review.on;
  const changes = review?.changes ?? NO_CHANGES;
  const nameOf = usePersonNames(useMemo(() => changes.map((c) => c.by).filter(pledges.movesIssue), [changes, pledges.movesIssue]), communityId);
  const changed = (c: ReviewChange): string => {
    const words = { name: nameOf(c.by, { midSentence: true }), date: day(dayOf(Date.parse(c.setAt))), was: c.from ? day(c.from) : '' };
    // The record says who, and nobody checks that: only an author could have.
    if (pledges.movesIssue(c.by)) {
      return c.from
        ? t('council.r.review.movedBy', 'Moved by {name} on {date}, was: {was}', words)
        : t('council.r.review.setBy', 'Set by {name} on {date}', words);
    }
    return c.from
      ? t('council.r.review.movedOn', 'Moved on {date}, was: {was}', words)
      : t('council.r.review.setOn', 'Set on {date}', words);
  };

  return (
    <section className={styles.section} aria-labelledby={REVIEW_ID}>
      {/* The heading says the date: nothing under it needs to. */}
      <h2 id={REVIEW_ID} tabIndex={-1} className={styles.heading}>
        {!review
          ? t('council.r.review.heading', 'Review')
          : t('council.r.review.on', 'Review on {date}', { date: day(review.on) })}
      </h2>
      <div className={styles.stack}>
        {!review && <p className={styles.note}>{t('council.r.review.none', 'No review date set.')}</p>}
        {review && (
          <p className={styles.note}>
            {due
              ? t('council.r.review.due', 'The review date has come.')
              : t('council.r.review.what', 'On that day, look at what was done and what was counted.')}
          </p>
        )}
        {changes.length > 0 && <p className={styles.note}>{changed(changes[0])}</p>}
        {changes.length > 1 && (
          <WhyFold label={tn('council.r.review.earlier', changes.length - 1, { one: 'Show {n} earlier change', other: 'Show {n} earlier changes' })}>
            {changes.slice(1).map((c) => <p key={`${c.setAt} ${c.to}`} className={styles.note}>{changed(c)}</p>)}
          </WhyFold>
        )}
        {pledges.isMover && (
          <div className={`${styles.actions} ${styles.screenOnly}`}>
            <button type="button" className={styles.textButton} onClick={() => setMoving(true)}>
              {review ? t('council.r.review.move', 'Change the review date') : t('council.r.review.set', 'Set a review date')}
            </button>
            {due && (
              <Link className={styles.link} to={`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`}>
                {t('council.r.review.followUp', 'Start a follow-up issue')}
              </Link>
            )}
          </div>
        )}
      </div>
      {moving && <ReviewSheet issueId={issueId} current={review} now={pledges.now} onClose={() => setMoving(false)} onSaved={data.refresh} />}
    </section>
  );
};

interface ReviewSheetProps {
  issueId: string;
  current: ReviewDate | null;
  now: number;
  onClose: () => void;
  /** Reads the result again, also after a save that is not known to have worked. */
  onSaved: () => void;
}

const ReviewSheet: React.FC<ReviewSheetProps> = ({ issueId, current, now, onClose, onSaved }) => {
  const { t, locale } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const form = usePledgeForm<{ on: string }>({
    issueId,
    form: 'review',
    empty: { on: '' },
    typed: (v) => v.on !== '',
    check: ({ on }, today) => {
      const made = newReviewDate(on, current, today, publicKey ?? '');
      return made.ok ? { ok: true, value: on } : { ok: false, why: { to: made.why === 'range' ? 'past' : made.why } };
    },
    order: ['to'],
    send: async (on) => {
      if (!serverUrl || !publicKey) throw coded('Not signed in', 'signed-out');
      const made = newReviewDate(on, current, dayOf(Date.now()), publicKey);
      if (!made.ok) throw new Error('The review day can no longer be set to that');
      try {
        await saveIssueProperty(serverUrl, publicKey, issueId, made.key, made.value);
      } finally {
        onSaved();
      }
    },
    onClose,
    sent: t('council.r.review.saved', 'The review date is saved.'),
    failed: (detail) => t('council.r.review.failed', 'We could not confirm that the date was saved. {detail}', { detail }),
  });
  const [first, last] = [dayAfter(form.today), reviewDayMax(form.today)];
  const words = (d: string) => dayWords(d, locale, now);

  return (
    <>
      <Modal
        isOpen
        onClose={form.close}
        closeOnBackdrop={false}
        title={current ? t('council.r.review.move', 'Change the review date') : t('council.r.review.set', 'Set a review date')}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.form}>
          <Field
            form={form}
            field="to"
            label={t('council.r.review.field', 'Review on')}
            hint={t('council.r.review.history', 'Up to two years ahead. Every change stays on the page, with who made it, when, and the date before.')}
            error={form.wrong.to && (form.wrong.to === 'same'
              ? t('council.r.change.errSame', 'Pick another date than the one it has.')
              : t('council.r.review.errRange', 'Pick a day from {first} to {last}.', { first: words(first), last: words(last) }))}
          >
            {(control) => (
              <input {...control} type="date" className={styles.input} min={first} max={last} value={form.value.on} onChange={(e) => form.set({ on: e.target.value })} />
            )}
          </Field>
          {form.failure && <p className={styles.error} role="alert">{form.failure}</p>}
          <Button fullWidth loading={form.sending} onClick={form.submit}>{t('council.r.review.save', 'Save the review date')}</Button>
        </div>
      </Modal>
      <DiscardDraftDialog {...form.discardDialog} />
    </>
  );
};

export default ReviewSection;
