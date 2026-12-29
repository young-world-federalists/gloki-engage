// Home's answer to "anything for me?" (council e4, recommendations 2 and 8):
// what is the reader's turn, what changed since their last visit, and which
// votes close soon, with one tap to put those dates in their own calendar.
// The reader's own pledge updates show here too (overdue with their turns, the
// next ones under "Coming up"). Then the calm line when nothing needs them.
//
// Requests: the "Your turn" lines are the cards' own (useNowNext), asked for the
// issues home shows as cards and the six open votes that close first, so home asks what it would
// ask anyway, only sooner. News on results reads the overview of the six newest
// results. "What changed" compares the lists home has already read with what
// this browser kept of the last visit (services/homeSeen.ts). In a secret vote
// nothing here knows whether the reader voted: the same requests, the same words.
// The pledge days come from this browser too (services/pledgeDue.ts): no request.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { useDemoLink } from '../../hooks/useDemoMode';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { useNowNextRead, type NowNext } from '../initiative/nowNext/useNowNextLine';
import { issuePath } from '../initiative/IssueCard.links';
import { FOLLOW_UPS_ID } from '../mandate/FollowUps';
import { Button } from '../shared';
import MessagesLine from './MessagesLine';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { isDemoDataMode } from '../../services/dataMode';
import { deviceStorage, readLastSeen, seenScope } from '../../services/lastSeen';
import { homeBaseline, homeNews, nothingNeedsReader, notesSince, readHomeSeen, writeHomeSeen, type HomeNews, type HomeSeen } from '../../services/homeSeen';
import { readPledgeDues, type PledgeDue } from '../../services/pledgeDue';
import { readResultTodos, resultTodoLine } from '../../services/resultTodo';
import { dayOf, dayWords } from '../../services/pathway/pledges';
import { followUpsOf, type FollowUp } from '../../services/pathway/followUps';
import { pathwayFormat, shortFormat } from '../../services/pathway/progressMessages';
import { closeEntryFor, closesIcs } from '../../services/calendar';
import { communityAccess } from '../../services/contracts/glokiEngageCommunity';
import { downloadCalendar } from '../../utils/downloadCalendar';
import { shareIssueLink } from '../initiative/nowNext/shareBasics';
import type { Step } from '../../types/pathway';
import styles from './ForYou.module.scss';

export interface ForYouIssue {
  id: string;
  title: string;
  stage: Step;
  /** A short issue: its steps are Problem, Solutions, Vote and its Result. */
  short?: boolean;
  communityId: string;
  communityName: string;
  hostServer?: string;
  hostAgent?: string;
  /** When it was raised (ms), when known. */
  createdAt?: number;
}

interface ForYouProps {
  /** Every issue home lists, newest first, with its step. */
  issues: ForYouIssue[];
  /** The issues whose line is read: the ones home shows as cards, and the six open votes that close first. */
  probe: string[];
  /** Every community's list and every issue's step arrived. Without it home never says that nothing needs the reader. */
  complete?: boolean;
}

/** The six newest results: their news is read. */
const NOTES_FROM = 6;
const MAX_TURNS = 4;
const MAX_NEWS = 5;
const MAX_DUE = 2;
const SHORT = 140;

/** The visit home compares with now: a reload or a return within half an hour shows the same news. */
const baselineOf = (scope: string): HomeSeen | null => homeBaseline(readHomeSeen(scope, deviceStorage()), Date.now());

/** The last visit was today, on this phone's clock: a date would say nothing. */
const sameDay = (iso: string): boolean => new Date(iso).toDateString() === new Date().toDateString();

const short = (text: string): string => {
  const chars = [...text.replace(/\s+/g, ' ')];
  return chars.length > SHORT ? `${chars.slice(0, SHORT - 1).join('')}…` : chars.join('');
};

/** One issue's line as last read. `read`: the issue arrived (`settled` counts a failed read too). */
interface LineRead { read: boolean; line: NowNext | null }

