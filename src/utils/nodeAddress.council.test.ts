// The node's address on the sign-in page. Run: npm run test:council
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNodeAddress, readNodeHistory } from './nodeAddress.ts';

test('a typed address becomes the bare address of the node', () => {
  for (const typed of [
    'https://node.org', 'https://node.org/', 'https://NODE.org', ' https://node.org ', 'HTTPS://node.org:443',
    'https://node.org/index.html', 'https://node.org/#keys', 'https://node.org/approve.html?a=1', 'node.org', 'node.org/', 'Node.org:443/index.html',
  ]) assert.equal(cleanNodeAddress(typed), 'https://node.org', typed);
});

test('a port and http are kept, and this machine is http when no scheme is typed', () => {
  assert.equal(cleanNodeAddress('https://node.org:8443/x'), 'https://node.org:8443');
  assert.equal(cleanNodeAddress('node.org:8443'), 'https://node.org:8443');
  assert.equal(cleanNodeAddress('http://localhost:2611/index.html'), 'http://localhost:2611');
  assert.equal(cleanNodeAddress('LOCALHOST:2611'), 'http://localhost:2611');
  assert.equal(cleanNodeAddress('127.0.0.1:2611/'), 'http://127.0.0.1:2611');
});

test('what is no address is refused', () => {
  for (const typed of ['', '  ', 'mynode', 'https://', 'ftp://node.org', 'file:///etc', 'javascript:alert(1)', 'me@node.org', 'https://me:pw@node.org', 'https://no de.org'])
    assert.equal(cleanNodeAddress(typed), null, typed);
});

test('a slip that a browser would read as another host is refused', () => {
  for (const typed of [
    'https://https://node.org', 'http://https//node.org', '123', '1.5', 'https://1.5', '0x7f.1', '127.1:2611', 'https://2130706433',
    'https://node.org.', 'node.org.', 'https://node.org,', 'node.org,', 'https://node.org。', '"https://node.org"', 'https://node..org',
  ]) assert.equal(cleanNodeAddress(typed), null, typed);
});

test('unusual but plain hosts still pass', () => {
  for (const [typed, clean] of [
    ['192.168.1.20:2611', 'https://192.168.1.20:2611'], ['http://10.0.0.5', 'http://10.0.0.5'], ['[2001:db8::1]:2611', null],
    ['https://[2001:db8::1]:2611/a', 'https://[2001:db8::1]:2611'], ['[::1]:2611', 'http://[::1]:2611'], ['http://mybox:2611', 'http://mybox:2611'],
    ['müller.org', 'https://xn--mller-kva.org'], ['my-node.example.org', 'https://my-node.example.org'], ['https://http.org', 'https://http.org'],
  ] as const) assert.equal(cleanNodeAddress(typed), clean, typed);
});

test('a damaged list of nodes is an empty one, and good entries are kept once', () => {
  for (const stored of [null, '', 'null', '{bad', '{"a":1}', '"x"', '7']) assert.deepEqual(readNodeHistory(stored), [], String(stored));
  assert.deepEqual(
    readNodeHistory('[1,null,"mynode","https://node.org/index.html","https://node.org","http://localhost:2611/"]'),
    ['https://node.org', 'http://localhost:2611'],
  );
});
