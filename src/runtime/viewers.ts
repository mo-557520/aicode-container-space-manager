import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, inflateRawSync, inflateSync } from 'node:zlib';

export const MAX_CHUNK_BYTES = 512 * 1024;
export const DOCUMENT_TEXT_LIMIT = 256 * 1024;
export const ARCHIVE_ENTRY_LIMIT = 500;

const ZIP_DIRECTORY_LIMIT = 8 * 1024 * 1024;
const ZIP_ENTRY_LIMIT = 8 * 1024 * 1024;
const ARCHIVE_VIEW_ENTRY_LIMIT = 4 * 1024 * 1024;
const TAR_METADATA_LIMIT = 1024 * 1024;
const GZIP_OUTPUT_LIMIT = 24 * 1024 * 1024;
const PDF_FILE_LIMIT = 16 * 1024 * 1024;
const PDF_STREAM_LIMIT = 8 * 1024 * 1024;
const PDF_TOTAL_STREAM_LIMIT = 16 * 1024 * 1024;
const CONTAINER_EXTRACT_LIMIT = 32 * 1024 * 1024;
const BINARY_HEX_LIMIT = 64 * 1024;

export interface ArchiveEntry {
  name: string;
  size: number;
  compressedSize: number;
  directory: boolean;
  modifiedAt: number | null;
}

export interface ArchiveView {
  supported: boolean;
  format: string;
  entries: ArchiveEntry[];
  total: number;
  truncated: boolean;
  message?: string;
}

export interface DocumentView {
  kind: 'text' | 'unsupported';
  format: string;
  size: number;
  text?: string;
  truncated?: boolean;
  message?: string;
}

export interface ArchiveEntryView {
  supported: boolean;
  kind: 'text' | 'image' | 'binary' | 'unsupported';
  name: string;
  size?: number;
  text?: string;
  truncated?: boolean;
  mime?: string;
  base64?: string;
  hex?: string;
  message?: string;
}

interface ZipEntryInternal extends ArchiveEntry {
  method: number;
  flags: number;
  crc32: number;
  localOffset: number;
  uncompressedSize: number;
}

interface ZipDirectory {
  entries: ZipEntryInternal[];
  total: number;
  truncated: boolean;
  centralOffset: number;
}

interface TarEntryInternal extends ArchiveEntry {
  type: string;
  dataOffset: number;
  dataSize: number;
}

interface TarDirectory {
  entries: TarEntryInternal[];
  total: number;
  truncated: boolean;
  matched?: TarEntryInternal;
}

interface ExtractionBudget {
  bytes: number;
}

const ZIP_FORMATS = new Set([
  '.zip', '.apk', '.jar', '.war', '.ear', '.epub', '.aab', '.whl', '.aar', '.cbz', '.nupkg',
  '.kmz', '.pk3', '.zipx', '.ipa', '.xpi', '.crx', '.vsix'
]);
const UNSUPPORTED_ARCHIVES = new Set(['.bz2', '.tbz2', '.xz', '.txz', '.7z', '.rar']);
const TEXT_DOCUMENTS = new Set([
  '.md', '.markdown', '.txt', '.rst', '.adoc', '.csv', '.tsv', '.json', '.jsonc', '.xml',
  '.yaml', '.yml', '.toml', '.ini', '.log', '.tex', '.html', '.htm', '.css', '.js', '.jsx',
  '.ts', '.tsx', '.vue', '.c', '.h', '.cc', '.cpp', '.cxx', '.hh', '.hpp', '.java', '.kt',
  '.kts', '.go', '.rs', '.py', '.pyw', '.sh', '.bash', '.zsh', '.fish', '.sql', '.php',
  '.rb', '.swift', '.dart', '.gradle', '.properties', '.conf', '.cfg', '.env', '.service',
  '.desktop', '.plist', '.makefile', '.mk', '.diff', '.patch', '.bat', '.cmd', '.ps1', '.r',
  '.lua', '.ex', '.exs', '.erl', '.hs', '.scala', '.clj', '.ipynb', '.graphql', '.proto',
  '.asm', '.s', '.m', '.mm', '.fs', '.fsx', '.vb', '.vbs', '.vim', '.tf', '.tfvars', '.hcl',
  '.cmake', '.bzl', '.bazel', '.nginx', '.htaccess', '.npmrc', '.yarnrc', '.gitconfig', '.config',
  '.rc', '.json5', '.lock', '.gitignore', '.gitattributes', '.editorconfig', '.dockerfile'
]);

async function openReadOnly(pathname: string): Promise<FileHandle> {
  return open(pathname, constants.O_RDONLY | constants.O_NOFOLLOW);
}

async function readRange(handle: FileHandle, offset: number, length: number): Promise<Buffer> {
  if (length <= 0) return Buffer.alloc(0);
  const buffer = Buffer.alloc(length);
  let total = 0;
  while (total < length) {
    const { bytesRead } = await handle.read(buffer, total, length - total, offset + total);
    if (!bytesRead) break;
    total += bytesRead;
  }
  return buffer.subarray(0, total);
}

async function readWholeLimited(pathname: string, maxBytes: number): Promise<Buffer> {
  const stat = await lstat(pathname);
  if (!stat.isFile()) throw new Error('仅支持读取普通文件。');
  if (Number(stat.size) > maxBytes) throw new Error(`文件超过 ${Math.round(maxBytes / 1024 / 1024)} MiB，暂不支持在线展开。`);
  const handle = await openReadOnly(pathname);
  try {
    return await readRange(handle, 0, Number(stat.size));
  } finally {
    await handle.close();
  }
}

export async function readFileChunk(pathname: string, offsetInput: number, lengthInput: number) {
  const stat = await lstat(pathname, { bigint: true });
  if (!stat.isFile()) throw new Error('仅支持读取普通文件。');
  const size = Number(stat.size);
  if (!Number.isSafeInteger(size)) throw new Error('文件过大，无法安全读取。');
  const offset = Math.max(0, Math.min(size, Number.isFinite(offsetInput) ? Math.floor(offsetInput) : 0));
  const requested = Number.isFinite(lengthInput) ? Math.floor(lengthInput) : MAX_CHUNK_BYTES;
  const length = Math.min(MAX_CHUNK_BYTES, Math.max(0, requested), size - offset);
  const handle = await openReadOnly(pathname);
  try {
    const chunk = await readRange(handle, offset, length);
    return {
      offset,
      nextOffset: offset + chunk.length,
      done: offset + chunk.length >= size,
      total: size,
      base64: chunk.toString('base64')
    };
  } finally {
    await handle.close();
  }
}

function dosDateTimeToMs(dateValue: number, timeValue: number): number | null {
  if (!dateValue) return null;
  const year = 1980 + ((dateValue >> 9) & 0x7f);
  const month = (dateValue >> 5) & 0x0f || 1;
  const day = dateValue & 0x1f || 1;
  const hours = (timeValue >> 11) & 0x1f;
  const minutes = (timeValue >> 5) & 0x3f;
  const seconds = (timeValue & 0x1f) * 2;
  return new Date(year, month - 1, day, hours, minutes, seconds).getTime();
}

function decodeZipName(buffer: Buffer, flags: number): string {
  if (flags & 0x800) return new TextDecoder('utf-8').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try { return new TextDecoder('gb18030').decode(buffer); } catch { return buffer.toString('latin1'); }
  }
}

