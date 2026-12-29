// "What happened next" (council e4, recommendation 5): short dated notes the
// issue's author and co-authors post after the vote, newest first, under the
// result. A reader sees it once a first note exists; an author sees it from the
// start, with a way to post. Notes are issue properties
// (services/pathway/followUps.ts), read with the issue's snapshot and written
// through services/contracts/issueNews.ts. Gloki sends nobody a message: after
// posting, the author can pass the news on from their own phone.
import React, { useId, useMemo, useState } from 'react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { useDraft } from '../../hooks/useDraft';
import { useIssueMoverDetail } from '../../hooks/useIssueMovers';
import { usePersonNames } from '../../hooks/usePersonNames';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import { FOLLOW_UP_MAX, followUpText, followUpsOf } from '../../services/pathway/followUps';
import { FollowUpRefused, findFollowUp, postFollowUp, takeBackFollowUp } from '../../services/contracts/issueNews';
import { errorText } from '../../services/errorText';
import { failureText } from '../../services/lostAnswer';
import { settlePress } from '../../services/sendOnce';
import { pageStatus } from '../../services/liveSync';
import { Button } from '../shared';
import DiscardDraftDialog from '../shared/DiscardDraftDialog';
import { ShareSheet } from '../initiative/nowNext/ShareMessageButton';
import { useIssueLink, useMembersOnly } from '../initiative/nowNext/shareBasics';
import styles from './FollowUps.module.scss';

interface FollowUpsProps {
  issueId: string;
  communityId: string;
  /** The heading's level: 3 inside the issue page's result, 2 on the mandate's own page. */
  level?: 2 | 3;
}

/** The section's id: home's news links here. */
export const FOLLOW_UPS_ID = 'what-happened-next';

/** `at`: when these words were first sent, if they may be on the page already: sent again they are the same note. */
interface NewsDraft { text: string; at: number | null }
const NO_NEWS: NewsDraft = { text: '', at: null };

