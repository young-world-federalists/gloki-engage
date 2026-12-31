import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronDown, Code2, Copy, Check } from 'lucide-react';
import { FactList, InfoDisclosure, WhyFold } from '../shared';
import { useI18n } from '../../i18n';
import { formatDateTime } from '../../utils/formatDateTime';
import { getCountryName } from '../../utils/countries';
import { useMandateWords, type UseMandateResult } from '../../hooks/useMandate';
import {
  SECRET_PEOPLE,
  auditLines,
  dateLines,
  endingLines,
  methodLine,
  noWinnerLine,
  optionLines,
  optionText,
  quoteText,
  tookPartLines,
  tookPartMore,
  votedLines,
  type MandateRecord,
} from '../../services/pathway/mandateRecord';
import { msgText } from '../../services/pathway/progressMessages';
import { dayOf, dayWords } from '../../services/pathway/pledges';
import { aimOf, reviewOf, voteClosedAt } from '../../services/pathway/resultDates';
import type { UsePledges } from '../../hooks/usePledges';
import CauseLine from '../initiative/CauseLine';
import AuthorNotes from './AuthorNotes';
import CountSection from './CountSection';
import FactText from './FactText';
import FollowUps from './FollowUps';
import PledgesSection from './PledgesSection';
import RespondBlock from './RespondBlock';
import ResultReach from './ResultReach';
import ReviewSection from './ReviewSection';
import parts from './result.module.scss';
import styles from './MandateDocument.module.scss';
import CommunityText from '../shared/CommunityText';

/** Static, honest platform-level statement on verification (English in the data view;
 *  the on-screen copy is i18n'd, see mandate.verification.* keys). */
const VERIFICATION_STATEMENT =
  'The aim is one person, one vote. A person is verified when people who know them vouch that they are real. Gloki asks for no ID papers and no face scan. Every voter gets the same number of voting points, and nobody can buy more. Where a community lets only verified people vote, the app checks this before it shows the ballot. The vote record itself does not check it yet.';

/** When the vote closed, or null when that was not recorded. */
const closedAt = (record: MandateRecord): string | null => voteClosedAt(record.closesAt, record.ending?.at ?? null);

/**
 * The structured, machine-readable projection of the result: only what the record holds. No
 * pledge and no pledger's name: a copy of this leaves the group, and a pledge changes.
 */
function buildSpec({ mandate, count, oldTarget, properties }: UseMandateResult, record: MandateRecord) {
  const aim = aimOf(properties);
  const review = record.outcome === 'winner' ? reviewOf(properties, closedAt(record)) : null;
  return {
    id: mandate.id,
    title: mandate.title,
    version: mandate.specVersion,
    status: mandate.status,
    ...(mandate.ratifiedOn ? { ratified_on: mandate.ratifiedOn } : {}),
    jurisdictions: mandate.countries,
    winning_solution: mandate.provenance.voteWinner,
    articles: mandate.articles.map((a) => ({ id: a.id, title: a.title, commitment: a.body })),
    indicators: mandate.indicators.map((i) => ({
      metric: i.label,
      target: i.target,
      baseline: i.baseline ?? '',
      cadence: i.cadence ?? '',
    })),
    count: count.count,
    start: count.now,
    aim: aim?.now.aim ?? oldTarget,
    aim_was: aim?.was?.aim ?? '',
    review_on: review?.on ?? null,
    vote: {
      outcome: record.outcome,
      voters: record.voters,
      // A secret vote: the ballots the result rests on; null for an open vote.
      ballots_counted: record.counted,
      // Null when the app that ended the vote did not record it: never today's count in its place.
      could_vote: record.eligible,
      // An open vote of verified members that ended by itself: how many could vote when it started.
      could_vote_at_start: record.couldVoteAtStart,
      // 'verified': verified members; 'members': every member on the list when the vote started.
      who_could_vote: record.who,
      ...(record.who === 'members' ? {
        members_at_start: record.listed,
        joined_in_the_7_days_before: record.recent,
        not_on_list_ballots: record.notOnListBallots,
      } : {}),
      not_verified_ballots: record.nonVerifiedBallots,
      off_ballot_ballots: record.offBallotBallots,
      secret: record.secret,
      ended: record.ending?.ended ?? (record.byItself ? 'atClose' : null),
      closes_at: record.closesAt,
      options: record.options.map((o) => ({ text: o.text, hearts: o.hearts, people: o.people })),
      // As recorded by the app of the person who moved the issue on.
      moved: record.moves.map((e) => ({ stage: e.stage, at: e.at })),
      audited: false,
      binding: false,
      ...(record.who === 'members' ? {} : { verification: VERIFICATION_STATEMENT }),
    },
  };
}

