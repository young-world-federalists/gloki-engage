import React, { useId } from 'react';
import clsx from 'clsx';
import styles from './Section.module.scss';

interface SectionProps {
  /** Translated. */
  title: React.ReactNode;
  /** 2 (default) or 3, for a block inside a section. */
  level?: 2 | 3;
  /** Something small at the right of the heading: a count, a link, an (i). */
  aside?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/** A titled block of a screen. Sections that follow each other keep their own distance. */
const Section: React.FC<SectionProps> = ({ title, level = 2, aside, children, className }) => {
  const id = useId();
  const Heading = level === 3 ? 'h3' : 'h2';
  return (
    <section aria-labelledby={id} className={clsx(styles.section, level === 3 && styles.inner, className)}>
      <div className={styles.head}>
        <Heading id={id} className={styles.title}>{title}</Heading>
        {aside != null && <div className={styles.aside}>{aside}</div>}
      </div>
      {children}
    </section>
  );
};

export default Section;
