import { parentPort, Worker } from 'node:worker_threads';
import { Archive } from './libarchive-node.mjs';

const DEFAULT_MAX_ENTRIES = 5000;
const DEFAULT_LIST_ENTRIES = 500;
const DEFAULT_MAX_ENTRY = 4 * 1024 * 1024;
const DEFAULT_MAX_TOTAL = 96 * 1024 * 1024;
const baseOptions = Archive._options || {};
let innerWorker = null;

function createInnerWorker() {
  innerWorker = new Worker(new URL('./worker-bundle-node.mjs', import.meta.url), {
    execArgv: [],
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 }
  });
  innerWorker.stdout.resume();
  innerWorker.stderr.resume();
  innerWorker.on('error', () => {});
  return innerWorker;
}

Archive.init({
  ...baseOptions,
  getWorker: createInnerWorker,
  createClient: baseOptions.createClient
});

function errorResult(message, size = 0) {
  return { supported: false, size, message };
}

function sizeOf(entry) {
  const value = Number(entry?.size);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function normalizedEntry(entry) {
  const name = typeof entry?.path === 'string' ? entry.path : '';
  const size = sizeOf(entry);
  const type = typeof entry?.type === 'string' ? entry.type : '';
  if (!name || Buffer.byteLength(name) > 4096 || size === null) throw new Error('归档条目名称或大小无效。');
  // The library only exposes mtime's nanosecond remainder, not the epoch.
  return { name, directory: type === 'DIR', size, modifiedAt: null, type };
}

function ensureNoEncrypted(encrypted) {
  if (encrypted === true) throw new Error('归档含有加密条目或加密目录，不支持预览。');
}

function publicError(error) {
  const message = error instanceof Error ? error.message : '';
  if (/passphrase|password|encrypt/i.test(message)) return '归档含有加密内容，不支持预览。';
  if (!/[\u4e00-\u9fff]/.test(message)) return '归档损坏、格式不符，或压缩方式不受支持。';
  return message;
}

async function inspectArchive({ input, entryName, limits }) {
  const maxEntries = limits.maxEntries || DEFAULT_MAX_ENTRIES;
  const listLimit = limits.listLimit || DEFAULT_LIST_ENTRIES;
  const maxEntry = limits.maxEntry || DEFAULT_MAX_ENTRY;
  const maxTotal = limits.maxTotal || DEFAULT_MAX_TOTAL;
  let archive;
  try {
    archive = await Archive.open(new Blob([input]));
    const encrypted = await archive.hasEncryptedData();
    ensureNoEncrypted(encrypted);
    const flatEntries = await archive.client.listFiles();
    if (!Array.isArray(flatEntries)) throw new Error('归档目录返回无效。');
    if (flatEntries.length > maxEntries) throw new Error(`归档条目超过 ${maxEntries} 项扫描上限。`);

    let totalSize = 0;
    const entries = [];
    const matches = [];
    for (const raw of flatEntries) {
      const entry = normalizedEntry(raw);
      totalSize += entry.size;
      if (!Number.isSafeInteger(totalSize) || totalSize > maxTotal) {
        throw new Error('归档条目声明的展开总量超过 96 MiB。');
      }
      if (entryName !== undefined && entry.name === entryName) matches.push({ entry });
      if (entries.length < listLimit) entries.push({
        name: entry.name,
        directory: entry.directory,
        size: entry.size,
        modifiedAt: entry.modifiedAt
      });
    }

    if (entryName === undefined) {
      return {
        supported: true,
        entries,
        total: flatEntries.length,
        truncated: flatEntries.length > entries.length,
        ...(flatEntries.length > entries.length ? { message: `仅显示前 ${entries.length} 项，归档共 ${flatEntries.length} 项。` } : {})
      };
    }
    if (matches.length === 0) throw new Error('归档内未找到该条目。');
    if (matches.length > 1) throw new Error('归档内存在重名条目，无法唯一定位。');
    const { entry } = matches[0];
    if (entry.directory || entry.type !== 'FILE') throw new Error('仅支持预览归档内的普通文件。');
    if (entry.size > maxEntry) throw new Error('归档内文件超过 4 MiB。');

    const extracted = await archive.client.extractSingleFile(entry.name);
    const data = extracted?.fileData;
    if (!(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) throw new Error('归档条目未返回可读数据。');
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (bytes.byteLength !== entry.size || bytes.byteLength > maxEntry) throw new Error('归档条目展开结果超过限制或大小不一致。');
    return {
      supported: true,
      name: entry.name,
      size: bytes.byteLength,
      data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    };
  } finally {
    try { await archive?.close(); } catch {}
    if (innerWorker) {
      try { await innerWorker.terminate(); } catch {}
      innerWorker = null;
    }
  }
}

parentPort.once('message', async (request) => {
  let result;
  try {
    result = await inspectArchive(request);
  } catch (error) {
    result = errorResult(publicError(error), error?.size || 0);
  }
  if (result?.data instanceof ArrayBuffer) parentPort.postMessage(result, [result.data]);
  else parentPort.postMessage(result);
});
