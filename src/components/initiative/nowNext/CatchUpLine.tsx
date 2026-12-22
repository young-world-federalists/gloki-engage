// "Since you last looked: …" (PLAN.md 5.2 W1-B, O2 2.4): plain words, not
// announced; it is there when the reader gets to it. The words come from
// useCatchUp. The box shows the line after its status, so its action keeps its
// place on a first visit (the layout budgets).
import styles from './nowNext.module.scss';

/** The catch-up line; nothing without words. */
export default function CatchUpLine({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className={styles.catchUp}>{text}</p>;
}
