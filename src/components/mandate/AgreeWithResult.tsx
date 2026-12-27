// "I agree with the result" (council plan, December 2026): one tap, one undo, a plain count of
// people. It is today's backing in new words, on both data layers. The count is for everyone who
// can read the result; the button stands behind the stage's gate.
import React, { useEffect } from 'react';
import { ThumbsUp } from 'lucide-react';
import ErrorBoundary from '../shared/ErrorBoundary';
import StageGate from '../community/StageGate';
import { Button, CountryFlag, WhyFold } from '../shared';
import { useI18n } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import { useMandateBacking } from '../../hooks/useMandateBacking';
import { pageStatus } from '../../services/liveSync';
import { AGREES, AGREE_RULE, agreesByCountry } from '../../services/pathway/mandateRecord';
import { msgText } from '../../services/pathway/progressMessages';
import FactText from './FactText';
import styles from './result.module.scss';

interface AgreeWithResultProps {
  issueId: string;
  communityId: string;
  /** On the issue page, which is kept short: no list by country. */
  brief?: boolean;
  /** Told whether the reader agrees, each time that is read (the issue page's box says it too). */
  onMine?: (mine: boolean) => void;
  /** More a reader can do, behind the same gate, so one who cannot act reads one notice. */
  children?: React.ReactNode;
}

/** Mount it once per screen: on the demo a second one would not see the first one's write. */
const AgreeWithResult: React.FC<AgreeWithResultProps> = ({ issueId, communityId, brief = false, onMine, children }) => {
  const { t, tn, locale } = useI18n();
  const fail = useFailure();
  const { backing, failed, busy, back, stop } = useMandateBacking(issueId);
  const { named, others } = agreesByCountry(backing?.byCountry ?? {});
  const mine = !!backing?.mine;
  const known = !!backing;
  useEffect(() => {
    if (known) onMine?.(mine);
  }, [known, mine, onMine]);

  const press = async (e: React.MouseEvent) => {
    // The same button takes it back: the second tap of a double tap must not.
    if (e.detail > 1) return;
    try {
      if (mine) await stop();
      else {
        await back();
        pageStatus.say(t('council.r.agree.mine', 'You agree with the result'));
      }
    } catch (err) {
      fail('AgreeWithResult', err, 'council.r.agree.failed', 'We could not confirm that this was saved. {detail}');
    }
  };

  return (
    <div className={styles.stack}>
      {backing && <p className={styles.facts}><span><FactText m={AGREES(backing.count)} /></span></p>}
      {failed && <p className={styles.note}>{t('council.r.agree.loadFailed', 'The number of people who agree did not load.')}</p>}
      {!backing && !failed && <p className={styles.note} role="status">{t('common.loading', 'Loading…')}</p>}
      <ErrorBoundary fallbackMessage={t('council.r.agree.loadFailed', 'The number of people who agree did not load.')}>
        <StageGate communityId={communityId} issueId={issueId} stage="mandate" pathway>
          {backing && (
            <div className={styles.answer}>
              {mine && (
                <p className={styles.mine}>
                  <ThumbsUp size={16} aria-hidden /> {t('council.r.agree.mine', 'You agree with the result')}
                </p>
              )}
              {/* One button in one place, whatever it says: the focus stays on it. */}
              <Button
                key="act"
                variant={mine ? 'ghost' : children ? 'secondary' : 'primary'}
                leftIcon={mine ? undefined : <ThumbsUp size={16} aria-hidden />}
                loading={busy}
                onClick={(e) => void press(e)}
              >
                {mine ? t('council.r.agree.undo', 'Undo') : t('council.r.agree.button', 'I agree with the result')}
              </Button>
              {/* In sol/GlokiEngageInitiative.sol, `stake` keeps the account, the country and the time, and
                  `get_stakes` gives them to every reader of the issue. */}
              <p className={styles.rule}>
                {msgText(t, tn, AGREE_RULE())}{' '}
                {t('council.r.agree.stored', 'Your account and your country are stored with it, and anyone who can read this issue can see them.')}
              </p>
            </div>
          )}
          {children}
        </StageGate>
      </ErrorBoundary>
      {/* Never a country with one or two people in it: that is close to naming them. */}
      {!brief && named.length > 0 && named.length + others > 1 && (
        <WhyFold label={t('council.r.agree.byCountry', 'People who agree, by country')}>
          <ul className={styles.countries}>
            {named.map(([country, n]) => (
              <li key={country} className={styles.country}>
                <CountryFlag code={country} showName size="sm" />
                <span>{n.toLocaleString(locale)}</span>
              </li>
            ))}
            {others > 0 && (
              <li className={styles.country}>{t('council.r.agree.otherCountries', 'Other countries: {n}', { n: others })}</li>
            )}
          </ul>
        </WhyFold>
      )}
    </div>
  );
};

export default AgreeWithResult;
