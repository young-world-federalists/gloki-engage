// French and Swahili for what the council plan of December 2026 added (keys
// `council.<letter>.*`, one letter per part of the plan). src/i18n/index.ts merges
// them into the dictionaries.
import type { Dictionary } from '../types';
import frA from './fr-a';
import frB from './fr-b';
import frC from './fr-c';
import frD from './fr-d';
import frE from './fr-e';
import frF from './fr-f';
import frG from './fr-g';
import frH from './fr-h';
import frI from './fr-i';
import frJ from './fr-j';
import frP from './fr-p';
import frS from './fr-s';
import frR from './fr-r';
import frV from './fr-v';
import swA from './sw-a';
import swB from './sw-b';
import swC from './sw-c';
import swD from './sw-d';
import swE from './sw-e';
import swF from './sw-f';
import swG from './sw-g';
import swH from './sw-h';
import swI from './sw-i';
import swJ from './sw-j';
import swP from './sw-p';
import swS from './sw-s';
import swR from './sw-r';
import swV from './sw-v';

export const councilFr: Dictionary = {
  ...frA,
  ...frB,
  ...frC,
  ...frD,
  ...frE,
  ...frF,
  ...frG,
  ...frH,
  ...frI,
  ...frJ,
  ...frP,
  ...frS,
  ...frR,
  ...frV,
};

export const councilSw: Dictionary = {
  ...swA,
  ...swB,
  ...swC,
  ...swD,
  ...swE,
  ...swF,
  ...swG,
  ...swH,
  ...swI,
  ...swJ,
  ...swP,
  ...swS,
  ...swR,
  ...swV,
};
