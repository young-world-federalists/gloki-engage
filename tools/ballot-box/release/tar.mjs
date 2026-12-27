// A plain tar (ustar), written the same way every time: the same files make
// the same bytes on any machine, so two people who build a release from the
// same commit get the same checksum and can each sign it. Only regular files;
// owner 0, no user names, one fixed time. No compression: zlib's output can
// differ between versions, and a box release is small.
//
// `unpack` reads only what `pack` writes, and refuses a name that would land
// outside the folder it unpacks into.

const BLOCK = 512;
const MTIME = 946684800; // 2000-01-01 00:00 UTC: a time, not the time of the build

function octal(value, length) {
  return value.toString(8).padStart(length - 1, '0') + '\0';
}

function header(name, size, mode) {
  let prefix = '';
  let base = name;
  if (Buffer.byteLength(name) > 100) {
    const cut = name.lastIndexOf('/', 155);
    if (cut <= 0 || Buffer.byteLength(name.slice(cut + 1)) > 100) throw new Error(`tar: name too long: ${name}`);
    prefix = name.slice(0, cut);
    base = name.slice(cut + 1);
  }
  const h = Buffer.alloc(BLOCK);
  h.write(base, 0, 100, 'utf8');
  h.write(octal(mode, 8), 100, 8, 'ascii');
  h.write(octal(0, 8), 108, 8, 'ascii');
  h.write(octal(0, 8), 116, 8, 'ascii');
  h.write(octal(size, 12), 124, 12, 'ascii');
  h.write(octal(MTIME, 12), 136, 12, 'ascii');
  h.write(' '.repeat(8), 148, 8, 'ascii');
  h.write('0', 156, 1, 'ascii');
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  h.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const byte of h) sum += byte;
  h.write(octal(sum, 7) + ' ', 148, 8, 'ascii');
  return h;
}

/** Packs [{ name, data: Buffer, mode? }] into one tar, in name order. */
export function pack(files) {
  const parts = [];
  for (const { name, data, mode = 0o644 } of [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (!safeName(name)) throw new Error(`tar: refused name ${name}`);
    parts.push(header(name, data.length, mode), data);
    const pad = (BLOCK - (data.length % BLOCK)) % BLOCK;
    if (pad) parts.push(Buffer.alloc(pad));
  }
  parts.push(Buffer.alloc(BLOCK * 2));
  return Buffer.concat(parts);
}

/** A relative path with no "..", no empty part and no leading slash. */
export function safeName(name) {
  return typeof name === 'string' && name.length > 0 && !name.startsWith('/') && !name.includes('\\')
    && name.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

const field = (h, start, length) => h.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');

/** The files of a tar made by `pack`: [{ name, data, mode }]. Throws on anything else. */
export function unpack(tar) {
  const files = [];
  for (let at = 0; at + BLOCK <= tar.length;) {
    const h = tar.subarray(at, at + BLOCK);
    if (h.every((b) => b === 0)) break;
    let sum = 0;
    for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (parseInt(field(h, 148, 8).trim(), 8) !== sum) throw new Error('tar: a header does not check');
    const type = field(h, 156, 1);
    if (type !== '0' && type !== '') throw new Error('tar: only plain files are allowed');
    const prefix = field(h, 345, 155);
    const name = prefix ? `${prefix}/${field(h, 0, 100)}` : field(h, 0, 100);
    if (!safeName(name)) throw new Error(`tar: refused name ${name}`);
    const size = parseInt(field(h, 124, 12), 8);
    const mode = parseInt(field(h, 100, 8), 8) & 0o755;
    at += BLOCK;
    if (!Number.isInteger(size) || size < 0 || at + size > tar.length) throw new Error('tar: a file runs past the end');
    files.push({ name, data: Buffer.from(tar.subarray(at, at + size)), mode });
    at += Math.ceil(size / BLOCK) * BLOCK;
  }
  return files;
}
