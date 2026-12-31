import React, { useEffect, useId, useRef, useState } from 'react';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { useI18n } from '../../../i18n';
import {
  boxKeepers, listDrafts, listMembers, readRound, rules, setUpTwoBallots, type Draft, type Member, type Round,
} from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Banner, Button, useToast } from '../../shared';
import { CheckRow, Countdown, LoadState, Person, Section, isUnsure, useLoad, type Loaded } from '../shared';
import { toStartOfPage } from '../shared/startOfPage';
import { methodName, organizerErrorText } from './words';
import { usePassed } from './usePassed';
import { whenBoth } from './whenBoth';
import styles from './organize.module.scss';

/** Under this many voters nobody may open a vote (the ballot contract's own floor). */
const FEWEST_VOTERS = 3;
/** Under this many it is allowed, and people can guess each other's ballots (docs/PILOT.md, "Designed, not built"). */
const FEW_VOTERS = 5;

/** How long voting stays open at least; the services refuse a shorter one (`pilot/closes-too-soon`). */
const SHORTEST_VOTE_MS = 30 * 60_000;

const votersIn = (members: Member[]) => members.filter((m) => m.hasPaper);

/** Everything the organizer agrees to by ticking: if any of it changes, the ticks are asked for again. */
const agreedTo = (round: Round, drafts: Draft[], members: Member[]): string => JSON.stringify([
  rules.ballotList(drafts, round.settings).map(rules.labelFor),
  round.settings.voteCloses, round.settings.decides, round.settings.credits,
  votersIn(members).map((m) => m.agent.toLowerCase()).sort(),
]);

interface ConfirmProps {
  drafts: Draft[];
  members: Member[];
  early: boolean;
  onChanged: () => void;
  onBusy: (busy: boolean) => void;
  /** The whole step, for the page to move focus to. */
  blockRef: React.Ref<HTMLDivElement>;
}

/** The ticks and the button. Its key is what was agreed to, so a change of the list clears the ticks. */
const Confirm: React.FC<ConfirmProps> = ({ drafts, members, early, onChanged, onBusy, blockRef }) => {
  const { t, locale } = useI18n();
  const introId = useId();
  const toast = useToast();
  const { ref, round, reload, reloadBallots } = useRound();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; next: string | null } | null>(null);
  const closesAt = Date.parse(round.settings.voteCloses);
  const list = rules.ballotList(drafts, round.settings);
  const voters = votersIn(members).length;
  const closing = whenBoth(t, closesAt, locale);

  const rows: { key: string; label: string; description: string }[] = [
    ...(early ? [{
      key: 'writing',
      label: t('pilot.organize.open.tickWriting', 'Writing stops now'),
      description: t('pilot.organize.open.tickWritingWhy', 'It was announced to end later. Nobody can write, revise or co-sign after this.'),
    }] : []),
    {
      key: 'list',
      label: t('pilot.organize.open.tickList', 'The list above is final'),
      description: t('pilot.organize.open.tickListWhy', 'No draft can be added, removed or changed after this.'),
    },
    {
      key: 'voters',
      label: t('pilot.organize.open.tickVoters', 'Nobody can join the vote afterwards'),
      description: t('pilot.organize.open.tickVotersWhy', 'The {n} members who hold a ballot paper now are the only ones who can vote.', { n: voters }),
    },
    {
      key: 'close',
      label: t('pilot.organize.open.tickClose', 'The closing time cannot be moved'),
      description: t('pilot.organize.open.tickCloseWhy', 'Voting closes {when}. Read it aloud to a second person first.', { when: closing }),
    },
    {
      key: 'method',
      label: t('pilot.organize.open.tickMethod', 'The deciding method cannot be changed'),
      description: t('pilot.organize.open.tickMethodWhy', '{method} decides. The other ballot is for comparison and breaks a tie.', { method: methodName(t, round.settings.decides) }),
    },
  ];
  const ready = rows.every((row) => ticks[row.key]);

  const finish = async () => {
    await reload();
    await reloadBallots();
    toast.show({ message: t('pilot.organize.open.done', 'Voting is open. Tell people now.'), tone: 'success' });
    // This step has gone; the one that took its place is at the top.
    toStartOfPage();
  };

  const open = async () => {
    if (busy || !ready) return;
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      // What was ticked must still be so: someone may have co-signed or joined since this page was read.
      const [roundNow, draftsNow, membersNow] = await Promise.all([readRound(ref), listDrafts(ref), listMembers(ref)]);
      if (roundNow.ballot) { await finish(); return; }
      if (agreedTo(roundNow, draftsNow, membersNow) !== agreedTo(round, drafts, members)) {
        await reload();
        onChanged();
        return;
      }
      await setUpTwoBallots(ref, { drafts: list, closesAt });
      await finish();
    } catch (err) {
      console.error('[Pilot] could not open the two ballots', err);
      // The answer can be lost after the last step was done: only the round itself says whether voting opened.
      const after = await readRound(ref).catch(() => null);
      if (after?.ballot) { await finish(); return; }
      setError({
        message: organizerErrorText(t, err),
        // After a lost answer it may still come: only looking again says so, and the message does.
        next: isUnsure(err) && after ? null : after
          ? t('pilot.organize.open.notOpened', 'Voting has not opened. You can try again.')
          : t('pilot.organize.open.unsure', 'We could not check whether voting opened. Load this page again before you try once more.'),
      });
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <div ref={blockRef} tabIndex={-1} role="group" aria-labelledby={introId} className={`${styles.stack} ${styles.target}`}>
      <p id={introId} className={styles.text}>{t('pilot.organize.open.cannotUndo', 'None of this can be undone. Tick each line once you have checked it.')}</p>
      <div className={styles.stack}>
        {rows.map((row) => (
          <CheckRow
            key={row.key}
            label={row.label}
            description={row.description}
            checked={!!ticks[row.key]}
            onChange={(checked) => setTicks((all) => ({ ...all, [row.key]: checked }))}
            disabled={busy}
          />
        ))}
      </div>
      {error && <Banner tone="error" title={error.message}>{error.next}</Banner>}
      <Button size="lg" fullWidth loading={busy} disabled={!ready} onClick={() => void open()}>
        {t('pilot.organize.open.button', 'Open voting')}
      </Button>
      {busy
        ? <p className={styles.note} role="status">{t('pilot.organize.open.busy', 'Opening voting. This can take a minute, and your server may ask you to approve it. Keep this page open.')}</p>
        : !ready && <p className={styles.note}>{t('pilot.organize.open.tickAll', 'The button works once every line is ticked.')}</p>}
    </div>
  );
};

