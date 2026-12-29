import React, { useEffect, useState } from 'react';
import { ChevronDown, CircleCheck, Download } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import { readPublicResult, type PublicRecord, type PublicResult as PublicResultData, type RecordRef } from '../../../services/pilot';
import { CopyBox, Person, Section, errorCode, errorText, useLoad } from '../shared';
import ChosenText from './ChosenText';
import Compare from './Compare';
import DraftText from './DraftText';
import {
  aboutTexts, bothSupportText, cannotTellText, checkedText, countriesText, creditGroup, decidedText, headlineText, limitTexts, noCountryText, placesText,
  recordDate, supportText, tieText, tookPartLabel, turnoutText, twoEachText, unlistedText, whoWroteText, wroteLabel,
} from './facts';
import { publicLink } from './publicLink';
import { contact, creditLine, sourceUrl, standingOf, type Standing } from './site';
import styles from './Result.module.scss';

/**
 * The public result: a frozen record anyone can read with no account. It reads
 * through `readPublicResult` alone, which counts the ballots in this browser,
 * and says what it cannot vouch for.
 */
const PublicResult: React.FC<{ record: RecordRef }> = ({ record }) => {
  const { t } = useI18n();
  const { data, error, loading, reload } = useLoad(() => readPublicResult(record), [record.server, record.agent, record.record]);

  if (data) return <Page data={data} at={record} checking={loading} onCheckAgain={reload} />;
  if (loading) {
    return (
      <Notice title={t('pilot.result.open.title', 'Opening the result')}>
        <div className={styles.status} role="status">
          <span className="loading-spinner-small" aria-hidden />
          <span>{t('pilot.result.open.body', 'Reading the result and counting its ballots in your browser. This can take a minute.')}</span>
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
      <Notice title={t('pilot.result.lost.title', 'This result cannot be found')}>
        <p className={styles.line}>{errorText(t, error)}</p>
      </Notice>
    );
  }
  return (
    <Notice title={t('pilot.result.failed.title', 'The result could not be opened')}>
      <p className={styles.line}>{t('pilot.result.failed.body', 'The result or its ballots could not be read just now. Check your connection, then try again.')}</p>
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

interface PageProps {
  data: PublicResultData;
  /** The address the page was opened at: who published the record, as far as anyone can tell. */
  at: RecordRef;
  checking: boolean;
  onCheckAgain: () => void;
}

const Page: React.FC<PageProps> = ({ data, at, checking, onCheckAgain }) => {
  const { t, locale } = useI18n();
  const demo = useDemoMode();
  const { record, result, textMatches, recount } = data;
  const standing = standingOf(at, demo);
  const link = publicLink(record.ref, demo);
  const textsHold = Object.values(textMatches).every(Boolean);
  // A record that fails a check gets no winner from this page: its totals are shown, and nothing is called chosen.
  const sound = recount.state !== 'differs' && textsHold;
  const counted = recount.state === 'matches';
  const winner = sound ? result.winner : null;
  const chosen = record.texts.find((d) => d.id === winner);
  const countries = countriesText(t, record, result.eligible);
  const places = placesText(t, record, locale);
  const noCountry = noCountryText(t, record);
  usePageTitle(t('pilot.result.docTitle', '{title}: the result', { title: record.title }));

  return (
    <>
      <PublisherNotice standing={standing} />
      <h1 className={styles.headline}>
        {!sound ? t('pilot.result.headline.unsound', 'This result cannot be relied on')
          : winner === null ? t('pilot.result.noWinner', 'No ballot was counted, so no draft was chosen.') : (
            <>
              <span>{headlineText(t, result)}</span>{' '}
              <span className={styles.headlineTitle} dir="auto">{chosen?.title || t('pilot.result.untitled', 'Draft {n}', { n: winner })}</span>
            </>
          )}
      </h1>
      {winner !== null && (
        <p className={styles.lead}>{[supportText(t, result.deciding, winner), countries].filter(Boolean).join(' ')}</p>
      )}
      {/* Who asked what: a line under the answer, not a label over it. */}
      <p className={styles.context} dir="auto">
        {record.communityName}. {record.title}
      </p>
      {recount.state === 'differs' && (
        <Banner tone="error" className={styles.alarm} title={t('pilot.result.public.differs.title', 'The count made here does not match')}>
          {t('pilot.result.public.differs.body', 'Your browser counted the ballots again and got other totals than the published ones. Do not rely on this result.')}
        </Banner>
      )}
      {!textsHold && (
        <Banner tone="error" className={styles.alarm} title={t('pilot.result.public.texts.title', 'A text here is not the one people voted on')}>
          {t('pilot.result.public.texts.body', 'It is marked below. Do not rely on this page until the organizer has explained it.')}
        </Banner>
      )}
      {recount.state !== 'differs' && !counted && (
        <Banner
          tone="warning"
          className={styles.alarm}
          title={t('pilot.result.public.unavailable.title', 'This browser could not count the ballots again')}
        >
          <p className={styles.line}>{t('pilot.result.public.unavailable.body', 'So it has not confirmed the result shown here.')}</p>
          <div className={styles.bannerAction}>
            <Button variant="secondary" loading={checking} onClick={onCheckAgain}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
          </div>
        </Banner>
      )}

      {chosen && <ChosenText body={chosen.body} matches={textMatches[chosen.id]} />}

      <Section title={t('pilot.result.people.title', 'The people who made it')}>
        <Credits record={record} />
        <p className={styles.note}>{whoWroteText(t)}</p>
      </Section>

      {record.brief && (
        <Section title={t('pilot.result.brief.title', 'What it was for, and what comes next')}>
          <p className={styles.note}>{t('pilot.result.brief.whose', 'In the organizer’s words:')}</p>
          <p className={styles.line} dir="auto">{record.brief}</p>
        </Section>
      )}

      <Section title={t('pilot.result.fact.about', 'What this is')}>
        {aboutTexts(t, record, creditLine(standing)).map((line) => <p key={line} className={styles.line}>{line}</p>)}
        <p className={styles.line}>
          {standing === 'listed'
            ? t('pilot.result.about.listed', 'The round’s organizer published it from their own server. This site knows that publisher.')
            : t('pilot.result.about.published', 'It was published by the account {agent} on {server}.', { agent: at.agent, server: at.server })}
        </p>
        <Section level={3} title={t('pilot.result.check.title', 'What was checked')}>
          <Checked data={data} textsHold={textsHold} />
          <p className={styles.line}>{cannotTellText(t)}</p>
        </Section>
        <Section level={3} title={t('pilot.result.limits.title', 'What to keep in mind')}>
          <ul className={styles.limits}>
            {limitTexts(t, standing === 'listed').map((line) => <li key={line}>{line}</li>)}
          </ul>
        </Section>
        <HowToCheck record={record} />
        <Source />
        <Contact />
      </Section>

      <Section title={t('pilot.result.keep.title', 'Keep it or pass it on')}>
        {chosen && counted && standing === 'listed' && <DownloadPdf data={data} link={link} credit={creditLine(standing)} />}
        {(!sound || !counted) && (
          <p className={styles.note}>{t('pilot.result.pdf.needsCount', 'The resolution as a document is offered once every check on this page has passed.')}</p>
        )}
        {sound && counted && standing !== 'listed' && (
          <p className={styles.note}>{t('pilot.result.pdf.needsPublisher', 'The resolution as a document is offered only for publishers this site knows.')}</p>
        )}
        <CopyBox text={link} label={t('pilot.result.public.label', 'Link to the public result')} shareTitle={record.title} />
      </Section>

      <Section title={t('pilot.result.fact.decided', 'How it was decided')}>
        <p className={styles.line}>
          {turnoutText(t, result.deciding, result.eligible)}. {t('pilot.result.fact.closed', 'Voting closed on {when}.', { when: recordDate(record.closedAt, locale) })}
        </p>
        <p className={styles.line}>{[decidedText(t, result), sound && tieText(t, result)].filter(Boolean).join(' ')}</p>
        {winner !== null && result.comparison && <p className={styles.line}>{bothSupportText(t, result)}</p>}
      </Section>

      <Compare
        result={result}
        drafts={record.texts}
        noWinner={!sound}
        missing={t('pilot.result.missing.none', 'There are no counted ballots for the other method, so there is nothing to compare.')}
      />

      <Section title={t('pilot.result.texts.title', 'Every draft on the ballot')}>
        <div>
          {record.texts.map((d) => <DraftText key={d.id} label={d.title} body={d.body} matches={textMatches[d.id]} />)}
        </div>
      </Section>

      {places && (
        <Section title={t('pilot.result.places.title', 'Where members live')}>
          <p className={styles.line}>{places}.</p>
          <p className={styles.note}>{t('pilot.result.places.small', 'Smaller groups are counted with their region.')} {noCountry}</p>
        </Section>
      )}
    </>
  );
};

/** The page's title in the browser tab, and in a link's preview when a person saves it. */
function usePageTitle(title: string): void {
  useEffect(() => {
    const before = document.title;
    // After the app has set its own title, which it does again when the language changes.
    const timer = window.setTimeout(() => { document.title = title; });
    return () => {
      window.clearTimeout(timer);
      document.title = before;
    };
  }, [title]);
}

/** On top of everything: whether the people who run this site stand behind the publisher. */
const PublisherNotice: React.FC<{ standing: Standing }> = ({ standing }) => {
  const { t } = useI18n();
  if (standing === 'listed') return null;
  if (standing === 'unknown') {
    return (
      <Banner tone="info" className={styles.publisher}>
        {t('pilot.result.publisher.unknown', 'Anyone can publish a result here, and this site does not say who published this one. Treat it as its publisher’s claim.')}
      </Banner>
    );
  }
  return (
    <Banner tone="warning" className={styles.publisher} title={t('pilot.result.publisher.other.title', 'This result was not published by the people who run this site.')}>
      {t('pilot.result.publisher.other.body', 'Anyone can publish a result here; treat it as their claim.')}
    </Banner>
  );
};

/** What this browser checked, no more than it did. */
const Checked: React.FC<{ data: PublicResultData; textsHold: boolean }> = ({ data: { recount }, textsHold }) => {
  const { t } = useI18n();
  if (recount.state === 'differs') return <p className={styles.line}>{t('pilot.result.public.differs.short', 'Counted again in your browser: it does not match.')}</p>;
  if (recount.state !== 'matches') return <p className={styles.line}>{t('pilot.result.check.none', 'Your browser could not check the ballots this time.')}</p>;
  return (
    <>
      <p className={styles.status}>
        <CircleCheck size={18} aria-hidden className={styles.statusIcon} />
        <span>
          {checkedText(t, recount.ballots ?? 0, recount.byHand)}
          {textsHold && <> {t('pilot.result.check.texts', 'Each text is the one on the ballot.')}</>}
        </span>
      </p>
      <p className={styles.note}>{twoEachText(t)}</p>
    </>
  );
};

/** The people behind the result, exactly as each chose to be named. */
const Credits: React.FC<{ record: PublicRecord }> = ({ record }) => {
  const { t, locale } = useI18n();
  const groups = [
    { label: wroteLabel(t), ...creditGroup(t, record, true, locale) },
    { label: tookPartLabel(t), ...creditGroup(t, record, false, locale) },
  ].filter((g) => g.named.length + g.unnamed.length > 0);
  const unlisted = unlistedText(t, record);
  return (
    <>
      {groups.map(({ label, named, unnamed }) => (
        <div key={label} className={styles.creditGroup}>
          <p className={styles.line}>{label}</p>
          <ul className={styles.people}>
            {named.map((c, i) => <li key={i}><Person name={c.name} country={c.country} /></li>)}
            {unnamed.map((words) => <li key={words}>{words}</li>)}
          </ul>
        </div>
      ))}
      {unlisted && <p className={styles.line}>{unlisted}</p>}
    </>
  );
};

/** Where the code of this site can be read, when the people who run it say so. */
const Source: React.FC = () => {
  const { t } = useI18n();
  const source = sourceUrl();
  if (!source) return null;
  return (
    <p className={styles.line}>
      {t('pilot.result.source', 'The source code of this site, with the code that checks and counts:')}{' '}
      <a className={styles.link} href={source}>{source}</a>
    </p>
  );
};

/** Where to write to, when the people who run this site say so. */
const Contact: React.FC = () => {
  const { t } = useI18n();
  const to = contact();
  if (!to) return null;
  return (
    <p className={styles.line}>
      {t('pilot.result.contact', 'For a question about this result:')}{' '}
      {to.href ? <a className={styles.link} href={to.href}>{to.text}</a> : to.text}
    </p>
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
        <li>{t('pilot.result.how.count', 'Open this page on another device. Its browser reads the ballots from the server, checks and counts them itself, and compares the totals with the published ones.')}</li>
        <li>{t('pilot.result.how.texts', 'Each draft was given a fingerprint on the ballot before voting opened. Your browser makes the fingerprint again from the text here and compares.')}</li>
        <li>{t('pilot.result.how.trust', 'Some things are the organizer’s word: who was on the voters’ list, the names, the places and the dates. And the check itself is made by this site’s own code.')}</li>
        <li>{t('pilot.result.how.address', 'To check without this page, ask someone who reads code to look up ballot {contract} on {server}. No name is attached to a ballot.', { contract: record.ballot.contract, server: record.ballot.server })}</li>
      </ol>
    </details>
  );
};

const DownloadPdf: React.FC<{ data: PublicResultData; link: string; credit: string }> = ({ data, link, credit }) => {
  const { t, locale } = useI18n();
  const sample = useDemoMode();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');

  const download = async () => {
    setState('busy');
    try {
      const { resolutionPdf } = await import('./resolutionPdf');
      const url = URL.createObjectURL(await resolutionPdf(data, { link, credit, sample }, t, locale));
      const a = document.createElement('a');
      a.href = url;
      a.download = sample ? 'sample-draft-resolution.pdf' : 'draft-resolution.pdf';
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
          {t('pilot.result.pdf.download', 'Download the draft resolution (PDF)')}
        </Button>
      </div>
      {state === 'failed' && <Banner tone="error">{t('pilot.result.pdf.failed', 'The document could not be made. Check your connection and try again.')}</Banner>}
    </>
  );
};

export default PublicResult;
