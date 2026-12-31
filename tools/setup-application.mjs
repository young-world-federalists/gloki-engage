// Sets up the central application account on an ibc-go node, once per network:
// the account, its ApplicationSettings and Forum contracts (both public), and the
// settings pointing at the forum. Prints the three build settings for .env.
//
//   node tools/setup-application.mjs <node url> <key file> [founder's agent id]
//   node tools/setup-application.mjs <node url> <key file> --reset
//
// The founder is the one person who may start the list of verified people, by
// pressing "Get verified" in the app. Their agent id stands on their profile
// page in the app. Copy it, with its capital letters: they are its check. Until
// one is named nobody can start the list. Naming another person later changes
// nothing while a list is recorded: it counts at the next start, after a reset.
//
// --reset takes the recorded list out of the settings (`reset_verification`), and
// does nothing else. It cannot be undone: nobody is verified until the founder
// presses "Get verified" again, which starts a new, empty list, and everyone has
// to be vouched for again. It is the way out when a list is lost or stuck.
// To change the founder, name the new one first, then reset:
//   node tools/setup-application.mjs <node url> <key file> <new founder's agent id>
//   node tools/setup-application.mjs <node url> <key file> --reset
// The other way round, the founder named before could start in between.
//
// The key file is the application account: made on the first run (readable only
// by you), reused afterwards. Keep it out of the repo and back it up. Running
// again with the same key finishes a setup that stopped half way and changes
// nothing that is already done. After a change to ApplicationSettings.sol or
// Forum.sol, running again makes new contracts from the new source and prints
// new settings: the app must then be built with them, and the verification
// list starts again. New settings name no founder, so give the id again.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Ibc, addressOf, checksum, p256Signer } from '@ouripoupko/ibc';

const [url, keyFile, third, ...rest] = process.argv.slice(2);
const reset = third === '--reset';
const founderArg = reset ? undefined : third;
if (!url || !keyFile || rest.length || [url, keyFile].some((a) => a.startsWith('--'))) {
  console.error("usage: node tools/setup-application.mjs <node url> <key file> [founder's agent id]\n       node tools/setup-application.mjs <node url> <key file> --reset");
  process.exit(2);
}
const NOBODY = '0x0000000000000000000000000000000000000000';

