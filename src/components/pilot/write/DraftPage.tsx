import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import { Badge, Banner, Button, EmptyState } from '../../shared';
import { listComments, listDrafts, paths, rules, type Draft } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useI18n } from '../../../i18n';
import { useDemoMode } from '../../../hooks/useDemoMode';
import { noteOpened } from '../home/opened';
import { CopyBox, LoadState, Section, whenText } from '../shared';
import Closed from './Closed';
import Composer from './Composer';
import Cosign from './Cosign';
import DraftForm from './DraftForm';
import Signer from './Signer';
import Threads from './Threads';
import { cosignedBy, cosignedEarlier, readKept, standingDrafts, threadsOf, useKeptName, useRoundList, useWritingOpen, useMe } from './writing';
import styles from './write.module.scss';

/** One draft: read, co-sign, comment on, revise; at `draft/new`, write a new one. */
const DraftPage: React.FC = () => {
  const { draftId } = useParams<{ draftId: string }>();
  const id = draftId === undefined || draftId === 'new' ? null : Number(draftId);
  const [query] = useSearchParams();
  // `?revise=1`, so that Back closes the form and a reload keeps it.
  const revising = id !== null && query.get('revise') === '1';
  return <OneDraft key={`${id}${revising ? '/revise' : ''}`} id={id} revising={revising} />;
};

/** How often a draft that was just saved is looked for before the page says it is not there. */
const LOOKS = 6;

const OneDraft: React.FC<{ id: number | null; revising: boolean }> = ({ id, revising }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { ref: address, ballots } = useRound();
  const open = useWritingOpen();
  const me = useMe();
  const drafts = useRoundList(listDrafts);
  const list = paths.roundPath(address, 'write');

  // The organizer's node may answer a read a moment after it took the write.
  const { state } = useLocation() as { state: { savedDraft?: number } | null };
  const [looks, setLooks] = useState(0);
  const { data, reload } = drafts;
  const lookAgain = id !== null && state?.savedDraft === id && looks < LOOKS && !!data && !data.some((d) => d.id === id);
  useEffect(() => {
    if (!lookAgain) return;
    const timer = window.setTimeout(() => { setLooks((n) => n + 1); reload(); }, 1000);
    return () => window.clearTimeout(timer);
  }, [lookAgain, looks, reload]);

  const opened = (saved: number) => {
    void navigate(paths.roundPath(address, `draft/${saved}`), { replace: true, state: { savedDraft: saved } });
  };

  const page = (all: Draft[]) => {
    if (id === null) return open ? <NewDraft drafts={all} onSaved={opened} onCancel={() => navigate(list)} /> : <TooLate what="new" />;
    const draft = all.find((d) => d.id === id);
    if (!draft) {
      return (
        <EmptyState
          icon={<FileQuestion size={48} aria-hidden />}
          title={t('pilot.write.missing.title', 'This draft cannot be found')}
          message={t('pilot.write.missing.body', 'The link may be incomplete. You can find every draft in the list.')}
          action={<Button onClick={() => navigate(list)}>{t('pilot.write.allDrafts', 'All drafts')}</Button>}
        />
      );
    }
    const standing = standingDrafts(all, open ? null : ballots?.approval?.draftIds ?? null).find((d) => d.rootId === draft.rootId) ?? draft;
    if (revising && standing === draft && rules.sameAgent(draft.author, me)) {
      const here = paths.roundPath(address, `draft/${draft.id}`);
      return open
        ? <DraftForm draft={draft} drafts={all} onSaved={opened} onCancel={() => navigate(here, { replace: true })} />
        : <TooLate what={`draft-${draft.rootId}`} />;
    }
    return <Reading draft={draft} standing={standing} drafts={all} open={open} onChanged={reload} />;
  };

  return (
    <>
      <Link className={styles.back} to={list}>
        <ArrowLeft size={18} aria-hidden />{t('pilot.write.allDrafts', 'All drafts')}
      </Link>
      <LoadState state={lookAgain ? { ...drafts, data: undefined, loading: true } : drafts} message={t('pilot.write.draftLoading', 'Opening the draft…')}>
        {page}
      </LoadState>
    </>
  );
};

