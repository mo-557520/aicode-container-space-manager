import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { Worker } from 'node:worker_threads';

const MAX_INPUT = 24 * 1024 * 1024;
const MAX_ENTRY = 4 * 1024 * 1024;
const MAX_NAME = 4096;
const TIMEOUT = 5000;
const FORMATS = new Map([
  ['.7z', '7z'], ['.cb7', '7z'], ['.rar', 'rar'], ['.cbr', 'rar'],
  ['.tar.xz', 'tar.xz'], ['.txz', 'tar.xz'],
  ['.tar.bz2', 'tar.bz2'], ['.tbz', 'tar.bz2'], ['.tbz2', 'tar.bz2'],
  ['.xz', 'xz'], ['.bz2', 'bz2']
]);
const MAGIC = {
  '7z': Buffer.from('377abcaf271c', 'hex'),
  rar: Buffer.from('526172211a07', 'hex'),
  xz: Buffer.from('fd377a585a00', 'hex'),
  bz2: Buffer.from('425a68', 'hex')
};
const MINIMUM = { '7z': 32, rar: 7, xz: 12, bz2: 4 };
let active = 0;

function failure(format, name, message, size = 0) {
  if (name !== undefined) return { supported: false, name, size, kind: 'binary', message };
  return { supported: false, format, entries: [], total: 0, truncated: false, message };
}

async function readArchive(pathname, signal) {
  const before = await lstat(pathname, { bigint: true });
  if (!before.isFile()) throw new Error('仅支持读取普通文件，不跟随符号链接。');
  const handle = await open(pathname, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile()) throw new Error('仅支持读取普通文件。');
    if (stat.dev !== before.dev || stat.ino !== before.ino) throw new Error('文件已变化，请重试。');
    if (stat.size > MAX_INPUT) throw new Error('归档输入超过 24 MiB。');
    const data = Buffer.alloc(Number(stat.size));
    let offset = 0;
    while (offset < data.length) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(data, offset, Math.min(256 * 1024, data.length - offset), offset);
      if (!bytesRead) throw new Error('读取时归档已发生变化。');
      offset += bytesRead;
    }
    const after = await handle.stat({ bigint: true });
    if (after.size !== stat.size || after.mtimeNs !== stat.mtimeNs || after.ctimeNs !== stat.ctimeNs) {
      throw new Error('读取时归档已发生变化。');
    }
    return data;
  } finally {
    await handle.close();
  }
}

