import type { TFunction } from '../../../i18n';

/** What a ballot paper is and where it lives. */
export const paperText = (t: TFunction): string =>
  t('pilot.join.paper.what', 'Your ballot paper is your place on the list of people who may vote. It stays in the browser that took it, on that device, so your vote has to come from there.');