async function readZipDirectory(pathname: string, options: { wantedName?: string; limit?: number } = {}): Promise<ZipDirectory> {
  const { wantedName, limit } = options;
  const handle = await openReadOnly(pathname);
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile()) throw new Error('仅支持读取普通文件。');
    const size = Number(stat.size);
    if (!Number.isSafeInteger(size) || size < 22) throw new Error('压缩包损坏或不是有效 ZIP。');
    const tailLength = Math.min(size, 65557);
    const tail = await readRange(handle, size - tailLength, tailLength);
    let eocd = -1;
    for (let index = tail.length - 22; index >= 0; index -= 1) {
      if (tail.readUInt32LE(index) === 0x06054b50) { eocd = index; break; }
    }
    if (eocd < 0) throw new Error('无法读取 ZIP 目录，可能不是有效压缩包。');
    const commentLength = tail.readUInt16LE(eocd + 20);
    if (eocd + 22 + commentLength !== tail.length) throw new Error('ZIP 目录结束标记无效，压缩包可能已损坏。');
    const diskNumber = tail.readUInt16LE(eocd + 4);
    const centralDisk = tail.readUInt16LE(eocd + 6);
    const entriesOnDisk = tail.readUInt16LE(eocd + 8);
    const total = tail.readUInt16LE(eocd + 10);
    const directorySize = tail.readUInt32LE(eocd + 12);
    const directoryOffset = tail.readUInt32LE(eocd + 16);
    if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== total) {
      throw new Error('暂不支持分卷 ZIP 压缩包。');
    }
    if (total === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
      throw new Error('暂不支持 ZIP64 压缩包在线展开。');
    }
    const eocdAbsolute = size - tailLength + eocd;
    if (directoryOffset + directorySize > eocdAbsolute) throw new Error('ZIP 目录超出文件范围，压缩包可能已损坏。');
    if (directorySize > ZIP_DIRECTORY_LIMIT) throw new Error('压缩包目录过大，暂不支持在线展开。');
    const directory = await readRange(handle, directoryOffset, directorySize);
    if (directory.length !== directorySize) throw new Error('ZIP 目录读取不完整，压缩包可能已损坏。');
    const entries: ZipEntryInternal[] = [];
    let pos = 0;
    let parsedCount = 0;
    while (pos < directory.length) {
      if (pos + 46 > directory.length || directory.readUInt32LE(pos) !== 0x02014b50) {
        throw new Error('ZIP 目录条目无效，压缩包可能已损坏。');
      }
      const flags = directory.readUInt16LE(pos + 8);
      const method = directory.readUInt16LE(pos + 10);
      const timeValue = directory.readUInt16LE(pos + 12);
      const dateValue = directory.readUInt16LE(pos + 14);
      const crc32 = directory.readUInt32LE(pos + 16);
      const compressedSize = directory.readUInt32LE(pos + 20);
      const uncompressedSize = directory.readUInt32LE(pos + 24);
      const nameLength = directory.readUInt16LE(pos + 28);
      const extraLength = directory.readUInt16LE(pos + 30);
      const entryCommentLength = directory.readUInt16LE(pos + 32);
      const entryDisk = directory.readUInt16LE(pos + 34);
      const localOffset = directory.readUInt32LE(pos + 42);
      const recordEnd = pos + 46 + nameLength + extraLength + entryCommentLength;
      if (recordEnd > directory.length) throw new Error('ZIP 目录条目长度无效，压缩包可能已损坏。');
      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff || entryDisk !== 0) {
        throw new Error('暂不支持 ZIP64 或分卷压缩包在线展开。');
      }
      const name = decodeZipName(directory.subarray(pos + 46, pos + 46 + nameLength), flags);
      const entry: ZipEntryInternal = {
        name,
        size: uncompressedSize,
        uncompressedSize,
        compressedSize,
        directory: name.endsWith('/'),
        modifiedAt: dosDateTimeToMs(dateValue, timeValue),
        method,
        flags,
        crc32,
        localOffset
      };
      if ((wantedName === undefined || name === wantedName) && (limit === undefined || entries.length < limit)) entries.push(entry);
      parsedCount += 1;
      pos = recordEnd;
    }
    if (parsedCount !== total) throw new Error('ZIP 目录数量与结束标记不一致，压缩包可能已损坏。');
    return {
      entries,
      total,
      truncated: limit !== undefined && total > entries.length,
      centralOffset: directoryOffset
    };
  } finally {
    await handle.close();
  }
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function extractZipEntry(pathname: string, wantedName: string, budget?: ExtractionBudget): Promise<Buffer> {
  const directory = await readZipDirectory(pathname, { wantedName });
  const matches = directory.entries.filter((item) => item.name === wantedName);
  if (matches.length > 1) throw new Error(`压缩包内存在重名条目：${wantedName}。`);
  const entry = matches[0];
  if (!entry) throw new Error(`压缩包内未找到 ${wantedName}。`);
  if (entry.directory) throw new Error('压缩包条目是目录，无法读取内容。');
  if (entry.flags & (0x0001 | 0x0040 | 0x2000)) throw new Error('该条目已加密，当前不支持密码或加密内容读取。');
  if (entry.uncompressedSize > ZIP_ENTRY_LIMIT) throw new Error('文档内容超过 8 MiB，暂不支持在线解析。');
  if (entry.compressedSize > ZIP_ENTRY_LIMIT) throw new Error('压缩数据超过 8 MiB，暂不支持在线解析。');
  if (entry.method !== 0 && entry.method !== 8) throw new Error(`该条目使用不支持的压缩算法（${entry.method}）。`);

  const handle = await openReadOnly(pathname);
  try {
    const local = await readRange(handle, entry.localOffset, 30);
    if (local.length < 30 || local.readUInt32LE(0) !== 0x04034b50) throw new Error('压缩包局部目录无效。');
    const localFlags = local.readUInt16LE(6);
    const localMethod = local.readUInt16LE(8);
    const localCrc = local.readUInt32LE(14);
    const localCompressedSize = local.readUInt32LE(18);
    const localUncompressedSize = local.readUInt32LE(22);
    const nameLength = local.readUInt16LE(26);
    const extraLength = local.readUInt16LE(28);
    if (localMethod !== entry.method || (localFlags & (0x0001 | 0x0008 | 0x0040 | 0x2000)) !== (entry.flags & (0x0001 | 0x0008 | 0x0040 | 0x2000))) {
      throw new Error('ZIP 局部目录与中央目录标记不一致。');
    }
    if (localFlags & (0x0001 | 0x0040 | 0x2000)) throw new Error('该条目已加密，当前不支持密码或加密内容读取。');
    const localNameBuffer = await readRange(handle, entry.localOffset + 30, nameLength);
    if (localNameBuffer.length !== nameLength || decodeZipName(localNameBuffer, localFlags) !== entry.name) {
      throw new Error('ZIP 局部目录文件名与中央目录不一致。');
    }
    if (!(localFlags & 0x0008) && (localCrc !== entry.crc32 || localCompressedSize !== entry.compressedSize || localUncompressedSize !== entry.uncompressedSize)) {
      throw new Error('ZIP 局部目录中的大小或校验值与中央目录不一致。');
    }
    const dataOffset = entry.localOffset + 30 + nameLength + extraLength;
    if (dataOffset > directory.centralOffset || entry.compressedSize > directory.centralOffset - dataOffset) {
      throw new Error('ZIP 条目数据超出压缩包有效范围。');
    }
    const compressed = await readRange(handle, dataOffset, entry.compressedSize);
    if (compressed.length !== entry.compressedSize) throw new Error('ZIP 条目数据不完整，压缩包可能已损坏。');
    let data: Buffer;
    if (entry.method === 0) {
      if (compressed.length !== entry.uncompressedSize) throw new Error('ZIP 条目声明的大小与实际数据不一致。');
      data = compressed;
    } else {
      try {
        data = inflateRawSync(compressed, { maxOutputLength: ZIP_ENTRY_LIMIT });
      } catch (error) {
        throw new Error(`无法安全展开该 ZIP 条目：${error instanceof Error ? error.message : String(error)}`);
      }
      if (data.length !== entry.uncompressedSize) throw new Error('ZIP 条目声明的大小与展开结果不一致。');
    }
    if (crc32(data) !== entry.crc32) throw new Error('ZIP 条目校验失败，压缩包可能已损坏。');
    if (budget) {
      budget.bytes += data.length;
      if (budget.bytes > CONTAINER_EXTRACT_LIMIT) throw new Error('文档展开内容超过 32 MiB，暂不支持在线解析。');
    }
    return data;
  } finally {
    await handle.close();
  }
}

function parseTarNumber(buffer: Buffer): number {
  if (!buffer.length) return 0;
  if (buffer[0] & 0x80) {
    let value = BigInt(buffer[0] & 0x7f);
    for (let index = 1; index < buffer.length; index += 1) value = (value << 8n) | BigInt(buffer[index]);
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : Number.POSITIVE_INFINITY;
  }
  const text = buffer.toString('ascii').replace(/[\0 ]+$/g, '').trim();
  if (!text) return 0;
  if (!/^[0-7]+$/.test(text)) return 0;
  const value = Number.parseInt(text, 8);
  return Number.isSafeInteger(value) ? value : Number.POSITIVE_INFINITY;
}

function readTarHeader(header: Buffer) {
  const text = (start: number, length: number) => {
    const slice = header.subarray(start, start + length);
    const zero = slice.indexOf(0);
    return slice.subarray(0, zero >= 0 ? zero : slice.length).toString('utf8');
  };
  let name = text(0, 100);
  const prefix = text(345, 155);
  if (prefix) name = `${prefix}/${name}`;
  const size = parseTarNumber(header.subarray(124, 136));
  const mtimeSeconds = parseTarNumber(header.subarray(136, 148));
  const mtime = Number.isFinite(mtimeSeconds) ? mtimeSeconds * 1000 : null;
  const type = String.fromCharCode(header[156] || 48);
  return { name, size, modifiedAt: mtime, type };
}

