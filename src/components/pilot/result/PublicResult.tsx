import React, { useState } from 'react';
import { ChevronDown, CircleCheck, Download } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { readPublicResult, type PublicRecord, type PublicResult as PublicResultData, type RecordRef } from '../../../services/pilot';
import { CopyBox, Person, Section, errorCode, errorText, useLoad } from '../shared';
import DraftText from './DraftText';
import { aboutTexts, creditGroup, decidedText, headlineText, noCountryText, orderText, otherWinnerText, placesText, recordDate, tieText, tookPartLabel, turnoutText, twoEachText, unlistedText, wroteLabel } from './facts';
import { publicLink } from './publicLink';
import Reveal from './Reveal';
import styles from './Result.module.scss';

/**
 * The public result: a frozen record anyone can read with no account. It reads
 * through `readPublicResult` alone, which counts the ballots in this browser,
 * and says what it cannot vouch for.
 */
const PublicResult: React.FC<{ record: RecordRef }> = ({ record }) => {
  const { t } = useI18n();
  const { data, error, loading, reload } = useLoad(() => readPublicResult(record), [record.server, record.agent, record.record]);

  if (data) return <Page data={data} />;
  if (loading) {
    return (
      <Notice title={t('pilot.result.open.title', 'Opening the result')}>
        <div className={styles.status} role="status">
          <span className="loading-spinner-small" aria-hidden />
          <span>{t('pilot.result.open.body', 'Reading the record and counting its ballots in your browser. This can take a minute.')}</span>
        </div>
      </Notice>
    );
  }
  const code = errorCode(error);
  if (code === 'not-published' || code === 'not-counted') {
    return (
      <Notice title={t('pilot.result.early.title', 'The result is not published yet')}>
        <p className={styles.line}>{t('pilot.result.early.body', 'Come back later. This link will show the result once it is out.')}</p>
        <Retry onClick={reload} />
      </Notice>
    );
  }
  if (code === 'not-a-record') {
    return (
      <Notice title={t('pilot.result.lost.title', 'This record cannot be found')}>
        <p className={styles.line}>{errorText(t, error)}</p>
      </Notice>
    );
  }
  return (
    <Notice title={t('pilot.result.failed.title', 'The result could not be opened')}>
      <p className={styles.line}>{t('pilot.result.failed.body', 'The record or its ballots could not be read just now. Check your connection, then try again.')}</p>
      <Retry onClick={reload} />
    </Notice>
  );
};

const Notice: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className={styles.notice}>
    <h1 className={styles.noticeTitle}>{title}</h1>
    {children}
  </div>
);

const Retry: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const { t } = useI18n();
  return <div className={styles.actions}><Button onClick={onClick}>{t('pilot.shared.tryAgain', 'Try again')}</Button></div>;
};

const Page: React.FC<{ data: PublicResultData }> = ({ data }) => {
  const { t, locale } = useI18n();
  const demo = useDemoMode();
  const { record, result, textMatches, recount } = data;
  const link = publicLink(record.ref, demo);
  const titleOf = (id: number) => record.texts.find((d) => d.id === id)?.title || t('pilot.result.untitled', 'Draft {n}', { n: id });
  const chosen = record.texts.find((d) => d.id === result.winner);
  const badTexts = Object.values(textMatches).some((ok) => !ok);
  const sound = recount.state !== 'differs' && !badTexts;
  const noOther = t('pilot.result.missing.none', 'There are no counted ballots for the other method, so there is nothing to compare.');
  const places = placesText(t, record, locale);

  return (
    <>
      <p className={styles.context} dir="auto">
        {record.communityName}. {record.title}
      </p>
      <h1 className={styles.headline}>
        {result.winner === null ? t('pilot.result.noWinner', 'No ballot was counted, so no draft was chosen.') : (
          <>
            <span>{headlineText(t, record, result.eligible)}</span>{' '}
            <span className={styles.headlineTitle} dir="auto">{titleOf(result.winner)}</span>
          </>
        )}
      </h1>
      {recount.state === 'differs' && (
        <Banner tone="error" className={styles.alarm} title={t('pilot.result.public.differs.title', 'The count made here does not match')}>
          {t('pilot.result.public.differs.body', 'Your browser counted the ballots again and got other totals than the ones on record. Do not rely on this result.')}
        </Banner>
      )}
      {badTexts && (
        <Banner tone="error" className={styles.alarm} title={t('pilot.result.public.texts.title', 'A text here is not the one people voted on')}>
          {t('pilot.result.public.texts.body', 'It is marked below. Do not rely on this page until the organizer has explained it.')}
        </Banner>
      )}

      <dl className={styles.facts}>
        <Fact label={t('pilot.result.fact.vote', 'The vote')}>
          <span>{turnoutText(t, result.deciding, result.eligible)}. {t('pilot.result.fact.closed', 'Voting closed on {when}.', { when: recordDate(record.closedAt, locale) })}</span>
        </Fact>
        {result.winner !== null && (
          <Fact label={t('pilot.result.fact.decided', 'How it was decided')}>
            <span>
              {[decidedText(t, result), tieText(t, result), otherWinnerText(t, result, titleOf) ?? orderText(t, result) ?? noOther].filter(Boolean).join(' ')}
            </span>
          </Fact>
        )}
        <Fact label={t('pilot.result.fact.check', 'The count')}>
          {recount.state === 'matches' ? (
            <span className={styles.status}>
              <CircleCheck size={18} aria-hidden className={styles.statusIcon} />
              <span>{t('pilot.result.public.matches', 'Counted again in your browser just now: it matches. {n} ballots, both kinds together.', { n: recount.ballots ?? 0 })} {twoEachText(t)}</span>
            </span>
          ) : recount.state === 'differs' ? (
            <span>{t('pilot.result.public.differs.short', 'Counted again in your browser: it does not match.')}</span>
          ) : (
            <span>{t('pilot.result.public.unchecked', 'The totals were counted in your browser, but they could not be compared with the ones on record just now. Open the page again later to check.')}</span>
          )}
        </Fact>
        <Fact label={t('pilot.result.fact.people', 'Who made it')}>
          <Credits record={record} />
          {places && (
            <span>
              {t('pilot.result.places.line', 'Where members live: {places}.', { places })}{' '}
              {t('pilot.result.places.small', 'Smaller groups are counted with their region.')}
            </span>
          )}
        </Fact>
        <Fact label={t('pilot.result.fact.about', 'What this is')}>
          <span>{aboutTexts(t).join(' ')}</span>
        </Fact>
      </dl>

      <Reveal
        result={result}
        drafts={record.texts}
        textMatches={textMatches}
        heading={t('pilot.result.chosenDraft', 'The chosen draft')}
        missing={noOther}
      />

      <Section title={t('pilot.result.keep.title', 'Keep it or pass it on')}>
        {chosen && sound && <DownloadPdf data={data} link={link} />}
        {!sound && <p className={styles.line}>{t('pilot.result.pdf.withheld', 'The document is not offered while a check on this page fails.')}</p>}
        <CopyBox text={link} label={t('pilot.result.public.label', 'Link to the public result')} shareTitle={record.title} />
      </Section>

      <Section title={t('pilot.result.texts.title', 'Every draft on the ballot')}>
        {record.brief && <p className={styles.line} dir="auto">{record.brief}</p>}
        <div>
          {record.texts.map((d) => <DraftText key={d.id} label={d.title} body={d.body} matches={textMatches[d.id]} />)}
        </div>
      </Section>

      <div className={styles.howTo}>
        <HowToCheck record={record} />
      </div>
    </>
  );
};

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className={styles.fact}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

