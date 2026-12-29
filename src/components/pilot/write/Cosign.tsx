import React, { useEffect, useRef, useState } from 'react';
import { PenLine, UserCheck } from 'lucide-react';
import { Banner, Button, Modal, useToast } from '../../shared';
import { cosign, paths, rules, withdrawCosign, type Draft } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useDemoLink } from '../../../hooks/useDemoMode';
import { useI18n, useT } from '../../../i18n';
import { CopyBox, Section, errorText, isUnsure, whenText } from '../shared';
import { removesCosignatures } from './carry';
import Signer from './Signer';
import Standing from './Standing';
import { cosignedBy, readKept, useKeptName, useMe } from './writing';
import styles from './write.module.scss';

interface CosignProps {
  draft: Draft;
  /** Whether co-signing is possible: writing is open and this is the current version. */
  open: boolean;
  /** Reads the drafts again. */
  onChanged: () => void;
  onRevise: () => void;
}

/** Who stands behind a draft, and what the reader can do about it: co-sign, withdraw, or revise their own. */
const Cosign: React.FC<CosignProps> = ({ draft, open, onChanged, onRevise }) => {
  const t = useT();
  const me = useMe();
  const mine = rules.sameAgent(draft.author, me);
  return (
    <Section title={t('pilot.write.cosigners', 'Co-signers')}>
      {draft.cosigners.length > 0 ? (
        <ul className={styles.people}>
          {draft.cosigners.map((p) => <li key={p.agent}><Signer {...p} /></li>)}
        </ul>
      ) : (
        <p>{t('pilot.write.cosigners.none', 'Nobody has co-signed this version yet.')}</p>
      )}
      <Standing draft={draft} />
      {open && (mine
        ? <Own draft={draft} onRevise={onRevise} />
        : <Sign draft={draft} me={me} onChanged={onChanged} />)}
    </Section>
  );
};

const Sign: React.FC<{ draft: Draft; me: string; onChanged: () => void }> = ({ draft, me, onChanged }) => {
  const t = useT();
  const toast = useToast();
  const { ref: address } = useRound();
  const [busy, setBusy] = useState(false);
  // The button is switched off while it works, which drops focus: it gets it back.
  const button = useRef<HTMLButtonElement>(null);
  const worked = useRef(false);
  useEffect(() => {
    if (worked.current && !busy && document.activeElement === document.body) button.current?.focus({ preventScroll: true });
    worked.current = busy;
  }, [busy]);
  /** `wanted`: whether the reader would have signed, had it worked. */
  const [failed, setFailed] = useState<{ error: unknown; wanted: boolean }>();
  // What was just done, until the drafts are read again (a new object then).
  const [done, setDone] = useState<{ on: Draft; signed: boolean } | null>(null);
  const signed = done?.on === draft ? done.signed : cosignedBy(draft, me);

  // After a lost answer the drafts are read again: once they show what was asked for, it went through.
  const settled = !!failed && isUnsure(failed.error) && signed === failed.wanted;

  const act = async () => {
    setBusy(true);
    setFailed(undefined);
    try {
      await (signed ? withdrawCosign : cosign)(address, draft.id);
      setDone({ on: draft, signed: !signed });
      toast.show({
        message: signed ? t('pilot.write.withdrawn', 'Your co-signature is withdrawn') : t('pilot.write.cosigned', 'You co-signed this draft'),
        tone: 'success',
      });
      onChanged();
    } catch (error) {
      console.error('[Pilot] could not change a co-signature', error);
      setFailed({ error, wanted: !signed });
      // Also as a toast: if the draft was revised meanwhile, this block goes away when the drafts are read again.
      toast.show({ message: errorText(t, error), tone: 'error', durationMs: 8000 });
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {signed ? (
        <p className={styles.standing}>
          <UserCheck size={18} aria-hidden className={styles.mine} />
          <span>{t('pilot.write.cosignedNote', 'You co-signed this draft. You can withdraw until writing closes.')}</span>
        </p>
      ) : (
        <p className={styles.meta}>
          {t('pilot.write.cosignNote', 'Co-signing says that this draft deserves a place on the ballot. Every member can see your name and country beside it.')}
        </p>
      )}
      {failed && !settled && (
        <Banner tone="error" title={isUnsure(failed.error) ? undefined : t('pilot.write.cosignFailed', 'That did not work')}>{errorText(t, failed.error)}</Banner>
      )}
      <Button ref={button} variant={signed ? 'secondary' : 'primary'} size="lg" fullWidth loading={busy} onClick={() => void act()}>
        {busy
          ? t('pilot.write.form.saving', 'Saving…')
          : signed ? t('pilot.write.withdraw', 'Withdraw my co-signature') : t('pilot.write.cosign', 'Co-sign this draft')}
      </Button>
    </>
  );
};

const Own: React.FC<{ draft: Draft; onRevise: () => void }> = ({ draft, onRevise }) => {
  const { t, tn, locale } = useI18n();
  const demoLink = useDemoLink();
  const { ref: address, round: { settings } } = useRound();
  const kept = readKept(useKeptName(`draft-${draft.rootId}`));
  const cosigners = rules.cosignersBesidesAuthor(draft);
  const [asking, setAsking] = useState(false);
  const link = paths.absoluteLink(demoLink(paths.roundPath(address, `draft/${draft.id}`)), window.location.origin, import.meta.env.BASE_URL);
  return (
    <>
      <p className={styles.meta}>{t('pilot.write.own', 'This is your draft, so the co-signers are other members.')}</p>
      <Button variant="secondary" size="lg" fullWidth leftIcon={<PenLine size={18} />} onClick={() => (cosigners > 0 && !kept ? setAsking(true) : onRevise())}>
        {kept ? t('pilot.write.continueRevision', 'Continue your new version') : t('pilot.write.revise', 'Revise this draft')}
      </Button>
      <Modal
        isOpen={asking}
        onClose={() => setAsking(false)}
        title={t('pilot.write.reviseAsk.title', 'Start again without co-signers?')}
        size="sm"
        closeLabel={t('pilot.write.reviseAsk.keep', 'Keep this version')}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setAsking(false)}>{t('pilot.write.reviseAsk.keep', 'Keep this version')}</Button>
            <Button onClick={onRevise}>{t('pilot.write.revise', 'Revise this draft')}</Button>
          </>
        )}
      >
        <p className={styles.ask}>
          {removesCosignatures(tn, cosigners, whenText(settings.joinBy, locale))}
        </p>
        <p className={styles.ask}>{t('pilot.write.reviseAsk.until', 'This version keeps its co-signers until you save a new one.')}</p>
      </Modal>
      {!rules.reachesBallot(draft, settings) && (
        <Section level={3} title={t('pilot.write.ask.title', 'Ask someone to co-sign')}>
          <p>{t('pilot.write.ask.body', 'Send this link to a member of the round. They can read your draft and co-sign it.')}</p>
          <CopyBox text={link} label={t('pilot.write.ask.label', 'Link to your draft')} shareTitle={draft.title} />
        </Section>
      )}
    </>
  );
};

export default Cosign;