function parsePaxRecords(buffer: Buffer): Record<string, string> {
  const result: Record<string, string> = {};
  let offset = 0;
  while (offset < buffer.length) {
    const space = buffer.indexOf(0x20, offset);
    if (space < 0) break;
    const recordLength = Number.parseInt(buffer.subarray(offset, space).toString('ascii'), 10);
    if (!Number.isSafeInteger(recordLength) || recordLength <= space - offset || offset + recordLength > buffer.length) break;
    const record = buffer.subarray(space + 1, offset + recordLength);
    const newline = record.indexOf(0x0a);
    const assignment = record.subarray(0, newline >= 0 ? newline : record.length).toString('utf8');
    const equals = assignment.indexOf('=');
    if (equals > 0) result[assignment.slice(0, equals)] = assignment.slice(equals + 1);
    offset += recordLength;
  }
  return result;
}

function parsePaxSize(value: string | undefined, fallback: number): number {
  if (value === undefined || !/^[0-9]+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

async function readTarDirectory(handle: FileHandle, size: number, wantedName?: string): Promise<TarDirectory> {
  const entries: TarEntryInternal[] = [];
  let offset = 0;
  let total = 0;
  let globalPax: Record<string, string> = {};
  let pendingPax: Record<string, string> = {};
  let pendingLongName = '';
  let pendingLongLink = '';
  let records = 0;
  let matched: TarEntryInternal | undefined;
  let ended = false;

  while (offset + 512 <= size && records < 100_000) {
    const header = await readRange(handle, offset, 512);
    if (header.length !== 512) break;
    if (header.every((byte) => byte === 0)) { ended = true; break; }
    const parsed = readTarHeader(header);
    const payloadStart = offset + 512;
    if (!Number.isFinite(parsed.size) || parsed.size < 0 || parsed.size > size - payloadStart) {
      throw new Error('tar 条目长度超出文件范围，归档可能已损坏。');
    }
    const paddedSize = Math.ceil(parsed.size / 512) * 512;
    if (!Number.isSafeInteger(paddedSize) || paddedSize > size - payloadStart) {
      throw new Error('tar 条目长度超出文件范围，归档可能已损坏。');
    }
    const type = parsed.type;
    if (type === 'x' || type === 'g' || type === 'L' || type === 'K') {
      if (parsed.size <= TAR_METADATA_LIMIT) {
        const payload = await readRange(handle, payloadStart, parsed.size);
        if (payload.length !== parsed.size) throw new Error('tar 扩展头不完整，归档可能已损坏。');
        if (type === 'x') pendingPax = parsePaxRecords(payload);
        else if (type === 'g') globalPax = { ...globalPax, ...parsePaxRecords(payload) };
        else if (type === 'L') pendingLongName = payload.toString('utf8').replace(/\0+$/, '').replace(/\n+$/, '');
        else pendingLongLink = payload.toString('utf8').replace(/\0+$/, '').replace(/\n+$/, '');
      }
      offset = payloadStart + paddedSize;
      records += 1;
      continue;
    }

    const pax = { ...globalPax, ...pendingPax };
    const name = pax.path || pendingLongName || parsed.name;
    const entrySize = parsePaxSize(pax.size, parsed.size);
    if (pax.size !== undefined && entrySize !== parsed.size) throw new Error('tar PAX 条目大小与物理数据长度不一致。');
    const mtimeValue = pax.mtime === undefined ? null : Number(pax.mtime);
    const modifiedAt = Number.isFinite(mtimeValue) ? Math.round(mtimeValue! * 1000) : parsed.modifiedAt;
    const directory = type === '5' || name.endsWith('/');
    const paddedEntrySize = Math.ceil(entrySize / 512) * 512;
    if (!Number.isFinite(entrySize) || entrySize < 0 || !Number.isSafeInteger(paddedEntrySize) || paddedEntrySize > size - payloadStart) {
      throw new Error('tar 条目长度超出文件范围，归档可能已损坏。');
    }
    const entry: TarEntryInternal = {
      name,
      size: entrySize,
      compressedSize: entrySize,
      directory,
      modifiedAt,
      type,
      dataOffset: payloadStart,
      dataSize: entrySize
    };
    if (name) {
      total += 1;
      if (wantedName !== undefined ? name === wantedName : entries.length < ARCHIVE_ENTRY_LIMIT) entries.push(entry);
      if (wantedName === name) matched = entry;
    }
    pendingPax = {};
    pendingLongName = '';
    pendingLongLink = '';
    offset = payloadStart + paddedEntrySize;
    records += 1;
  }
  const truncated = (!ended && offset < size) || records >= 100_000 || (wantedName === undefined && total > entries.length);
  return { entries, total, truncated, matched };
}

async function readTarFile(pathname: string): Promise<ArchiveView> {
  const handle = await openReadOnly(pathname);
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile()) throw new Error('仅支持读取普通文件。');
    const size = Number(stat.size);
    if (!Number.isSafeInteger(size)) throw new Error('tar 文件过大，无法安全读取。');
    const directory = await readTarDirectory(handle, size);
    return {
      supported: true,
      format: 'tar',
      entries: directory.entries.map(({ name, size: entrySize, compressedSize, directory: isDir, modifiedAt }) => ({
        name, size: entrySize, compressedSize, directory: isDir, modifiedAt
      })),
      total: directory.total,
      truncated: directory.truncated,
      ...(directory.truncated ? { message: `仅显示前 ${directory.entries.length} 项；归档条目总数为 ${directory.total}${directory.total >= 100_000 ? ' 或更多' : ''}。` } : {})
    };
  } finally {
    await handle.close();
  }
}

function gzipOriginalName(buffer: Buffer): string {
  if (buffer.length < 10 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) return '';
  const flags = buffer[3];
  let offset = 10;
  if (flags & 0x04) {
    if (offset + 2 > buffer.length) return '';
    const extraLength = buffer.readUInt16LE(offset);
    offset += 2 + extraLength;
  }
  if (flags & 0x08) {
    const end = buffer.indexOf(0, offset);
    if (end < 0) return '';
    return buffer.subarray(offset, end).toString('utf8');
  }
  return '';
}

function inflateGzip(buffer: Buffer, maxOutput: number): Buffer {
  try {
    return gunzipSync(buffer, { maxOutputLength: maxOutput });
  } catch (error) {
    throw new Error(`无法安全展开 gzip：${error instanceof Error ? error.message : String(error)}`);
  }
}

async function readGzipArchive(pathname: string): Promise<ArchiveView> {
  const lower = pathname.toLowerCase();
  const isTar = /\.(?:tar\.gz(?:ip)?|tgz)$/.test(lower);
  const compressed = await readWholeLimited(pathname, GZIP_OUTPUT_LIMIT);
  if (isTar) {
    const inflated = inflateGzip(compressed, GZIP_OUTPUT_LIMIT);
    const directory = await readTarDirectoryFromBuffer(inflated);
    return {
      supported: true,
      format: 'tar.gz',
      entries: directory.entries.map(({ name, size, compressedSize, directory: isDir, modifiedAt }) => ({
        name, size, compressedSize, directory: isDir, modifiedAt
      })),
      total: directory.total,
      truncated: directory.truncated,
      ...(directory.truncated ? { message: `仅显示前 ${directory.entries.length} 项；归档条目总数为 ${directory.total}${directory.total >= 100_000 ? ' 或更多' : ''}。` } : {})
    };
  }
  const name = gzipOriginalName(compressed) || path.basename(pathname).replace(/\.gz(?:ip)?$/i, '') || 'data';
  const inflated = inflateGzip(compressed, GZIP_OUTPUT_LIMIT);
  return {
    supported: true,
    format: 'gz',
    total: 1,
    truncated: false,
    entries: [{ name, size: inflated.length, compressedSize: compressed.length, directory: false, modifiedAt: null }]
  };
}

