#!/usr/bin/env node
// Writes the round export of a finished, published round (README.md here),
// from what anyone can read: the public record and the public ballots.
//   node tools/pilot-research/export-round.mjs <link of the public result page> <round-export.json>
//   node tools/pilot-research/export-round.mjs <node> <publisher> <record> <round-export.json>
// Needs VITE_BALLOT_NETWORK, the line the app was built with, in the environment or in .env.local.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Ibc } from '@ouripoupko/ibc';
import { fetchRoundSignature, shutdownProver } from '../../src/services/ballot/index.ts';
import { isBusy, readGates } from '../../src/services/readGate.ts';
import { exportProblems } from './dataset.mjs';
import { networkOf, readPublishedRound, recordAddress, roundExport } from './round-source.mjs';

const args = process.argv.slice(2);
const out = args.pop();
if (![1, 3].includes(args.length)) {
  console.error('Usage: node tools/pilot-research/export-round.mjs <link of the public result page> <round-export.json>');
  process.exit(1);
}

function ballotNetwork() {
  if (process.env.VITE_BALLOT_NETWORK) return process.env.VITE_BALLOT_NETWORK;
  const file = new URL('../../.env.local', import.meta.url);
  const line = existsSync(file) && /^VITE_BALLOT_NETWORK=(.*)$/m.exec(readFileSync(file, 'utf8'))?.[1];
  if (!line) throw new Error('VITE_BALLOT_NETWORK is not set. It is the public line that names the ballot boxes; ask whoever publishes the app for it (README.md).');
  return line;
}

try {
  const ref = recordAddress(args);
  const { chain, sources } = networkOf(ballotNetwork());
  const gated = readGates();
  const read = (host, contract, method, values, options = {}) =>
    gated(host.server, () => Ibc.publicRead(host.server, host.agent, contract, method, values, options));
  const round = await readPublishedRound(read, ref, {
    chain,
    signatureOf: (timelock) => fetchRoundSignature({ ...timelock, sources }),
    verificationKey: JSON.parse(readFileSync(new URL('../../src/services/ballot/semaphore-16.json', import.meta.url), 'utf8')),
  });
  const { data, notes } = roundExport(round);
  const problems = exportProblems(data);
  if (problems.length > 0) throw new Error(`The round cannot be exported:\n${problems.join('\n')}`);
  writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  for (const note of notes) console.log(note);
  console.log(`${data.ballots.approval.length} approval and ${data.ballots.quadratic.length} quadratic ballots on ${data.drafts.length} drafts, counted here and matching the ledger. Wrote ${out}`);
} catch (err) {
  console.error(isBusy(err) ? 'The node is busy. Try again in a minute.' : err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await shutdownProver();
}