const FollowUps: React.FC<FollowUpsProps> = ({ issueId, communityId, level = 3 }) => {
  const { t, locale } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const community = useAppSelector((s) => String(s.communities.communityProperties[communityId]?.name ?? ''));
  const snapshot = useIssueSnapshot(issueId);
  const { isMover } = useIssueMoverDetail(issueId);
  const notes = useMemo(() => followUpsOf(snapshot.properties), [snapshot.properties]);
  const nameOf = usePersonNames(useMemo(() => notes.map((n) => n.by), [notes]), communityId);
  const day = useMemo(() => pathwayFormat(locale).day, [locale]);
  const link = useIssueLink(issueId, communityId);
  // Unknown counts as members-only: the message then says neither the title nor the news.
  const membersOnly = useMembersOnly(communityId) !== false;

  const draft = useDraft<NewsDraft>(issueId, 'followup', NO_NEWS);
  const { text } = draft.value;
  // News kept from before (a reload, a link followed) shows again where it was being written.
  const [writing, setWriting] = useState(draft.hasText);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const ids = useId();
  const headingId = `${ids}-heading`;
  const fieldId = `${ids}-field`;
  const countId = `${ids}-count`;

  if (!snapshot.propertiesKnown || (notes.length === 0 && !isMover)) return null;

  const length = [...followUpText(text)].length;
  const tooLong = length > FOLLOW_UP_MAX;
  const Heading = level === 2 ? 'h2' : 'h3';
  const title = snapshot.details?.title ?? '';

  const post = async () => {
    if (!serverUrl || !publicKey || busy) return;
    setBusy('post');
    setError(null);
    const sentBefore = draft.value.at !== null;
    const at = new Date(draft.value.at ?? Date.now());
    // Kept before it is sent, so that a reload meanwhile does not make the same words a second note.
    draft.setValue({ text, at: at.getTime() });
    try {
      try {
        await postFollowUp(serverUrl, publicKey, issueId, text, at);
      } catch (err) {
        if (err instanceof FollowUpRefused) {
          setError(err.why === 'long'
            ? t('council.h.tooLong', 'Make it shorter: at most {max} characters.', { max: FOLLOW_UP_MAX })
            : t('council.h.empty', 'Write the news first.'));
          return;
        }
        // The answer may be lost and the note posted: look for it before saying anything.
        const { settled, mayBeThere } = await settlePress(err, () => findFollowUp(serverUrl, publicKey, issueId, text, at), sentBefore);
        if (settled.state !== 'saved') {
          // A "no" to this press leaves the time of an earlier one whose answer was lost: sent with
          // another, the same words would stand twice.
          if (mayBeThere) void snapshot.refresh();
          else draft.setValue({ text, at: null });
          const detail = failureText(settled, err, t);
          setError(settled.state === 'unknown' ? detail : t('council.h.notPosted', 'The news was not posted. {detail}', { detail }));
          return;
        }
      }
      await snapshot.refresh();
      setPosted(followUpText(text));
      draft.clear();
      setWriting(false);
      pageStatus.say(t('council.h.posted', 'Posted.'));
    } finally {
      setBusy(null);
    }
  };

  const takeBack = async (key: string) => {
    if (!serverUrl || !publicKey || busy) return;
    setBusy(key);
    setError(null);
    try {
      await takeBackFollowUp(serverUrl, publicKey, issueId, key);
      await snapshot.refresh();
      pageStatus.say(t('council.h.takenBack', 'Taken back.'));
    } catch (err) {
      setError(t('council.h.notTakenBack', 'It was not taken back. {detail}', { detail: errorText(err, t) }));
    } finally {
      setBusy(null);
    }
  };

  // The message an author passes on: a members-only community's names neither the issue nor the news.
  const message = posted
    ? membersOnly
      ? t('council.h.shareClosed', 'There is news on a result in {community}. {link}', { community: community || 'Gloki', link })
      : t('council.h.shareOpen', 'News on "{title}": {news} {link}', { title, news: posted, link })
    : '';

  return (
    <section id={FOLLOW_UPS_ID} className={styles.section} aria-labelledby={headingId}>
      <Heading id={headingId} className={styles.heading}>{t('council.h.heading', 'What happened next')}</Heading>

      {notes.length === 0 && (
        <p className={styles.note}>
          {t('council.h.empty.author', 'Tell the members what becomes of this result: where it was sent, who answered, what changed.')}
        </p>
      )}

      {notes.length > 0 && (
        <ol className={styles.list}>
          {notes.map((n) => (
            <li key={n.key} className={styles.item}>
              <p className={styles.meta}>
                {t('council.h.byLine', '{date} · {name}', { date: day(n.at), name: nameOf(n.by) })}
              </p>
              <p className={styles.text}>{n.text}</p>
              {n.by.toLowerCase() === publicKey?.toLowerCase() && (
                <button
                  type="button"
                  className={styles.textButton}
                  disabled={!!busy}
                  onClick={() => void takeBack(n.key)}
                >
                  {busy === n.key ? t('council.h.takingBack', 'Taking it back…') : t('council.h.takeBack', 'Take it back')}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {posted && (
        <div className={styles.after}>
          <p className={styles.note} role="status">{t('council.h.postedTell', 'Posted. Gloki tells nobody: pass it on yourself if you like.')}</p>
          <Button type="button" variant="secondary" onClick={() => setSharing(true)}>
            {t('pathway.nowNext.tellMembers', 'Tell the members')}
          </Button>
          <ShareSheet
            open={sharing}
            onClose={() => setSharing(false)}
            title={t('pathway.nowNext.tellMembers', 'Tell the members')}
            message={message}
            membersOnly={membersOnly}
          />
        </div>
      )}

      {isMover && !writing && (
        <div>
          <Button type="button" variant={notes.length === 0 && level === 3 ? 'primary' : 'secondary'} onClick={() => { setWriting(true); setPosted(null); }}>
            {t('council.h.post', 'Post news')}
          </Button>
        </div>
      )}

      {isMover && writing && (
        <div className={styles.form}>
          <label htmlFor={fieldId} className={styles.label}>{t('council.h.fieldLabel', 'News on this result')}</label>
          <p className={styles.hint}>{t('council.h.fieldHint', 'For example: "Sent to the WFM Council today. They answer in March."')}</p>
          <textarea
            id={fieldId}
            className={styles.textarea}
            rows={3}
            value={text}
            aria-describedby={countId}
            aria-invalid={tooLong || undefined}
            disabled={busy === 'post'}
            onChange={(e) => { draft.setValue({ text: e.target.value, at: null }); setError(null); }}
          />
          <p id={countId} className={tooLong ? styles.warning : styles.counter}>
            {t('council.h.count', '{n} of {max} characters', { n: length, max: FOLLOW_UP_MAX })}
          </p>
          <p className={styles.note}>
            {t('council.h.whoSees', 'Everyone who can read this issue will see it, with your name and the date. You can take it back later, but the record of the issue keeps it.')}
          </p>
          <div className={styles.buttons}>
            <Button type="button" variant="primary" loading={busy === 'post'} disabled={length === 0 || tooLong} onClick={() => void post()}>
              {t('council.h.postNow', 'Post')}
            </Button>
            <Button type="button" variant="secondary" disabled={busy === 'post'} onClick={() => draft.requestClose(() => { setWriting(false); setError(null); })}>
              {t('common.cancel', 'Cancel')}
            </Button>
          </div>
          <DiscardDraftDialog {...draft.discardDialog} />
        </div>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
};

export default FollowUps;