async function readTarDirectoryFromBuffer(buffer: Buffer, wantedName?: string): Promise<TarDirectory> {
  const entries: TarEntryInternal[] = [];
  let offset = 0;
  let total = 0;
  let globalPax: Record<string, string> = {};
  let pendingPax: Record<string, string> = {};
  let pendingLongName = '';
  let records = 0;
  let matched: TarEntryInternal | undefined;
  let ended = false;
  while (offset + 512 <= buffer.length && records < 100_000) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) { ended = true; break; }
    const parsed = readTarHeader(header);
    const payloadStart = offset + 512;
    if (!Number.isFinite(parsed.size) || parsed.size < 0 || parsed.size > buffer.length - payloadStart) {
      throw new Error('tar.gz 条目长度超出展开内容范围，归档可能已损坏。');
    }
    const payloadEnd = payloadStart + parsed.size;
    const nextOffset = payloadStart + Math.ceil(parsed.size / 512) * 512;
    if (nextOffset > buffer.length) throw new Error('tar.gz 条目填充超出展开内容范围，归档可能已损坏。');
    if (parsed.type === 'x' || parsed.type === 'g' || parsed.type === 'L' || parsed.type === 'K') {
      const payload = buffer.subarray(payloadStart, payloadEnd);
      if (payload.length <= TAR_METADATA_LIMIT) {
        if (parsed.type === 'x') pendingPax = parsePaxRecords(payload);
        else if (parsed.type === 'g') globalPax = { ...globalPax, ...parsePaxRecords(payload) };
        else if (parsed.type === 'L') pendingLongName = payload.toString('utf8').replace(/\0+$/, '').replace(/\n+$/, '');
      }
    } else {
      const pax = { ...globalPax, ...pendingPax };
      const name = pax.path || pendingLongName || parsed.name;
      const entrySize = parsePaxSize(pax.size, parsed.size);
      if (pax.size !== undefined && entrySize !== parsed.size) throw new Error('tar.gz PAX 条目大小与物理数据长度不一致。');
      const mtimeValue = pax.mtime === undefined ? null : Number(pax.mtime);
      const paddedEntrySize = Math.ceil(entrySize / 512) * 512;
      if (!Number.isFinite(entrySize) || entrySize < 0 || !Number.isSafeInteger(paddedEntrySize) || paddedEntrySize > buffer.length - payloadStart) {
        throw new Error('tar.gz 条目长度超出展开内容范围，归档可能已损坏。');
      }
      if (name) {
        total += 1;
        const entry: TarEntryInternal = {
          name,
          size: entrySize,
          compressedSize: entrySize,
          directory: parsed.type === '5' || name.endsWith('/'),
          modifiedAt: Number.isFinite(mtimeValue) ? Math.round(mtimeValue! * 1000) : parsed.modifiedAt,
          type: parsed.type,
          dataOffset: payloadStart,
          dataSize: entrySize
        };
        if (wantedName !== undefined ? name === wantedName : entries.length < ARCHIVE_ENTRY_LIMIT) entries.push(entry);
        if (wantedName === name) matched = entry;
      }
      pendingPax = {};
      pendingLongName = '';
      offset = payloadStart + paddedEntrySize;
    }
    if (parsed.type === 'x' || parsed.type === 'g' || parsed.type === 'L' || parsed.type === 'K') offset = nextOffset;
    records += 1;
  }
  return {
    entries,
    total,
    truncated: (!ended && offset < buffer.length) || records >= 100_000 || (wantedName === undefined && total > entries.length),
    matched
  };
}

export async function inspectArchive(pathname: string): Promise<ArchiveView> {
  const lower = pathname.toLowerCase();
  const extension = path.extname(lower);
  if (ZIP_FORMATS.has(extension)) {
    const directory = await readZipDirectory(pathname, { limit: ARCHIVE_ENTRY_LIMIT });
    return {
      supported: true,
      format: extension.slice(1) || 'zip',
      entries: directory.entries.map(({ name, size, compressedSize, directory: isDir, modifiedAt }) => ({
        name, size, compressedSize, directory: isDir, modifiedAt
      })),
      total: directory.total,
      truncated: directory.truncated,
      ...(directory.truncated ? { message: `仅显示前 ${ARCHIVE_ENTRY_LIMIT} 项；压缩包共 ${directory.total} 项。` } : {})
    };
  }
  if (extension === '.tar') return readTarFile(pathname);
  if (extension === '.gz' || extension === '.gzip' || extension === '.tgz') return readGzipArchive(pathname);
  if (UNSUPPORTED_ARCHIVES.has(extension) || lower.endsWith('.tar.bz2') || lower.endsWith('.tar.xz')) {
    return {
      supported: false, format: extension.slice(1) || 'archive', entries: [], total: 0, truncated: false,
      message: '当前仅支持在线展开 zip、apk、jar、war、ear、epub、tar、tar.gz 与 gz 压缩包；不支持解密或密码破解。'
    };
  }
  return {
    supported: false, format: extension.slice(1) || 'archive', entries: [], total: 0, truncated: false,
    message: '暂不支持展开此归档格式，可切换到十六进制查看原始字节。'
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, value: string) => {
      const codePoint = Number.parseInt(value, 16);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : '';
    })
    .replace(/&#([0-9]+);/g, (_, value: string) => {
      const codePoint = Number.parseInt(value, 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : '';
    })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function xmlToReadableText(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<(?:w:tab|a:tab)\b[^>]*\/>/gi, '\t')
      .replace(/<(?:w:br|a:br|br)\b[^>]*\/>/gi, '\n')
      .replace(/<\/((?:w|text|a|html):)?(?:p|h|h[1-6])\s*>/gi, '\n')
      .replace(/<\/w:tr\s*>/gi, '\n')
      .replace(/<\/w:tc\s*>/gi, '\t')
      .replace(/<\/table:table-row\s*>/gi, '\n')
      .replace(/<\/table:table-cell\s*>/gi, '\t')
      .replace(/<[^>]+>/g, '')
  ).replace(/\r\n?/g, '\n').replace(/[\t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function limitText(text: string, sourceTruncated = false): { text: string; truncated: boolean } {
  if (text.length > DOCUMENT_TEXT_LIMIT) {
    let length = 0;
    let count = 0;
    for (const character of text) {
      if (count++ === DOCUMENT_TEXT_LIMIT) return { text: text.slice(0, length), truncated: true };
      length += character.length;
    }
  }
  return { text, truncated: sourceTruncated };
}

function stripMarkup(value: string): string {
  return xmlToReadableText(value).replace(/\n+/g, ' ').trim();
}

function decodeTextBuffer(buffer: Buffer, partial = false): string | null {
  // 预览的最后一个字符可能跨越读取边界，此时不应回退到另一种编码。
  const options = { stream: partial };
  let text: string;
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    text = new TextDecoder('utf-8').decode(buffer.subarray(3), options);
  } else if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    text = new TextDecoder('utf-16le').decode(buffer.subarray(2), options);
  } else if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    text = new TextDecoder('utf-16be').decode(buffer.subarray(2), options);
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer, options);
    } catch {
      try { text = new TextDecoder('gb18030', { fatal: true }).decode(buffer, options); } catch { return null; }
    }
  }
  if (text.includes('\u0000')) return null;
  let controls = 0;
  const maxControls = Math.max(2, text.length * 0.02);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if ((code < 0x20 && code !== 9 && code !== 10 && code !== 13) || code === 0x7f) {
      if (++controls > maxControls) return null;
    }
  }
  return text.replace(/^\uFEFF/, '');
}