async function decodeStream(format, input, signal) {
  const args = ['--decompress', '--stdout'];
  if (format === 'xz') args.push('--format=xz', '--memlimit-decompress=64MiB');
  return new Promise((resolve, reject) => {
    const child = execFile(format === 'xz' ? '/usr/bin/xz' : '/usr/bin/bzip2', [...args, '--'], {
      encoding: 'buffer', env: { LC_ALL: 'C' }, maxBuffer: MAX_ENTRY, killSignal: 'SIGKILL', signal
    }, (error, stdout) => {
      if (!error) return resolve(stdout);
      if (signal.aborted) return reject(signal.reason);
      if (error.code === 'ENOENT') return reject(new Error(`容器没有可用的 ${format === 'xz' ? 'xz' : 'bzip2'} 解码器。`));
      if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return reject(new Error('压缩流展开超过 4 MiB。'));
      reject(new Error('无法解码压缩流：数据损坏或超过解码器限制。'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

function decodeHead(format, input, signal) {
  const args = ['--decompress', '--stdout'];
  if (format === 'xz') args.push('--format=xz', '--memlimit-decompress=64MiB');
  return new Promise((resolve, reject) => {
    let head = Buffer.alloc(0);
    let stopped = false;
    const child = execFile(format === 'xz' ? '/usr/bin/xz' : '/usr/bin/bzip2', [...args, '--'], {
      encoding: 'buffer', env: { LC_ALL: 'C' }, killSignal: 'SIGKILL', signal
    }, (error) => {
      if (stopped) return;
      if (signal.aborted) reject(signal.reason);
      else if (error && error.code === 'ENOENT') reject(new Error(`容器没有可用的 ${format === 'xz' ? 'xz' : 'bzip2'} 解码器。`));
      else reject(new Error('无法解码压缩流：数据损坏或超过解码器限制。'));
    });
    child.stdout.on('data', (chunk) => {
      if (stopped) return;
      head = Buffer.concat([head, chunk]);
      if (head.length >= 512) {
        stopped = true;
        child.kill('SIGKILL');
        resolve(head.subarray(0, 512));
      }
    });
    child.on('close', () => {
      if (!stopped) reject(new Error('压缩流内容不足，无法识别 tar 归档。'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

function isTarBlock(block) {
  if (block.length < 512) return false;
  if (block.every((byte) => byte === 0)) return true;
  const stored = block.subarray(148, 156).toString('ascii').replace(/\0.*$/, '').trim();
  if (!/^[0-7]+$/.test(stored)) return false;
  let sum = 0;
  for (let index = 0; index < 512; index += 1) sum += index >= 148 && index < 156 ? 32 : block[index];
  const type = String.fromCharCode(block[156] || 48);
  return Number.parseInt(stored, 8) === sum && '01234567xgLKSVDMN'.includes(type);
}

async function inspectArchive(input, format, entryName, signal) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./extraWorker.mjs', import.meta.url), {
    stdout: true, stderr: true, execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 }
  });
  worker.stdout.resume();
  worker.stderr.resume();
  let abort;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.once('message', resolve);
      worker.once('error', () => reject(new Error('归档解析 worker 加载失败或超过内存限制。')));
      worker.once('exit', () => reject(new Error('归档解析 worker 未返回结果。')));
      worker.postMessage({
        input, entryName,
        limits: { maxEntries: 5000, listLimit: 500, maxEntry: MAX_ENTRY, maxTotal: 96 * 1024 * 1024 }
      });
    });
  } finally {
    signal.removeEventListener('abort', abort);
    await worker.terminate();
  }
}

function imageMime(data) {
  if (data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (data.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  const header = data.toString('ascii', 0, 6);
  if (header === 'GIF87a' || header === 'GIF89a') return 'image/gif';
  if (header.startsWith('RIFF') && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function preview(name, data) {
  const size = data.length;
  const mime = imageMime(data);
  if (mime) return { supported: true, name, size, kind: 'image', mime, base64: data.toString('base64') };
  const textLimit = 256 * 1024;
  const prefix = data.subarray(0, textLimit);
  const bom = prefix.subarray(0, 2).toString('hex');
  const encoding = bom === 'fffe' ? 'utf-16le' : bom === 'feff' ? 'utf-16be' : 'utf-8';
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(prefix, { stream: size > prefix.length });
    if (!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) {
      return { supported: true, name, size, kind: 'text', text, truncated: size > prefix.length };
    }
  } catch {}
  const hex = data.subarray(0, 64 * 1024).toString('hex').replace(/(..)(?=.)/g, '$1 ');
  return { supported: true, name, size, kind: 'binary', hex, truncated: size > 64 * 1024 };
}

export async function inspectExtra(pathname, entryName) {
  const name = typeof entryName === 'string' && entryName.length <= MAX_NAME && Buffer.byteLength(entryName) <= MAX_NAME
    ? entryName : entryName === undefined ? undefined : '';
  if (typeof pathname !== 'string' || pathname.length > MAX_NAME || pathname.includes('\0')) {
    return failure('archive', name, '归档路径无效。');
  }
  const filename = basename(pathname);
  const lower = filename.toLowerCase();
  const suffix = lower.endsWith('.tar.xz') ? '.tar.xz' : lower.endsWith('.tar.bz2') ? '.tar.bz2' : extname(lower);
  const format = FORMATS.get(suffix);
  if (!format) return failure(suffix.slice(1) || 'archive', name, '不支持该归档格式。');
  if (name === '' || name?.includes('\0')) return failure(format, '', '条目名称无效或过长。');
  if (active >= 2) return failure(format, name, '归档预览正忙，请稍后重试。');

  active += 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('归档解析超时（5 秒）。')), TIMEOUT);
  const { signal } = controller;
  try {
    const data = await readArchive(pathname, signal);
    signal.throwIfAborted();
    const magic = MAGIC[format.replace(/^tar\./, '')];
    if (data.length < MINIMUM[format.replace(/^tar\./, '')] || !data.subarray(0, magic.length).equals(magic) ||
        (format === 'rar' && !(data[6] === 0 || (data[6] === 1 && data[7] === 0))) ||
        (format === 'bz2' && !(data[3] >= 0x31 && data[3] <= 0x39))) {
      return failure(format, name, '文件头与归档格式不符或不完整。');
    }
    if (format === 'xz' || format === 'bz2') {
      const streamName = filename.slice(0, -suffix.length) || 'data';
      if (name !== undefined && name !== streamName) return failure(format, name, '归档内未找到该条目。');
      const decoded = await decodeStream(format, data, signal);
      if (name !== undefined) return preview(name, decoded);
      return {
        supported: true, format, entries: [{ name: streamName, directory: false, size: decoded.length, modifiedAt: null }],
        total: 1, truncated: false
      };
    }
    if (format.startsWith('tar.')) {
      const head = await decodeHead(format === 'tar.xz' ? 'xz' : 'bz2', data, signal);
      if (!isTarBlock(head)) return failure(format, name, '压缩流内容不是有效的 tar 归档。');
    }
    const result = await inspectArchive(data, format, name, signal);
    if (result.supported !== true) return failure(format, name, result.message, result.size);
    if (name === undefined) return { ...result, format };
    return preview(name, Buffer.from(result.data));
  } catch (error) {
    const message = signal.aborted ? signal.reason.message
      : error.code === 'ELOOP' ? '不跟随归档符号链接。'
      : error.code ? '无法打开或读取归档文件。' : error.message;
    return failure(format, name, message);
  } finally {
    clearTimeout(timer);
    active -= 1;
  }
}
