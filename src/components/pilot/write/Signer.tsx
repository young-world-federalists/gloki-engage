import React from 'react';
import { rules } from '../../../services/pilot';
import { useT } from '../../../i18n';
import { Person } from '../shared';
import { useMe } from './writing';

interface SignerProps {
  agent: string;
  name: string;
  country: string;
  size?: 'sm' | 'md';
}

/** A person beside a draft or a comment; the reader's own name says so. */
const Signer: React.FC<SignerProps> = ({ agent, name, country, size }) => {
  const t = useT();
  const me = useMe();
  const mine = rules.sameAgent(agent, me);
  const shown = !mine ? name : name ? t('pilot.write.nameYou', '{name} (you)', { name }) : t('pilot.write.you', 'You');
  return <Person name={shown} country={country} size={size} />;
};

export default Signer;
