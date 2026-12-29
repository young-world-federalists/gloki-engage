import React, { useState } from 'react';
import { useCountdown } from '../../../hooks/useCountdown';
import { useT } from '../../../i18n';
import { voteNow } from '../../../services/pathway/voteClock';
import { msOf, untilText, type Moment } from './when';
import { useVoteTime } from './voteTime';

interface CountdownProps {
  /** The moment: milliseconds, or an ISO string. */
  to: Moment;
  /** The words before it, translated: "Voting closes". */
  prefix?: string;
  /** Called once when the moment comes, and at once when it has already passed. */
  onDone?: () => void;
  className?: string;
}

/** "Voting closes in 2 days 4 hours", kept up to date. Inline text, never announced as it changes. */
const Countdown: React.FC<CountdownProps> = ({ to, ...rest }) => {
  const at = msOf(to);
  // Changes only when the clock is put right.
  const [since] = useVoteTime();
  if (Number.isNaN(at)) return null;
  // useCountdown reads its length once, so a new moment, or a corrected time, starts a new clock.
  return <Clock key={`${at} ${since}`} at={at} {...rest} />;
};

const Clock: React.FC<Omit<CountdownProps, 'to'> & { at: number }> = ({ at, prefix, onDone, className }) => {
  const t = useT();
  const [seconds] = useState(() => (at - voteNow()) / 1000);
  const { remaining } = useCountdown(seconds, onDone);
  const until = untilText(t, remaining);
  return <time dateTime={new Date(at).toISOString()} className={className}>{prefix ? `${prefix} ${until}` : until}</time>;
};

export default Countdown;
