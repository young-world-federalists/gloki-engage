// The pilot round's French and Swahili strings (docs/PILOT.md), kept out of
// src/i18n/fr.ts and sw.ts so pilot packages never edit those files. One pair
// of files per area; src/i18n/index.ts merges them into the dictionaries.
// Shared file: packages edit only their own area files.
import type { Dictionary } from '../types';
import frShared from './fr.shared';
import frHome from './fr.home';
import frJoin from './fr.join';
import frWrite from './fr.write';
import frVote from './fr.vote';
import frResult from './fr.result';
import frReflect from './fr.reflect';
import frOrganize from './fr.organize';
import frDemo from './fr.demo';
import swShared from './sw.shared';
import swHome from './sw.home';
import swJoin from './sw.join';
import swWrite from './sw.write';
import swVote from './sw.vote';
import swResult from './sw.result';
import swReflect from './sw.reflect';
import swOrganize from './sw.organize';
import swDemo from './sw.demo';

export const pilotFr: Dictionary = {
  ...frShared,
  ...frHome,
  ...frJoin,
  ...frWrite,
  ...frVote,
  ...frResult,
  ...frReflect,
  ...frOrganize,
  ...frDemo,
};

export const pilotSw: Dictionary = {
  ...swShared,
  ...swHome,
  ...swJoin,
  ...swWrite,
  ...swVote,
  ...swResult,
  ...swReflect,
  ...swOrganize,
  ...swDemo,
};
