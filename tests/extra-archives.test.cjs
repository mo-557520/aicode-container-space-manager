const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { copyFile, mkdtemp, mkdir, readdir, rm, symlink, truncate, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { crc32 } = require('node:zlib');

const project = join(__dirname, '..');
const sources = ['extraArchives.mjs', 'extraWorker.mjs'];
let root;
let runtime;
let inspectExtra;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'extra-archives-'));
  runtime = join(root, 'runtime');
  await mkdir(runtime);
  for (const name of sources) await copyFile(join(project, 'src/runtime', name), join(runtime, name));
  for (const name of ['libarchive-node.mjs', 'worker-bundle-node.mjs', 'libarchive.wasm']) {
    await copyFile(join(project, 'node_modules/libarchive.js/dist', name), join(runtime, name));
  }
  ({ inspectExtra } = await import(pathToFileURL(join(runtime, 'extraArchives.mjs')).href));
});

after(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

function compress(codec, input) {
  const cmd = codec === 'xz' ? '/usr/bin/xz' : '/usr/bin/bzip2';
  const result = spawnSync(cmd, ['-c'], { input, env: { LC_ALL: 'C' }, timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr.toString());
  return result.stdout;
}

async function fixture(name, bytes) {
  const target = join(root, name);
  await writeFile(target, bytes, { flag: 'wx' });
  return target;
}

function tar(entries) {
  const chunks = [];
  for (const [name, content = '', type = '0', link = ''] of entries) {
    const data = Buffer.from(content);
    const header = Buffer.alloc(512);
    const octal = (value, offset, width) => header.write(`${value.toString(8).padStart(width - 1, '0')}\0`, offset);
    header.write(name, 0, 100);
    octal(0o644, 100, 8);
    octal(0, 108, 8);
    octal(0, 116, 8);
    octal(data.length, 124, 12);
    octal(1700000000, 136, 12);
    header.fill(0x20, 148, 156);
    header.write(type, 156);
    header.write(link, 157, 100);
    header.write('ustar\0' + '00', 257);
    octal(header.reduce((sum, byte) => sum + byte, 0), 148, 7);
    chunks.push(header, data, Buffer.alloc((512 - data.length % 512) % 512));
  }
  return Buffer.concat([...chunks, Buffer.alloc(1024)]);
}

function uint32(value) {
  const data = Buffer.alloc(4);
  data.writeUInt32LE(value);
  return data;
}

function sevenZip(name, data) {
  const nameBytes = Buffer.from(`${name}\0`, 'utf16le');
  assert.ok(data.length < 128 && nameBytes.length < 127);
  const crc = uint32(crc32(data));
  const header = Buffer.concat([
    Buffer.from([1, 4, 6, 0, 1, 9, data.length, 0]),
    Buffer.from([7, 11, 1, 0, 1, 1, 0, 12, data.length, 0]),
    Buffer.from([8, 10, 1]), crc, Buffer.from([0]),
    Buffer.from([0, 5, 1, 17, 1 + nameBytes.length, 0]), nameBytes, Buffer.from([0x15, 6, 1, 0, 0x20, 0x80, 0xa4, 0x81, 0, 0])
  ]);
  const start = Buffer.alloc(20);
  start.writeBigUInt64LE(BigInt(data.length));
  start.writeBigUInt64LE(BigInt(header.length), 8);
  start.writeUInt32LE(crc32(header), 16);
  return Buffer.concat([Buffer.from('377abcaf271c0004', 'hex'), uint32(crc32(start)), start, data, header]);
}

function rar4(files, mainFlags = 0) {
  const header = (type, flags, payload) => {
    const bytes = Buffer.alloc(7 + payload.length);
    bytes[2] = type;
    bytes.writeUInt16LE(flags, 3);
    bytes.writeUInt16LE(bytes.length, 5);
    payload.copy(bytes, 7);
    bytes.writeUInt16LE(crc32(bytes.subarray(2)) & 0xffff);
    return bytes;
  };
  return Buffer.concat([
    Buffer.from('526172211a0700', 'hex'), header(0x73, mainFlags, Buffer.alloc(6)),
    ...files.flatMap(([name, data, encrypted = false]) => {
      const filename = Buffer.from(name);
      const fileHeader = Buffer.alloc(25 + filename.length);
      fileHeader.writeUInt32LE(data.length);
      fileHeader.writeUInt32LE(data.length, 4);
      fileHeader[8] = 3;
      fileHeader.writeUInt32LE(crc32(data), 9);
      fileHeader.writeUInt32LE(0x576eb1aa, 13);
      fileHeader[17] = 20;
      fileHeader[18] = 0x30;
      fileHeader.writeUInt16LE(filename.length, 19);
      fileHeader.writeUInt32LE(0o100644, 21);
      filename.copy(fileHeader, 25);
      return [header(0x74, encrypted ? 0x8004 : 0x8000, fileHeader), data];
    }),
    header(0x7b, 0, Buffer.alloc(0))
  ]);
}

function rar5(name, data) {
  const filename = Buffer.from(name);
  assert.ok(filename.length < 128 && data.length < 128);
  const header = (body) => {
    const bytes = Buffer.concat([Buffer.from([body.length]), body]);
    return Buffer.concat([uint32(crc32(bytes)), bytes]);
  };
  return Buffer.concat([
    Buffer.from('526172211a070100', 'hex'), header(Buffer.from([1, 0, 0])),
    header(Buffer.concat([
      Buffer.from([2, 2, data.length, 6, data.length, 0xa4, 0x83, 0x02]),
      uint32(1700000000), uint32(crc32(data)), Buffer.from([0, 1, filename.length]), filename
    ])),
    data, header(Buffer.from([5, 0, 0]))
  ]);
}

test('7z/CB7 and RAR4/RAR5/CBR list and read a stored entry', async () => {
  const data = Buffer.from('test payload\n');
  for (const [file, bytes, format] of [
    ['sample.7z', sevenZip('note.txt', data), '7z'], ['sample.CB7', sevenZip('note.txt', data), '7z'],
    ['sample.rar', rar4([['note.txt', data]]), 'rar'], ['sample-v5.rar', rar5('note.txt', data), 'rar'],
    ['sample.CBR', rar5('note.txt', data), 'rar']
  ]) {
    const pathname = await fixture(file, bytes);
    const listing = await inspectExtra(pathname);
    assert.equal(listing.supported, true, `${file}: ${listing.message}`);
    assert.equal(listing.format, format);
    assert.equal(listing.total, 1);
    assert.equal(listing.truncated, false);
    assert.deepEqual(listing.entries.map(({ name, size, directory }) => ({ name, size, directory })), [
      { name: 'note.txt', size: data.length, directory: false }
    ]);
    assert.deepEqual(await inspectExtra(pathname, 'note.txt'), {
      supported: true, name: 'note.txt', size: data.length, kind: 'text', text: data.toString(), truncated: false
    });
  }
});

test('compressed TAR keeps literal names, directory and time metadata; previews text, binary and image', async () => {
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKzoAAAAASUVORK5CYII=', 'base64');
  const binary = Buffer.from([0, 255, 11]);
  const contents = tar([
    ['folder/', '', '5'], ['__proto__/note.txt', '你好'], ['constructor/prototype', binary],
    ['folder/pixel.png', image], ['folder/link', '', '2', 'pixel.png'],
    ['hard', '', '1', 'folder/pixel.png'], ['../literal.txt', 'literal'], ['empty.txt']
  ]);
  for (const [file, codec, format] of [
    ['bundle.tar.xz', 'xz', 'tar.xz'], ['bundle.TXZ', 'xz', 'tar.xz'],
    ['bundle.tar.bz2', 'bz2', 'tar.bz2'], ['bundle.tbz', 'bz2', 'tar.bz2'], ['bundle.tbz2', 'bz2', 'tar.bz2']
  ]) {
    const pathname = await fixture(file, compress(codec, contents));
    const listing = await inspectExtra(pathname);
    assert.equal(listing.supported, true, `${file}: ${listing.message}`);
    assert.equal(listing.format, format);
    assert.deepEqual(listing.entries[0], { name: 'folder/', directory: true, size: 0, modifiedAt: null });
    assert.deepEqual(listing.entries.map((entry) => entry.name), [
      'folder/', '__proto__/note.txt', 'constructor/prototype', 'folder/pixel.png', 'folder/link', 'hard', '../literal.txt', 'empty.txt'
    ]);
    if (!file.startsWith('bundle.tar.')) continue;
    assert.equal((await inspectExtra(pathname, '__proto__/note.txt')).text, '你好');
    assert.equal((await inspectExtra(pathname, '../literal.txt')).text, 'literal');
    const raw = await inspectExtra(pathname, 'constructor/prototype');
    assert.equal(raw.kind, 'binary');
    assert.equal(raw.hex, '00 ff 0b');
    const png = await inspectExtra(pathname, 'folder/pixel.png');
    assert.equal(png.kind, 'image');
    assert.equal(png.mime, 'image/png');
    assert.deepEqual(Buffer.from(png.base64, 'base64'), image);
    assert.equal((await inspectExtra(pathname, 'empty.txt')).text, '');
    for (const name of ['folder/', 'folder/link', 'hard', 'missing']) {
      const view = await inspectExtra(pathname, name);
      assert.equal(view.supported, false, `${name}: ${JSON.stringify(view)}`);
      assert.ok(view.message);
    }
  }
  const empty = await fixture('empty.tar.xz', compress('xz', tar([])));
  assert.deepEqual(await inspectExtra(empty), {
    supported: true, entries: [], total: 0, truncated: false, format: 'tar.xz'
  });
});

test('standalone streams have one synthetic entry and bounded preview output', async () => {
  const value = Buffer.from('a'.repeat(256 * 1024 - 1) + '猫尾');
  const textFile = await fixture('note.txt.XZ', compress('xz', value));
  assert.deepEqual(await inspectExtra(textFile), {
    supported: true, format: 'xz', entries: [{ name: 'note.txt', size: value.length, directory: false, modifiedAt: null }],
    total: 1, truncated: false
  });
  const text = await inspectExtra(textFile, 'note.txt');
  assert.equal(text.kind, 'text');
  assert.equal(text.text, 'a'.repeat(256 * 1024 - 1));
  assert.equal(text.truncated, true);
  assert.equal((await inspectExtra(textFile, 'missing')).supported, false);

  const bytes = Buffer.alloc(64 * 1024 + 1);
  const byteFile = await fixture('bytes.bin.bz2', compress('bz2', bytes));
  const binary = await inspectExtra(byteFile, 'bytes.bin');
  assert.equal(binary.kind, 'binary');
  assert.equal(binary.hex.length, 64 * 1024 * 3 - 1);
  assert.equal(binary.size, bytes.length);
  assert.equal(binary.truncated, true);
  assert.equal((await inspectExtra(byteFile)).entries[0].name, 'bytes.bin');
});

test('rejects wrong formats, device-like inputs, oversized data, duplicate and encrypted entries', async () => {
  const data = Buffer.from('content');
  const rar = await fixture('encrypted.rar', rar4([['locked.txt', data, true]], 0x0080));
  for (const name of [undefined, 'open.txt', 'locked.txt']) {
    const view = await inspectExtra(rar, name);
    assert.equal(view.supported, false);
    assert.match(view.message, /加密/);
  }
  const dup = await fixture('duplicate.tar.bz2', compress('bz2', tar([['same', 'one'], ['same', 'two']])));
  assert.equal((await inspectExtra(dup)).total, 2);
  assert.match((await inspectExtra(dup, 'same')).message, /重名/);
  const wrong = await fixture('wrong.tar.xz', compress('xz', sevenZip('note.txt', data)));
  const damaged = await fixture('broken.7z', Buffer.from('377abcaf271c0004', 'hex'));
  const unknown = await fixture('unknown.zip', data);
  for (const pathname of [wrong, damaged, unknown]) assert.equal((await inspectExtra(pathname)).supported, false);

  const fakeDirectory = join(root, 'directory.7z');
  await mkdir(fakeDirectory);
  const link = join(root, 'linked.rar');
  await symlink(rar, link);
  assert.match((await inspectExtra(fakeDirectory)).message, /普通文件/);
  assert.match((await inspectExtra(link)).message, /符号链接/);

  const largeInput = await fixture('input-limit.7z', Buffer.alloc(0));
  await truncate(largeInput, 24 * 1024 * 1024 + 1);
  assert.match((await inspectExtra(largeInput)).message, /24 MiB/);
  const large = Buffer.alloc(4 * 1024 * 1024 + 1);
  const largeEntry = await fixture('entry-limit.tar.xz', compress('xz', tar([['big.dat', large]])));
  assert.equal((await inspectExtra(largeEntry)).entries[0].size, large.length);
  assert.match((await inspectExtra(largeEntry, 'big.dat')).message, /4 MiB/);
  const largeStream = await fixture('stream-limit.bz2', compress('bz2', large));
  assert.match((await inspectExtra(largeStream)).message, /4 MiB/);
});

test('caps listing count and rejects archives beyond the scan limit', async () => {
  const many = (count) => tar(Array.from({ length: count }, (_, index) => [`entry-${index}`]));
  const limited = await fixture('list-limit.tar.bz2', compress('bz2', many(501)));
  const view = await inspectExtra(limited);
  assert.equal(view.total, 501);
  assert.equal(view.entries.length, 500);
  assert.equal(view.truncated, true);
  assert.equal((await inspectExtra(limited, 'entry-500')).supported, true);
  const excessive = await fixture('scan-limit.tar.xz', compress('xz', many(5001)));
  assert.match((await inspectExtra(excessive)).message, /5000/);
});

test('the worker deadline terminates a stalled worker and isolates both output streams from JSONRPC', async () => {
  const stalled = join(root, 'stalled');
  await mkdir(stalled);
  for (const name of [...sources, 'libarchive-node.mjs']) await copyFile(join(runtime, name), join(stalled, name));
  await writeFile(join(stalled, 'worker-bundle-node.mjs'), `
console.log('library stdout');
console.error('library stderr');
setInterval(() => {}, 1000);
`);
  const archive = await fixture('timeout.7z', sevenZip('entry', Buffer.from('hi')));
  const script = `
    import { inspectExtra } from ${JSON.stringify(pathToFileURL(join(stalled, 'extraArchives.mjs')).href)};
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 1, result: await inspectExtra(${JSON.stringify(archive)}) }) + '\\n');
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 12000 });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, '');
  const response = JSON.parse(run.stdout);
  assert.equal(response.jsonrpc, '2.0');
  assert.equal(response.result.supported, false);
  assert.match(response.result.message, /超时/);
  assert.deepEqual((await readdir(stalled)).sort(), [...sources, 'libarchive-node.mjs', 'worker-bundle-node.mjs'].sort());
});
