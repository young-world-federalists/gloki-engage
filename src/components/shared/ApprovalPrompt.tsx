import React, { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { isPilot } from '../../appMode';
import { setApprovalPrompter, type ApprovalPurpose } from '../../services/ibc';
import Button from './Button';
import Modal from './Modal';

interface Ask {
  again: boolean;
  proceed: () => void;
  dismiss: () => void;
  purpose?: ApprovalPurpose;
}

/**
 * Asks for one more click when the app needs the user's approval on their
 * node and has no fresh click to open the node's page with (services/ibc.ts,
 * Approvals). Says only that an approval is needed: the node's page shows
 * what it is, and is where the user can decline. A step the app starts by
 * itself (`purpose`) says why the dialog opened. Mount once.
 */
const ApprovalPrompt: React.FC = () => {
  const t = useT();
  const [asks, setAsks] = useState<Ask[]>([]);

  useEffect(() => {
    setApprovalPrompter((again, proceed, dismiss, purpose) => setAsks((prev) => [...prev, { again, proceed, dismiss, purpose }]));
    return () => setApprovalPrompter(null);
  }, []);

  const ask = asks[0];
  if (!ask) return null;
  const done = (fn: () => void) => {
    setAsks((prev) => prev.slice(1));
    fn();
  };

  const finishing = ask.purpose === 'finishVerification';
  // Gloki changed a contract since the user trusted it (services/ibc.ts, renewTrust).
  const renewing = ask.purpose === 'renewTrust';

  return (
    <Modal
      isOpen
      size="sm"
      closeOnBackdrop={false}
      onClose={() => done(ask.dismiss)}
      closeLabel={t('common.close', 'Close')}
      title={finishing ? t('approval.prompt.verifyTitle', 'You have your vouches') : renewing ? t('approval.prompt.renewTitle', 'Gloki has been updated') : ask.again ? t('approval.prompt.againTitle', 'Confirm once more') : t('approval.prompt.title', 'Confirm with your passkey')}
      footer={
        <div data-approval-prompt>
          {/* Opens the node's page from this click: browsers allow it only here. */}
          <Button onClick={() => done(ask.proceed)}>{t('approval.prompt.go', 'Continue')}</Button>
        </div>
      }
    >
      <p>
        {finishing
          ? t('approval.prompt.verifyBody', 'One step is left. Confirm with your passkey and you are verified.')
          : renewing
          ? t('approval.prompt.renewBody', 'Approve the new version once with your passkey. Then Gloki stops asking at every step.')
          : ask.again
          ? t('approval.prompt.againBody', 'This step needs your passkey a second time. Nothing has gone wrong.')
          : isPilot
          ? t('pilot.join.signin.prompt', 'Your server will open and ask for your passkey. Gloki never does this without you.')
          : t('approval.prompt.body', 'Your node will open and ask for your passkey. Gloki never does this without you.')}
      </p>
    </Modal>
  );
};

export default ApprovalPrompt;
