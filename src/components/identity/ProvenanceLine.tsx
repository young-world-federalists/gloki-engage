import React from 'react';
import clsx from 'clsx';
import { useT } from '../../i18n';
import { SITE_URL, SOURCE_URL } from './projectLinks';
import styles from './ProvenanceLine.module.scss';

interface ProvenanceLineProps {
  /** Drops the last sentence, that it is early and not audited (the foot of the menu, where room is short). */
  compact?: boolean;
  /** 'footer' on a signed-out page, where it is the page's footer; 'div' inside another landmark. Default 'div'. */
  as?: 'footer' | 'div';
  className?: string;
}

/**
 * Who is behind Gloki, said quietly and the same way everywhere: the app and the team, that
 * this is an early version with no security audit, and two links (the project's site and
 * the source code). Every word here is true today; change it only with the owner.
 */
const ProvenanceLine: React.FC<ProvenanceLineProps> = ({ compact, as = 'div', className }) => {
  const t = useT();
  const Tag = as;
  return (
    <Tag className={clsx(styles.line, className)}>
      <p>
        {compact
          ? t('council.c.provenance.short', 'Gloki is the app. The Global Democracy Initiative is the team that makes it.')
          : t(
              'council.c.provenance.line',
              'Gloki is the app. The Global Democracy Initiative is the volunteer team that makes it, a project of Young World Federalists. This is an early version and it has not had a security audit.',
            )}
      </p>
      <p className={styles.links}>
        <a href={SITE_URL} target="_blank" rel="noopener noreferrer">
          {t('provenance.who', 'Who we are')}
        </a>
        <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
          {t('provenance.source', 'Source code')}
        </a>
      </p>
    </Tag>
  );
};

export default ProvenanceLine;