function sanitizeSvg(data: Buffer): Buffer {
  const text = decodeTextBuffer(data);
  if (text === null) return data;
  const sanitized = text
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/\s+(?:href|xlink:href)\s*=\s*(['"])(?!#).*?\1/gi, '');
  return Buffer.from(sanitized);
}

function printablePreview(data: Buffer): { text?: string; hex: string; truncated: boolean } {
  const preview = data.subarray(0, BINARY_HEX_LIMIT);
  const decoded = decodeTextBuffer(preview);
  const printable = decoded !== null && Array.from(decoded).filter((character) => {
    const code = character.codePointAt(0) || 0;
    return code >= 0x20 || code === 9 || code === 10 || code === 13;
  }).length >= Math.max(1, Math.floor(decoded.length * 0.85));
  return {
    ...(printable ? { text: decoded!.slice(0, 8192) } : {}),
    hex: Array.from(preview, (byte) => byte.toString(16).padStart(2, '0')).join(' '),
    truncated: data.length > preview.length
  };
}

function decodeRtf(buffer: Buffer): string {
  const source = buffer.toString('latin1');
  const ignoredDestinations = new Set([
    'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer', 'filetbl',
    'listtable', 'listoverridetable', 'generator', 'xmlnstbl', 'datastore', 'themedata', 'colorschememapping'
  ]);
  const stack = [false];
  const output: string[] = [];
  let codepage = 'windows-1252';
  let unicodeFallback = 1;
  let fallbackCharacters = 0;
  let atGroupStart = false;
  let offset = 0;
  const byteBuffer: number[] = [];
  const emit = (value: string) => { if (!stack[stack.length - 1]) output.push(value); };
  const flushBytes = () => {
    if (!byteBuffer.length) return;
    const bytes = Uint8Array.from(byteBuffer);
    byteBuffer.length = 0;
    try { emit(new TextDecoder(codepage).decode(bytes)); } catch { emit(Buffer.from(bytes).toString('latin1')); }
  };
  const emitByte = (byte: number) => {
    if (fallbackCharacters > 0) { fallbackCharacters -= 1; return; }
    byteBuffer.push(byte);
  };
  while (offset < source.length) {
    const character = source[offset];
    if (character === '{') {
      flushBytes();
      stack.push(stack[stack.length - 1]);
      atGroupStart = true;
      offset += 1;
      continue;
    }
    if (character === '}') {
      flushBytes();
      if (stack.length > 1) stack.pop();
      atGroupStart = false;
      offset += 1;
      continue;
    }
    if (character !== '\\') {
      if (character === '\r' || character === '\n') { flushBytes(); offset += 1; continue; }
      flushBytes();
      if (fallbackCharacters > 0) fallbackCharacters -= 1;
      else if (character.charCodeAt(0) >= 0x80) emitByte(character.charCodeAt(0));
      else emit(character);
      atGroupStart = false;
      offset += 1;
      continue;
    }
    offset += 1;
    if (offset >= source.length) break;
    const next = source[offset];
    if (next === '\\' || next === '{' || next === '}') {
      flushBytes();
      if (fallbackCharacters > 0) fallbackCharacters -= 1; else emit(next);
      atGroupStart = false;
      offset += 1;
      continue;
    }
    if (next === "'") {
      const hex = source.slice(offset + 1, offset + 3);
      const byte = /^[0-9a-f]{2}$/i.test(hex) ? Number.parseInt(hex, 16) : 0x3f;
      emitByte(byte);
      offset += 3;
      atGroupStart = false;
      continue;
    }
    if (next === '*') {
      flushBytes();
      if (atGroupStart) stack[stack.length - 1] = true;
      offset += 1;
      atGroupStart = false;
      continue;
    }
    if (!/[a-z]/i.test(next)) {
      flushBytes();
      if (next === '~') { if (fallbackCharacters > 0) fallbackCharacters -= 1; else emit('\u00a0'); }
      else if (next === '-') { }
      else if (next === '_') { if (fallbackCharacters > 0) fallbackCharacters -= 1; else emit('\u2011'); }
      offset += 1;
      atGroupStart = false;
      continue;
    }
    const start = offset;
    while (offset < source.length && /[a-z]/i.test(source[offset])) offset += 1;
    const word = source.slice(start, offset).toLowerCase();
    flushBytes();
    let sign = 1;
    if (source[offset] === '-') { sign = -1; offset += 1; }
    const numberStart = offset;
    while (offset < source.length && /[0-9]/.test(source[offset])) offset += 1;
    const number = numberStart < offset ? sign * Number(source.slice(numberStart, offset)) : undefined;
    if (source[offset] === ' ') offset += 1;
    if (atGroupStart && ignoredDestinations.has(word)) stack[stack.length - 1] = true;
    atGroupStart = false;
    if (word === 'ansicpg' && number !== undefined) {
      codepage = number === 65001 ? 'utf-8' : number === 936 ? 'gbk' : number === 932 ? 'shift_jis' : number === 949 ? 'euc-kr' : number === 950 ? 'big5' : `windows-${number}`;
    } else if (word === 'uc' && number !== undefined) unicodeFallback = Math.max(0, Math.min(16, number));
    else if (word === 'u' && number !== undefined) {
      emit(String.fromCharCode(number < 0 ? number + 65536 : number));
      fallbackCharacters = unicodeFallback;
    } else if (word === 'par' || word === 'line') emit('\n');
    else if (word === 'tab') emit('\t');
    else if (word === 'emdash') emit('\u2014');
    else if (word === 'endash') emit('\u2013');
    else if (word === 'bullet') emit('\u2022');
    else if (word === 'lquote') emit('\u2018');
    else if (word === 'rquote') emit('\u2019');
    else if (word === 'ldblquote') emit('\u201c');
    else if (word === 'rdblquote') emit('\u201d');
    else if (word === 'bin' && number !== undefined) offset = Math.min(source.length, offset + Math.max(0, number));
  }
  flushBytes();
  return output.join('').replace(/\r\n?/g, '\n').replace(/[\t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function xmlTextNodes(xml: string): string[] {
  const clean = xml.replace(/<!--([\s\S]*?)-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  return Array.from(clean.matchAll(/<(?:[\w.-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?t\s*>/gi), (match) => stripMarkup(match[1]));
}

function xlsxCellColumn(reference: string): number | null {
  const letters = reference.match(/^\$?([A-Z]+)/i)?.[1];
  if (!letters) return null;
  let column = 0;
  for (const character of letters.toUpperCase()) column = column * 26 + character.charCodeAt(0) - 64;
  return column - 1;
}

async function inspectXlsx(pathname: string, size: number, format: 'xlsx' | 'xlsm'): Promise<DocumentView> {
  try {
    const directory = await readZipDirectory(pathname);
    const budget: ExtractionBudget = { bytes: 0 };
    let shared: string[] = [];
    if (directory.entries.some((entry) => entry.name === 'xl/sharedStrings.xml')) {
      const sharedXml = (await extractZipEntry(pathname, 'xl/sharedStrings.xml', budget)).toString('utf8');
      shared = Array.from(sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi), (match) => xmlTextNodes(match[1]).join(''));
    }
    const sheetEntries = directory.entries
      .filter((entry) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(entry.name))
      .sort((left, right) => Number(left.name.match(/sheet(\d+)/i)?.[1]) - Number(right.name.match(/sheet(\d+)/i)?.[1]));
    if (!sheetEntries.length) throw new Error('未找到工作表。');
    const parts: string[] = [];
    let remaining = DOCUMENT_TEXT_LIMIT * 2;
    for (const sheet of sheetEntries.slice(0, 40)) {
      const sheetXml = (await extractZipEntry(pathname, sheet.name, budget)).toString('utf8');
      const rows: string[] = [];
      for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gi)) {
        const values: string[] = [];
        let nextColumn = 0;
        for (const cell of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi)) {
          const attributes = cell[1];
          const inner = cell[2] || '';
          const reference = attributes.match(/\br="([^"]+)"/i)?.[1];
          const column = reference ? xlsxCellColumn(reference) : null;
          const index = column === null ? nextColumn : column;
          if (index >= 16384) throw new Error('列号超出工作表范围。');
          let value = '';
          if (/\bt="s"/i.test(attributes)) {
            const sharedIndex = Number((inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i) || [])[1]);
            value = shared[sharedIndex] || '';
          } else if (/\bt="inlineStr"/i.test(attributes)) {
            value = xmlTextNodes(inner).join('');
          } else {
            value = decodeXmlEntities((inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i) || [, ''])[1].trim());
            if (/\bt="b"/i.test(attributes)) value = value === '1' ? 'TRUE' : value === '0' ? 'FALSE' : value;
          }
          remaining -= Math.max(0, index + 1 - values.length);
          values[index] = value.slice(0, Math.max(0, remaining));
          remaining -= value.length;
          nextColumn = index + 1;
          if (remaining <= 0) break;
        }
        if (values.length) rows.push(values.join('\t'));
        if (remaining <= 0) break;
      }
      if (rows.length) parts.push(`${sheet.name.match(/sheet(\d+)/i)?.[1] ? `工作表 ${sheet.name.match(/sheet(\d+)/i)?.[1]}\n` : ''}${rows.join('\n')}`);
      if (remaining <= 0) break;
    }
    const limited = limitText(parts.join('\n\n'), remaining <= 0 || sheetEntries.length > 40);
    return {
      kind: 'text', format, size, ...limited,
      message: '仅提取工作表单元格值，保留可见空列；不保留单元格格式、图表或版式。公式显示文件中缓存的结果，不执行公式。'
    };
  } catch (error) {
    return { kind: 'unsupported', format, size, message: `无法解析该 ${format} 文档：${error instanceof Error ? error.message : String(error)}` };
  }
}

async function inspectOds(pathname: string, size: number): Promise<DocumentView> {
  try {
    const budget: ExtractionBudget = { bytes: 0 };
    const content = (await extractZipEntry(pathname, 'content.xml', budget)).toString('utf8');
    const sheets: string[] = [];
    let remaining = DOCUMENT_TEXT_LIMIT * 2;
    let truncated = false;
    for (const table of content.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/gi)) {
      const name = decodeXmlEntities(table[1].match(/\btable:name="([^"]*)"/i)?.[1] || '工作表');
      const rows: string[] = [];
      for (const rowMatch of table[2].matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/gi)) {
        const values: string[] = [];
        let rowLength = 0;
        for (const cell of rowMatch[1].matchAll(/<table:(?:table-cell|covered-table-cell)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:table-cell|covered-table-cell)>)/gi)) {
          const count = Math.max(1, Number(cell[1].match(/\btable:number-columns-repeated="(\d+)"/i)?.[1] || 1));
          const value = xmlToReadableText(cell[2] || '');
          const copies = Math.min(count, 16384 - values.length, Math.ceil((remaining - rowLength) / (value.length + 1)));
          if (copies < count) truncated = true;
          for (let repeat = 0; repeat < copies; repeat++) values.push(value);
          rowLength += copies * (value.length + 1);
          if (rowLength >= remaining || values.length >= 16384) break;
        }
        if (!values.length) continue;
        const rowCount = Math.max(1, Number(rowMatch[0].match(/\btable:number-rows-repeated="(\d+)"/i)?.[1] || 1));
        const row = values.join('\t');
        const copies = Math.min(rowCount, Math.ceil(remaining / rowLength));
        for (let repeat = 0; repeat < copies; repeat++) rows.push(row);
        remaining -= copies * rowLength;
        if (remaining <= 0) break;
      }
      sheets.push(`${name}\n${rows.join('\n')}`);
      if (remaining <= 0) break;
    }
    if (!sheets.length) throw new Error('未找到工作表。');
    return {
      kind: 'text', format: 'ods', size, ...limitText(sheets.join('\n\n'), truncated || remaining <= 0),
      message: '仅提取工作表单元格文字并保留重复空列；不保留单元格格式、图表或版式。公式不会在预览中重新计算。'
    };
  } catch (error) {
    return { kind: 'unsupported', format: 'ods', size, message: `无法解析该 ods 文档：${error instanceof Error ? error.message : String(error)}` };
  }
}

