import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, useToast } from '../../shared';
import { useT } from '../../../i18n';
import { requestVouch, type VerificationCtx } from '../../../services/verification';
import { agentToAsk, askInParams } from '../../../utils/vouchRequest';
import { failureText, reportError } from '../../../services/errorText';
import { clearPendingAsk, pendingAsk } from './pendingAsk';
import pages from './VerificationPages.module.scss';

interface AskByLinkProps {
  ctx: VerificationCtx | null;
  /** Agents the person has already asked, or who vouched for them. */
  asked: string[];
  /** Called after a request, sent or failed, so the page reads the contract again. */
  onAsked: () => Promise<void>;
}

/**
 * Asks a verified person for a vouch from the link or code that person gave.
 * The list of verified people is not public, so this is how a person names
 * who they ask. Prefilled when the page was opened from such a link.
 */
const AskByLink: React.FC<AskByLinkProps> = ({ ctx, asked, onAsked }) => {
  const t = useT();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  // Prefilled from the link the page was opened with, or from the link the
  // person opened before they had a profile (kept for this tab, see pendingAsk).
  const [pasted, setPasted] = useState(() => askInParams(params) || pendingAsk());
  const [busy, setBusy] = useState(false);
  // A half-typed link is not called wrong while the person is still typing.
  const [left, setLeft] = useState(() => !!pasted);

  const agent = agentToAsk(pasted);
  const self = !!agent && agent.toLowerCase() === ctx?.publicKey.toLowerCase();
  const already = !!agent && asked.some((a) => a.toLowerCase() === agent.toLowerCase());
  const invalid = left && !!pasted.trim() && !agent;

  const handleAsk = async () => {
    if (!ctx || !agent || self || already) return;
    setBusy(true);
    try {
      await requestVouch(ctx, agent);
      setPasted('');
      clearPendingAsk();
      if (askInParams(params)) setParams({}, { replace: true });
      toast.show({ tone: 'success', message: t('verification.ask.sent', 'Your request is sent. They will see it on their Get verified page.') });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      // The contract's own words when the id is of a person who is not verified.
      const message = /Only verified people can vouch/.test(reason)
        ? t('verification.ask.notVerified', 'This person is not verified, so they cannot vouch for you.')
        : failureText(err, t, (error) => t('verification.ask.failed', 'Your request was not sent. {error}', { error }));
      reportError('AskByLink', err);
      toast.show({ tone: 'error', message });
    } finally {
      // Offline, the re-read fails too: it must not leave the button waiting for ever.
      await onAsked().catch(() => undefined);
      setBusy(false);
    }
  };

  return (
    <div className={pages.field}>
      <label htmlFor="verification-ask" className={pages.fieldLabel}>
        {t('verification.ask.label', 'Link or code from a verified person')}
      </label>
      <input
        id="verification-ask"
        type="text"
        className={pages.input}
        value={pasted}
        onChange={(e) => setPasted(e.target.value)}
        onBlur={() => setLeft(true)}
        aria-invalid={invalid || self || already}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        disabled={busy}
        aria-describedby="verification-ask-help"
      />
      <p id="verification-ask-help" className={pages.intro}>
        {t('verification.ask.help', 'The list of verified people is not public. Ask a verified person you know for their link, then open it or paste it here.')}
      </p>
      {invalid && (
        <p className={pages.problem} role="alert">{t('verification.ask.invalid', 'This is not a link or code from a verified person.')}</p>
      )}
      {self && (
        <p className={pages.problem} role="alert">{t('verification.ask.self', 'This is your own link. Ask another person.')}</p>
      )}
      {already && (
        <p className={pages.problem} role="alert">{t('verification.ask.already', 'You have already asked this person.')}</p>
      )}
      <div>
        <Button loading={busy} disabled={!ctx || !agent || self || already} onClick={() => void handleAsk()}>
          {t('verification.ask.cta', 'Ask them to vouch for you')}
        </Button>
      </div>
    </div>
  );
};

export default AskByLink;
