import { hasPeople } from '../features';
import type { TFunction } from '../i18n';

/** Who can read what a person stores: one sentence, true of this build. Messages are the one part that is encrypted. */
export const nodeReads = (t: TFunction): string =>
  hasPeople('messages')
    ? t('people.keeps.operator', 'Whoever runs a node can read what is stored on it, except the words of messages and your block list. The rest is not encrypted yet.')
    : t('beta.node.know.read', 'Whoever runs your node can read what you store on it. It is not encrypted yet.');
