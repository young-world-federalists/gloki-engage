// A section of the issue page (PLAN.md 5.2 W1-A, O1-layout 2.1 and 2.3).
//
// Two forms:
// - a section: a heading row ("Causes (4)", h2, with one control on the right
//   such as the sort, or the new-items pill), then its list;
// - a context row (`contextRow`): one 48 px row, "Causes (4)" and "Show", that
//   opens the list in place under it, for a step's earlier lists ("Causes" at
//   Solutions, Vote and Mandate). Its list is rendered only while open.
// The heading's id is `{id}-heading`: the page scrolls to it and focuses it
// (`/discussion` lands on the section with id "causes").
import React, { useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useT } from '../../i18n';
import type { IssueSectionProps } from '../../types/pathway';
import styles from './IssueSection.module.scss';

export type { IssueSectionProps };

const IssueSection: React.FC<IssueSectionProps & { className?: string }> = ({
  id,
  heading,
  count,
  right,
  contextRow = false,
  open,
  onToggle,
  children,
  className,
}) => {
  const t = useT();
  const [ownOpen, setOwnOpen] = useState(false);
  // Open is the caller's when given, otherwise the row keeps its own.
  const shown = open ?? ownOpen;
  const headingId = `${id}-heading`;
  const bodyId = `${id}-body`;
  const label = typeof count === 'number' ? `${heading} (${count})` : heading;

  if (contextRow) {
    const toggle = () => {
      if (open === undefined) setOwnOpen((was) => !was);
      onToggle?.();
    };
    return (
      <section id={id} className={clsx(styles.context, className)} aria-labelledby={headingId} data-issue-section={id}>
        <h2 id={headingId} className={styles.contextHeading}>
          <button
            type="button"
            className={styles.contextRow}
            aria-expanded={shown}
            aria-controls={shown ? bodyId : undefined}
            onClick={toggle}
          >
            <span className={styles.contextName}>{label}</span>
            <span className={styles.contextAction}>
              {shown ? t('pathway.issue.hide', 'Hide') : t('pathway.issue.show', 'Show')}
              {shown ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
            </span>
          </button>
        </h2>
        {shown && (
          <div id={bodyId} className={styles.contextBody}>
            {children}
          </div>
        )}
      </section>
    );
  }

  return (
    <section id={id} className={clsx(styles.section, className)} aria-labelledby={headingId} data-issue-section={id}>
      <div className={styles.head}>
        <h2 id={headingId} tabIndex={-1} className={styles.heading}>
          {label}
        </h2>
        {right && <div className={styles.right}>{right}</div>}
      </div>
      {children}
    </section>
  );
};

export default IssueSection;
