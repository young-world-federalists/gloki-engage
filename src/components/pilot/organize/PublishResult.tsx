import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n, type TFunction } from '../../../i18n';
import {
  listCredits, listDrafts, paths, publishRecord, readRound, rules, type Draft, type Member, type PlaceCount, type RecordRef,
} from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { getCountryName } from '../../../utils/countries';
import { Banner, Button, useToast } from '../../shared';
import { publicLink } from '../result/publicLink';
import { publisherLine, standingOf } from '../result/site';
import { CheckRow, CopyBox, LoadState, Person, Section, isUnsure, useLoad, type Loaded } from '../shared';
import { previewCredits } from './credits';
import Fold from './Fold';
import { usePassed } from './usePassed';
import { whenBoth } from './whenBoth';
import { organizerErrorText } from './words';
import styles from './organize.module.scss';

/** People get this long to choose how they are named before the page stops advising to wait. */
const CHOOSING_MS = 24 * 3600_000;

function placeName(t: TFunction, place: PlaceCount, locale: string): string {
  if (place.kind === 'country') return getCountryName(place.code, locale);
  switch (place.code) {
    case 'africa': return t('pilot.organize.region.africa', 'Africa');
    case 'asiaPacific': return t('pilot.organize.region.asiaPacific', 'Asia and the Pacific');
    case 'europe': return t('pilot.organize.region.europe', 'Europe');
    case 'latam': return t('pilot.organize.region.latam', 'Latin America and the Caribbean');
    case 'northAmerica': return t('pilot.organize.region.northAmerica', 'North America');
    case 'mena': return t('pilot.organize.region.mena', 'Middle East and North Africa');
    default: return t('pilot.organize.region.other', 'Elsewhere');
  }
}

/** The published result's link. */
export const Published: React.FC<{ record: RecordRef }> = ({ record }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const demo = useDemoMode();
  const { round } = useRound();
  const path = paths.publicResultPath(record);
  const link = publicLink(record, demo);
  const listed = standingOf(record, demo) === 'listed';
  return (
    <Section title={t('pilot.organize.published.title', 'The result is public')}>
      <p className={styles.text}>{t('pilot.organize.published.what', 'Anyone with this link can read it, without an account. Send it to the members first, then to everyone else.')}</p>
      <CopyBox text={link} label={t('pilot.organize.published.link', 'Link to the public result')} shareTitle={round.title} />
      <p className={styles.note}>{t('pilot.result.published.kit', 'A message to send with it, in three languages, is in the reminder kit on this page.')}</p>
      {!listed && (
        <Banner tone="warning" title={t('pilot.result.published.unlisted.title', 'The page does not say that you are known here')}>
          <p>{t('pilot.result.published.unlisted.body', 'Your server is not on this site’s list of publishers, so the page asks readers to treat the result as your claim and offers no document. The people who run this site can add this line to the list:')}</p>
          <p className={styles.note}>{publisherLine(record)}</p>
        </Banner>
      )}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => navigate(path)}>{t('pilot.organize.published.open', 'Open the public page')}</Button>
      </div>
    </Section>
  );
};