/** The people behind the result, exactly as each chose to be named. */
const Credits: React.FC<{ record: PublicRecord }> = ({ record }) => {
  const { t, locale } = useI18n();
  const groups = [
    { label: wroteLabel(t), ...creditGroup(t, record, true, locale) },
    { label: tookPartLabel(t), ...creditGroup(t, record, false, locale) },
  ].filter((g) => g.named.length + g.unnamed.length > 0);
  const unlisted = unlistedText(t, record);
  const noCountry = noCountryText(t, record);
  return (
    <>
      {groups.map(({ label, named, unnamed }) => (
        <div key={label}>
          <span>{label}</span>
          <ul className={styles.people}>
            {named.map((c, i) => <li key={i}><Person name={c.name} country={c.country} /></li>)}
            {unnamed.map((words) => <li key={words}>{words}</li>)}
          </ul>
        </div>
      ))}
      {unlisted && <span>{unlisted}</span>}
      {noCountry && <span className={styles.note}>{noCountry}</span>}
    </>
  );
};

const HowToCheck: React.FC<{ record: PublicRecord }> = ({ record }) => {
  const { t } = useI18n();
  return (
    <details className={styles.draft}>
      <summary className={styles.draftSummary}>
        {t('pilot.result.how.summary', 'How to check this yourself')}
        <ChevronDown size={20} aria-hidden className={styles.chevron} />
      </summary>
      <ol className={styles.checks}>
        <li>{t('pilot.result.how.count', 'Open this page again on any device. Each time, your own browser opens the ballots, counts them, and compares the totals with the ones on record.')}</li>
        <li>{t('pilot.result.how.texts', 'Each draft was given a fingerprint on the ballot before voting opened. Your browser makes the fingerprint again from the text here and compares.')}</li>
        <li>{t('pilot.result.how.trust', 'Some things are the organizer’s word: who was on the voting list, the names, the places and the dates. Your browser cannot check those.')}</li>
        <li>{t('pilot.result.how.address', 'To check without this page, ask someone who reads code to look up ballot {contract} on {server}. No name is attached to a ballot.', { contract: record.ballot.contract, server: record.ballot.server })}</li>
      </ol>
    </details>
  );
};

const DownloadPdf: React.FC<{ data: PublicResultData; link: string }> = ({ data, link }) => {
  const { t, locale } = useI18n();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');

  const download = async () => {
    setState('busy');
    try {
      const { resolutionPdf } = await import('./resolutionPdf');
      const url = URL.createObjectURL(await resolutionPdf(data, link, t, locale));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'resolution.pdf';
      a.click();
      // The browser reads the address after the click.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState('idle');
    } catch (error) {
      console.error('[Pilot] could not make the resolution document', error);
      setState('failed');
    }
  };

  return (
    <>
      <div className={styles.actions}>
        <Button leftIcon={<Download size={16} />} loading={state === 'busy'} onClick={() => void download()}>
          {t('pilot.result.pdf.download', 'Download the resolution (PDF)')}
        </Button>
      </div>
      {state === 'failed' && <Banner tone="error">{t('pilot.result.pdf.failed', 'The document could not be made. Check your connection and try again.')}</Banner>}
    </>
  );
};

export default PublicResult;