/** The ballot list the rule gives, the drafts left out with why, and the step that opens voting. For the organizer. */
const OpenBallots: React.FC<{ members: Loaded<Member[]> }> = ({ members }) => {
  const { t, locale } = useI18n();
  const { ref, round } = useRound();
  const { settings } = round;
  const drafts = useLoad(() => listDrafts(ref), [ref, round]);
  const writingEnded = usePassed(Date.parse(settings.joinBy));
  const closesAt = Date.parse(settings.voteCloses);
  const closingPassed = usePassed(closesAt);
  // As the services have it: on the real network a dev build may try a short vote.
  const demo = useDemoMode();
  const tooSoon = usePassed(closesAt - (import.meta.env.DEV && !demo ? 0 : SHORTEST_VOTE_MS)) && !closingPassed;
  const [early, setEarly] = useState(false);
  const [changed, setChanged] = useState(false);
  // While the ballots are being opened the step stays as it is, whatever the page reads meanwhile.
  const [opening, setOpening] = useState<string | null>(null);
  const busy = opening !== null;

  // What was pressed goes away, so focus moves on: to the ticks when writing is ended early, to the note when something changed.
  const ticksBlock = useRef<HTMLDivElement>(null);
  const changedNote = useRef<HTMLDivElement>(null);
  useEffect(() => { if (early) ticksBlock.current?.focus(); }, [early]);
  useEffect(() => { if (changed) changedNote.current?.focus(); }, [changed]);

  return (
    <Section title={t('pilot.organize.open.title', 'Open voting')}>
      {writingEnded ? (
        <p className={styles.text}>{t('pilot.organize.open.now', 'Writing has ended. Check the list, then open voting.')}</p>
      ) : (
        <p className={styles.text}>
          {t('pilot.organize.open.later', 'Writing ends {when}. Come back then. This is how the ballot would look now.', { when: whenBoth(t, settings.joinBy, locale) })}
        </p>
      )}
      {!boxKeepers() && (
        <Banner tone="warning">{t('council.f.boxes.unnamed', 'The ballot box keepers are not named in this build. Name them before a real round votes.')}</Banner>
      )}
      {changed && !busy && (
        <div ref={changedNote} tabIndex={-1} className={styles.target}><Banner tone="warning" title={t('pilot.organize.open.changedTitle', 'Voting has not opened')} onDismiss={() => setChanged(false)} dismissLabel={t('pilot.organize.dismiss', 'Close this message')}>
          {t('pilot.organize.open.changed', 'Something changed while you were looking: a draft, a co-signature, a voter or a rule. Check the new list and tick again.')}
        </Banner></div>
      )}
      <LoadState state={drafts}>
        {(all) => {
          const list = rules.ballotList(all, settings);
          const out = rules.currentDrafts(all).filter((d) => !list.includes(d));
          return (
            <>
              <Section level={3} title={t('pilot.organize.open.onBallot', 'On the ballot ({n})', { n: list.length })}>
                <p className={styles.note}>
                  {settings.minCosigners > 0
                    ? t('pilot.organize.open.rule', 'Every draft with enough co-signers besides its author is on it. Needed: {n}. You cannot pick or drop one.', { n: settings.minCosigners })
                    : t('pilot.organize.open.ruleAll', 'Every draft is on it. You cannot pick or drop one.')}
                </p>
                {list.length > 0 && (
                  <ol className={styles.numbered}>
                    {list.map((d) => (
                      <li key={d.id}>
                        <span className={styles.rowMain}>
                          <bdi>{d.title}</bdi>
                          <Person size="sm" name={d.authorName} country={d.country} />
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </Section>
              {out.length > 0 && (
                <Section level={3} title={t('pilot.organize.open.leftOut', 'Left out ({n})', { n: out.length })}>
                  <ul className={styles.list}>
                    {out.map((d) => (
                      <li key={d.id} className={styles.row}>
                        <span className={styles.rowMain}>
                          <bdi className={styles.rowTitle}>{d.title}</bdi>
                          <span className={styles.note}>
                            {t('pilot.organize.open.whyOut', 'Co-signers besides its author: {n}. Needed: {need}.', { n: rules.cosignersBesidesAuthor(d), need: settings.minCosigners })}
                            {d.revision > 1 && ` ${t('pilot.organize.open.whyRevised', 'It was revised, and co-signatures do not carry over.')}`}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {!writingEnded && <p className={styles.note}>{t('pilot.organize.open.stillTime', 'There is still time to find a co-signer.')}</p>}
                </Section>
              )}

              <LoadState state={members}>
                {(people) => {
                  const voters = votersIn(people).length;
                  const blocked = [
                    list.length === 0 && t('pilot.organize.open.noDrafts', 'No draft has enough co-signers yet, so there is nothing to vote on.'),
                    voters < FEWEST_VOTERS && (voters === 0
                      ? t('pilot.organize.open.tooFewNone', 'No member holds a ballot paper yet. A vote needs at least {least}.', { least: FEWEST_VOTERS })
                      : voters === 1
                        ? t('pilot.organize.open.tooFewOne', 'Only 1 member holds a ballot paper. A vote needs at least {least}.', { least: FEWEST_VOTERS })
                        : t('pilot.organize.open.tooFew', 'Only {n} members hold a ballot paper. A vote needs at least {least}.', { n: voters, least: FEWEST_VOTERS })),
                    closingPassed && t('pilot.organize.open.closePassed', 'The closing time has passed. Choose a later one under Dates and rules first.'),
                    tooSoon && t('pilot.organize.open.closeTooSoon', 'Voting would close in less than 30 minutes, and it has to stay open for at least that long. Choose a later closing time under Dates and rules first.'),
                  ].filter((line): line is string => !!line);
                  return (
                    <>
                      <p className={styles.text}>
                        {t('pilot.organize.open.closes', 'Voting closes {when}.', { when: whenBoth(t, settings.voteCloses, locale) })}
                        {!closingPassed && writingEnded && <> <Countdown to={settings.voteCloses} prefix={t('pilot.organize.open.thatIs', 'That is')} />.</>}
                      </p>
                      {blocked.length > 0 && (
                        <Banner tone="warning" title={t('pilot.organize.open.blocked', 'Voting cannot open yet')}>
                          {blocked.map((line) => <p key={line} className={styles.plain}>{line}</p>)}
                        </Banner>
                      )}
                      {voters >= FEWEST_VOTERS && voters < FEW_VOTERS && (
                        <Banner tone="warning" title={t('pilot.organize.open.fewTitle', 'Very few people can vote')}>
                          {t('pilot.organize.open.few', 'Only {n} members hold a ballot paper. When two people vote, each can work out the other’s ballot. Wait for more members if you can.', { n: voters })}
                        </Banner>
                      )}
                      {blocked.length === 0 && list.length === 1 && (
                        <Banner tone="warning">{t('pilot.organize.open.oneDraft', 'There is only one draft on the ballot, so there is nothing to choose between.')}</Banner>
                      )}
                      {blocked.length === 0 && voters < people.length && (
                        <Banner tone="warning" title={t('pilot.organize.open.withoutTitle', 'These members will not be able to vote')}>
                          {people.filter((m) => !m.hasPaper).map((m) => m.name || t('pilot.organize.open.unnamed', 'a member without a name')).join(', ')}
                        </Banner>
                      )}
                      {(blocked.length === 0 || busy) && (writingEnded || early || busy ? (
                        <Confirm
                          key={opening ?? agreedTo(round, all, people)}
                          blockRef={ticksBlock}
                          drafts={all}
                          members={people}
                          early={!writingEnded}
                          onBusy={(on) => setOpening(on ? agreedTo(round, all, people) : null)}
                          onChanged={() => { setChanged(true); drafts.reload(); members.reload(); }}
                        />
                      ) : (
                        <div className={styles.actions}>
                          <Button variant="secondary" onClick={() => setEarly(true)}>{t('pilot.organize.open.early', 'End writing now and open voting')}</Button>
                        </div>
                      ))}
                    </>
                  );
                }}
              </LoadState>
            </>
          );
        }}
      </LoadState>
    </Section>
  );
};

export default OpenBallots;