/** Reads one issue's line and hands it up. Renders nothing. */
const TurnProbe: React.FC<{ issue: ForYouIssue; onRead: (id: string, read: boolean, line: NowNext | null) => void }> = ({ issue, onRead }) => {
  const { settled, line } = useNowNextRead(issue.id, issue.communityId);
  // The same shared reading the line uses: no request of its own.
  const { loadState, propertiesKnown } = useIssueSnapshot(issue.id);
  const read = settled && loadState === 'ready' && propertiesKnown;
  const key = line ? `${line.turn} ${line.move} ${line.secret} ${line.closesAt} ${line.text}` : '';
  useEffect(() => {
    onRead(issue.id, read, line);
    // `key` stands for `line`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.id, read, key, onRead]);
  return null;
};

/** Reads one result's news and hands it up. Renders nothing. */
const NotesProbe: React.FC<{ issueId: string; onNotes: (id: string, notes: FollowUp[]) => void }> = ({ issueId, onNotes }) => {
  const { properties, propertiesKnown } = useIssueSnapshot(issueId);
  const notes = useMemo(() => followUpsOf(properties), [properties]);
  const key = notes.map((n) => n.key).join(' ');
  useEffect(() => {
    if (propertiesKnown) onNotes(issueId, notes);
    // `key` stands for `notes`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueId, propertiesKnown, key, onNotes]);
  return null;
};

const ForYou: React.FC<ForYouProps> = ({ issues, probe, complete = false }) => {
  const { t, tn, locale } = useI18n();
  const demoLink = useDemoLink();
  const publicKey = useAppSelector((s) => s.user.publicKey) ?? '';
  const unread = useUnreadMessages().total;
  const demo = isDemoDataMode();
  const scope = seenScope(demo, publicKey);
  const format = useMemo(() => pathwayFormat(locale, (s) => t(`stage.${s}`)), [locale, t]);
  const formatShort = useMemo(() => shortFormat(format, t), [format, t]);

  // The last visit, then this one kept for the next.
  const [base, setBase] = useState(() => ({ scope, seen: baselineOf(scope) }));
  if (base.scope !== scope) setBase({ scope, seen: baselineOf(scope) });
  const before = base.seen;
  // An installed app stays loaded for days: each time it comes back to the screen, the last visit is looked up again.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') setBase({ scope, seen: baselineOf(scope) });
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [scope]);
  const stagesKey = issues.map((i) => `${i.id}:${i.stage}`).join(' ');
  useEffect(() => {
    // In the background nobody sees what changes: it stays news for when they are back.
    if (!scope || !stagesKey || base.scope !== scope || document.visibilityState === 'hidden') return;
    // Issues of a community whose list did not load this time keep their last step, so they are not "new" next time.
    const stages: Record<string, Step> = { ...(readHomeSeen(scope, deviceStorage())?.stages ?? {}) };
    for (const pair of stagesKey.split(' ')) {
      const [id, stage] = pair.split(':');
      stages[id] = stage as Step;
    }
    writeHomeSeen(scope, { at: new Date().toISOString(), stages, ...(base.seen ? { before: base.seen } : {}) }, deviceStorage());
  }, [scope, stagesKey, base]);

  const byId = new Map(issues.map((i) => [i.id, i]));
  // The reader's pledge updates on issues home lists (the title comes from there), soonest first.
  const [dues] = useState(() => ({ scope, list: readPledgeDues(scope, deviceStorage()) }));
  const myDues = (dues.scope === scope ? dues.list : readPledgeDues(scope, deviceStorage()))
    .flatMap((d: PledgeDue) => {
      const issue = byId.get(d.issueId);
      return issue ? [{ issue, due: d.due }] : [];
    });
  const [now] = useState(() => Date.now());
  const today = dayOf(now);
  const overdue = myDues.filter((d) => d.due < today);
  const dueNext = myDues.filter((d) => d.due >= today).slice(0, MAX_DUE);
  // What a result still waits for from its starter or a co-author, as it stood at their last visit there. Kept in this browser, never sent.
  const [todos] = useState(() => ({ scope, list: readResultTodos(scope, deviceStorage()) }));
  const owed = (todos.scope === scope ? todos.list : readResultTodos(scope, deviceStorage())).flatMap((todo) => {
    const issue = byId.get(todo.issueId);
    const line = issue ? resultTodoLine(todo, issue.title, today, t, tn) : null;
    return issue && line ? [{ issue, line }] : [];
  });
  const pledgePath = (i: ForYouIssue) => demoLink(`/mandate/${i.communityId}/${i.id}#pledges`);
  const opened = (id: string) => readLastSeen(id, deviceStorage(), scope);

  // Lines read so far.
  const [lines, setLines] = useState<Record<string, LineRead>>({});
  const onRead = useCallback((id: string, read: boolean, line: NowNext | null) => {
    setLines((was) => ({ ...was, [id]: { read, line } }));
  }, []);
  const [notes, setNotes] = useState<Record<string, FollowUp[]>>({});
  const onNotes = useCallback((id: string, list: FollowUp[]) => {
    setNotes((was) => ({ ...was, [id]: list }));
  }, []);

  const probed = probe.map((id) => byId.get(id)).filter((i): i is ForYouIssue => !!i);
  const results = issues.filter((i) => i.stage === 'mandate').slice(0, NOTES_FROM);

  // Your turn: first what waits for the reader alone to go on, then in the order home lists the issues (open votes first).
  const yourTurns = probed.filter((i) => lines[i.id]?.line?.turn);
  const turns = [...yourTurns.filter((i) => lines[i.id]?.line?.move), ...yourTurns.filter((i) => !lines[i.id]?.line?.move)];
  // Coming up: open votes by closing time.
  const coming = probed
    .map((i) => ({ issue: i, closesAt: lines[i.id]?.line?.closesAt ?? null }))
    .filter((c): c is { issue: ForYouIssue; closesAt: string } => !!c.closesAt)
    .sort((a, b) => Date.parse(a.closesAt) - Date.parse(b.closesAt));
  // The issues that could need the reader.
  const active = issues.filter((i) => i.stage !== 'mandate');

  const news: HomeNews[] = (() => {
    const listed = homeNews(before, issues.map((i) => ({ issueId: i.id, stage: i.stage, createdAt: i.createdAt })), opened);
    const posted = results.flatMap((r) => notesSince(before, r.id, notes[r.id] ?? [], publicKey, opened(r.id)));
    // Notes first: they are what people come back for. Then the lists' order.
    return [...posted.sort((a, b) => (a.kind === 'note' && b.kind === 'note' ? Date.parse(b.at) - Date.parse(a.at) : 0)), ...listed];
  })();

  // Which communities are members-only, for the calendar's words. Unknown counts as members-only.
  const comingCommunities = [...new Set(coming.map((c) => c.issue.communityId))].sort().join(' ');
  const [access, setAccess] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (demo || !comingCommunities) return undefined;
    let cancelled = false;
    for (const id of comingCommunities.split(' ')) {
      communityAccess(id).then(
        (a) => { if (!cancelled) setAccess((was) => ({ ...was, [id]: a.membersOnly })); },
        () => { if (!cancelled) setAccess((was) => ({ ...was, [id]: true })); },
      );
    }
    return () => { cancelled = true; };
  }, [comingCommunities, demo]);

  const pathOf = (i: ForYouIssue) =>
    demoLink(issuePath(i.hostServer && i.hostAgent ? i.hostServer : '_', i.hostServer && i.hostAgent ? i.hostAgent : '_', i.communityId, i.id));

  const addToCalendar = () => {
    const appLink = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const file = closesIcs(coming.map(({ issue, closesAt }) => closeEntryFor({
      issueId: issue.id,
      closesAt,
      title: issue.title,
      issueLink: shareIssueLink({ server: issue.hostServer, agent: issue.hostAgent, communityId: issue.communityId, issueId: issue.id, demo }),
      appLink,
      membersOnly: demo ? false : access[issue.communityId] ?? null,
    }, t)));
    if (file) downloadCalendar(file, coming.length > 1 ? 'gloki-votes.ics' : 'gloki-vote.ics');
  };

  const newsText = (item: HomeNews, issue: ForYouIssue): string => {
    switch (item.kind) {
      case 'note':
        return t('council.h.home.note', 'News on “{title}”: {news}', { title: issue.title, news: short(item.text) });
      case 'new':
        return t('council.h.home.new', 'New in {community}: “{title}”', { community: issue.communityName, title: issue.title });
      default:
        return item.to === 'mandate'
          ? t('council.h.home.result', '“{title}” has a result.', { title: issue.title })
          : t('council.h.home.moved', '“{title}” moved to {stage}.', { title: issue.title, stage: (issue.short ? formatShort : format).stage(item.to) });
    }
  };
  const newsPath = (item: HomeNews, issue: ForYouIssue): string =>
    item.kind === 'note' ? demoLink(`/mandate/${issue.communityId}/${issue.id}#${FOLLOW_UPS_ID}`) : pathOf(issue);

  // One line per issue: its newest news first (a note before "has a result").
  const shownNews = news.filter((n, i) => byId.has(n.issueId) && news.findIndex((m) => m.issueId === n.issueId) === i);
  const yours = turns.length + overdue.length + owed.length;
  const calm = nothingNeedsReader({
    complete,
    waiting: yours + unread,
    active: active.map((i) => ({ read: !!lines[i.id]?.read, secret: !!lines[i.id]?.line?.secret })),
  });
  const cut = (n: number) => Math.max(n - MAX_TURNS, 0);
  const moreYours = cut(turns.length) + cut(overdue.length) + cut(owed.length);
  const nothing = yours === 0 && unread === 0 && shownNews.length === 0 && coming.length === 0 && dueNext.length === 0 && !calm;

  return (
    <>
      {probed.map((i) => <TurnProbe key={i.id} issue={i} onRead={onRead} />)}
      {results.map((r) => <NotesProbe key={r.id} issueId={r.id} onNotes={onNotes} />)}
      {!nothing && (
        <section className={styles.forYou} aria-labelledby="for-you-heading">
          <h2 id="for-you-heading" className={styles.heading}>{t('council.h.home.heading', 'For you')}</h2>

          {/* What comes next is under "Coming up". */}
          {calm && <p className={styles.calm}>{t('council.h.home.calm', 'Nothing needs you now.')}</p>}

          <MessagesLine />

          {/* Each line says "Your turn: …" itself: no heading over them. */}
          {yours > 0 && (
            <div className={styles.group}>
              <ul className={styles.rows} role="list">
                {turns.slice(0, MAX_TURNS).map((i) => (
                  <li key={i.id}>
                    <Link to={pathOf(i)} className={styles.row}>
                      <span className={styles.rowTitle}>{i.title}</span>
                      <span className={styles.rowText}>{lines[i.id]?.line?.text}</span>
                      <span className={styles.rowMeta}>{i.communityName}</span>
                    </Link>
                  </li>
                ))}
                {overdue.slice(0, MAX_TURNS).map(({ issue, due }) => (
                  <li key={`pledge ${issue.id}`}>
                    <Link to={pledgePath(issue)} className={styles.row}>
                      <span className={styles.rowText}>
                        {t('council.r.home.overdue', 'Your update on “{title}” was due {date}', { title: issue.title, date: dayWords(due, locale, now) })}
                      </span>
                      <span className={styles.rowMeta}>{issue.communityName}</span>
                    </Link>
                  </li>
                ))}
                {owed.slice(0, MAX_TURNS).map(({ issue, line }) => (
                  <li key={`result ${issue.id}`}>
                    <Link to={demoLink(`/mandate/${issue.communityId}/${issue.id}`)} className={styles.row}>
                      <span className={styles.rowText}>{line}</span>
                      <span className={styles.rowMeta}>{issue.communityName}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {moreYours > 0 && (
                <p className={styles.more}>
                  {tn('council.h.home.moreTurns', moreYours, { one: 'And 1 more is waiting for you.', other: 'And {n} more are waiting for you.' }, { n: moreYours })}
                </p>
              )}
            </div>
          )}

          {shownNews.length > 0 && before && (
            <div className={styles.group}>
              <h3 className={styles.groupHeading}>
                {sameDay(before.at)
                  ? t('council.h.home.sinceLast', 'Since your last visit')
                  : t('council.h.home.since', 'Since {date}', { date: format.day(before.at) })}
              </h3>
              <ul className={styles.rows} role="list">
                {shownNews.slice(0, MAX_NEWS).map((item) => {
                  const issue = byId.get(item.issueId)!;
                  return (
                    <li key={`${item.kind} ${item.issueId} ${item.kind === 'note' ? item.at : ''}`}>
                      <Link to={newsPath(item, issue)} className={styles.row}>
                        <span className={styles.rowText}>{newsText(item, issue)}</span>
                        {item.kind !== 'new' && <span className={styles.rowMeta}>{issue.communityName}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {shownNews.length > MAX_NEWS && (
                <p className={styles.more}>
                  {tn('council.h.home.more', shownNews.length - MAX_NEWS, { one: 'And 1 more on the Issues page.', other: 'And {n} more on the Issues page.' }, { n: shownNews.length - MAX_NEWS })}
                </p>
              )}
            </div>
          )}

          {(coming.length > 0 || dueNext.length > 0) && (
            <div className={styles.group}>
              <h3 className={styles.groupHeading}>{t('council.h.home.coming', 'Coming up')}</h3>
              <ul className={styles.rows} role="list">
                {coming.map(({ issue, closesAt }) => (
                  <li key={issue.id}>
                    <Link to={pathOf(issue)} className={styles.row}>
                      <span className={styles.rowText}>
                        {t('council.h.home.closes', 'Voting closes {date}: “{title}”', { date: format.time(closesAt), title: issue.title })}
                      </span>
                      <span className={styles.rowMeta}>{issue.communityName}</span>
                    </Link>
                  </li>
                ))}
                {dueNext.map(({ issue, due }) => (
                  <li key={`pledge ${issue.id}`}>
                    <Link to={pledgePath(issue)} className={styles.row}>
                      <span className={styles.rowText}>
                        {t('council.r.home.due', 'Your next update on “{title}” is due {date}', { title: issue.title, date: dayWords(due, locale, now) })}
                      </span>
                      <span className={styles.rowMeta}>{issue.communityName}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {/* The calendar file is for votes only. */}
              {coming.length > 0 && (
                <div className={styles.calendar}>
                  <Button variant="secondary" leftIcon={<CalendarPlus size={18} aria-hidden />} onClick={addToCalendar}>
                    {coming.length > 1
                      ? t('council.h.home.addAll', 'Add these dates to my calendar')
                      : t('council.e.addToCalendar', 'Add to calendar')}
                  </Button>
                  <p className={styles.note}>
                    {t('council.e.calendarNote', 'If the closing time is moved, this entry does not move. Add it again.')}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
};

export default ForYou;
