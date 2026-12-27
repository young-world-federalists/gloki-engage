// "Review": the day the result is looked at again, six months after the vote closed unless an
// author moved it later. From that day on the authors can start a follow-up issue from here.
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, DiscardDraftDialog, Modal } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import type { UseMandateResult } from '../../hooks/useMandate';
import type { UsePledges } from '../../hooks/usePledges';
import { usePledgeForm } from '../../hooks/usePledgeForm';
import { dayOf, dayWords } from '../../services/pathway/pledges';
import { newReviewDate, reviewOf, voteClosedAt, type ReviewDate } from '../../services/pathway/resultDates';
import { saveIssueProperty } from '../../services/contracts/pledges';
import { coded } from '../../services/errorText';
import { Field } from './PledgeFields';
import { FIELD_DAY_MAX, dayAfter } from './pledgeDays';
import styles from './result.module.scss';

interface ReviewSectionProps {
  issueId: string;
  communityId: string;
  data: UseMandateResult;
  pledges: UsePledges;
}

const ReviewSection: React.FC<ReviewSectionProps> = ({ issueId, communityId, data, pledges }) => {
  const { t, locale } = useI18n();
  const [moving, setMoving] = useState(false);
  const { record, properties } = data;
  const closed = record ? voteClosedAt(record.closesAt, record.ending?.at ?? null) : null;
  const review = useMemo(() => reviewOf(properties, closed), [properties, closed]);
  const day = (d: string) => dayWords(d, locale, pledges.now);
  const due = review !== null && dayOf(pledges.now) >= review.on;

  return (
    <section className={styles.section} aria-labelledby="result-review">
      {/* The heading says the date: nothing under it needs to. */}
      <h2 id="result-review" className={styles.heading}>
        {!review
          ? t('council.r.review.heading', 'Review')
          : review.was
            ? t('council.r.review.onWas', 'Review on {date}, was: {was}', { date: day(review.on), was: day(review.was) })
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
        {pledges.isMover && (
          <div className={`${styles.actions} ${styles.screenOnly}`}>
            <button type="button" className={styles.textButton} onClick={() => setMoving(true)}>
              {review ? t('council.r.review.move', 'Move the review date') : t('council.r.review.set', 'Set a review date')}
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
      return made.ok ? { ok: true, value: on } : { ok: false, why: { to: made.why === 'missing' ? 'missing' : 'past' } };
    },
    order: ['to'],
    send: async (on) => {
      if (!serverUrl || !publicKey) throw coded('Not signed in', 'signed-out');
      const made = newReviewDate(on, current, dayOf(Date.now()), publicKey);
      if (!made.ok) throw new Error('The review day is no longer later than the one before');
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
  // It must be after both: the day it has, and today.
  const after = current && current.on > form.today ? current.on : form.today;

  return (
    <>
      <Modal
        isOpen
        onClose={form.close}
        closeOnBackdrop={false}
        title={current ? t('council.r.review.move', 'Move the review date') : t('council.r.review.set', 'Set a review date')}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.form}>
          <Field
            form={form}
            field="to"
            label={t('council.r.review.field', 'Review on')}
            hint={t('council.r.review.laterOnly', 'It can only move later. Everyone sees the date it was.')}
            error={form.wrong.to && t('council.r.review.errLater', 'Pick a day after {date}.', { date: dayWords(after, locale, now) })}
          >
            {(control) => (
              <input {...control} type="date" className={styles.input} min={dayAfter(after)} max={FIELD_DAY_MAX} value={form.value.on} onChange={(e) => form.set({ on: e.target.value })} />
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