async function inspectOdp(pathname: string, size: number): Promise<DocumentView> {
  try {
    const budget: ExtractionBudget = { bytes: 0 };
    const content = (await extractZipEntry(pathname, 'content.xml', budget)).toString('utf8');
    const pages: string[] = [];
    for (const page of content.matchAll(/<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/gi)) {
      const text = xmlToReadableText(page[1]);
      if (text) pages.push(text);
    }
    const text = pages.length ? pages.join('\n\n') : xmlToReadableText(content);
    return {
      kind: 'text', format: 'odp', size, ...limitText(text),
      message: '仅按页面顺序提取可识别文字；不渲染主题、版式、图片、图表、动画或演讲者备注。'
    };
  } catch (error) {
    return { kind: 'unsupported', format: 'odp', size, message: `无法解析该 odp 文档：${error instanceof Error ? error.message : String(error)}` };
  }
}

async function inspectPptx(pathname: string, size: number, format: 'pptx' | 'ppsx'): Promise<DocumentView> {
  try {
    const budget: ExtractionBudget = { bytes: 0 };
    const directory = await readZipDirectory(pathname);
    const slides = directory.entries
      .filter((entry) => /^ppt\/slides\/slide\d+\.xml$/i.test(entry.name))
      .sort((left, right) => Number(left.name.match(/slide(\d+)/i)?.[1]) - Number(right.name.match(/slide(\d+)/i)?.[1]));
    const parts: string[] = [];
    for (const slide of slides.slice(0, 40)) {
      const xml = (await extractZipEntry(pathname, slide.name, budget)).toString('utf8');
      const text = xmlToReadableText(xml);
      if (text) parts.push(`第 ${slide.name.match(/slide(\d+)/i)?.[1]} 页\n${text}`);
    }
    return {
      kind: 'text', format, size, ...limitText(parts.join('\n\n'), slides.length > 40),
      message: '仅按页面顺序提取可识别文字；不渲染主题、版式、图片、图表、动画或演讲者备注。'
    };
  } catch (error) {
    return { kind: 'unsupported', format, size, message: `无法解析该 ${format} 文档：${error instanceof Error ? error.message : String(error)}` };
  }
}

function resolveArchivePath(base: string, relative: string): string | null {
  let clean = relative;
  try { clean = decodeURIComponent(relative); } catch { return null; }
  clean = clean.split('#', 1)[0].split('?', 1)[0];
  const normalized = path.posix.normalize(path.posix.join(path.posix.dirname(base), clean));
  if (normalized.startsWith('../') || normalized === '..' || normalized.startsWith('/')) return null;
  return normalized;
}

async function inspectEpub(pathname: string, size: number): Promise<DocumentView> {
  try {
    const budget: ExtractionBudget = { bytes: 0 };
    const directory = await readZipDirectory(pathname);
    let chapters: ZipEntryInternal[] = [];
    const entriesByName = new Map(directory.entries.map(entry => [entry.name, entry]));
    const container = entriesByName.get('META-INF/container.xml');
    if (container) {
      const containerXml = (await extractZipEntry(pathname, container.name, budget)).toString('utf8');
      const packagePath = containerXml.match(/\bfull-path="([^"]+)"/i)?.[1];
      if (packagePath) {
        const packageEntry = entriesByName.get(packagePath);
        if (packageEntry) {
          const packageXml = (await extractZipEntry(pathname, packageEntry.name, budget)).toString('utf8');
          const manifest = new Map<string, string>();
          for (const item of packageXml.matchAll(/<item\b([^>]*)\/?\s*>/gi)) {
            const id = item[1].match(/\bid="([^"]+)"/i)?.[1];
            const href = item[1].match(/\bhref="([^"]+)"/i)?.[1];
            const mediaType = item[1].match(/\bmedia-type="([^"]+)"/i)?.[1] || '';
            if (id && href && /(?:xhtml|html)/i.test(mediaType)) {
              const resolved = resolveArchivePath(packageEntry.name, decodeXmlEntities(href));
              if (resolved) manifest.set(id, resolved);
            }
          }
          for (const reference of packageXml.matchAll(/<itemref\b[^>]*\bidref="([^"]+)"[^>]*\/?\s*>/gi)) {
            const chapter = manifest.get(reference[1]);
            const found = chapter && entriesByName.get(chapter);
            if (found) chapters.push(found);
            if (chapters.length > 40) break;
          }
        }
      }
    }
    if (!chapters.length) chapters = directory.entries.filter((entry) => /\.(xhtml|html|htm)$/i.test(entry.name));
    const parts: string[] = [];
    for (const chapter of chapters.slice(0, 40)) {
      const html = (await extractZipEntry(pathname, chapter.name, budget)).toString('utf8');
      const text = xmlToReadableText(html);
      if (text) parts.push(text);
    }
    return {
      kind: 'text', format: 'epub', size, ...limitText(parts.join('\n\n'), chapters.length > 40),
      message: '仅按 EPUB 阅读顺序提取文字；不保留页面版式、插图、脚注链接或多媒体内容。'
    };
  } catch (error) {
    return { kind: 'unsupported', format: 'epub', size, message: `无法解析该 epub 文档：${error instanceof Error ? error.message : String(error)}` };
  }
}

function decodePdfBytes(bytes: Buffer): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  try { return new TextDecoder('windows-1252').decode(bytes); } catch { return bytes.toString('latin1'); }
}

function decodePdfLiteralBytes(source: string): Buffer {
  const bytes: number[] = [];
  for (let index = 1; index < source.length - 1; index += 1) {
    const character = source.charCodeAt(index) & 0xff;
    if (character !== 0x5c) { bytes.push(character); continue; }
    index += 1;
    if (index >= source.length - 1) break;
    const escaped = source[index];
    const control: Record<string, number> = { n: 0x0a, r: 0x0d, t: 0x09, b: 0x08, f: 0x0c };
    if (Object.prototype.hasOwnProperty.call(control, escaped)) bytes.push(control[escaped]);
    else if (/[0-7]/.test(escaped)) {
      let octal = escaped;
      for (let count = 0; count < 2 && /[0-7]/.test(source[index + 1] || ''); count += 1) octal += source[++index];
      bytes.push(Number.parseInt(octal, 8) & 0xff);
    } else if (escaped === '\r') {
      if (source[index + 1] === '\n') index += 1;
    } else if (escaped !== '\n') bytes.push(escaped.charCodeAt(0) & 0xff);
  }
  return Buffer.from(bytes);
}

