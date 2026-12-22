import React, { useState } from 'react';
import { QrCode, Camera, CheckCircle } from 'lucide-react';
import styles from './JoinCommunity.module.scss';
import { Scanner } from '@yudiel/react-qr-scanner';
import { decodeCommunityInvitation } from '../../services/encodeDecode';

import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchContracts } from '../../store/slices/userSlice';
import { useNavigate } from 'react-router-dom';
import { answersVisitors, joinCommunity } from '../../services/contracts/glokiEngageCommunity';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { Banner, Button } from '../shared';
import { joinRequestLink } from '../../utils/joinRequest';
import { secretVoteOffered } from '../../services/secretVote';
import { ensureBallotPaper } from '../../services/contracts/secretBallot';
import { errorKind, errorText, reportError } from '../../services/errorText';
import { inviteFromText } from '../../utils/inviteMessage';

// No longer using CommunityInvite type; use plain object with server, agent, contract
const JoinCommunity: React.FC = () => {
  const t = useT();
  const { showAlert, alertElement } = useAlert();
  // The Digital Agent profile, which the member list records so that other
  // members can show this member's name.
  const { publicKey, serverUrl, digitalAgentContractId } = useAppSelector(state => state.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [scannedData, setScannedData] = useState<string>('');
  const [parsedInvite, setParsedInvite] = useState<{ server: string; agent: string; contract: string } | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [joinSuccess, setJoinSuccess] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  // Store decoded data for display and editing
  const [decodedData, setDecodedData] = useState('');
  // A members-only community refused the join: the request a member needs, to let this person in.
  const [askIn, setAskIn] = useState<{ link: string; copied: boolean } | null>(null);

  // `whole`: the message is already the full sentence to show, with no "Couldn't join" before it.
  const failJoin = (message: string, whole = false) => {
    setIsJoining(false);
    setJoinSuccess(false);
    if (whole) {
      showAlert(message, { title: t('common.errorTitle', 'Something went wrong') });
      return;
    }
    // A browser's own words for "no connection" mean nothing to a person: say it plainly.
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
      showAlert(
        t('join.unreachable', 'The community could not be reached to finish joining. Try again in a moment.'),
        { title: t('common.errorTitle', 'Something went wrong') },
      );
      return;
    }
    showAlert(
      t('join.failed', "Couldn't join this community: {error}", { error: message }),
      { title: t('common.errorTitle', 'Something went wrong') },
    );
  };

  // Joined (or already a member): refresh the contract list, which now holds
  // the community, and go to the communities page.
  const finishJoin = async () => {
    setIsResetting(true);
    setIsJoining(false);
    try {
      if (serverUrl && publicKey) {
        await dispatch(fetchContracts());
      }
    } catch (error) {
      console.error('Failed to refresh contracts:', error);
      // Continue with the flow even if refresh fails
    }
    setScannedData('');
    setParsedInvite(null); // This disables the button
    setDecodedData('');
    setJoinSuccess(false);
    setIsResetting(false);
    navigate('/identity/communities', { replace: true });
  };

  const handleScanQR = () => {
    setShowScanner(true);
  };

  const handleScanResult = (codes: { rawValue: string }[]) => {
    if (codes && codes.length > 0 && codes[0].rawValue) {
      const result = codes[0].rawValue;
      setShowScanner(false);
      
      // Use the shared decoding function
      const decoded = decodeCommunityInvitation(result);
      if (decoded) {
        setParsedInvite(decoded);
        setDecodedData(JSON.stringify(decoded, null, 2));
      } else {
        setParsedInvite(null);
        setDecodedData('');
      }
      setScannedData(result);
    }
  };

  const handleScannerClose = () => {
    setShowScanner(false);
  };

  const handleJoinCommunity = async () => {
    if (!parsedInvite || !serverUrl || !publicKey) return;
    const { server, agent, contract } = parsedInvite;
    if (!server || !agent || !contract) return;
    setIsJoining(true);
    setJoinSuccess(false);
    setAskIn(null);
    try {
      // The user approves the join on their node; once their node holds the
      // community, they enroll in its member list.
      await joinCommunity({
        contractId: contract,
        host: { server, agent },
        serverUrl,
        profile: digitalAgentContractId || '',
      });
      // A ballot paper comes with joining, so the next secret vote finds them on its list. The community's page tries again if this did not get through.
      if (secretVoteOffered()) void ensureBallotPaper(contract).catch((err) => console.warn('No ballot paper yet:', err));
      await finishJoin();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Whether the community is open says what a refusal means; a node that cannot say leaves it unknown.
      const open = /refused/i.test(message) ? await answersVisitors(contract, { server, agent }).catch(() => null) : null;
      if (!/refused/i.test(message)) {
        reportError('JoinCommunity', error);
        // Said once: either "could not be reached", or "Couldn't join" with one plain reason.
        if (errorKind(error) === 'network') failJoin(t('join.unreachable', 'The community could not be reached to finish joining. Try again in a moment.'), true);
        else failJoin(errorText(error, t));
      } else if (open === null) {
        failJoin(t('join.unreachable', 'The community could not be reached to finish joining. Try again in a moment.'), true);
      } else if (open) {
        // An open community refuses only a join made for another version of it.
        failJoin(t('join.olderVersion', 'This community was created with an earlier version of the app, and can no longer take new members. Ask its founder to create it again.'), true);
      } else {
        // A members-only community lets in only people a member has named.
        setIsJoining(false);
        setAskIn({ link: joinRequestLink(contract, publicKey), copied: false });
      }
    }
  };

  // When user manually enters data, treat it as decoded JSON with only the three fields
  const handleManualInput = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setDecodedData(value);
    // The whole message a member sent is accepted: the code is read out of the words around it.
    setParsedInvite(inviteFromText(value));
  };

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        {/* The title renders in the AppHeader block (D3); the intro leads the content. */}
        <p className={styles.introLine}>{t('join.intro', 'Ask a member for an invitation. Scan its QR code, or paste the invitation below.')}</p>
        <div className={styles.manualInputSection}>
          <h2>{t('join.manualTitle', 'Paste the invitation')}</h2>
          <p className={styles.tutorialText}>
            {t('join.manualHelp', 'Paste the whole text you were sent. It has three parts:')}{' '}
            <code>server</code>, <code>agent</code>, <code>contract</code>.
          </p>
          <div className="form-group">
            <label htmlFor="qrData">{t('join.credentialsLabel', 'Invitation text')}</label>
            <textarea
              id="qrData"
              value={decodedData}
              onChange={handleManualInput}
              placeholder={'{\n  "server": "https://...",\n  "agent": "abc123...",\n  "contract": "def456..."\n}'}
              className={`input-field ${styles.scrollXNoWrap}`}
              rows={6}
            />
          </div>
        </div>

        <div className={styles.scanSection}>
          <div className={styles.scanArea}>
            {showScanner ? (
              <div className={styles.scannerModal}>
                <Scanner
                  onScan={handleScanResult}
                  onError={() => {}}
                  styles={{ container: { width: '100%', height: 320, background: '#000' } }}
                />
                <Button variant="secondary" onClick={handleScannerClose} style={{ marginTop: 16 }}>
                  {t('common.cancel', 'Cancel')}
                </Button>
              </div>
            ) : (
              <div className={styles.qrPlaceholder}>
                <QrCode size={40} aria-hidden />
                <Button variant="secondary" leftIcon={<Camera size={20} />} onClick={handleScanQR}>
                  {t('join.scanQr', 'Scan QR code')}
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className={styles.joinActions}>
          <Button
            variant="primary"
            leftIcon={<CheckCircle size={16} />}
            loading={isJoining || isResetting}
            disabled={
              !parsedInvite ||
              !parsedInvite?.server ||
              !parsedInvite?.agent ||
              !parsedInvite?.contract
            }
            onClick={handleJoinCommunity}
          >
            {isJoining
              ? t('join.joining', 'Joining. This can take a minute.')
              : isResetting
                ? t('join.resetting', 'Resetting…')
                : t('join.cta', 'Join community')}
          </Button>
        </div>

        {askIn && (
          <Banner tone="info" title={t('join.askIn.title', 'A member has to let you in first')}>
            <p>{t('join.askIn.body', 'Send this link to the member who invited you. When they have let you in, come back and press Join.')}</p>
            <p className={styles.requestLink}>{askIn.link}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                // Where the browser will not copy, the link stays on the page to copy by hand.
                void navigator.clipboard?.writeText(askIn.link).then(
                  () => setAskIn({ ...askIn, copied: true }),
                  () => undefined,
                );
              }}
            >
              {askIn.copied ? t('join.askIn.copied', 'Copied') : t('join.askIn.copy', 'Copy link')}
            </Button>
          </Banner>
        )}

        {joinSuccess && (
          <Banner tone="success" title={t('join.successTitle', 'You have joined')}>
            {t('join.successBody', 'You will find it in your communities.')}
          </Banner>
        )}

        {/* Scanned or pasted text with no invitation in it says so (paste is the main way in). */}
        {(scannedData || decodedData.trim().length >= 12) && !parsedInvite && (
          <Banner tone="error" title={t('join.invalidTitle', 'This is not a Gloki community code')}>
            {t('join.invalidBody', "Ask the member to send the invitation again.")}
          </Banner>
        )}
      </div>
      {alertElement}
    </div>
  );
};

export default JoinCommunity; 