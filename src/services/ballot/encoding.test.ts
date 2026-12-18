import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ballotMessage, openingCommitment } from './ballot.ts';
import { decodeSealedChoices, encodeOpening, encodeSealedChoices, fromBase64Url, fromHex, signal, toBase64Url, toHex, utf8, word } from './encoding.ts';
import { failsWith } from './testSupport.ts';

// Reference values computed with ethers 6 (AbiCoder, keccak256), the library Semaphore itself uses.
const SALT = fromHex('0x' + '5a'.repeat(32));

test('signal is Semaphore\'s hash: keccak256 of the 32-byte value, shifted right 8 bits', () => {
  assert.equal(signal(1n), 312829776796408387545637016147278514583116203736587368460269838669765409292n);
  assert.equal(signal((1n << 255n) + 7n), 326095823139740325259338075379507467685347184058060304009906142088245732081n);
});

test('an opening is abi.encode(uint256, uint256[], bytes32), and the commitment its keccak256', () => {
  const expected =
    '0x' +
    '0000000000000000000000000000000000000000000000000000000000003039' +
    '0000000000000000000000000000000000000000000000000000000000000060' +
    '5a'.repeat(32) +
    '0000000000000000000000000000000000000000000000000000000000000003' +
    '0000000000000000000000000000000000000000000000000000000000000006' +
    '0000000000000000000000000000000000000000000000000000000000000008' +
    '0000000000000000000000000000000000000000000000000000000000000000';
  assert.equal(toHex(encodeOpening(12345n, [6n, 8n, 0n], SALT)), expected);
  assert.equal(toHex(openingCommitment(12345n, [6n, 8n, 0n], SALT)), '0xebf9000ba57fafd1ad8ce44d62888f2f34f403a3ca7d1403b161d596729ec46b');
});

test('the ballot message is keccak256(abi.encode(commitment, keccak256(sealed)))', () => {
  const commitment = openingCommitment(12345n, [6n, 8n, 0n], SALT);
  assert.equal(ballotMessage(commitment, utf8('sealed text')), 45028185839227038328658210612975428454974092453271555062930067691830422745553n);
});

test('sealed choices round-trip, and only at the poll\'s exact length', async () => {
  const bytes = encodeSealedChoices([0n, 1n, 4294967295n], SALT);
  assert.equal(bytes.length, 32 + 12);
  assert.deepEqual(decodeSealedChoices(bytes, 3), { choices: [0n, 1n, 4294967295n], salt: SALT });
  await failsWith('malformed', () => decodeSealedChoices(bytes, 2));
  await failsWith('malformed', () => decodeSealedChoices(bytes.subarray(0, 43), 3));
  await failsWith('invalid-choices', () => encodeSealedChoices([4294967296n], SALT));
  await failsWith('invalid-argument', () => encodeSealedChoices([1n], SALT.subarray(1)));
});

test('words and hex refuse what does not fit', async () => {
  await failsWith('invalid-argument', () => word(-1n));
  await failsWith('invalid-argument', () => word(1n << 256n));
  await failsWith('malformed', () => fromHex('0xabc'));
  await failsWith('malformed', () => fromHex('zz'));
});

test('base64url round-trips and refuses other alphabets', async () => {
  const bytes = Uint8Array.from({ length: 70 }, (_, i) => (i * 37) & 0xff);
  const text = toBase64Url(bytes);
  assert.match(text, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(fromBase64Url(text), bytes);
  await failsWith('malformed', () => fromBase64Url('ab+/'));
});
