// Why a secret vote's set-up stopped, in words, with the ballot box named.
import type { TFunction, TnFunction } from '../../../../i18n';
import { SetUpStopped } from '../../../../services/contracts/ballotSetup.ts';

const nameOf = (url: string): string => {
  try { return new URL(url).hostname; } catch { return url; }
};

export function setupStoppedText(err: unknown, t: TFunction, tn: TnFunction, me: string): string {
  const other = () => t('mechanisms.secret.setupFailed', 'The secret vote could not be set up just now. Try again.');
  if (!(err instanceof SetUpStopped)) return other();
  const box = err.boxes.map(nameOf).join(', ');
  switch (err.why) {
    case 'boxNotAllowed':
      return t('pathway.voteSetup.boxNotAllowed', 'The ballot box {box} does not carry votes that you set up. Ask the person who runs it to allow you as an organizer, then try again. They need your id: {id}', { box, id: me });
    case 'boxFull':
      return t('pathway.voteSetup.boxFull', 'The ballot box {box} already carries as many votes as it can. Ask the person who runs it to make room, then try again.', { box });
    case 'boxRefused':
      return t('pathway.voteSetup.boxRefused', 'The ballot box {box} refused this vote. Tell the person who runs it.', { box });
    case 'boxSilent':
      return tn('pathway.voteSetup.boxSilent', err.boxes.length, {
        one: 'The ballot box {box} has not agreed to carry this vote yet. It may be slow, or switched off. The vote can be set up once it does. What was made is kept on this device, so try again in a few minutes.',
        other: 'These ballot boxes have not agreed to carry this vote yet: {box}. They may be slow, or switched off. The vote can be set up once they do. What was made is kept on this device, so try again in a few minutes.',
      }, { box });
    case 'running':
      return t('pathway.voteSetup.elsewhere', 'A set-up of this vote is running in another tab of this browser. Let it finish there. If that page is stuck, close it and you can go on here.');
    case 'alreadySetUp':
      return t('pathway.voteSetup.alreadySetUp', 'This vote already has its secret ballot, set up in another tab or by another author. Nothing was replaced.');
    case 'nowOpen':
      return t('pathway.voteSetup.nowOpen', 'This vote was made an open vote in the meantime, so it was not made secret.');
    case 'votedFirst':
      return t('pathway.voteSetup.openedFirst', 'Someone voted openly before the secret vote was ready, so this vote can only be open now.');
    case 'changed':
      return t('pathway.voteSetup.changed', 'The solutions on the ballot changed while the vote was being set up. Check them, then try again.');
    case 'tooSoon':
      return t('pathway.voteSetup.closeTooNear', 'The closing time came too close while the vote was being set up. Pick a later one and try again.');
    case 'tooMany':
      return t('pathway.voteSetup.tooManyShort', 'This ballot has more solutions than a secret vote can have.');
    default:
      return other();
  }
}
