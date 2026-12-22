import React from 'react';
import Badge from './Badge';
import PersonFigure from './PersonFigure';
import { useT } from '../../i18n';
import type { TrustState } from '../../services/trustModel';

interface TrustBadgeProps {
  state: TrustState;
  /** Used to render "Vouched by N" for the pending state. */
  vouchCount?: number;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * A member's web-of-trust state as a Badge. Figure AND text, never colour alone,
 * so it reads under colour-blindness and screen readers (the visible label is the
 * accessible name). All three states are the same quiet pill; a verified person
 * is a solid blue figure (blue means "in"), the other two are an open outline.
 */
const TrustBadge: React.FC<TrustBadgeProps> = ({ state, vouchCount, size = 'sm', className }) => {
  const t = useT();
  const label =
    state === 'verified'
      ? t('trust.verified', 'Verified')
      : state === 'vouched'
        ? t('trust.vouched', 'Vouched by {count}', { count: vouchCount ?? 0 })
        : t('trust.unverified', 'Unverified');
  return (
    <Badge tone="stage" size={size} className={className}>
      <PersonFigure state={state === 'verified' ? 'in' : 'notYet'} size={8} />
      <span>{label}</span>
    </Badge>
  );
};

export default TrustBadge;