/** The form, or why there is none. Decided once: a read that comes while the draft is being saved must not close it. */
const NewDraft: React.FC<{ drafts: Draft[]; onSaved: (id: number) => void; onCancel: () => void }> = ({ drafts, onSaved, onCancel }) => {
  const { t } = useI18n();
  const { ref: address, round: { settings } } = useRound();
  const me = useMe();
  const [mayAdd] = useState(() => rules.mayAddDraft(drafts, me, settings));
  if (mayAdd) return <DraftForm draft={null} drafts={drafts} onSaved={onSaved} onCancel={onCancel} />;
  return (
    <Section title={t('pilot.write.full.title', 'You have written all your drafts')}>
      <p>{t('pilot.write.full.body', 'This round allows {n} for each person. You can revise the ones you have.', { n: settings.maxDraftsPerPerson })}</p>
      <ul className={styles.plainList}>
        {rules.draftsOf(drafts, me).map((d) => (
          <li key={d.id}>
            <Link className={styles.link} to={paths.roundPath(address, `draft/${d.id}`)}><bdi>{d.title}</bdi></Link>
          </li>
        ))}
      </ul>
    </Section>
  );
};

/** Writing closed before the text was saved. What was typed is still on this device, so it can be copied. */
const TooLate: React.FC<{ what: string }> = ({ what }) => {
  const { t } = useI18n();
  const kept = readKept(useKeptName(what));
  return (
    <>
      <Closed>{t('pilot.write.tooLate', 'Drafts can no longer be added or revised. You can still read every draft.')}</Closed>
      {kept && (
        <Section title={t('pilot.write.unsaved.title', 'Your text that was not saved')}>
          <p>{t('pilot.write.unsaved.body', 'It is only on this device and not part of the round. You can copy it to keep it.')}</p>
          <CopyBox text={`${kept.title}\n\n${kept.body}`.trim()} label={t('pilot.write.unsaved.title', 'Your text that was not saved')} />
        </Section>
      )}
    </>
  );
};

interface ReadingProps {
  draft: Draft;
  /** The version of this draft that counts; the same object when this is it. */
  standing: Draft;
  drafts: Draft[];
  open: boolean;
  onChanged: () => void;
}

