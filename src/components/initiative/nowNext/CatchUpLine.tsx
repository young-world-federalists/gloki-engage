// "Since you last looked: …" (PLAN.md 5.2 W1-B, O2 2.4): plain words, not
// announced; they are there when the reader gets to them. The words come from
// useCatchUp. The box opens its status line with them (one paragraph after the
// action), so the action keeps its place on a first visit and the box keeps to
// its height (the layout budgets).

/** The catch-up words and the space before what follows them; nothing without words. */
export default function CatchUpLine({ text }: { text: string | null }) {
  if (!text) return null;
  return <>{text} </>;
}