/** What the public page will hold, and the step that makes it public. */
const Preview: React.FC<{ frozen: Draft[]; missing: boolean; members: Member[]; choices: Awaited<ReturnType<typeof listCredits>> }> = ({ frozen, missing, members, choices }) => {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { ref, round, reload } = useRound();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; next: string | null } | null>(null);
  const waitUntil = Date.parse(round.settings.voteCloses) + CHOOSING_MS;
  const waited = usePassed(waitUntil);
  const { credits, declined, pending } = previewCredits(members, choices, frozen);
  const places = rules.placeCounts(members.map((m) => m.country));

  const publish = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await publishRecord(ref);
      toast.show({ message: t('pilot.organize.publish.done', 'The result is public.'), tone: 'success' });
      await reload();
    } catch (err) {
      console.error('[Pilot] could not publish the result', err);
      const after = await readRound(ref).catch(() => null);
      if (after?.record) await reload();
      else {
        setError({
          message: organizerErrorText(t, err),
          // After a lost answer it may still come: only looking again says so, and the message does.
          next: isUnsure(err) && after ? null : after
            ? t('pilot.organize.publish.notDone', 'The result is not public yet. You can try again.')
            : t('pilot.organize.publish.unsure', 'We could not check whether it was published. Load this page again before you try once more.'),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const line = (c: (typeof credits)[number]) => {
    if (c.name !== null) return <Person name={c.name} country={c.country} />;
    if (c.country) return <Person name={getCountryName(c.country, locale)} country={c.country} />;
    return <Person name={c.region && placeName(t, { kind: 'region', code: c.region, count: 1 }, locale)} />;
  };

  return (
    <>
      <p className={styles.text}>{t('council.f.publish.what', 'This is exactly what anyone on the internet will be able to read. This app has no way to change it, take it back or take a name off it later.')}</p>

      <Section level={3} title={t('pilot.organize.publish.question', 'The question and the result')}>
        <p className={styles.text}><bdi>{round.title}</bdi></p>
        {round.brief && <p className={styles.note}><bdi>{round.brief}</bdi></p>}
        <p className={styles.note}>{t('pilot.organize.publish.numbers', 'Also the name {community}, the totals of both ballots, how many people could vote and how many did. No name is attached to a ballot.', { community: round.communityName })}</p>
        {places.length > 0 && (
          <p className={styles.note}>
            {t('pilot.organize.publish.places', 'Members by place: {list}. Small groups are counted by region.', { list: places.map((p) => `${placeName(t, p, locale)} ${p.count}`).join(', ') })}
          </p>
        )}
      </Section>

      <Section level={3} title={t('pilot.organize.publish.texts', 'The drafts, word for word ({n})', { n: frozen.length })}>
        {missing && <Banner tone="error">{t('pilot.organize.publish.missing', 'A draft on the ballot cannot be read, or is not the text people voted on. The result cannot be published like this.')}</Banner>}
        {frozen.map((d) => (
          <Fold key={d.id} title={<bdi>{d.title}</bdi>}>
            <p className={styles.draftText} dir="auto">{d.body}</p>
          </Fold>
        ))}
      </Section>

      <Section level={3} title={t('pilot.organize.publish.names', 'The names ({n})', { n: credits.length })}>
        <p className={styles.note}>{t('pilot.organize.publish.namesRule', 'As each person chose. Someone listed by country only stands under it when at least three members come from there. Otherwise the page gives their region, or calls them a member who is not named.')}</p>
        {credits.length > 0 && (
          <Fold title={t('pilot.organize.publish.namesShow', 'Show the names')} open={credits.length <= 5}>
            <ul className={styles.list}>
              {credits.map((c, i) => (
                <li key={i} className={styles.row}>
                  <span className={styles.rowMain}>{line(c)}</span>
                  {c.wrote && <span className={`${styles.rowSide} ${styles.note}`}>{t('pilot.organize.publish.wrote', 'Wrote a draft')}</span>}
                </li>
              ))}
            </ul>
          </Fold>
        )}
        <dl className={styles.facts}>
          <dt>{t('pilot.organize.publish.declined', 'Chose not to be listed')}</dt>
          <dd>{declined}</dd>
          <dt>{t('pilot.organize.publish.pending', 'Have not chosen yet')}</dt>
          <dd>{pending}</dd>
        </dl>
        {pending > 0 && (
          <Banner tone="warning" title={t('pilot.organize.publish.waitTitle', 'Not everyone has chosen')}>
            {waited
              ? t('pilot.organize.publish.waited', 'Whoever has not chosen is left out for good. Remind them once more, on the Thank you page of this round, before you publish.')
              : t('pilot.organize.publish.wait', 'Whoever has not chosen is left out for good. Give people a day: wait until {when}, and remind them to choose on the Thank you page of this round.', { when: whenBoth(t, waitUntil, locale) })}
          </Banner>
        )}
      </Section>

      <CheckRow
        label={t('council.f.publish.agreed', 'The people responsible for this round have agreed to publish this result.')}
        checked={agreed}
        onChange={setAgreed}
        disabled={busy}
      />
      {error && <Banner tone="error" title={error.message}>{error.next}</Banner>}
      <Button size="lg" fullWidth loading={busy} disabled={!agreed || missing} onClick={() => void publish()}>
        {t('pilot.organize.publish.button', 'Publish the result')}
      </Button>
      {busy && <p className={styles.note} role="status">{t('pilot.organize.publish.busy', 'Publishing. This takes several seconds, and your server may ask you to approve it. Keep this page open.')}</p>}
    </>
  );
};

/** After the count: the preview and the publishing step. For the organizer. */
export const PublishResult: React.FC<{ members: Loaded<Member[]> }> = ({ members }) => {
  const { t } = useI18n();
  const { ref, round, ballots } = useRound();
  const words = useLoad(() => Promise.all([listDrafts(ref), listCredits(ref)]), [ref, round]);
  const poll = ballots?.approval ?? ballots?.quadratic;

  return (
    <Section title={t('pilot.organize.publish.title', 'Publish the result')}>
      <p className={styles.text}>{t('pilot.organize.publish.counted', 'The ballots are counted, and members can see the result. The public cannot see it yet.')}</p>
      <LoadState state={members}>
        {(people) => (
          <LoadState state={words}>
            {([drafts, choices]) => {
              const frozen = (poll?.labels ?? []).map((label) => drafts.find((d) => rules.checkLabel(label, d)));
              const found = frozen.filter((d): d is Draft => !!d);
              return <Preview frozen={found} missing={found.length === 0 || found.length < frozen.length} members={people} choices={choices} />;
            }}
          </LoadState>
        )}
      </LoadState>
    </Section>
  );
};