interface MandateDocumentProps {
  /** `useMandate(issueId, communityId)`, read by the page. Its `record` must be set. */
  data: UseMandateResult;
  issueId: string;
  communityId: string;
  /** `usePledges(issueId, communityId, data)`, held by the page. */
  pledges: UsePledges;
  /** Sharing and printing, at the end, beside the line to quote it by. On screen only. */
  share?: React.ReactNode;
  /** The reader moves this issue on: a vote with no winner offers them a new issue from it. */
  canStartFrom?: boolean;
}

/**
 * The result of an issue's vote, in the order a reader needs it: the title; the result (the winning
 * solution, its writer, what it answers, and the problem behind a row); what the reader will do with
 * it; what we will count; who took part, in four lines, and behind a row how the vote went; who needs
 * to do what, with the pledges under each step; what happened next; the review; sharing, and the line to
 * quote it by. Rows that are folded on screen are open on paper.
 *
 * It names the issue's movers and the winning solution's writer, pledgers as they chose to be
 * named, and never a voter. Of pledges, paper has only how many are open. A vote with no winner
 * prints the line that says so and how the vote went, and nothing to answer, count or pledge.
 */
const MandateDocument: React.FC<MandateDocumentProps> = ({ data, issueId, communityId, pledges, share, canStartFrom = false }) => {
  const { t, tn, locale } = useI18n();
  const words = useMandateWords(data, issueId, communityId);
  const { mandate, record, winner, winnerCause, credits } = data;
  const [asData, setAsData] = useState(false);
  const [copied, setCopied] = useState(false);
  // The moment named on the printed sheet: set as the print starts.
  const [printedAt, setPrintedAt] = useState(() => Date.now());
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    // What is folded on screen is whole on paper, and folded again after.
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      flushSync(() => setPrintedAt(Date.now()));
      // A browser may say it twice for one print: what was opened the first time still closes after.
      for (const fold of sheet.current?.querySelectorAll<HTMLDetailsElement>(`details.${styles.onPaper}:not([open])`) ?? []) {
        fold.open = true;
        opened.push(fold);
      }
    };
    const after = () => {
      for (const fold of opened) fold.open = false;
      opened = [];
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const specJson = useMemo(() => (record ? JSON.stringify(buildSpec(data, record), null, 2) : ''), [data, record]);

  if (!record) return null;
  const say = (m: Parameters<typeof msgText>[2]) => msgText(t, tn, m);
  const won = record.outcome === 'winner';
  const title = words.title;
  const noWinner = noWinnerLine(record, words.fmt);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(specJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked (insecure context): the data stays on screen to copy by hand */
    }
  };

  const options = record.options.length > 0 && (
    <ul className={styles.options}>
      {optionLines(record).map((line) => (
        <li key={line.id} className={styles.option}>{optionText(t, tn, line, words.fmt)}</li>
      ))}
    </ul>
  );
  const howItWent = (
    <>
      <ul className={styles.dates}>
        {dateLines(record, words).map((m, i) => <li key={i}>{say(m)}</li>)}
      </ul>
      {endingLines(record, words).map((m, i) => <p key={`e${i}`} className={styles.votedNote}>{say(m)}</p>)}
      {auditLines(record, words).map((m, i) => <p key={`a${i}`} className={styles.votedNote}><CommunityText text={say(m)} name={words.community} communityId={communityId} /></p>)}
      <div className={styles.verifyRow}>
        {/* Every result says how many voters are verified (reachLines), so every result says what that means. */}
        <InfoDisclosure label={t('mandate.verification.title', 'How people are verified')} className={styles.verifyInfo}>
          <p>{t('mandate.verification.body', VERIFICATION_STATEMENT)}</p>
        </InfoDisclosure>
        <p className={styles.votedNote}>
          {t('council.a.earlyNote', 'Gloki is the app. The Global Democracy Initiative is the volunteer team that makes it, a project of Young World Federalists. This is an early version. The software has not been audited.')}{' '}
          <a href="https://globaldemocracyinitiative.org" target="_blank" rel="noopener noreferrer">globaldemocracyinitiative.org</a>
        </p>
      </div>
    </>
  );

  const printedLine = (
    <p className={styles.printOnly}>
      {t('mandate.printedLine', 'Printed on {date} from {url}. Numbers can change after this date.', {
        date: formatDateTime(printedAt, locale),
        url: words.link,
      })}
    </p>
  );

  // A vote with no winner: the line that says so, who voted, and how the vote went.
  if (!won) {
    return (
      <article className={styles.document} aria-labelledby="mandate-title">
        <header className={styles.masthead}>
          <h1 id="mandate-title" className={styles.title}>{title}</h1>
          <p className={styles.caption}>{t('pathway.mandate.noWinnerTitle', 'The vote ended with no winner')}</p>
        </header>
        <div className={styles.lead}>
          {noWinner && <p className={styles.outcome}>{say(noWinner)}</p>}
          {votedLines(record, words).map((m, i) => <p key={i} className={styles.leadNote}><CommunityText text={say(m)} name={words.community} communityId={communityId} /></p>)}
          {canStartFrom && (
            <Link className={styles.newIssue} to={`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`}>
              {t('pathway.mandate.newIssueFrom', 'Start a new issue from this one')}
            </Link>
          )}
        </div>
        <ResultReach record={record} community={words.community} communityId={communityId} verified={data.verifiedVoters} />
        <section className={styles.howVoted} aria-labelledby="mandate-how-voted">
          <h2 id="mandate-how-voted" className={styles.sectionTitle}>{t('council.a.howHeading', 'How the vote went')}</h2>
          <p className={styles.votedNote}>{say(methodLine(credits))}</p>
          {options}
          {record.secret && <p className={styles.votedNote}>{say(SECRET_PEOPLE())}</p>}
          {howItWent}
        </section>
        {printedLine}
      </article>
    );
  }

  const steps = winner?.commitments ?? [];
  const closed = closedAt(record);
  return (
    <article ref={sheet} className={`${styles.document} ${styles.result}`} aria-labelledby="mandate-title">
      <header className={styles.masthead}>
        <h1 id="mandate-title" className={styles.title}>{title}</h1>
        <p className={styles.caption}>
          <CommunityText
            text={closed
              ? t('council.r.result.captionClosed', 'The result of a vote in {community}. Voting closed on {date}.', {
                community: words.community,
                date: dayWords(dayOf(Date.parse(closed)), locale, pledges.now),
              })
              : t('council.r.result.caption', 'The result of a vote in {community}', { community: words.community })}
            name={words.community}
            communityId={communityId}
          />
        </p>
      </header>

      <AuthorNotes issueId={issueId} communityId={communityId} data={data} pledges={pledges} />

      <section className={styles.section} aria-labelledby="result-chosen">
        <h2 id="result-chosen" className={styles.sectionTitle}>{t('council.a.resultHeading', 'The result')}</h2>
        <p className={styles.chosen}>{winner?.text}</p>
        <div className={parts.stack}>
          {winner?.author && (
            <p className={styles.sectionNote}>{t('pathway.mandate.writtenBy', 'Written by {name}', { name: words.name(winner.author) })}</p>
          )}
          {/* The same words as on its card and its ballot row. Nothing while what it answers is not known. */}
          {winnerCause && (
            <CauseLine full causeId={winner?.causeId} causeText={winnerCause.kind === 'text' ? winnerCause.text : undefined} />
          )}
          {(mandate.problem || mandate.countries.length > 0) && (
            <WhyFold className={styles.onPaper} label={t('pathway.mandate.problemHeading', 'The problem')}>
              {mandate.problem && <p className={styles.bodyText}>{mandate.problem}</p>}
              {mandate.countries.length > 0 && (
                <p className={styles.sectionNote}>
                  {t('pathway.mandate.countries', 'Countries concerned: {countries}', {
                    countries: words.fmt.list(mandate.countries.map((c) => getCountryName(c, locale))),
                  })}
                </p>
              )}
            </WhyFold>
          )}
        </div>
      </section>

      <RespondBlock issueId={issueId} communityId={communityId} pledges={pledges} steps={steps} />

      <CountSection issueId={issueId} communityId={communityId} data={data} pledges={pledges} />

      <section className={styles.section} aria-labelledby="result-who">
        <h2 id="result-who" className={styles.sectionTitle}>{t('council.r.who.heading', 'Who took part')}</h2>
        <ul className={parts.facts}>
          {tookPartLines(record, data.tookPart, data.verifiedVoters).map((m) => <li key={m.key}><FactText m={m} /></li>)}
        </ul>
        {/* Hearts, dates, the ending and the audit are for whoever wants to check. */}
        <WhyFold className={styles.onPaper} label={t('council.a.howHeading', 'How the vote went')}>
          <div className={styles.howVoted}>
            {options}
            {record.secret && <p className={styles.votedNote}>{say(SECRET_PEOPLE())}</p>}
            <p className={styles.votedNote}>{say(methodLine(credits))}</p>
            <FactList lines={tookPartMore(record, data.tookPart, words).map(say)} />
            {howItWent}
          </div>
        </WhyFold>
      </section>

      <PledgesSection issueId={issueId} data={data} pledges={pledges} steps={steps} what={data.count.count} />

      {/* What the authors posted after the vote. Off paper: the printed record is the vote's. */}
      <div className={styles.slot}><FollowUps issueId={issueId} communityId={communityId} level={2} /></div>

      <ReviewSection issueId={issueId} communityId={communityId} data={data} pledges={pledges} />

      {/* To pass it on: the line to quote it by, then (on paper) where and when this copy was made. */}
      <div className={styles.section}>
        {share}
        <WhyFold className={`${styles.onPaper} ${styles.quoteFold}`} label={t('council.r.quote.fold', 'Quote or copy this result')}>
          <p className={styles.quote}>{quoteText(t, record, words, pledges.membersOnly)}</p>
          <button type="button" className={styles.dataLink} aria-expanded={asData} onClick={() => setAsData((v) => !v)}>
            {t('mandate.showData', 'Show as data (JSON)')}
            <ChevronDown size={16} aria-hidden className={asData ? styles.chevronOpen : undefined} />
          </button>
          {asData && (
            <div className={styles.spec}>
              <div className={styles.specBar}>
                <span className={styles.specName}>
                  <Code2 size={14} aria-hidden /> mandate.spec.json · v{mandate.specVersion}
                </span>
                <button type="button" className={styles.copyBtn} onClick={handleCopy}>
                  {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                  {copied ? t('mandate.copied', 'Copied') : t('mandate.copyJson', 'Copy JSON')}
                </button>
              </div>
              <pre className={styles.specCode} tabIndex={0} aria-label={t('mandate.specCodeLabel', 'Machine-readable mandate specification')}>
                {specJson}
              </pre>
              <p className={styles.specNote}>
                {t('mandate.specNote', 'A structured version institutions can ingest, validate, and track against.')}
              </p>
              <span className={styles.srStatus} role="status" aria-live="polite">
                {copied ? t('mandate.copied', 'Copied') : ''}
              </span>
            </div>
          )}
        </WhyFold>
      </div>

      {printedLine}
    </article>
  );
};

export default MandateDocument;