const Reading: React.FC<ReadingProps> = ({ draft, standing, drafts, open, onChanged }) => {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const { ref: address } = useRound();
  const me = useMe();
  const demo = useDemoMode();
  // The round's home offers "read the next draft" until each one was opened here.
  useEffect(() => { if (me) noteOpened(address, me, demo, draft.id); }, [address, me, demo, draft.id]);
  const current = standing === draft;
  const versions = drafts.filter((d) => d.rootId === draft.rootId);
  const here = paths.roundPath(address, `draft/${draft.id}`);
  // The reader co-signed this draft, and its author has changed it since.
  const signAgain = open && !cosignedBy(standing, me) && cosignedEarlier(drafts, standing, me);

  return (
    <>
      {current && signAgain && (
        <Banner tone="warning" title={t('pilot.write.again.title', 'This draft was revised after you co-signed it')}>
          {t('pilot.write.again.body', 'Your name is not on the new version. Read it, and co-sign the new version if you still agree. The button is below the text.')}
        </Banner>
      )}
      {!current && (
        <Banner
          tone="warning"
          title={open
            ? t('pilot.write.old.title', 'This is an earlier version')
            : t('pilot.write.old.closedTitle', 'This is not the final version of this draft')}
        >
          {signAgain
            ? <p>{t('pilot.write.old.again', 'The draft was revised after you co-signed it. Read the current version, and co-sign it if you still agree.')}</p>
            : open && <p>{t('pilot.write.old.body', 'You can read it here. Co-signing and comments are on the current version.')}</p>}
          <Link className={styles.bannerLink} to={paths.roundPath(address, `draft/${standing.id}`)}>
            {t('pilot.write.old.link', 'Read the current version')}
          </Link>
        </Banner>
      )}
      {!open && current && (
        <Closed>{t('pilot.write.draftClosed', 'The text and its co-signers can no longer change.')}</Closed>
      )}
      <article className={styles.draft}>
        <h2 className={styles.draftTitle} dir="auto">{draft.title}</h2>
        <div className={styles.byline}>
          <p className={styles.by}>
            <span className={styles.meta}>{t('pilot.write.by', 'Written by')}</span>
            <Signer agent={draft.author} name={draft.authorName} country={draft.country} />
            {rules.sameAgent(draft.author, me) && <Badge tone="primary">{t('pilot.write.yours', 'Your draft')}</Badge>}
          </p>
          <p className={styles.meta}>
            <time dateTime={new Date(draft.at).toISOString()}>{whenText(draft.at, locale)}</time>
            {versions.length > 1 && `, ${t('pilot.write.versionOf', 'version {n} of {all}', { n: draft.revision, all: versions.length })}`}
          </p>
        </div>
        <div className={styles.text} dir="auto">{draft.body}</div>
      </article>

      {current ? (
        <Cosign draft={draft} open={open} onChanged={onChanged} onRevise={() => navigate(`${here}?revise=1`)} />
      ) : draft.cosigners.length > 0 && (
        <Section title={t('pilot.write.old.cosigners', 'Who co-signed this earlier version')}>
          <ul className={styles.people}>
            {draft.cosigners.map((p) => <li key={p.agent}><Signer {...p} /></li>)}
          </ul>
        </Section>
      )}

      {versions.length > 1 && (
        <Section title={t('pilot.write.versions', 'Versions of this draft')}>
          <ul className={styles.plainList}>
            {versions.map((v) => {
              const words = t('pilot.write.version', 'Version {n}, {when}', { n: v.revision, when: whenText(v.at, locale) });
              return (
                <li key={v.id}>
                  {v.id === draft.id
                    ? <span className={styles.nowReading} aria-current="page">{words} <span className={styles.meta}>{t('pilot.write.reading', '(you are reading it)')}</span></span>
                    : <Link className={styles.link} to={paths.roundPath(address, `draft/${v.id}`)}>{words}</Link>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {current && <Comments draft={draft} drafts={drafts} versions={versions} open={open} />}
    </>
  );
};

/** What members said about this draft, in any of its versions. */
const Comments: React.FC<{ draft: Draft; drafts: Draft[]; versions: Draft[]; open: boolean }> = ({ draft, drafts, versions, open }) => {
  const { t } = useI18n();
  const comments = useRoundList(listComments);
  const ids = new Set(versions.map((v) => v.id));
  return (
    <Section title={t('pilot.write.comments', 'Comments on this draft')}>
      {open && (
        <Composer
          label={t('pilot.write.comments.label', 'Your comment on this draft')}
          hint={t('pilot.write.comments.hint', 'Say what you would keep and what you would change. Every member of the round can read it.')}
          about={draft.id}
          onSent={comments.reload}
        />
      )}
      <LoadState state={comments} message={t('pilot.write.comments.loading', 'Loading the comments…')}>
        {(all) => {
          const threads = threadsOf(all).filter(({ start, replies }) => [start, ...replies].some((c) => c.about !== null && ids.has(c.about)));
          return threads.length > 0
            ? <Threads threads={threads} drafts={drafts} on={draft} open={open} onSent={comments.reload} />
            : <p className={styles.meta}>{t('pilot.write.comments.none', 'No comments on this draft yet.')}</p>;
        }}
      </LoadState>
    </Section>
  );
};

export default DraftPage;
