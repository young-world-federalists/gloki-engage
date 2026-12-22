import React, { useRef, useState } from 'react';
import { useT } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { joinRound, rules, type Member } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Badge, Banner, Button, useToast } from '../../shared';
import { LoadState, Person, Section, type Loaded } from '../shared';
import Fold from './Fold';
import { organizerErrorText } from './words';
import styles from './organize.module.scss';

/** The organizer has no ballot paper: the same call every member's join makes. */
const GetMyPaper: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const t = useT();
  const toast = useToast();
  const { ref } = useRound();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = async () => {
    setBusy(true);
    setError(null);
    try {
      await joinRound(ref);
      toast.show({ message: t('pilot.organize.members.mineDone', 'You can vote from this device now.'), tone: 'success' });
      onDone();
    } catch (err) {
      console.error('[Pilot] the organizer could not take a ballot paper', err);
      setError(organizerErrorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Banner tone="warning" title={t('pilot.organize.members.mineTitle', 'You cannot vote yet')}>
      <div className={styles.stack}>
        <p className={styles.plain}>
          {t('pilot.organize.members.mine', 'You have no ballot paper. It is kept in one browser on one device, so press this on the device you will vote from, before voting opens.')}
        </p>
        {error && <p className={styles.strong} role="alert">{error}</p>}
        <div className={styles.actions}>
          <Button loading={busy} onClick={() => void take()}>{t('pilot.organize.members.mineTake', 'Get my ballot paper')}</Button>
        </div>
      </div>
    </Banner>
  );
};

const Row: React.FC<{ member: Member }> = ({ member }) => {
  const t = useT();
  return (
    <li className={styles.row}>
      <span className={styles.rowMain}><Person name={member.name} country={member.country} /></span>
      <span className={styles.rowSide}>
        {member.hasPaper
          ? <Badge tone="success">{t('pilot.organize.members.ready', 'Can vote')}</Badge>
          : <Badge tone="warning">{t('pilot.organize.members.notReady', 'No ballot paper')}</Badge>}
      </span>
    </li>
  );
};

/** Who is in, and who holds a ballot paper. For the organizer. */
const MembersSection: React.FC<{ members: Loaded<Member[]> }> = ({ members }) => {
  const t = useT();
  const { round } = useRound();
  const me = useAppSelector((s) => s.user.publicKey);
  const count = useRef<HTMLParagraphElement>(null);

  return (
    <Section title={t('pilot.organize.members.title', 'Members')}>
      <LoadState state={members}>
        {(list) => {
          const ready = list.filter((m) => m.hasPaper);
          const mine = list.find((m) => rules.sameAgent(m.agent, me));
          // The organizer's own missing paper has a button above the list.
          const without = list.filter((m) => !m.hasPaper && m !== mine);
          return (
            <>
              <p ref={count} tabIndex={-1} className={`${styles.text} ${styles.target}`}>
                {round.ballot
                  ? t('pilot.organize.members.countNow', '{n} of {m} members hold a ballot paper. Who may vote was fixed when voting opened.', { n: ready.length, m: list.length })
                  : t('pilot.organize.members.count', '{n} of {m} can vote so far.', { n: ready.length, m: list.length })}
              </p>
              {!round.ballot && mine && !mine.hasPaper && <GetMyPaper onDone={() => { count.current?.focus(); members.reload(); }} />}
              {without.length > 0 && (
                <>
                  {!round.ballot && (
                    <p className={styles.note}>
                      {t('pilot.organize.members.without', 'These members have no ballot paper. Ask each of them to open the round on the phone they will vote from, before voting opens.')}
                    </p>
                  )}
                  <ul className={styles.list}>{without.map((m) => <Row key={m.agent} member={m} />)}</ul>
                </>
              )}
              {ready.length > 0 && (
                <Fold title={t('pilot.organize.members.show', 'Everyone who holds a ballot paper ({n})', { n: ready.length })}>
                  <ul className={styles.list}>{ready.map((m) => <Row key={m.agent} member={m} />)}</ul>
                </Fold>
              )}
            </>
          );
        }}
      </LoadState>
    </Section>
  );
};

export default MembersSection;
