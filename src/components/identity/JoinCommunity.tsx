import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QrCode, Camera, CheckCircle, MessageCircle, Copy } from 'lucide-react';
import styles from './JoinCommunity.module.scss';
import { Scanner } from '@yudiel/react-qr-scanner';
import { decodeCommunityInvitation } from '../../services/encodeDecode';

import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchContracts } from '../../store/slices/userSlice';
import { useLocation, useNavigate } from 'react-router-dom';
import { answersVisitors, isMember, joinCommunity } from '../../services/contracts/glokiEngageCommunity';
import { needsTrust } from '../../services/ibc';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { Banner, Button } from '../shared';
import { joinRequestLink } from '../../utils/joinRequest';
import { secretVoteOffered } from '../../services/secretVote';
import { ensureBallotPaper } from '../../services/contracts/secretBallot';
import { errorKind, failureText, reportError } from '../../services/errorText';
import {
  INVITE_PARAM,
  forgetInvite,
  forgetInviteTo,
  hasAskedToJoin,
  hasKnocked,
  inviteCodeIn,
  inviteFromText,
  invitePath,
  inviteToShow,
  noteAskedToJoin,
  noteKnocked,
  parseInvite,
  pendingInvite,
  rememberInvite,
  type Invite,
} from '../../utils/inviteMessage';
import { knock } from '../../services/contracts/communityDoor';

/**
 * Between two quiet tries to join while a member has not let the person in yet. Each try is a
 * transaction the community keeps for good, refused or not, so a page left open tries ever less
 * often; looking at it again tries at once.
 */
const checkDelay = (tries: number): number => (tries < 10 ? 12_000 : tries < 20 ? 60_000 : 300_000);
/** Coming back to the page tries again at once, but not more often than this. */
const LOOK_AGAIN_MS = 10_000;

/**
 * Joining a community. Opened from an invitation link (`?invite=`), it names
 * the community and who invites, and joins on one press. A members-only
 * community takes only people a member has let in: then the page knocks at the
 * inviter's door or gives them one message to send back, and finishes joining
 * by itself once they are let in. Joining never asks anyone for a vouch: while
 * fewer than four people are verified a request takes the one verification
 * place, so a person asks for it themself, on Get verified.
 * Without a link, an invitation is pasted or scanned, as before.
 */
