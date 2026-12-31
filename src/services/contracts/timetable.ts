// A short issue's dates (`timetable`), read and written: the only place that
// writes the property. It is set through the issue's existing `set_property`
// (silent: an author's app writes it with no passkey; the contract lets only
// the issue's authors write). Its shape and every rule are in
// services/pathway/shortPath.ts. Works on both data layers (api.ts).
//
// Each write reads the issue just before, so it never works from an old page's
// dates. Two authors writing at the same moment can still lose one change.
import { contractRead, contractWrite } from '../api';
import type { IMethod } from '../interfaces';
import type { Step } from '../../types/pathway';
import {
  TIMETABLE_PROPERTY,
  addChoice,
  moveChoice,
  openedTimetable,
  timetableOf,
  timetableValue,
  type Timetable,
  type TimetableChoice,
  type TimetableRefusal,
} from '../pathway/shortPath';

/**
 * A timetable write this app refuses, by its reason (for the screen to word):
 * 'leftProblem' the issue is past Problem, so none can be added; 'none' it holds
 * no timetable this app can read; 'earlier' a date only moves later; 'closed'
 * the step the date belongs to is over.
 */
export class TimetableRefused extends Error {
  readonly why: TimetableRefusal;
  constructor(why: TimetableRefusal) {
    super(`The timetable was not changed: ${why}`);
    this.name = 'TimetableRefused';
    this.why = why;
  }
}

const STEPS: readonly string[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

async function readProperties(serverUrl: string, publicKey: string, issueId: string): Promise<Record<string, unknown>> {
  const raw = await contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_properties', values: {} } as IMethod });
  // An answer that is not a set of properties says nothing about a timetable: never read it as "none".
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The issue properties could not be read');
  return raw as Record<string, unknown>;
}

/** The issue's step and its stored value, asked in one moment (one read on a real issue). */
async function readStored(serverUrl: string, publicKey: string, issueId: string): Promise<{ stage: Step | null; stored: unknown }> {
  const [properties, rawStage] = await Promise.all([
    readProperties(serverUrl, publicKey, issueId),
    contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_stage', values: {} } as IMethod }),
  ]);
  const stage = typeof rawStage === 'string' && STEPS.includes(rawStage) ? (rawStage as Step) : null;
  return { stage, stored: properties[TIMETABLE_PROPERTY] };
}

async function write(serverUrl: string, publicKey: string, issueId: string, t: Timetable): Promise<Timetable> {
  const result = await contractWrite({
    serverUrl,
    publicKey,
    contractId: issueId,
    method: { name: 'set_property', values: { key: TIMETABLE_PROPERTY, value: timetableValue(t) } } as IMethod,
  });
  // The demo layer answers a refusal instead of throwing.
  if (result && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string') {
    throw new Error((result as { error: string }).error);
  }
  return t;
}

async function carryOut(serverUrl: string, publicKey: string, issueId: string, choice: TimetableChoice): Promise<Timetable> {
  if (choice.do === 'refuse') throw new TimetableRefused(choice.why);
  return choice.do === 'keep' ? choice.timetable : write(serverUrl, publicKey, issueId, choice.timetable);
}

/**
 * Gives a new issue its timetable, which makes it a short issue. One that is there already is
 * returned and nothing is written, so trying again after a lost answer is safe. Refused once the
 * issue has left Problem.
 */
export async function addTimetable(serverUrl: string, publicKey: string, issueId: string, t: Timetable): Promise<Timetable> {
  const { stage, stored } = await readStored(serverUrl, publicKey, issueId);
  return carryOut(serverUrl, publicKey, issueId, addChoice(stage, stored, t));
}

/** Moves a date later, and the ones after it by as much. Never earlier, and never adds a timetable. */
export async function saveMovedDate(
  serverUrl: string,
  publicKey: string,
  issueId: string,
  which: 'agreeBy' | 'solutionsUntil',
  to: string,
): Promise<Timetable> {
  const { stage, stored } = await readStored(serverUrl, publicKey, issueId);
  return carryOut(serverUrl, publicKey, issueId, moveChoice(stage, stored, which, to));
}

/** After solutions opened at `now` (ms): moves the later dates along when they opened late (`openedTimetable`). */
export async function saveOpenedTimetable(serverUrl: string, publicKey: string, issueId: string, now: number): Promise<Timetable> {
  const stored = timetableOf(await readProperties(serverUrl, publicKey, issueId));
  if (!stored) throw new TimetableRefused('none');
  const next = openedTimetable(stored, now);
  return next === stored ? stored : write(serverUrl, publicKey, issueId, next);
}
