// "More for authors" (PLAN.md 5.2 W1-B): the tools progress() lists for this
// step, in its order. Choosing one closes this list and opens that tool's
// sheet; focus then returns to "More for authors" when the sheet closes.
import { useI18n } from '../../../i18n';
import { toolLabel, usableTools } from './authorTools';
import type { AuthorTool } from '../../../types/pathway';
import { Modal } from '../../shared';
import styles from './nowNext.module.scss';

export interface AuthorSheetProps {
  open: boolean;
  onClose: () => void;
  /** `view.authorRow.more`. */
  tools: AuthorTool[];
  onPick: (tool: AuthorTool) => void;
  /** A date is planned already ("Change the date"). */
  hasPlan: boolean;
  /** The page gave a way to edit the problem (W1-F's sheet). */
  canEditProblem: boolean;
  /** The reader started the issue: only they add people who can move it on. */
  isStarter: boolean;
  /** There is a message to tell the members at this step. */
  canTell: boolean;
  /** The issue is at the Mandate: the person added posts news instead of moving it on. */
  atMandate?: boolean;
}

export default function AuthorSheet({ open, onClose, tools, onPick, hasPlan, atMandate = false, ...can }: AuthorSheetProps) {
  const { t } = useI18n();
  const shown = usableTools(tools, can);
  return (
    <Modal isOpen={open} onClose={onClose} title={t('pathway.nowNext.moreForAuthors', 'More for authors')} size="sm" closeLabel={t('common.close', 'Close')}>
      <ul className={styles.list}>
        {shown.map((tool) => (
          <li key={tool}>
            <button type="button" className={styles.listButton} onClick={() => onPick(tool)}>
              {toolLabel(tool, hasPlan, t, atMandate)}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