function decodePdfHex(source: string): string {
  let hex = source.slice(1, -1).replace(/\s+/g, '');
  if (!hex || !/^[0-9a-f]*$/i.test(hex)) return '';
  if (hex.length % 2) hex += '0';
  return decodePdfBytes(Buffer.from(hex, 'hex'));
}

type PdfToken = { type: 'string'; value: string } | { type: 'array'; value: PdfToken[] } | { type: 'word'; value: string };

function tokenizePdfContent(source: string): PdfToken[] {
  const tokens: PdfToken[] = [];
  let offset = 0;
  const skipSpace = () => {
    while (offset < source.length) {
      if (/[\s\0]/.test(source[offset])) { offset += 1; continue; }
      if (source[offset] === '%') {
        while (offset < source.length && source[offset] !== '\n' && source[offset] !== '\r') offset += 1;
        continue;
      }
      break;
    }
  };
  const readToken = (depth: number): PdfToken | null => {
    skipSpace();
    if (offset >= source.length || depth > 20) return null;
    const character = source[offset];
    if (character === '(') {
      const start = offset;
      offset += 1;
      let nesting = 1;
      while (offset < source.length && nesting > 0) {
        const current = source[offset];
        if (current === '\\') { offset += Math.min(2, source.length - offset); continue; }
        if (current === '(') nesting += 1;
        else if (current === ')') nesting -= 1;
        offset += 1;
      }
      return { type: 'string', value: decodePdfBytes(decodePdfLiteralBytes(source.slice(start, offset))) };
    }
    if (character === '<' && source[offset + 1] !== '<') {
      const end = source.indexOf('>', offset + 1);
      if (end < 0) { offset = source.length; return null; }
      const value = decodePdfHex(source.slice(offset, end + 1));
      offset = end + 1;
      return { type: 'string', value };
    }
    if (character === '[') {
      offset += 1;
      const values: PdfToken[] = [];
      while (offset < source.length) {
        skipSpace();
        if (source[offset] === ']') { offset += 1; break; }
        const token = readToken(depth + 1);
        if (!token) break;
        values.push(token);
      }
      return { type: 'array', value: values };
    }
    if (character === ']' || (character === '<' && source[offset + 1] === '<') || (character === '>' && source[offset + 1] === '>')) {
      const value = source.slice(offset, offset + 2);
      offset += 2;
      return { type: 'word', value };
    }
    if (character === '/') {
      const start = offset;
      offset += 1;
      while (offset < source.length && !/[\s\[\]()<>/%]/.test(source[offset])) offset += 1;
      return { type: 'word', value: source.slice(start, offset) };
    }
    const start = offset;
    while (offset < source.length && !/[\s\[\]()<>/%]/.test(source[offset])) offset += 1;
    if (offset === start) offset += 1;
    return { type: 'word', value: source.slice(start, offset) };
  };
  while (offset < source.length && tokens.length < 200_000) {
    const token = readToken(0);
    if (!token) break;
    tokens.push(token);
  }
  return tokens;
}

