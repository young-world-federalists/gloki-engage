// "Add someone who can move it on" (PLAN.md 5.2 W1-B, Decision 2 A): only the
// issue's starter sees it, and only while coAuthorsOn(). A member chosen by
// name, then what it means, then "Add {name}" (`add_co_author`, which asks
// for the starter's passkey). It cannot be undone, so the backdrop does not
// close it.
import { useId, useMemo, useState } from 'react';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { addCoAuthor } from '../../../services/initiativeRoles';
import { errorKind, errorText } from '../../../services/errorText';
import { refreshIssueRoles } from '../../../hooks/useIssueMovers';
import { Button, Modal, SearchableSelect } from '../../shared';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';
import { inTap } from '../../../services/ibc';

export interface AddMoverSheetProps {
  open: boolean;
  onClose: () => void;
  state: NowNextState;
  /** After the person was added (the issue's roles are read again first). */
  onAdded?: (id: string) => void;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function Body({ onClose, state, onAdded }: Omit<AddMoverSheetProps, 'open'>) {
  const { t } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const labelId = useId();
  const [chosen, setChosen] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const movers = useMemo(() => {
    const roles = state.snapshot.roles;
    return [roles?.author ?? state.starterId, ...(roles?.coAuthors ?? [])].filter(Boolean);
  }, [state.snapshot.roles, state.starterId]);
  const options = useMemo(
    () => state.members
      .filter((m) => !movers.some((id) => same(id, m)))
      .map((m) => ({ value: m, label: state.nameOf(m) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    [state, movers],
  );
  const name = chosen ? state.nameOf(chosen) : '';
  // At the Mandate nothing moves on: the person added keeps the result's news going.
  const atMandate = state.stage === 'mandate';

  const add = async () => {
    if (!serverUrl || !publicKey || !chosen || adding) return;
    setAdding(true);
    setError(null);
    try {
      const result = await addCoAuthor(serverUrl, publicKey, state.issueId, chosen);
      if (result && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string') {
        throw new Error((result as { error: string }).error);
      }
      await refreshIssueRoles(state.issueId);
      onAdded?.(chosen);
      onClose();
    } catch (err) {
      const kind = errorKind(err);
      setError(kind === 'generic' || kind === 'refused'
        ? t('pathway.nowNext.moverNotAdded', '{name} was not added. Try again.', { name })
        : errorText(err, t));
    } finally {
      setAdding(false);
    }
  };

  const footer = chosen ? (
    <div className={styles.buttons}>
      <Button type="button" variant="primary" size="lg" loading={adding} onClick={() => void inTap(add)}>
        {t('pathway.nowNext.addName', 'Add {name}', { name })}
      </Button>
      <Button type="button" variant="secondary" size="lg" disabled={adding} onClick={onClose}>
        {t('common.cancel', 'Cancel')}
      </Button>
    </div>
  ) : undefined;

  return (
    <Modal
      isOpen
      onClose={adding ? () => {} : onClose}
      title={atMandate ? t('council.h.addNewsWriter', 'Add someone who can post news') : t('pathway.nowNext.addMover', 'Add someone who can move it on')}
      size="sm"
      footer={footer}
      closeOnBackdrop={false}
      closeLabel={t('common.close', 'Close')}
    >
      <div className={styles.sheet}>
        <div className={styles.section}>
          <span id={labelId} className={styles.fieldLabel}>{t('pathway.nowNext.chooseMember', 'A member of {community}', { community: state.communityName })}</span>
          {options.length > 0 ? (
            <SearchableSelect
              options={options}
              value={chosen}
              onChange={(v) => { setChosen(v); setError(null); }}
              placeholder={t('pathway.nowNext.searchMember', 'Search by name')}
              ariaLabelledBy={labelId}
              disabled={adding}
            />
          ) : (
            <p className={styles.sheetNote}>{t('pathway.nowNext.noOneToAdd', 'There is no other member to add.')}</p>
          )}
        </div>
        {chosen && atMandate && (
          <p className={styles.warningNote}>
            {t(
              'council.h.newsWriterMeans',
              '{name} will be able to post news on this result and do everything else you can. Everyone who opens the issue will see their name next to yours. This cannot be undone.',
              { name },
            )}
          </p>
        )}
        {chosen && !atMandate && (
          <p className={styles.warningNote}>
            {t(
              'pathway.nowNext.moverMeans',
              '{name} will be able to do everything you can: move the issue on, set dates, edit the problem while it is a problem, set up and end the vote. Everyone who opens the issue will see their name next to yours. This cannot be undone.',
              { name },
            )}
          </p>
        )}
        {error && <p className={styles.errorNote} role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

/** Shown only while open. */
export default function AddMoverSheet({ open, ...rest }: AddMoverSheetProps) {
  return open ? <Body {...rest} /> : null;
}