/** The id as the node writes it. Stops on one with a slip in it, before anything is written: a wrong founder means that nobody can start the list. */
function agentId(text) {
  const id = text.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(id) || id === NOBODY) throw new Error(`not an agent id: ${text}`);
  const right = checksum(id.toLowerCase());
  // The capitals of an id are its check. One written in small letters alone has none.
  if (id !== right && id !== id.toLowerCase()) throw new Error(`this agent id has a mistake in it (its capital letters do not fit): ${text}`);
  if (id !== right) console.warn(`WARNING: this agent id has no capital letters, so a slip in it cannot be noticed: ${id}\nCompare it with the one on the founder's profile page: ${right}`);
  return right;
}
let founder = null;
try {
  if (founderArg !== undefined) founder = agentId(founderArg);
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
const NODE = url.replace(/\/$/, '');
const SOL = new URL('../src/assets/contracts/sol/', import.meta.url);
const P256 = { name: 'ECDSA', namedCurve: 'P-256' };

/** The account's P-256 key: read from the key file, or made and saved there (not for a reset, which needs the account that is there). */
async function loadKey() {
  let jwk;
  try {
    jwk = JSON.parse(await readFile(keyFile, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT' || reset) throw e;
    await mkdir(dirname(keyFile), { recursive: true, mode: 0o700 });
    const pair = await crypto.subtle.generateKey(P256, true, ['sign', 'verify']);
    jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    await writeFile(keyFile, JSON.stringify(jwk) + '\n', { flag: 'wx', mode: 0o600 });
    console.log(`made a new key: ${keyFile}`);
  }
  const privateKey = await crypto.subtle.importKey('jwk', jwk, P256, false, ['sign']);
  const b64 = (s) => Buffer.from(s, 'base64url');
  const publicKey = new Uint8Array([4, ...b64(jwk.x), ...b64(jwk.y)]);
  return { privateKey, publicKey };
}

/**
 * The account's contract of that name and of this repo's source, deployed now
 * if it has none yet; made public. A contract never changes, so one deployed
 * from an earlier source is left where it is and a new one is made: the
 * settings printed at the end then name the new contracts.
 */
async function ensure(ibc, held, name) {
  const file = `${name}.sol`;
  const source = { [file]: await readFile(new URL(file, SOL), 'utf8') };
  const named = held.filter((c) => c.name === name);
  let id = named.find((c) => c.source?.[file] === source[file])?.id;
  if (id) {
    console.log(`${name}: already deployed, ${id}`);
  } else {
    if (named.length) console.log(`${name}: ${named.map((c) => c.id).join(', ')} is of an earlier source and stays as it is`);
    const compiled = await ibc.compile(source, name);
    id = await ibc.deploy({ name, ...compiled, constructor: {}, source });
    console.log(`${name}: deployed, ${id}`);
  }
  await ibc.setPublic(id, true);
  return id;
}

/** Takes the recorded list out of the settings the app is built with (the ones of this repo's source), and reads that back unsigned. */
async function resetVerification(ibc) {
  if (!(await ibc.exists())) throw new Error(`the account of this key file, ${ibc.agent}, is not on this node`);
  const source = await readFile(new URL('ApplicationSettings.sol', SOL), 'utf8');
  const all = (await ibc.contracts()).filter((c) => c.name === 'ApplicationSettings');
  const settings = all.find((c) => c.source?.['ApplicationSettings.sol'] === source)?.id;
  if (!settings) throw new Error(`this account has no settings of this repo's source${all.length ? ` (only earlier ones: ${all.map((c) => c.id).join(', ')})` : ''}, so nothing was reset`);
  const recorded = () => Ibc.publicRead(NODE, ibc.agent, settings, 'get_verification');
  console.log(`settings: ${settings}`);
  const [list, hosts] = await recorded();
  if (!list) {
    console.log('verified list: none is recorded, so there was nothing to reset');
  } else {
    await ibc.write(settings, 'reset_verification', {});
    const [left, leftHosts] = await recorded();
    if (left || leftHosts.length) throw new Error(`the settings still name the list ${left}`);
    console.log(`verified list: ${list}, started by ${hosts[0].agent}, is no longer recorded (checked with an unsigned read)`);
  }
  const founder = checksum(String(await Ibc.publicRead(NODE, ibc.agent, settings, 'get_founder')).toLowerCase());
  console.log(founder === NOBODY
    ? "founder: NOBODY is named, so nobody can start a new list. Run this again with the founder's agent id in place of --reset."
    : `founder: ${founder}. Only this person can start a new list, with "Get verified" in the app`);
}

const key = await loadKey();
const ibc = await Ibc.connect(NODE, { agent: addressOf(key.publicKey), root: p256Signer(key) });
try {
  if (reset) await resetVerification(ibc);
  else await setUp(ibc);
} finally {
  ibc.close();
}

async function setUp(ibc) {
  if (await ibc.exists()) {
    console.log(`account: already registered, ${ibc.agent}`);
  } else {
    await ibc.register();
    console.log(`account: registered, ${ibc.agent}`);
  }
  const held = await ibc.contracts();
  const settings = await ensure(ibc, held, 'ApplicationSettings');
  const forum = await ensure(ibc, held, 'Forum');
  if ((await Ibc.publicRead(NODE, ibc.agent, settings, 'get_forum')) !== forum) {
    await ibc.write(settings, 'set_forum', { contract_id: forum });
  }
  // Read back as any visitor would, without signing.
  const seen = await Ibc.publicRead(NODE, ibc.agent, settings, 'get_forum');
  if (seen !== forum) throw new Error(`the settings name the forum ${seen}, not ${forum}`);
  console.log('settings: point at the forum (checked with an unsigned read)');

  // Who may start the list of verified people.
  const named = async () => checksum(String(await Ibc.publicRead(NODE, ibc.agent, settings, 'get_founder')).toLowerCase());
  const before = await named();
  if (founder && before !== founder) await ibc.write(settings, 'set_founder', { agent: founder });
  const now = await named();
  if (founder && now !== founder) throw new Error(`the settings name the founder ${now}, not ${founder}`);
  const changed = now === before ? '' : ' (named now)';
  const [list, hosts] = await Ibc.publicRead(NODE, ibc.agent, settings, 'get_verification');
  // The person named and the person whose list stands can be two: the name then waits for a reset.
  const starter = list ? checksum(hosts[0].agent.toLowerCase()) : null;
  if (now === NOBODY) {
    console.log(`founder: NOBODY is named, so nobody can start ${list ? 'another' : 'the'} list of verified people. Run this again with the founder's agent id as the third argument.`);
  } else if (!list) {
    console.log(`founder: ${now}${changed}. Only this person can start the list of verified people, with "Get verified" in the app (checked with an unsigned read)`);
  } else if (starter === now) {
    console.log(`founder: ${now}${changed}, who started the list below (checked with an unsigned read)`);
  } else {
    console.log(`founder: ${now}${changed}. THIS COUNTS ONLY AFTER A RESET: a list started by someone else, ${starter}, is recorded and stays in use. To start again with the person named here, run this with --reset in place of the agent id.`);
  }
  console.log(list ? `verified list: ${list}, read from ${hosts[0].server} (${starter})` : 'verified list: not started');
  console.log(`\nFor .env (or .env.local):\n`);
  console.log(`VITE_APPLICATION_SERVER_URL=${NODE}`);
  console.log(`VITE_APPLICATION_AGENT=${ibc.agent}`);
  console.log(`VITE_APPLICATION_SETTINGS_CONTRACT=${settings}`);
}
