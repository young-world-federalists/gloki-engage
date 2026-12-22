import React from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { paths, type Draft, type RoundComment } from '../../../services/pilot';
import { Section } from '../shared';
import styles from './RoundHome.module.scss';

interface ChangesProps {
  /** False on a first visit: there is nothing to compare with. */
  returning: boolean;
  /** Current drafts whose earlier text this person co-signed. */
  again: Draft[];
  /** New co-signatures on this person's drafts. */
  signed: { draft: Draft; name: string }[];
  /** New comments that answer this person or are about a draft of theirs. */
  answers: RoundComment[];
  drafts: number;
  comments: number;
  members: number;
  onOpenDraft: (id: number) => void;
}

/** What is new for this person: what concerns their own words on top, then the counts. */
const Changes: React.FC<ChangesProps> = ({ returning, again, signed, answers, drafts, comments, members, onOpenDraft }) => {
  const t = useT();
  const { ref } = useRound();
  const nameOf = (name: string) => name.trim() || t('pilot.shared.person.unnamed', 'A member');
  const draftPath = (id: number) => paths.roundPath(ref, `draft/${id}`);
  const personal = again.length + signed.length + answers.length;
  const counts = drafts + comments + members;

  return (
    <Section title={returning ? t('pilot.home.changed.title', 'Since your last visit') : t('pilot.home.changed.titleNew', 'New for you')}>
      {personal > 0 && (
        <ul className={styles.news}>
          {again.map((d) => (
            <li key={d.id}>
              <Link to={draftPath(d.id)} onClick={() => onOpenDraft(d.id)}>
                {t('pilot.home.changed.again', '“{title}” has a new version. Your co-signature was for the old one. Co-sign it again if you still agree.', { title: d.title })}
              </Link>
            </li>
          ))}
          {signed.length > 0 && (
            <li>
              <Link to={draftPath(signed[0].draft.id)}>
                {signed.length === 1
                  ? t('pilot.home.changed.signedOne', '{name} co-signed your draft “{title}”.', { name: nameOf(signed[0].name), title: signed[0].draft.title })
                  : t('pilot.home.changed.signedMany', '{name} and others co-signed your drafts: {n} new co-signatures.', { name: nameOf(signed[0].name), n: signed.length })}
              </Link>
            </li>
          )}
          {answers.length > 0 && (
            <li>
              <Link to={paths.roundPath(ref, 'talk')}>
                {answers.length === 1
                  ? t('pilot.home.changed.answerOne', '{name} answered you or commented on your draft.', { name: nameOf(answers[0].authorName) })
                  : t('pilot.home.changed.answerMany', '{n} new comments answer you or are about your drafts.', { n: answers.length })}
              </Link>
            </li>
          )}
        </ul>
      )}
      {personal + counts === 0 && <p className={styles.quiet}>{t('pilot.home.changed.none', 'Nothing new so far.')}</p>}
      {counts > 0 && (
        <ul className={styles.changes}>
          {drafts > 0 && (
            <li><Link to={paths.roundPath(ref, 'write')}>{drafts === 1 ? t('pilot.home.changed.draft', '1 new draft') : t('pilot.home.changed.drafts', '{n} new drafts', { n: drafts })}</Link></li>
          )}
          {comments > 0 && (
            <li><Link to={paths.roundPath(ref, 'talk')}>{comments === 1 ? t('pilot.home.changed.comment', '1 new comment') : t('pilot.home.changed.comments', '{n} new comments', { n: comments })}</Link></li>
          )}
          {members > 0 && (
            <li><span>{members === 1 ? t('pilot.home.changed.member', '1 new member') : t('pilot.home.changed.members', '{n} new members', { n: members })}</span></li>
          )}
        </ul>
      )}
    </Section>
  );
};

export default Changes;
