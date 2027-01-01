import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banner, Button } from '../shared';
import { useT } from '../../i18n';
import { communityAccess, communityEdition, letIn, myOpenInvitations, takeBackInvitation } from '../../services/contracts/glokiEngageCommunity';
import { agentInRequest, knockInParams, nameInParams, requestInParams } from '../../utils/joinRequest';
import styles from './LetIn.module.scss';
import { failureText, reportError } from '../../services/errorText';
import { useRequesterSummaries, useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { mustWait, vouch } from '../../services/verificationRegistry';
import { refreshKnocks } from '../../hooks/useDoorKnocks';
import { useContractSync } from '../collaboration/flows/shared/useContractSync';
import { inTap } from '../../services/ibc';
import { isPilot } from '../../appMode';

interface LetInProps {
  communityId: string;
  /** The community's members, by agent id. */
  members: string[];
}

/**
 * On a members-only community's member page: says so, and lets a member name
 * a person who may join, from the link or code that person sent them. Renders
 * nothing for an open community. Opened from a person's link, it names them
 * where it can, and, when they also asked this member to vouch for them, offers
 * that vouch on the same page.
 */
const LetIn: React.FC<LetInProps> = ({ communityId, members }) => {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [membersOnly, setMembersOnly] = useState<{ id: string; yes: boolean } | null>(null);
  const [request, setRequest] = useState(() => requestInParams(params));
  // The request the page was opened with, and whose it is:
  // - from the person's own link, with the name they put there: their own word, used only when the
  //   vouch request has none;
  // - or from the menu's row for a knock (`knocked`): they pressed Join on this member's invitation.
  const read = () => ({ request: requestInParams(params), name: nameInParams(params), knocked: knockInParams(params) });
  const [{ request: opened, name: openedName, knocked }, setArrived] = useState(read);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  // The person let in last, kept for the vouch that may follow.
  const [admitted, setAdmitted] = useState('');
  // The menu can bring another request while this page is open.
  const arriving = requestInParams(params);
  if (arriving && arriving !== opened) {
    setArrived(read());
    setRequest(arriving);
    setOutcome(null);
    setAdmitted('');
  }
  const [vouching, setVouching] = useState(false);
  const [vouchOutcome, setVouchOutcome] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  // This member's own invitations that would still let someone in.
  const [open, setOpen] = useState<string[]>([]);
  // One was made or used while this page is open: the list is read again on the community's events.
  const [writes, setWrites] = useState(0);
  useContractSync(communityId, () => setWrites((n) => n + 1));
  const [takingBack, setTakingBack] = useState(false);
  const [takenBack, setTakenBack] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const registry = useVerificationRegistry();
  const names = useRequesterSummaries();

  useEffect(() => {
    let cancelled = false;
    communityAccess(communityId).then(
      (access) => {
        if (!cancelled) setMembersOnly({ id: communityId, yes: access.membersOnly });
      },
      // A community that does not answer shows no box; the page's own reads report the trouble.
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [communityId]);

  useEffect(() => {
    let cancelled = false;
    communityEdition(communityId)
      .then((edition) => (edition === 2 ? myOpenInvitations(communityId) : []))
      .then((list) => !cancelled && setOpen(list), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [communityId, writes]);

  const shown = membersOnly?.id === communityId && membersOnly.yes;
  // Opened from a person's request link: the box is what the member came for.
  useEffect(() => {
    if (!shown || !opened) return;
    sectionRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [shown, opened]);

  if (!shown) return null;

  const agent = agentInRequest(request, communityId);
  const already = !!agent && members.some((m) => m.toLowerCase() === agent.toLowerCase());
  const me = registry.me?.publicKey ?? '';
  // A request from this person to this member, still open: the vouch can follow the let in.
  const asksVouch = (who: string) =>
    !!who && !!me && registry.isVerified(me) &&
    (registry.status?.requests ?? []).some((r) => r.requester.toLowerCase() === who.toLowerCase() && r.approver === me && r.status === 'pending');
  const nameOf = (who: string) => names.get(who)?.name || names.get(who.toLowerCase())?.name || '';
  const linkName = (who: string) => (opened && who.toLowerCase() === opened.toLowerCase() ? openedName : '');
  const requesterName = agent ? nameOf(agent) || linkName(agent) : '';
  const admittedName = admitted ? nameOf(admitted) || linkName(admitted) : '';

  const handleLetIn = async () => {
    if (!agent || already) return;
    setBusy(true);
    setOutcome(null);
    setVouchOutcome(null);
    try {
      await letIn(communityId, agent);
      void refreshKnocks();
      // They may have asked this member to vouch since the last read: one read, so it can be offered now.
      void registry.refresh();
      setAdmitted(agent);
      setRequest('');
      if (requestInParams(params)) setParams({}, { replace: true });
      setOutcome({
        tone: 'success',
        text: requesterName
          ? t('members.letIn.doneNamed', '{name} is let in. If their page is open, they join by themselves; if not, they open your invitation again.', { name: requesterName })
          : t('members.letIn.doneAuto', 'They are let in. If their page is open, they join by themselves; if not, they open your invitation again.'),
      });
    } catch (err) {
      reportError('LetIn', err);
      setOutcome({ tone: 'error', text: failureText(err, t, (error) => t('members.letIn.failed', "They were not let in. {error}", { error })) });
    } finally {
      setBusy(false);
    }
  };

  const handleTakeBack = async () => {
    setTakingBack(true);
    setTakenBack(null);
    try {
      for (const ticket of open) await takeBackInvitation(communityId, ticket);
      setTakenBack({
        tone: 'success',
        text: open.length === 1
          ? t('members.invites.takenBackOne', 'Taken back. That link no longer lets anyone in.')
          : t('members.invites.takenBack', 'Taken back. Those links no longer let anyone in.'),
      });
    } catch (err) {
      reportError('LetIn.takeBack', err);
      setTakenBack({ tone: 'error', text: failureText(err, t, (error) => t('members.invites.failed', 'Not every invitation was taken back. {error}', { error })) });
    } finally {
      // What is left, whichever way it went: one may have been used meanwhile.
      setOpen(await myOpenInvitations(communityId).catch(() => open));
      setTakingBack(false);
    }
  };

  const handleVouch = async () => {
    if (!admitted) return;
    setVouching(true);
    setVouchOutcome(null);
    try {
      await vouch(admitted);
      setVouchOutcome({ tone: 'success', text: t('members.letIn.vouched', 'You vouched for them. They will see it on their Get verified page.') });
    } catch (err) {
      reportError('LetIn.vouch', err);
      setVouchOutcome({ tone: 'error', text: failureText(err, t, (error) => t('members.letIn.vouchFailed', 'Your vouch was not recorded. {error}', { error })) });
    } finally {
      // Refused because someone else has just got the place: the page then says to wait.
      await registry.refresh().catch(() => undefined);
      setVouching(false);
    }
  };

  // While someone else holds the one verification place, a vouch for anyone but them is refused.
  const waits = (who: string) => mustWait(registry.status, who);
  const vouchLater = (
    <p className={styles.help}>
      {t('members.letIn.vouchLater', 'They also asked you to vouch for them. Someone else is being verified now, so you can vouch for them once the place is free. Their request stays on your “Get verified” page.')}
    </p>
  );
  const offerVouch = !!admitted && (asksVouch(admitted) || vouchOutcome !== null);

  return (
    <section ref={sectionRef} className={styles.letIn} aria-labelledby="letInTitle">
      <p className={styles.note}>
        {isPilot
          ? t('pilot.shared.community.members', 'Only members can read its drafts and comments and see who its members are. A person can join once a member has let them in. The people who run the members’ servers can read it too.')
          : t('council.b.membersOnlyNote', "Only members can read this community: its problems, solutions and comments, and this list. The people who run the members' servers can read it too.")}
      </p>
      <h2 id="letInTitle" className={styles.title}>
        {requesterName
          ? t('members.letIn.titleNamed', '{name} asks to join', { name: requesterName })
          : t('members.letIn.title', 'Let someone in')}
      </h2>
      <p id="letInHelp" className={styles.help}>
        {opened && agent && request === opened && knocked
          ? requesterName
            ? t('members.letIn.helpFromKnockNamed', '{name} pressed Join on your invitation. Let them in only if you know them. Once in, they can read everything in this community, and this cannot be undone.', { name: requesterName })
            : t('members.letIn.helpFromKnock', 'Someone pressed Join on your invitation. Let them in only if you know them. Once in, they can read everything in this community, and this cannot be undone.')
          : opened && agent && request === opened
          ? t('members.letIn.helpFromLink', 'Let them in only if you know them and they sent you this link themselves. Once in, they can read everything in this community, and this cannot be undone.')
          : t('members.letIn.help', 'A person who wants to join sends you a link or a code. Paste it here. Let in only someone you know, who sent it to you themselves. Once you let them in they can read everything in this community, and this cannot be undone.')}
      </p>
      <label htmlFor="letInRequest" className={styles.label}>{t('members.letIn.label', 'Their link or code')}</label>
      <input
        id="letInRequest"
        type="text"
        value={request}
        onChange={(e) => {
          setRequest(e.target.value);
          setOutcome(null);
        }}
        className={`input-field ${styles.input}`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        disabled={busy}
        aria-invalid={(!!request.trim() && !agent) || already}
        aria-describedby={request.trim() && (!agent || already) ? 'letInHelp letInProblem' : 'letInHelp'}
      />
      {request.trim() && !agent && (
        <p id="letInProblem" className={styles.problem} role="alert">{t('members.letIn.invalid', 'This is not a request to join this community.')}</p>
      )}
      {already && (
        <p id="letInProblem" className={styles.problem} role="alert">{t('members.letIn.already', 'This person is already a member.')}</p>
      )}
      <Button variant="primary" loading={busy} disabled={!agent || already} onClick={() => void inTap(handleLetIn)} className={styles.cta}>
        {requesterName
          ? t('members.letIn.ctaNamed', 'Let {name} in', { name: requesterName })
          : t('members.letIn.cta', 'Let them in')}
      </Button>
      {agent && !already && asksVouch(agent) && (waits(agent) ? vouchLater : (
        <p className={styles.help}>
          {t('members.letIn.alsoVouch', 'They also asked you to vouch for them. You can do that right after letting them in.')}
        </p>
      ))}
      {outcome && (
        <Banner tone={outcome.tone} className={styles.outcome}>{outcome.text}</Banner>
      )}
      {offerVouch && (vouchOutcome?.tone !== 'success' && !vouching && waits(admitted) ? <div className={styles.vouch} role="status">{vouchLater}</div> : (
        <div className={styles.vouch}>
          <h3 className={styles.title}>
            {admittedName
              ? t('members.letIn.vouchTitleNamed', 'Vouch for {name}?', { name: admittedName })
              : t('members.letIn.vouchTitle', 'Vouch for them?')}
          </h3>
          <p className={styles.help}>
            {t('council.b.vouch.meaning', 'Vouch only for someone you know: you have met them, or worked with them over time. One video call with a stranger is not enough. You cannot take a vouch back.')}
          </p>
          {vouchOutcome?.tone !== 'success' && (
            <Button variant="primary" loading={vouching} onClick={() => void inTap(handleVouch)}>
              {t('members.letIn.vouchCta', 'Yes, I know them: vouch')}
            </Button>
          )}
          {vouchOutcome && (
            <Banner tone={vouchOutcome.tone} className={styles.outcome}>{vouchOutcome.text}</Banner>
          )}
        </div>
      ))}
      {(open.length > 0 || takenBack) && (
        <div className={styles.vouch}>
          <h3 className={styles.title}>{t('members.invites.title', 'Your open invitations')}</h3>
          {open.length > 0 && (
            <>
              <p className={styles.help}>
                {open.length === 1
                  ? t('members.invites.one', 'One invitation you made has not been used. Whoever has that link can still join.')
                  : t('members.invites.many', '{n} invitations you made have not been used. Whoever has one of those links can still join.', { n: open.length })}
              </p>
              <Button variant="secondary" loading={takingBack} onClick={handleTakeBack}>
                {open.length === 1
                  ? t('members.invites.takeBackOne', 'Take it back')
                  : t('members.invites.takeBackMany', 'Take them back')}
              </Button>
            </>
          )}
          {takenBack && <Banner tone={takenBack.tone} className={styles.outcome}>{takenBack.text}</Banner>}
        </div>
      )}
    </section>
  );
};

export default LetIn;