const JoinCommunity: React.FC = () => {
  const t = useT();
  const { showAlert, alertElement } = useAlert();
  // The Digital Agent profile, which the member list records so that other
  // members can show this member's name.
  const { publicKey, serverUrl, digitalAgentContractId, digitalAgentProfile, digitalAgentProfileChecked, contracts } =
    useAppSelector((state) => state.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  // After the `#` in a link made since 31 December 2026; as `?invite=` in one from before (inviteCodeIn).
  const linkCode = inviteCodeIn(location.search, location.hash);
  // The invitation the page was opened with; only when the address names none, the one the person
  // opened before they had a profile.
  const [linked, setLinked] = useState<Invite | null>(() => inviteToShow(linkCode, window.location.hash, pendingInvite));
  const brokenLink = linkCode !== null && !parseInvite(linkCode);
  const [scannedData, setScannedData] = useState<string>('');
  const [parsedInvite, setParsedInvite] = useState<Invite | null>(linked);
  const [isJoining, setIsJoining] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  // Store decoded data for display and editing
  const [decodedData, setDecodedData] = useState('');
  // A members-only community refused the join: the request a member needs, to let this person in.
  // `knocked`: the inviter was told at their door, so the person has nothing to send.
  // `spent`: the invitation was to let them in by itself, and no longer does.
  const [askIn, setAskIn] = useState<{ link: string; copied: boolean; knocked: boolean; spent: boolean } | null>(null);
  const [missedCheck, setMissedCheck] = useState(false);
  // The person's node has to ask them about a step: the page cannot finish by itself, so it stops
  // trying and offers a button. Only a press may open the node's page.
  const [needsPress, setNeedsPress] = useState(false);
  // The door (with its community) where a knock got through while this page was open.
  const [heardAt, setHeardAt] = useState('');
  // False once the person has left the page: what is still on its way then finishes without a page,
  // starts no wait and takes nobody anywhere. Before the effects below: they read it.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // An address from before carries the invitation where a reload sends it to the site's host: put it
  // after the `#`, where the browser keeps it to itself (release test, 31 December 2026, S5-T3-1).
  const inQuery = new URLSearchParams(location.search).has(INVITE_PARAM);
  useEffect(() => {
    if (!(inQuery && linked)) return;
    // Anything else in the query (`demo=true`, say) stays where it was.
    const rest = new URLSearchParams(location.search);
    rest.delete(INVITE_PARAM);
    const [path, hash] = invitePath(linked).split('#');
    navigate(`${path}${rest.toString() ? `?${rest.toString()}` : ''}#${hash}`, { replace: true });
  }, [inQuery, linked, navigate, location.search]);

  // A link opened now takes the place of an invitation kept from before.
  useEffect(() => {
    if (linkCode !== null && linked && pendingInvite()) rememberInvite(linked);
  }, [linkCode, linked]);

  // A newcomer gives their name first: the member list shows members by it. The welcome steps
  // bring them back here with the invitation.
  useEffect(() => {
    if (!linked || !digitalAgentProfileChecked || digitalAgentProfile) return;
    rememberInvite(linked);
    navigate('/welcome', { replace: true });
  }, [linked, digitalAgentProfileChecked, digitalAgentProfile, navigate]);

  const failJoin = (message: string) => {
    setIsJoining(false);
    showAlert(message, { title: t('common.errorTitle', 'Something went wrong') });
  };

  // Joined: nothing is left to ask, and the invitation has done its work.
  const settle = useCallback((contract: string) => {
    if (publicKey) noteAskedToJoin(publicKey, contract, false);
    forgetInviteTo(contract);
  }, [publicKey]);

  // Joined (or already a member): refresh the contract list, which now holds
  // the community, and open the community.
  // Set while a join finishes here: the page then opens the community itself, with its "you are in" note.
  const finishing = useRef(false);
  const finishJoin = useCallback(async (contract: string) => {
    finishing.current = true;
    setIsResetting(true);
    setIsJoining(false);
    settle(contract);
    // A ballot paper comes with joining, so the next secret vote finds them on its list. The community's page tries again if this did not get through.
    if (secretVoteOffered()) void ensureBallotPaper(contract).catch((err) => console.warn('No ballot paper yet:', err));
    try {
      if (serverUrl && publicKey) await dispatch(fetchContracts());
    } catch (error) {
      console.error('Failed to refresh contracts:', error);
      // Continue with the flow even if refresh fails
    }
    setIsResetting(false);
    if (mounted.current) navigate(`/community/${contract}`, { replace: true, state: { joined: true } });
  }, [dispatch, navigate, publicKey, serverUrl, settle]);

  // Already a member: the invitation has nothing left to do. A guest is not in yet: a join with an
  // invitation's key passes through being one, and may have been cut short there.
  const holdsLinked = !!linked && contracts.some((c) => c.id.toLowerCase() === linked.contract.toLowerCase() && c.role !== 'guest');

  const handleScanQR = () => {
    setShowScanner(true);
  };

  const handleScanResult = (codes: { rawValue: string }[]) => {
    if (codes && codes.length > 0 && codes[0].rawValue) {
      const result = codes[0].rawValue;
      setShowScanner(false);
      const decoded = inviteFromText(result);
      setParsedInvite(decoded);
      setDecodedData(decoded ? JSON.stringify({ server: decoded.server, agent: decoded.agent, contract: decoded.contract }, null, 2) : '');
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
    // A pasted or scanned invitation too: the name first, or the member list shows none for good.
    if (!digitalAgentProfile) {
      if (!digitalAgentProfileChecked) return;
      rememberInvite(parsedInvite);
      navigate('/welcome');
      return;
    }
    setIsJoining(true);
    setAskIn(null);
    // Their node lists the community before the join is finished: this press finishes it.
    finishing.current = true;
    try {
      // The user approves the join on their node; once their node holds the
      // community, they enroll in its member list.
      await joinCommunity({
        contractId: contract,
        host: { server, agent },
        serverUrl,
        profile: digitalAgentContractId || '',
        edition: parsedInvite.edition,
        key: parsedInvite.key,
      });
      await finishJoin(contract);
    } catch (error) {
      finishing.current = false;
      const message = error instanceof Error ? error.message : String(error);
      // Whether the community is open says what a refusal means; a node that cannot say leaves it unknown.
      const open = /refused/i.test(message) ? await answersVisitors(contract, { server, agent }).catch(() => null) : null;
      if (!/refused/i.test(message)) {
        reportError('JoinCommunity', error);
        // Said once: either "could not be reached", or "Couldn't join" with one plain reason.
        if (errorKind(error) === 'network') failJoin(t('join.unreachable', 'The community could not be reached to finish joining. Try again in a moment.'));
        else failJoin(failureText(error, t, (reason) => t('join.failed', "Couldn't join this community: {error}", { error: reason })));
      } else if (open === null) {
        failJoin(t('join.unreachable', 'The community could not be reached to finish joining. Try again in a moment.'));
      } else if (open) {
        // An open community refuses only a join made for another version of it. This invitation has ended.
        forgetInviteTo(contract);
        failJoin(t('join.olderVersion', 'This community was created with an earlier version of the app, and can no longer take new members. Ask its founder to create it again.'));
      } else {
        // A members-only community lets in only people a member has named.
        setIsJoining(false);
        noteAskedToJoin(publicKey, contract, true);
        keyShown.current = true;
        const link = joinRequestLink(contract, publicKey, digitalAgentProfile?.displayName ?? '');
        // The inviter's door, when the invitation names one: their app shows them who knocked.
        // Without it (an older invitation, or the knock did not get through) the person sends the link.
        let knocked = false;
        if (parsedInvite.door) {
          setIsJoining(true);
          knocked = await knock(
            { door: parsedInvite.door, host: { server, agent }, community: contract },
            { node: serverUrl, profile: digitalAgentContractId || '', name: digitalAgentProfile?.displayName?.trim() ?? '' },
          ).then(() => {
            noteKnocked(publicKey, contract, parsedInvite.door);
            return true;
          }, (err) => {
            console.warn('[Join] the knock did not get through:', err);
            return false;
          });
          setIsJoining(false);
        }
        setAskIn({ link, copied: false, knocked, spent: !!parsedInvite.key });
        setNeedsPress(false);
        startWaiting();
      }
    }
  };

  // Opened again after asking (the link, or a reload): the page waits for the member as before.
  const resumed = !askIn && !isJoining && !!linked && !!publicKey && !!digitalAgentProfile && !holdsLinked && hasAskedToJoin(publicKey, linked.contract);
  const doorHere = linked?.door ? `${linked.contract} ${linked.door}` : '';
  const heard = !!doorHere && !!linked && !!publicKey && (heardAt === doorHere || hasKnocked(publicKey, linked.contract, linked.door));
  const waiting = askIn ?? (resumed && linked && publicKey
    ? { link: joinRequestLink(linked.contract, publicKey, digitalAgentProfile?.displayName ?? ''), copied: false, knocked: heard, spent: false }
    : null);

  // The knock did not get through before (or the page was closed first): once more, quietly, each
  // time the page is opened. Until it does, the page gives the message to send.
  const knockAgain = resumed && !!doorHere && !heard;
  const knockedAgainAt = useRef('');
  useEffect(() => {
    if (!knockAgain || !linked || !publicKey || !serverUrl || knockedAgainAt.current === doorHere) return;
    knockedAgainAt.current = doorHere;
    const link = joinRequestLink(linked.contract, publicKey, digitalAgentProfile?.displayName ?? '');
    void knock(
      { door: linked.door, host: { server: linked.server, agent: linked.agent }, community: linked.contract },
      { node: serverUrl, profile: digitalAgentContractId || '', name: digitalAgentProfile?.displayName?.trim() ?? '' },
      { quiet: true },
    ).then(
      () => {
        noteKnocked(publicKey, linked.contract, linked.door);
        setHeardAt(doorHere);
        // The person may have copied the message meanwhile, which keeps the wait as it was then.
        setAskIn((now) => (now?.link === link ? { ...now, knocked: true } : now));
      },
      (err) => console.warn('[Join] the knock did not get through:', err),
    );
  }, [knockAgain, linked, publicKey, serverUrl, doorHere, digitalAgentContractId, digitalAgentProfile]);

  // While a member has not let the person in, try the join again now and then, quietly: it never
  // opens the node's page, and only for a community this person asked to join.
  const waitingFor = waiting ? parsedInvite : null;
  // The loop reads the latest values through a ref. It starts when the page starts waiting, from
  // the Join press itself as well as from the render that shows the wait (a page opened again):
  // a render effect alone was seen not to run after the press, and the page then never finished.
  const latest = useRef({ invite: parsedInvite, serverUrl, profile: digitalAgentContractId || '', finishJoin, settle });
  useEffect(() => {
    latest.current = { invite: parsedInvite, serverUrl, profile: digitalAgentContractId || '', finishJoin, settle };
  });
  // The key is shown once here: an invitation that did not let the person in will not the next time.
  const keyShown = useRef(false);
  const loop = useRef<{ timer: number; seen: () => void; trying: boolean; tries: number; last: number } | null>(null);
  const stopWaiting = useCallback(() => {
    if (!loop.current) return;
    window.clearTimeout(loop.current.timer);
    document.removeEventListener('visibilitychange', loop.current.seen);
    loop.current = null;
  }, []);
  const startWaiting = useCallback((now = false) => {
    if (loop.current || !mounted.current) return;
    const tryAgain = async () => {
      const state = loop.current;
      const now = latest.current;
      if (!state || state.trying || finishing.current || document.visibilityState !== 'visible' || !now.invite || !now.serverUrl) return;
      state.trying = true;
      state.last = Date.now();
      const key = keyShown.current ? '' : now.invite.key;
      keyShown.current = true;
      try {
        await joinCommunity({
          contractId: now.invite.contract,
          host: { server: now.invite.server, agent: now.invite.agent },
          serverUrl: now.serverUrl,
          profile: now.profile,
          edition: now.invite.edition,
          key,
          quiet: true,
        });
        if (loop.current === state) {
          stopWaiting();
          await latest.current.finishJoin(now.invite.contract);
        } else {
          // The person left the page, or put the invitation aside, while this try was out: they are in.
          now.settle(now.invite.contract);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (loop.current !== state) return;
        if (needsTrust(err)) {
          stopWaiting();
          setNeedsPress(true);
          return;
        }
        // Still refused is the expected answer; anything else is said once, quietly.
        setMissedCheck(!/refused/i.test(message));
      } finally {
        state.trying = false;
      }
    };
    const seen = () => {
      if (loop.current && Date.now() - loop.current.last > LOOK_AGAIN_MS) void tryAgain();
    };
    const again = () => {
      const state = loop.current;
      if (!state) return;
      state.timer = window.setTimeout(() => {
        state.tries += 1;
        void tryAgain();
        if (loop.current === state) again();
      }, checkDelay(state.tries));
    };
    loop.current = { timer: 0, seen, trying: false, tries: 0, last: 0 };
    again();
    document.addEventListener('visibilitychange', seen);
    if (now) seen();
  }, [stopWaiting]);
  const waitingKey = waitingFor && serverUrl && publicKey ? `${publicKey} ${waitingFor.contract}` : '';
  useEffect(() => {
    if (waitingKey) startWaiting();
  }, [waitingKey, startWaiting]);
  useEffect(() => stopWaiting, [stopWaiting]);

  // The person's node holds the community. That is only half of joining: one who asked to join here,
  // or whose join was cut short after the node's part, still has to enroll, and the community opens
  // with its "you are in" note. A member is simply taken there. When the community does not say
  // which it is, the page enrolls: for a member that changes nothing. Not before there is a profile
  // (the effect above asks for one): the member list would show no name.
  const hasProfile = !!digitalAgentProfile;
  useEffect(() => {
    if (!holdsLinked || !linked || !publicKey || !hasProfile || finishing.current) return;
    if (hasAskedToJoin(publicKey, linked.contract)) {
      startWaiting(true);
      return;
    }
    let current = true;
    void isMember(linked.contract, publicKey).catch(() => false).then((member) => {
      if (!current || finishing.current) return;
      // A join under way here finishes by itself.
      if (!member || loop.current) {
        startWaiting(true);
        return;
      }
      settle(linked.contract);
      navigate(`/community/${linked.contract}`, { replace: true });
    });
    return () => {
      current = false;
    };
  }, [hasProfile, holdsLinked, linked, navigate, publicKey, settle, startWaiting]);

  // The person does not want this invitation (now): the page offers to paste or scan another one.
  // Opening its link again brings it back, with the wait where it was.
  const putAside = () => {
    stopWaiting();
    forgetInvite();
    setLinked(null);
    setParsedInvite(null);
    setAskIn(null);
    setMissedCheck(false);
    setNeedsPress(false);
    setScannedData('');
    setDecodedData('');
    navigate('/identity/join', { replace: true });
  };
  const anotherButton = (
    <Button variant="ghost" disabled={isJoining || isResetting} onClick={putAside}>
      {t('join.useAnother', 'Use another invitation')}
    </Button>
  );

  // When user manually enters data, treat it as decoded JSON with only the three fields
  const handleManualInput = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setDecodedData(value);
    setScannedData('');
    // The whole message a member sent is accepted: the code is read out of the words around it.
    setParsedInvite(inviteFromText(value));
  };

  // A member card's code names a member and lets no one in. Invitation codes from before 22 Dec 2026
  // were packed the same way and nothing tells them apart, so the words below are true of both.
  const scannedCard = !!scannedData && !parsedInvite && !!decodeCommunityInvitation(scannedData);

  // The message the person sends back to be let in: their name and the link.
  const myName = digitalAgentProfile?.displayName?.trim() ?? '';
  const communityName = parsedInvite?.name ?? '';
  const askMessage = (link: string) => {
    if (myName && communityName) return t('join.wait.message', 'Hi, it is {me}. Please let me into {name} on Gloki: {link}', { me: myName, name: communityName, link });
    if (myName) return t('join.wait.messageNoCommunity', 'Hi, it is {me}. Please let me into the community on Gloki: {link}', { me: myName, link });
    return t('join.wait.messageUnnamed', 'Hi. Please let me into the community on Gloki: {link}', { link });
  };

  const joinLabel = isJoining
    ? t('join.joining', 'Joining. This can take a minute.')
    : isResetting
      ? t('join.resetting', 'Resetting…')
      : needsPress
        ? t('join.finish.cta', 'Finish joining')
        : communityName
        ? t('join.ctaNamed', 'Join {name}', { name: communityName })
        : t('join.cta', 'Join community');

  // The page from a link: who invites, where, and one button.
  if (linked && !waiting) {
    return (
      <div className={styles.container}>
        <div className={styles.content}>
          <section className={styles.inviteCard} aria-labelledby="inviteTitle">
            <h2 id="inviteTitle" className={styles.inviteTitle} dir="auto">
              {linked.by && linked.name
                ? t('join.link.titleBoth', '{by} invites you to {name}', { by: linked.by, name: linked.name })
                : linked.name
                  ? t('join.link.titleName', 'You are invited to {name}', { name: linked.name })
                  : t('join.link.title', 'You are invited to a community')}
            </h2>
            <p className={styles.introLine}>
              {needsPress
                ? t('join.finish.lead', 'You are almost in. Your node has to ask you about the last step.')
                : linked.key
                ? t('join.link.leadKey', 'Press Join and you are in. This invitation is for you: it lets in one person.')
                : t('join.link.lead', 'Press Join. If the community is for members only, the person who invited you lets you in, and this page finishes by itself.')}
            </p>
            <div className={styles.joinActions}>
              <Button
                variant="primary"
                size="lg"
                leftIcon={<CheckCircle size={16} />}
                loading={isJoining || isResetting}
                disabled={!digitalAgentProfile}
                onClick={handleJoinCommunity}
              >
                {joinLabel}
              </Button>
              {anotherButton}
            </div>
          </section>
        </div>
        {alertElement}
      </div>
    );
  }

  // Waiting for a member to let the person in.
  if (waiting) {
    const message = askMessage(waiting.link);
    const sendBlock = (
      <>
        <blockquote className={styles.message} dir="auto">{message}</blockquote>
        <div className={styles.sendRow}>
          <a
            className={styles.sendButton}
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={18} aria-hidden />
            {t('join.wait.whatsapp', 'Send on WhatsApp')}
          </a>
          <Button
            variant="secondary"
            leftIcon={<Copy size={16} />}
            onClick={() => {
              // Where the browser will not copy, the message stays on the page to copy by hand.
              void navigator.clipboard?.writeText(message).then(
                () => setAskIn({ ...waiting, copied: true }),
                () => undefined,
              );
            }}
          >
            {waiting.copied ? t('join.askIn.copied', 'Copied') : t('join.wait.copy', 'Copy the message')}
          </Button>
        </div>
      </>
    );
    return (
      <div className={styles.container}>
        <div className={styles.content}>
          <section className={styles.inviteCard} aria-labelledby="waitTitle">
            <h2 id="waitTitle" className={styles.inviteTitle} dir="auto">
              {!waiting.knocked
                ? t('join.wait.title', 'One step left: a member lets you in')
                : parsedInvite?.by
                  ? t('join.knocked.title', '{by} has been asked to let you in', { by: parsedInvite.by })
                  : t('join.knocked.titleUnnamed', 'The member who invited you has been asked to let you in')}
            </h2>
            {waiting.spent && (
              <p className={styles.introLine}>
                {t('join.spent', 'This invitation no longer lets anyone in by itself: it was already used, taken back, or is too old.')}
              </p>
            )}
            <p className={styles.introLine}>
              {waiting.knocked && needsPress
                ? t('join.finish.waitKnocked', 'You do not need to send anything. Your node has to ask you before you can join, so this page cannot finish by itself. Once you are let in, press Finish joining.')
                : waiting.knocked
                ? t('join.knocked.body', 'You do not need to send anything. Once you are let in, this page joins by itself. You can also close it and open the invitation again later.')
                : parsedInvite?.by
                  ? t('join.wait.send', 'Send this message to {by}. When they open the link, they can let you in with one press.', { by: parsedInvite.by })
                  : t('join.wait.sendUnnamed', 'Send this message to the member who invited you. When they open the link, they can let you in with one press.')}
            </p>
            {waiting.knocked && !needsPress && (
              <div className={styles.progress} role="status">
                <span className="loading-spinner-small" aria-hidden />
                <span>
                  {missedCheck
                    ? t('join.wait.missed', 'The last check got no answer. This page will try again by itself.')
                    : t('join.knocked.checking', 'Waiting to be let in.')}
                </span>
              </div>
            )}
            {waiting.knocked ? (
              <details className={styles.fallback}>
                <summary>
                  {parsedInvite?.by
                    ? t('join.knocked.fallback', 'Taking long? Send {by} a message', { by: parsedInvite.by })
                    : t('join.knocked.fallbackUnnamed', 'Taking long? Send the member a message')}
                </summary>
                {sendBlock}
              </details>
            ) : sendBlock}
            {!waiting.knocked && needsPress && (
              <p className={styles.introLine}>
                {t('join.finish.wait', 'Your node has to ask you before you can join, so this page cannot finish by itself. Once you are let in, press Finish joining.')}
              </p>
            )}
            {!waiting.knocked && !needsPress && (
              <div className={styles.progress} role="status">
                <span className="loading-spinner-small" aria-hidden />
                <span>
                  {missedCheck
                    ? t('join.wait.missed', 'The last check got no answer. This page will try again by itself.')
                    : t('join.wait.checking', 'Once you are let in, this page joins by itself. Leave it open, or open the invitation again later.')}
                </span>
              </div>
            )}
            <Button variant={needsPress ? 'primary' : 'ghost'} loading={isJoining || isResetting} onClick={handleJoinCommunity}>
              {needsPress ? t('join.finish.cta', 'Finish joining') : t('join.wait.now', 'I have been let in, join now')}
            </Button>
            {anotherButton}
          </section>
        </div>
        {alertElement}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        {brokenLink && (
          <Banner tone="error" title={t('join.brokenLinkTitle', 'This invitation link is not complete')}>
            {t('join.brokenLinkBody', 'Part of the link may have been cut off. Ask the member to send it again.')}
          </Banner>
        )}
        {/* The title renders in the AppHeader block (D3); the intro leads the content. */}
        <p className={styles.introLine}>{t('join.intro', 'Ask a member for an invitation. Scan its QR code, or paste the invitation below.')}</p>
        <div className={styles.manualInputSection}>
          <h2>{t('join.manualTitle', 'Paste the invitation')}</h2>
          <p className={styles.tutorialText}>
            {t('join.manualHelp', 'Paste the whole message here, without changing anything.')}
          </p>
          <div className="form-group">
            <label htmlFor="qrData">{t('join.credentialsLabel', 'Invitation text')}</label>
            <textarea
              id="qrData"
              value={decodedData}
              onChange={handleManualInput}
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
              !digitalAgentProfileChecked ||
              !parsedInvite ||
              !parsedInvite?.server ||
              !parsedInvite?.agent ||
              !parsedInvite?.contract
            }
            onClick={handleJoinCommunity}
          >
            {joinLabel}
          </Button>
        </div>

        {/* Scanned or pasted text with no invitation in it says so (paste is the main way in). */}
        {scannedCard ? (
          <Banner tone="error" title={t('join.memberCardTitle', 'This code cannot be used to join')}>
            {t('join.memberCardBody', 'It is a member card or an older invitation. Ask a member to send you a new invitation link.')}
          </Banner>
        ) : (scannedData || decodedData.trim().length >= 12) && !parsedInvite && (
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