function extractPdfContentText(content: Buffer): string {
  const tokens = tokenizePdfContent(content.toString('latin1'));
  const output: string[] = [];
  let operands: PdfToken[] = [];
  let inText = false;
  const append = (value: string) => {
    if (value) output.push(value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));
  };
  for (const token of tokens) {
    if (token.type !== 'word') { operands.push(token); continue; }
    const operator = token.value;
    if (operator === 'BT') { inText = true; operands = []; continue; }
    if (operator === 'ET') { inText = false; operands = []; continue; }
    if (inText && (operator === 'Tj' || operator === 'TJ' || operator === "'" || operator === '"')) {
      const operand = operands[operands.length - 1];
      if (operator === 'TJ' && operand?.type === 'array') {
        append(operand.value.filter((item) => item.type === 'string').map((item) => item.type === 'string' ? item.value : '').join(''));
      } else if (operand?.type === 'string') append(operand.value);
      operands = [];
      continue;
    }
    if (inText && (operator === 'T*' || operator === 'Td' || operator === 'TD')) output.push('\n');
    operands = [];
  }
  return output.join(' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}

function extractPdfText(buffer: Buffer): string {
  const output: string[] = [];
  let search = 0;
  let totalInflated = 0;
  let streamCount = 0;
  while (search < buffer.length && streamCount < 2048 && totalInflated < PDF_TOTAL_STREAM_LIMIT) {
    const streamStart = buffer.indexOf('stream', search);
    if (streamStart < 0) break;
    const preceding = buffer[streamStart - 1];
    if (preceding !== undefined && /[A-Za-z0-9]/.test(String.fromCharCode(preceding))) {
      search = streamStart + 6;
      continue;
    }
    const dictionaryStart = buffer.lastIndexOf('<<', streamStart);
    const dictionaryEnd = dictionaryStart >= 0 ? buffer.indexOf('>>', dictionaryStart) : -1;
    if (dictionaryStart < 0 || dictionaryEnd < 0 || dictionaryEnd > streamStart) {
      search = streamStart + 6;
      continue;
    }
    const dictionary = buffer.subarray(dictionaryStart, dictionaryEnd + 2).toString('latin1');
    let dataStart = streamStart + 6;
    if (buffer[dataStart] === 13 && buffer[dataStart + 1] === 10) dataStart += 2;
    else if (buffer[dataStart] === 10 || buffer[dataStart] === 13) dataStart += 1;
    else { search = streamStart + 6; continue; }
    let dataEnd = -1;
    const directLength = dictionary.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
    if (directLength) {
      const length = Number(directLength[1]);
      if (Number.isSafeInteger(length) && length >= 0 && length <= buffer.length - dataStart) {
        const expectedEnd = dataStart + length;
        let marker = expectedEnd;
        while (buffer[marker] === 10 || buffer[marker] === 13) marker += 1;
        if (buffer.subarray(marker, marker + 9).toString('latin1') === 'endstream') dataEnd = expectedEnd;
      }
    }
    if (dataEnd < 0) {
      dataEnd = buffer.indexOf('endstream', dataStart);
      if (dataEnd < 0) break;
      while (dataEnd > dataStart && (buffer[dataEnd - 1] === 10 || buffer[dataEnd - 1] === 13)) dataEnd -= 1;
    }
    search = dataEnd + 9;
    streamCount += 1;
    let data = buffer.subarray(dataStart, dataEnd);
    if (/\/(?:Subtype\s*\/Image|Type\s*\/Font|Type\s*\/XObject|DCTDecode|JBIG2Decode|CCITTFaxDecode|JPXDecode|LZWDecode|ASCII85Decode|ASCIIHexDecode)/.test(dictionary)) continue;
    if (/\/FlateDecode/.test(dictionary)) {
      try { data = inflateSync(data, { maxOutputLength: PDF_STREAM_LIMIT }); } catch { continue; }
    } else if (/\/Filter\b/.test(dictionary)) continue;
    if (data.length > PDF_TOTAL_STREAM_LIMIT - totalInflated) break;
    totalInflated += data.length;
    const text = extractPdfContentText(data);
    if (text) output.push(text);
  }
  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function inspectArchiveEntryFromData(entryName: string, data: Buffer): Promise<ArchiveEntryView> {
  const extension = path.extname(entryName).toLowerCase();
  const image = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.gif': 'image/gif', '.bmp': 'image/bmp', '.avif': 'image/avif', '.heic': 'image/heic',
    '.heif': 'image/heif', '.jxl': 'image/jxl', '.ico': 'image/x-icon', '.svg': 'image/svg+xml'
  }[extension];
  if (image) {
    const imageData = extension === '.svg' ? sanitizeSvg(data) : data;
    return { supported: true, kind: 'image', name: entryName, size: data.length, mime: image, base64: imageData.toString('base64') };
  }
  const text = decodeTextBuffer(data);
  if (TEXT_DOCUMENTS.has(extension) || text !== null) {
    if (text !== null) return { supported: true, kind: 'text', name: entryName, size: data.length, ...limitText(text) };
  }
  const preview = printablePreview(data);
  return {
    supported: true,
    kind: 'binary',
    name: entryName,
    size: data.length,
    ...preview,
    message: '该条目为二进制文件；下方提供十六进制预览，未执行或解压嵌套内容。'
  };
}

async function readTarEntry(pathname: string, wantedName: string): Promise<Buffer> {
  const handle = await openReadOnly(pathname);
  try {
    const stat = await handle.stat({ bigint: true });
    const size = Number(stat.size);
    if (!Number.isSafeInteger(size)) throw new Error('tar 文件过大，无法安全读取。');
    const directory = await readTarDirectory(handle, size, wantedName);
    const entry = directory.matched;
    if (!entry) throw new Error(`归档内未找到 ${wantedName}。`);
    if (entry.directory) throw new Error('归档条目是目录，无法读取内容。');
    if (entry.type !== '0') throw new Error('该归档条目不是普通文件，当前不跟随链接或读取设备。');
    if (entry.dataSize > ARCHIVE_VIEW_ENTRY_LIMIT) throw new Error('归档内文件超过 4 MiB，暂不支持直接查看。');
    const data = await readRange(handle, entry.dataOffset, entry.dataSize);
    if (data.length !== entry.dataSize) throw new Error('tar 条目数据不完整，归档可能已损坏。');
    return data;
  } finally {
    await handle.close();
  }
}

async function readTarGzipEntry(pathname: string, wantedName: string): Promise<Buffer> {
  const compressed = await readWholeLimited(pathname, GZIP_OUTPUT_LIMIT);
  const inflated = inflateGzip(compressed, GZIP_OUTPUT_LIMIT);
  const directory = await readTarDirectoryFromBuffer(inflated, wantedName);
  const entry = directory.matched;
  if (!entry) throw new Error(`归档内未找到 ${wantedName}。`);
  if (entry.directory) throw new Error('归档条目是目录，无法读取内容。');
  if (entry.type !== '0') throw new Error('该归档条目不是普通文件，当前不跟随链接或读取设备。');
  if (entry.dataSize > ARCHIVE_VIEW_ENTRY_LIMIT) throw new Error('归档内文件超过 4 MiB，暂不支持直接查看。');
  return inflated.subarray(entry.dataOffset, entry.dataOffset + entry.dataSize);
}

async function readGzipEntry(pathname: string): Promise<{ name: string; data: Buffer }> {
  const compressed = await readWholeLimited(pathname, GZIP_OUTPUT_LIMIT);
  const name = gzipOriginalName(compressed) || path.basename(pathname).replace(/\.gz(?:ip)?$/i, '') || 'data';
  return { name, data: inflateGzip(compressed, ARCHIVE_VIEW_ENTRY_LIMIT) };
}

export async function inspectArchiveEntry(pathname: string, entryName: string): Promise<ArchiveEntryView> {
  const lower = pathname.toLowerCase();
  const extension = path.extname(lower);
  try {
    if (ZIP_FORMATS.has(extension)) {
      const directory = await readZipDirectory(pathname, { wantedName: entryName });
      const entry = directory.entries.find((item) => item.name === entryName);
      if (!entry) throw new Error(`压缩包内未找到 ${entryName}。`);
      if (entry.uncompressedSize > ARCHIVE_VIEW_ENTRY_LIMIT) throw new Error('压缩包内文件超过 4 MiB，暂不支持直接查看。');
      return inspectArchiveEntryFromData(entryName, await extractZipEntry(pathname, entryName));
    }
    let data: Buffer;
    if (extension === '.tar') data = await readTarEntry(pathname, entryName);
    else if (/\.(?:tar\.gz(?:ip)?|tgz)$/.test(lower)) data = await readTarGzipEntry(pathname, entryName);
    else if (extension === '.gz' || extension === '.gzip') {
      const entry = await readGzipEntry(pathname);
      if (entryName !== entry.name) throw new Error(`gzip 内文件名为 ${entry.name}，不是 ${entryName}。`);
      data = entry.data;
    } else {
      return { supported: false, kind: 'unsupported', name: entryName, message: '当前仅支持查看 zip 兼容归档、tar、tar.gz 与 gz 内的文件。' };
    }
    return inspectArchiveEntryFromData(entryName, data);
  } catch (error) {
    return {
      supported: false,
      kind: 'unsupported',
      name: entryName,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

async function inspectPlainText(pathname: string, extension: string, size: number): Promise<DocumentView> {
  const byteLimit = DOCUMENT_TEXT_LIMIT * 4 + 4;
  const handle = await openReadOnly(pathname);
  let content: Buffer;
  try {
    content = await readRange(handle, 0, Math.min(size, byteLimit));
  } finally {
    await handle.close();
  }
  const text = decodeTextBuffer(content, size > content.length);
  if (text === null) {
    return { kind: 'unsupported', format: extension.slice(1) || 'document', size, message: '文件含有不可读的二进制内容，无法按文本预览。' };
  }
  const limited = limitText(text, size > content.length);
  return { kind: 'text', format: extension.slice(1) || 'text', size, ...limited };
}

export async function inspectDocument(pathname: string): Promise<DocumentView> {
  const name = path.basename(pathname);
  const extension = path.extname(name).toLowerCase();
  const stat = await lstat(pathname, { bigint: true });
  if (!stat.isFile()) throw new Error('仅支持预览普通文件。');
  const size = Number(stat.size);
  if (extension === '.pdf') {
    try {
      const pdf = await readWholeLimited(pathname, PDF_FILE_LIMIT);
      if (pdf.length < 5 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('文件头不是有效 PDF。');
      const text = extractPdfText(pdf);
      if (text) return {
        kind: 'text', format: 'pdf', size, ...limitText(text),
        message: '仅提取可识别的 PDF 文字运算符；不渲染扫描页、字体映射、图片或原始版式。'
      };
      return { kind: 'unsupported', format: 'pdf', size, message: '未从 PDF 文字运算符中提取到可读文本，可能是扫描版、特殊字体编码或加密文档。' };
    } catch (error) {
      return { kind: 'unsupported', format: 'pdf', size, message: `无法解析 PDF：${error instanceof Error ? error.message : String(error)}` };
    }
  }
  if (TEXT_DOCUMENTS.has(extension) || !extension) return inspectPlainText(pathname, extension, size);
  if (extension === '.rtf') {
    try {
      const data = await readWholeLimited(pathname, DOCUMENT_TEXT_LIMIT * 2);
      const text = decodeRtf(data);
      return { kind: 'text', format: 'rtf', size, ...limitText(text, size > data.length), message: '仅提取 RTF 段落文字；不保留字体、颜色、图片或页面版式。' };
    } catch (error) {
      return { kind: 'unsupported', format: 'rtf', size, message: `无法解析 RTF：${error instanceof Error ? error.message : String(error)}` };
    }
  }
  if (extension === '.xlsx' || extension === '.xlsm') return inspectXlsx(pathname, size, extension.slice(1) as 'xlsx' | 'xlsm');
  if (extension === '.ods') return inspectOds(pathname, size);
  if (extension === '.odp') return inspectOdp(pathname, size);
  if (extension === '.pptx' || extension === '.ppsx') return inspectPptx(pathname, size, extension.slice(1) as 'pptx' | 'ppsx');
  if (extension === '.epub') return inspectEpub(pathname, size);
  if (extension === '.docx') {
    try {
      const budget: ExtractionBudget = { bytes: 0 };
      const xml = (await extractZipEntry(pathname, 'word/document.xml', budget)).toString('utf8');
      return {
        kind: 'text', format: 'docx', size, ...limitText(xmlToReadableText(xml)),
        message: '仅提取正文、段落与可见表格文字；不保留页面版式、字体、图片、批注或修订显示。'
      };
    } catch (error) {
      return { kind: 'unsupported', format: 'docx', size, message: `无法解析该 docx 文档：${error instanceof Error ? error.message : String(error)}` };
    }
  }
  if (extension === '.odt') {
    try {
      const budget: ExtractionBudget = { bytes: 0 };
      const xml = (await extractZipEntry(pathname, 'content.xml', budget)).toString('utf8');
      return {
        kind: 'text', format: 'odt', size, ...limitText(xmlToReadableText(xml)),
        message: '仅提取段落与可见表格文字；不保留页面版式、字体、图片或批注。'
      };
    } catch (error) {
      return { kind: 'unsupported', format: 'odt', size, message: `无法解析该 odt 文档：${error instanceof Error ? error.message : String(error)}` };
    }
  }
  if (extension) {
    const guessedText = await inspectPlainText(pathname, extension, size);
    if (guessedText.kind === 'text') return guessedText;
  }
  return {
    kind: 'unsupported', format: extension.slice(1) || 'document', size,
    message: '该文档为未支持的二进制格式。可读取文本/代码、RTF、DOCX、ODT、ODS/ODP、XLSX/XLSM、PPTX/PPSX、EPUB 与 PDF 的基础文字内容。'
  };
}
