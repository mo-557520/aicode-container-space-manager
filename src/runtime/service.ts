import { randomBytes } from 'node:crypto';
import { gunzip, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { constants, existsSync, watch, type FSWatcher } from 'node:fs';
import { lstat, mkdir, open, opendir, readFile, readdir, readlink, realpath, rename, rmdir, symlink, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { PluginHandler } from '@jieapi/plugin-sdk';
import {
  PLUGIN_ID,
  isPluginMarkerId,
  TRASH_DIRECTORY,
  TRASH_MARKER,
  classify,
  entryFromStat,
  expandFoldedDirectories,
  foldForFastScan,
  invalidateDirectory,
  isManagedTrashDirectory as hasTrashMarker,
  scanDirectory,
  seedDirectoryCache,
  type ScanEntry,
  type ScanProgress,
  type ScanResult
} from './scanner';
import { inspectArchive, inspectArchiveEntry, inspectDocument, readFileChunk } from './viewers';

type JobState = 'running' | 'completed' | 'cancelled' | 'failed';

interface ScanJob {
  id: string;
  rootPath: string;
  device: bigint;
  state: JobState;
  startedAt: number;
  completedAt: number | null;
  cancelRequested: boolean;
  fast: boolean;
  preferredDirectory?: string;
  progress: ScanProgress;
  result: ScanResult | null;
  error: string | null;
  indexRevision: number;
  backgroundRefreshing?: boolean;
}

interface TrashMetadata {
  id: string;
  name: string;
  kind: 'directory' | 'file' | 'symlink';
  size: number;
  allocatedBytes: number;
  deletedAt: number;
  version: 1;
}

const jobs = new Map<string, ScanJob>();
let currentJobId: string | null = null;
let fileOperation = false;
const directoryWatchers = new Map<string, Map<string, FSWatcher>>();
const pendingRefreshes = new Map<string, Set<string>>();
const refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
const activeRefreshes = new Set<string>();
const VIRTUAL_ROOTS = new Set(['/proc', '/sys', '/dev']);
const MAX_PAGE_SIZE = 200;
const MAX_DIRECTORY_WATCHERS = 1024;
const PREVIEW_LIMIT = 16 * 1024;
const EXTRA_ARCHIVE = /\.(?:rar|7z|cb7|cbr|xz|txz|bz2|tbz|tbz2)$/i;

function objectArgs(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function textArg(args: Record<string, unknown>, key: string, fallback = ''): string {
  const value = args[key];
  return typeof value === 'string' ? value : fallback;
}

function numberArg(args: Record<string, unknown>, key: string, fallback: number): number {
  const value = args[key];
  return typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback;
}

function within(candidate: string, root: string): boolean {
  const normalizedRoot = path.resolve(root);
  const normalizedCandidate = path.resolve(candidate);
  const rootPrefix = normalizedRoot.endsWith(path.sep) ? normalizedRoot : normalizedRoot + path.sep;
  return normalizedCandidate === normalizedRoot || normalizedCandidate.startsWith(rootPrefix);
}

function workspaceRootPath(): string {
  return path.resolve(process.env.AICODE_WORKSPACE || path.join(os.homedir(), 'workspace'));
}

export function isWorkspaceScanRoot(rootPath: string, workspaceRoot: string): boolean {
  return within(path.resolve(rootPath), path.resolve(workspaceRoot));
}

function protectedRoots(): string[] {
  const home = os.homedir();
  return [
    '/',
    '/proc',
    '/sys',
    '/dev',
    '/etc',
    '/bin',
    '/sbin',
    '/lib',
    '/lib64',
    '/usr',
    '/var',
    '/opt',
    path.join(home, '.aicode')
  ];
}

function isProtected(candidate: string): boolean {
  const normalized = path.resolve(candidate);
  return protectedRoots().some((root) => {
    const protectedPath = path.resolve(root);
    return protectedPath !== '/' && within(normalized, protectedPath);
  });
}

function containsProtected(candidate: string): boolean {
  const normalized = path.resolve(candidate);
  return protectedRoots().some((root) => {
    const protectedPath = path.resolve(root);
    return protectedPath !== '/' && within(protectedPath, normalized);
  });
}

async function resolveActualPath(candidate: string): Promise<string> {
  if (!path.isAbsolute(candidate)) throw new Error('请输入绝对路径。');
  const normalized = path.resolve(candidate);
  if (normalized.split(path.sep).includes(TRASH_DIRECTORY)) throw new Error('回收站内部路径不能直接操作。');
  const parentPath = await realpath(path.dirname(normalized));
  return path.join(parentPath, path.basename(normalized));
}

async function assertSafePath(candidate: string): Promise<string> {
  const actualPath = await resolveActualPath(candidate);
  if (isProtected(actualPath)) throw new Error('系统目录和插件数据目录受保护，不能修改。');
  return actualPath;
}

async function assertDestinationPath(candidate: string, rootPath: string): Promise<string> {
  const destination = await assertSafePath(candidate);
  if (!within(destination, rootPath)) throw new Error('目标路径必须位于扫描根目录内。');
  return destination;
}

async function assertScannedEntry(candidate: string, job: ScanJob | undefined, allowProtected: boolean): Promise<{ path: string; result: ScanResult; entry: ScanEntry }> {
  const result = requireResult(job || getJob());
  const normalized = path.resolve(candidate);
  const entry = result.entries.get(normalized);
  if (normalized === result.rootPath) throw new Error('扫描根目录不可修改。');
  if (!within(normalized, result.rootPath) || !entry) throw new Error('目标不在当前扫描结果中，请重新扫描。');
  const safePath = allowProtected ? await resolveActualPath(candidate) : await assertSafePath(candidate);
  if (safePath !== normalized) throw new Error('路径目标已变化，请重新扫描后重试。');
  const stat = await lstat(safePath);
  const actualKind = stat.isSymbolicLink() ? 'symlink' : stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : null;
  if (actualKind !== entry.kind) throw new Error('文件类型已变化，请重新扫描后重试。');
  if (!allowProtected && entry.kind === 'directory' && containsProtected(safePath)) throw new Error('包含系统或插件目录，不能整体修改该目录。');
  if (!allowProtected && entry.kind === 'directory') {
    for (const root of protectedRoots()) {
      if (within(root, safePath) && root !== safePath) throw new Error('目录中存在受保护的系统或插件路径，不能整体修改。');
    }
  }
  return { path: safePath, result, entry };
}

async function assertScannedPath(candidate: string, job?: ScanJob): Promise<{ path: string; result: ScanResult; entry: ScanEntry }> {
  return assertScannedEntry(candidate, job, false);
}

async function assertReadableScannedPath(candidate: string, job?: ScanJob): Promise<{ path: string; result: ScanResult; entry: ScanEntry }> {
  return assertScannedEntry(candidate, job, true);
}

function getJob(jobId?: string): ScanJob {
  const id = jobId || currentJobId;
  const job = id ? jobs.get(id) : undefined;
  if (!job) throw new Error('没有可用的扫描记录，请重新扫描。');
  return job;
}

function entryToObject(entry: ScanEntry) {
  const { inode, allocationFallbackCount, hasUnindexedChildren, ...publicEntry } = entry;
  return {
    ...publicEntry,
    ...classify(entry.name, entry.path, entry.kind),
    protected: isProtected(entry.path) || (entry.kind === 'directory' && containsProtected(entry.path))
  };
}

function statusOf(job: ScanJob): Record<string, unknown> {
  return {
    jobId: job.id,
    rootPath: job.rootPath,
    state: job.state,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    error: job.error,
    incomplete: job.state !== 'completed' || job.progress.errorCount > 0,
    cancelRequested: job.cancelRequested,
    indexRevision: job.indexRevision,
    progress: { ...job.progress },
    errors: job.result?.errors.slice() ?? []
  };
}

function readableIndex(job: ScanJob): ScanResult {
  if (job.state === 'failed' || !job.result) throw new Error(job.error || '扫描结果不可用。');
  return job.result;
}

function requireResult(job: ScanJob): ScanResult {
  if (job.state === 'running') throw new Error('扫描仍在进行，当前仅可浏览。');
  if (job.state === 'cancelled') throw new Error('扫描已取消，部分结果仅可浏览。');
  return readableIndex(job);
}

const names = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

function extensionOf(entry: ScanEntry): string {
  return path.extname(entry.name).slice(1).toUpperCase();
}

function compareEntries(left: ScanEntry, right: ScanEntry, sortBy: string): number {
  const diff = sortBy === 'allocated' ? right.allocatedBytes - left.allocatedBytes
    : sortBy === 'type' ? names.compare(extensionOf(left), extensionOf(right))
    : sortBy === 'modified' ? right.modifiedAt - left.modifiedAt
    : sortBy === 'name' ? 0 : right.size - left.size;
  return diff || names.compare(left.name, right.name) || (left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
}

function sliceEntries(entries: ScanEntry[], args: Record<string, unknown>, defaultSort = 'size') {
  const sortBy = textArg(args, 'sortBy', defaultSort);
  const offset = Math.max(0, numberArg(args, 'offset', 0));
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, numberArg(args, 'limit', 100)));
  const direction = args.reverse === true ? -1 : 1;
  entries.sort((left, right) => {
    if (args.foldersFirst === true && left.kind !== right.kind) {
      if (left.kind === 'directory') return -1;
      if (right.kind === 'directory') return 1;
    }
    return direction * compareEntries(left, right, sortBy);
  });
  return {
    items: entries.slice(offset, offset + limit).map(entryToObject),
    total: entries.length,
    offset,
    limit,
    nextOffset: offset + limit < entries.length ? offset + limit : null
  };
}

function directoryEntries(result: ScanResult, path: string): ScanEntry[] {
  return result.children.get(path)!.map(child => result.entries.get(child)!);
}

function childSizes(result: ScanResult, entry: ScanEntry): number[] {
  const sizes: number[] = [];
  for (const child of result.children.get(entry.path) || []) {
    const size = result.entries.get(child)?.size || 0;
    if (!size || (sizes.length === 16 && size <= sizes[15])) continue;
    let i = sizes.length;
    while (i && sizes[i - 1] < size) i--;
    sizes.splice(i, 0, size);
    if (sizes.length > 16) sizes.pop();
  }
  const remainder = entry.size - sizes.reduce((sum, value) => sum + value, 0);
  if (remainder > 0) sizes.push(remainder);
  return sizes;
}

function overviewOf(entries: ScanEntry[], parent: ScanEntry, limit: number, result?: ScanResult) {
  const top = entries.slice(0, limit);
  return {
    items: top.map(entry => result && entry.kind === 'directory' && entry.size > 0
      ? { ...entryToObject(entry), parts: childSizes(result, entry) } : entryToObject(entry)), total: entries.length,
    otherCount: entries.length - top.length,
    otherBytes: parent.size - top.reduce((sum, entry) => sum + entry.size, 0),
    otherAllocatedBytes: parent.allocatedBytes - top.reduce((sum, entry) => sum + entry.allocatedBytes, 0)
  };
}

function searchEntries(result: ScanResult, query: string): ScanEntry[] {
  const matches: ScanEntry[] = [];
  for (const entry of result.entries.values()) {
    if (entry.parentPath && entry.path.toLowerCase().includes(query)) matches.push(entry);
  }
  return matches;
}

const HOME_GROUPS = [
  { key: 'image', match: ['image'] },
  { key: 'video', match: ['video'] },
  { key: 'audio', match: ['audio'] },
  { key: 'document', match: ['document'] },
  { key: 'archive', match: ['archive'] },
  { key: 'package', match: ['package'] }
];

function groupFor(category: string): { key: string; match: string[] } | undefined {
  return HOME_GROUPS.find(group => group.match.includes(category));
}

function isCleanupCandidate(result: ScanResult, entry: ScanEntry): boolean {
  return entry.parentPath !== null
    && entry.kind === 'directory'
    && entry.listing === 'listed'
    && !entry.hasUnindexedChildren
    && result.children.get(entry.path)?.length === 0
    && !result.trashDirectories.includes(path.join(entry.path, TRASH_DIRECTORY))
    && !isProtected(entry.path)
    && !containsProtected(entry.path);
}

const CACHE_DIR_NAMES = new Set([
  '.cache', 'cache', 'caches', '.npm', '.pnpm-store', '.pub-cache', '.dartserver',
  '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.sass-cache',
  '.parcel-cache', '.eslintcache'
]);
const CACHE_DIR_SUFFIXES = [
  '/.gradle/caches', '/.gradle/daemon', '/.m2/repository', '/.cargo/registry',
  '/.cargo/git', '/.rustup/downloads', '/.rustup/tmp', '/.android/cache',
  '/.android/build-cache', '/_cacache'
];

function isCacheCandidate(result: ScanResult, entry: ScanEntry): boolean {
  if (entry.parentPath === null || entry.kind !== 'directory') return false;
  if (!entry.folded && (entry.listing !== 'listed' || entry.hasUnindexedChildren)) return false;
  if (isProtected(entry.path) || containsProtected(entry.path)) return false;
  if (result.trashDirectories.some(directory => within(directory, entry.path))) return false;
  const lowerName = entry.name.toLowerCase();
  const lowerPath = entry.path.toLowerCase();
  return CACHE_DIR_NAMES.has(lowerName) || CACHE_DIR_SUFFIXES.some(suffix => lowerPath.endsWith(suffix));
}

function emptyCleanupCandidates(result: ScanResult): ScanEntry[] {
  return [...result.entries.values()].filter(entry => isCleanupCandidate(result, entry));
}

function cacheCleanupCandidates(result: ScanResult): ScanEntry[] {
  const candidates = [...result.entries.values()].filter(entry => isCacheCandidate(result, entry));
  if (candidates.length < 2) return candidates;
  const candidatePaths = new Set(candidates.map(entry => entry.path));
  return candidates.filter(entry => {
    let current = entry.parentPath;
    while (current) {
      if (candidatePaths.has(current)) return false;
      const parent = result.entries.get(current);
      if (!parent) break;
      current = parent.parentPath;
    }
    return true;
  });
}

async function resyncCleanupPath(job: ScanJob, pathname: string): Promise<void> {
  try {
    const result = requireResult(job);
    const normalized = path.resolve(pathname);
    const entry = result.entries.get(normalized);
    const parent = entry?.parentPath ? result.entries.get(entry.parentPath) : undefined;
    if (!entry || !parent) return;
    updatePathIndex(job, normalized, parent);
    await refreshPath(job, normalized, true);
    queueRefresh(job, normalized);
  } catch { /* 清理失败后的索引重同步失败不影响原错误返回 */ }
}

interface HomeFacets {
  categories: Array<{ key: string; count: number; size: number }>;
  recent: Array<ReturnType<typeof entryToObject>>;
  counts: { files: number; totalBytes: number; emptyDirs: number; hiddenCount: number };
}

let facetsCache: { jobId: string; scanned: number; state: JobState; value: HomeFacets } | null = null;

function facetsOf(job: ScanJob, result: ScanResult): HomeFacets {
  const scanned = result.progress.scannedEntries;
  if (facetsCache && facetsCache.jobId === job.id && facetsCache.scanned === scanned && facetsCache.state === job.state) {
    return facetsCache.value;
  }
  const categories = HOME_GROUPS.map(group => ({ key: group.key, count: 0, size: 0 }));
  const categoryByKey = new Map(categories.map(category => [category.key, category]));
  const recent: ScanEntry[] = [];
  const counts = { files: 0, totalBytes: 0, emptyDirs: 0, hiddenCount: 0 };
  for (const entry of result.entries.values()) {
    if (!entry.parentPath) continue;
    if (entry.kind === 'directory') {
      if (entry.name.startsWith('.')) counts.hiddenCount += 1;
      if (isCleanupCandidate(result, entry)) counts.emptyDirs += 1;
      continue;
    }
    counts.files += 1;
    counts.totalBytes += entry.size;
    if (entry.name.startsWith('.')) counts.hiddenCount += 1;
    const group = groupFor(classify(entry.name, entry.path, entry.kind).category);
    const bucket = group ? categoryByKey.get(group.key) : undefined;
    if (bucket) {
      bucket.count += 1;
      bucket.size += entry.size;
    }
    if (entry.kind === 'file') {
      if (recent.length < 6) {
        recent.push(entry);
        recent.sort((left, right) => right.modifiedAt - left.modifiedAt);
      } else if (entry.modifiedAt > recent[recent.length - 1].modifiedAt) {
        recent[recent.length - 1] = entry;
        recent.sort((left, right) => right.modifiedAt - left.modifiedAt);
      }
    }
  }
  const value: HomeFacets = { categories, recent: recent.map(entryToObject), counts };
  facetsCache = { jobId: job.id, scanned, state: job.state, value };
  return value;
}

async function ensureFileExists(pathname: string): Promise<void> {
  try {
    await lstat(pathname);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  throw new Error('目标路径已存在。');
}

function copiedName(candidate: string, kind: ScanEntry['kind'], index: number): string {
  const directory = path.dirname(candidate);
  const base = path.basename(candidate);
  if (kind === 'directory') return path.join(directory, `${base} (${index})`);
  const extension = path.extname(base);
  const stem = extension ? base.slice(0, -extension.length) : base;
  return path.join(directory, `${stem} (${index})${extension}`);
}

async function resolveCopyTarget(candidate: string, kind: ScanEntry['kind'], renameIfExists: boolean): Promise<string> {
  if (!renameIfExists) {
    await ensureFileExists(candidate);
    return candidate;
  }
  for (let index = 0; index < 500; index += 1) {
    const current = index === 0 ? candidate : copiedName(candidate, kind, index);
    if (!(await statIfPresent(current))) return current;
  }
  throw new Error('目标目录中同名副本过多，请更改名称或位置后重试。');
}

async function copyRegularFile(source: string, target: string, mode: number): Promise<void> {
  const input = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW);
  let output;
  let created = false;
  try {
    output = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, mode & 0o777);
    created = true;
    const buffer = Buffer.alloc(256 * 1024);
    for (;;) {
      const { bytesRead } = await input.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      await output.write(buffer, 0, bytesRead, null);
    }
  } catch (error) {
    if (created) await unlink(target).catch(() => undefined);
    throw error;
  } finally {
    await output?.close().catch(() => undefined);
    await input.close().catch(() => undefined);
  }
}

async function copyEntryRecursive(source: string, target: string): Promise<void> {
  const stat = await lstat(source);
  if (stat.isSymbolicLink()) {
    await symlink(await readlink(source), target);
    return;
  }
  if (stat.isFile()) {
    await copyRegularFile(source, target, stat.mode);
    return;
  }
  if (!stat.isDirectory()) throw new Error('不支持复制此类型的文件。');
  await mkdir(target, { mode: stat.mode & 0o777 });
  try {
    const directory = await opendir(source);
    for await (const item of directory) {
      const childSource = path.join(source, item.name);
      if (item.name === TRASH_DIRECTORY && await hasTrashMarker(childSource)) continue;
      await copyEntryRecursive(childSource, path.join(target, item.name));
    }
  } catch (error) {
    await removePathRecursively(target).catch(() => undefined);
    throw error;
  }
}

async function ensureManagedTrashDirectory(parentPath: string): Promise<string> {
  const trashPath = path.join(parentPath, TRASH_DIRECTORY);
  let created = false;
  try {
    await mkdir(trashPath, { mode: 0o700 });
    created = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }

  const stat = await lstat(trashPath);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('回收站路径不是普通目录，操作已中止。');
  const markerPath = path.join(trashPath, TRASH_MARKER);
  if (created) {
    try {
      await writeFile(markerPath, JSON.stringify({ pluginId: PLUGIN_ID, version: 1 }), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      await rmdir(trashPath).catch(() => undefined);
      throw error;
    }
  } else {
    let marker: { pluginId?: unknown; version?: unknown };
    try {
      const markerStat = await lstat(markerPath);
      if (!markerStat.isFile() || markerStat.isSymbolicLink()) throw new Error('Invalid recycle marker.');
      marker = JSON.parse(await readFile(markerPath, 'utf8')) as { pluginId?: unknown; version?: unknown };
    } catch {
      throw new Error('同名回收站目录已存在但不是本插件创建的，操作已中止。');
    }
    if (!isPluginMarkerId(marker.pluginId) || marker.version !== 1) {
      throw new Error('同名回收站目录不属于本插件，操作已中止。');
    }
  }
  return trashPath;
}

function randomId(): string {
  return randomBytes(16).toString('hex');
}

async function moveEntryToTrash(
  job: ScanJob,
  target: { path: string; result: ScanResult; entry: ScanEntry }
): Promise<{ id: string; name: string; kind: 'file' | 'directory' | 'symlink'; size: number; originalPath: string }> {
  const { path: pathname, result, entry } = target;
  if (job.result !== result) throw new Error('扫描记录已变化，请重新扫描后重试。');
  const stat = await lstat(pathname, { bigint: true });
  const kind = stat.isDirectory() ? 'directory' : stat.isSymbolicLink() ? 'symlink' : stat.isFile() ? 'file' : null;
  if (kind !== entry.kind) throw new Error('文件类型已变化，请重新扫描后重试。');
  if (!kind) throw new Error('不支持回收特殊文件。');
  const parentPath = path.dirname(pathname);
  const parent = result.entries.get(parentPath);
  if (!parent || parent.kind !== 'directory') throw new Error('父目录不在当前扫描结果中，请重新扫描。');
  const trashPath = await ensureManagedTrashDirectory(parentPath);
  const id = randomId();
  const metadataPath = path.join(trashPath, `${id}.json`);
  const itemPath = path.join(trashPath, `${id}.item`);
  const scanRecord = result.entries.get(pathname);
  const metadata: TrashMetadata = {
    id,
    name: path.basename(pathname),
    kind,
    size: scanRecord?.size ?? Number(stat.size),
    allocatedBytes: scanRecord?.allocatedBytes ?? (Number(stat.blocks) > 0 ? Number(stat.blocks) * 512 : Number(stat.size)),
    deletedAt: Date.now(),
    version: 1
  };
  await atomicWrite(metadataPath, JSON.stringify(metadata));
  try {
    await rename(pathname, itemPath);
  } catch (error) {
    await unlink(metadataPath).catch(() => undefined);
    throw error;
  }
  if (!result.trashDirectories.includes(trashPath)) result.trashDirectories.push(trashPath);
  updatePathIndex(job, pathname, parent);
  queueRefresh(job, pathname);
  return { id, name: metadata.name, kind, size: metadata.size, originalPath: pathname };
}

async function atomicWrite(pathname: string, content: string | Buffer): Promise<void> {
  const temporary = `${pathname}.${randomId()}.tmp`;
  await writeFile(temporary, content, { flag: 'wx', mode: 0o600 });
  try {
    await rename(temporary, pathname);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

async function isManagedTrashDirectory(trashPath: string, rootPath: string): Promise<boolean> {
  try {
    if (!within(trashPath, rootPath)) return false;
    const directoryStat = await lstat(trashPath);
    const markerPath = path.join(trashPath, TRASH_MARKER);
    const markerStat = await lstat(markerPath);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || !markerStat.isFile() || markerStat.isSymbolicLink()) return false;
    const marker = JSON.parse(await readFile(markerPath, 'utf8')) as { pluginId?: unknown; version?: unknown };
    return isPluginMarkerId(marker.pluginId) && marker.version === 1;
  } catch {
    return false;
  }
}

async function readTrashMetadata(trashPath: string, id: string, rootPath: string): Promise<TrashMetadata | null> {
  if (!/^[a-f0-9]{32}$/.test(id) || !await isManagedTrashDirectory(trashPath, rootPath)) return null;
  const metadataPath = path.join(trashPath, `${id}.json`);
  const itemPath = path.join(trashPath, `${id}.item`);
  try {
    const [stat, metadataStat, raw] = await Promise.all([lstat(itemPath), lstat(metadataPath), readFile(metadataPath, 'utf8')]);
    if (!stat.isFile() && !stat.isDirectory() && !stat.isSymbolicLink()) return null;
    if (!metadataStat.isFile() || metadataStat.isSymbolicLink()) return null;
    const metadata = JSON.parse(raw) as TrashMetadata;
    const safeName = typeof metadata.name === 'string'
      && metadata.name.length > 0
      && metadata.name !== '.'
      && metadata.name !== '..'
      && path.basename(metadata.name) === metadata.name
      && !metadata.name.includes(path.sep)
      && !metadata.name.includes('\\');
    return metadata.id === id && metadata.version === 1 && safeName ? metadata : null;
  } catch {
    return null;
  }
}

async function findTrashItem(id: string): Promise<{ directory: string; metadata: TrashMetadata } | null> {
  const job = getJob();
  const result = requireResult(job);
  for (const directory of result.trashDirectories) {
    const metadata = await readTrashMetadata(directory, id, result.rootPath);
    if (metadata) return { directory, metadata };
  }
  return null;
}

async function listTrash(): Promise<Record<string, unknown>> {
  const result = requireResult(getJob());
  const items: Array<Record<string, unknown>> = [];
  for (const directory of result.trashDirectories) {
    let handle;
    try {
      handle = await opendir(directory);
    } catch {
      continue;
    }
    try {
      for await (const dirent of handle) {
        if (!dirent.name.endsWith('.json') || dirent.name === TRASH_MARKER) continue;
        const id = dirent.name.slice(0, -5);
        const metadata = await readTrashMetadata(directory, id, result.rootPath);
        if (!metadata) continue;
        let itemStat;
        try {
          itemStat = await lstat(path.join(directory, `${id}.item`));
        } catch {
          continue;
        }
        const originalPath = path.join(path.dirname(directory), metadata.name);
        items.push({
          ...metadata,
          ...classify(metadata.name, originalPath, metadata.kind),
          originalPath,
          trashDirectory: directory,
          modifiedAt: Number(itemStat.mtimeMs) || Number(metadata.deletedAt)
        });
      }
    } catch {
      continue;
    }
  }
  items.sort((left, right) => Number(right.deletedAt) - Number(left.deletedAt));
  return { items, total: items.length };
}

async function removePathRecursively(pathname: string): Promise<void> {
  const stat = await lstat(pathname);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    await unlink(pathname);
    return;
  }
  const directory = await opendir(pathname);
  for await (const entry of directory) {
    await removePathRecursively(path.join(pathname, entry.name));
  }
  await rmdir(pathname);
}

async function finishScan(job: ScanJob, result: ScanResult): Promise<void> {
  job.result = result;
  job.progress = result.progress;
  job.completedAt = Date.now();
  if (!result.cancelled && !job.cancelRequested && job.progress.foldedCount === 0) {
    await saveScanSnapshot(job).catch(() => undefined);
  }
  job.state = result.cancelled || job.cancelRequested ? 'cancelled' : 'completed';
  job.indexRevision += 1;
  facetsCache = null;
  if (job.state === 'completed') installDirectoryWatchers(job);
  else closeDirectoryWatchers(job.id);
}

async function runScan(job: ScanJob): Promise<void> {
  try {
    const result = await scanDirectory(job.rootPath, {
      fast: job.fast,
      incremental: true,
      refreshFiles: !job.fast,
      skipPaths: [workspaceRootPath()],
      shouldCancel: () => job.cancelRequested,
      preferredDirectory: () => job.preferredDirectory,
      onReady: (index) => {
        job.result = index;
        job.progress = index.progress;
      }
    });
    await finishScan(job, result);
  } catch (error) {
    job.state = 'failed';
    job.result = null;
    job.error = error instanceof Error ? error.message : String(error);
    job.completedAt = Date.now();
  }
}

async function expandScan(job: ScanJob): Promise<void> {
  if (!job.result) return;
  job.state = 'running';
  job.cancelRequested = false;
  job.completedAt = null;
  job.fast = false;
  job.error = null;
  try {
    const result = await expandFoldedDirectories(job.result, {
      incremental: true,
      refreshFiles: true,
      skipPaths: [workspaceRootPath()],
      shouldCancel: () => job.cancelRequested,
      preferredDirectory: () => job.preferredDirectory
    });
    await finishScan(job, result);
  } catch (error) {
    job.state = 'failed';
    job.error = error instanceof Error ? error.message : String(error);
    job.completedAt = Date.now();
  }
}

function closeDirectoryWatchers(jobId: string): void {
  for (const watcher of directoryWatchers.get(jobId)?.values() || []) watcher.close();
  directoryWatchers.delete(jobId);
  pendingRefreshes.delete(jobId);
  clearTimeout(refreshTimers.get(jobId));
  refreshTimers.delete(jobId);
}

function updatePathIndex(job: ScanJob, pathname: string, parent: ScanEntry, entry?: ScanEntry, subtree?: ScanResult): void {
  const result = job.result!;
  const previous = result.entries.get(pathname);
  invalidateDirectory(job.rootPath, parent.path);
  const stats = { scannedEntries: 0, directoryCount: 0, fileCount: 0, logicalBytes: 0, allocatedBytes: 0, allocationFallbackCount: 0, foldedCount: 0 };
  function count(item: ScanEntry, sign: number) {
    stats.scannedEntries += sign;
    if (item.kind === 'directory') {
      stats.directoryCount += sign;
      if (item.folded) stats.foldedCount += sign;
    } else {
      stats.fileCount += sign;
      stats.logicalBytes += sign * item.size;
      stats.allocatedBytes += sign * item.allocatedBytes;
      if (!item.allocationKnown) stats.allocationFallbackCount += sign;
    }
  }
  const watchers = directoryWatchers.get(job.id);
  if (previous) {
    const paths = [pathname];
    while (paths.length) {
      const current = paths.pop()!;
      count(result.entries.get(current)!, -1);
      for (const child of result.children.get(current) || []) paths.push(child);
      if (result.children.delete(current)) invalidateDirectory(job.rootPath, current);
      result.entries.delete(current);
      watchers?.get(current)?.close();
      watchers?.delete(current);
    }
    if (previous.kind === 'directory') result.trashDirectories = result.trashDirectories.filter(item => !within(item, pathname));
  }
  const siblings = result.children.get(parent.path)!;
  if (!previous && entry) siblings.push(pathname);
  if (previous && !entry) siblings.splice(siblings.indexOf(pathname), 1);
  if (subtree && entry) {
    for (const item of subtree.entries.values()) {
      result.entries.set(item.path, item);
      count(item, 1);
    }
    for (const [directory, children] of subtree.children) result.children.set(directory, children);
    result.trashDirectories.push(...subtree.trashDirectories);
    for (const directory of subtree.children.keys()) installDirectoryWatcher(job, directory);
  } else if (entry) {
    result.entries.set(pathname, entry);
    if (entry.kind === 'directory') result.children.set(pathname, []);
    count(entry, 1);
  }
  for (const key of Object.keys(stats) as Array<keyof typeof stats>) result.progress[key] += stats[key];
  let ancestor: ScanEntry | undefined = parent;
  while (ancestor) {
    ancestor.size += stats.logicalBytes;
    ancestor.allocatedBytes += stats.allocatedBytes;
    ancestor.allocationFallbackCount = (ancestor.allocationFallbackCount ?? 0) + stats.allocationFallbackCount;
    ancestor.allocationKnown = ancestor.allocationFallbackCount === 0;
    ancestor.revision = (ancestor.revision ?? 0) + 1;
    ancestor = ancestor.parentPath ? result.entries.get(ancestor.parentPath) : undefined;
  }
  facetsCache = null;
  job.indexRevision += 1;
}

async function statIfPresent(pathname: string) {
  try {
    return await lstat(pathname, { bigint: true });
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code || '')) return null;
    throw error;
  }
}

async function refreshPath(job: ScanJob, pathname: string, mutation = false): Promise<void> {
  if (job.id !== currentJobId || job.state !== 'completed' || VIRTUAL_ROOTS.has(pathname) || pathname === workspaceRootPath()) return;
  const result = job.result!;
  const parent = result.entries.get(path.dirname(pathname));
  if (!parent || parent.kind !== 'directory' || parent.folded || pathname === job.rootPath) return;
  const revision = job.indexRevision;
  const canApply = () => {
    if (job.id !== currentJobId || job.state !== 'completed' || result !== job.result || result.entries.get(parent.path) !== parent) return false;
    if (!mutation && (fileOperation || job.indexRevision !== revision)) {
      queueRefresh(job, pathname);
      return false;
    }
    return true;
  };
  const parentStat = await statIfPresent(parent.path);
  if (!parentStat?.isDirectory() || parentStat.dev !== job.device || String(parentStat.ino) !== parent.inode) return;
  const stat = await statIfPresent(pathname);
  const previous = result.entries.get(pathname);
  let entry = stat?.dev === job.device ? entryFromStat(pathname, parent.path, stat) : undefined;
  const trash = path.basename(pathname) === TRASH_DIRECTORY;
  const managed = trash && entry?.kind === 'directory' && await hasTrashMarker(pathname);
  if (managed) entry = undefined;
  let subtree: ScanResult | undefined;
  if (entry?.kind === 'directory' && (previous?.kind !== 'directory' || previous.inode !== entry.inode)
      && !(job.fast && foldForFastScan(entry))) {
    subtree = await scanDirectory(pathname, { fast: job.fast, skipPaths: [workspaceRootPath()] });
    const latest = await statIfPresent(pathname);
    if (!latest?.isDirectory() || latest.dev !== job.device || String(latest.ino) !== entry.inode) {
      queueRefresh(job, pathname);
      return;
    }
    entry = subtree.entries.get(pathname)!;
    entry.parentPath = parent.path;
  }
  if (!canApply()) return;
  if (trash) {
    const known = result.trashDirectories.includes(pathname);
    if (Boolean(managed) !== known) {
      if (managed) result.trashDirectories.push(pathname);
      else result.trashDirectories = result.trashDirectories.filter(item => item !== pathname);
      invalidateDirectory(job.rootPath, parent.path);
      facetsCache = null;
      job.indexRevision += 1;
    }
  }
  if (previous?.kind === 'directory' && entry?.kind === 'directory' && previous.inode === entry.inode) {
    if (previous.modifiedAt !== entry.modifiedAt) {
      previous.modifiedAt = entry.modifiedAt;
      job.indexRevision += 1;
    }
    return;
  }
  if (previous && entry && entry.kind !== 'directory' && previous.kind === entry.kind && previous.modifiedAt === entry.modifiedAt &&
      previous.size === entry.size && previous.allocatedBytes === entry.allocatedBytes &&
      previous.allocationKnown === entry.allocationKnown) return;
  if (previous || entry) updatePathIndex(job, pathname, parent, entry, subtree);
  if (entry?.kind === 'directory') installDirectoryWatcher(job, pathname);
}

function queueRefresh(job: ScanJob, pathname: string): void {
  if (job.id !== currentJobId) return;
  let pending = pendingRefreshes.get(job.id);
  if (!pending) { pending = new Set(); pendingRefreshes.set(job.id, pending); }
  pending.add(pathname);
  if (refreshTimers.has(job.id) || activeRefreshes.has(job.id)) return;
  refreshTimers.set(job.id, setTimeout(() => {
    refreshTimers.delete(job.id);
    void flushRefreshes(job);
  }, 120));
}

async function flushRefreshes(job: ScanJob): Promise<void> {
  const pending = pendingRefreshes.get(job.id);
  if (!pending?.size || job.id !== currentJobId) return;
  activeRefreshes.add(job.id);
  try {
    const batch = [...pending];
    for (const pathname of batch) {
      if (fileOperation || job.id !== currentJobId) break;
      pending.delete(pathname);
      try {
        if (!pathname.endsWith(path.sep)) await refreshPath(job, pathname);
        else {
          const directory = path.resolve(pathname);
          const listed = await readdir(directory);
          const names = new Set(listed.map(name => path.join(directory, name)));
          for (const child of job.result!.children.get(directory) || []) names.add(child);
          names.add(path.join(directory, TRASH_DIRECTORY));
          for (const name of names) queueRefresh(job, name);
        }
      } catch { /* 文件可能在通知后已被移走或不再可读。 */ }
    }
  } finally {
    activeRefreshes.delete(job.id);
    const next = pending.values().next();
    if (!next.done) queueRefresh(job, next.value);
    else pendingRefreshes.delete(job.id);
  }
}

function installDirectoryWatcher(job: ScanJob, directoryPath: string): void {
  if (job.id !== currentJobId || job.state !== 'completed' || job.result?.entries.get(directoryPath)?.listing !== 'listed') return;
  let watchers = directoryWatchers.get(job.id);
  if (!watchers) { watchers = new Map(); directoryWatchers.set(job.id, watchers); }
  const existing = watchers.get(directoryPath);
  if (existing) {
    watchers.delete(directoryPath);
    watchers.set(directoryPath, existing);
    return;
  }
  if (watchers.size >= MAX_DIRECTORY_WATCHERS) {
    const oldest = watchers.keys().next().value;
    if (oldest) {
      try { watchers.get(oldest)?.close(); } catch { /* 忽略关闭失败 */ }
      watchers.delete(oldest);
    }
  }
  try {
    const watcher = watch(directoryPath, { persistent: false }, (_event, name) => {
      if (name && name !== '.' && name !== '..' && path.basename(name) === name) queueRefresh(job, path.join(directoryPath, name));
      else queueRefresh(job, directoryPath.endsWith(path.sep) ? directoryPath : directoryPath + path.sep);
    });
    watcher.on('error', () => { watcher.close(); if (watchers.get(directoryPath) === watcher) watchers.delete(directoryPath); });
    watchers.set(directoryPath, watcher);
  } catch { /* 文件系统不支持监听时由当前目录比对兑底 */ }
}

function installDirectoryWatchers(job: ScanJob): void {
  for (const entry of job.result?.entries.values() || []) {
    if (entry.kind !== 'directory' || entry.folded) continue;
    const watchers = directoryWatchers.get(job.id);
    if (watchers && watchers.size >= MAX_DIRECTORY_WATCHERS) break;
    installDirectoryWatcher(job, entry.path);
  }
}

const dataDir = process.env.AICODE_DATA_DIR;
const legacyFullScanMarker = dataDir ? path.join(dataDir, 'full-scan.enabled') : null;
const prefsFile = path.join(dataDir || path.join(os.homedir(), '.aicode', 'container-space-manager'), 'preferences.json');
const preferenceColumns = ['name', 'date', 'type', 'size'];
let prefsWriteQueue: Promise<unknown> = Promise.resolve();

function sanitizePrefs(input: unknown): Record<string, unknown> {
  const args = objectArgs(input);
  const prefs: Record<string, unknown> = {};
  if (args.theme === 'light' || args.theme === 'dark') prefs.theme = args.theme;
  for (const key of ['fastScan', 'aiNotesAuto', 'aiNotesExpanded']) {
    if (typeof args[key] === 'boolean') prefs[key] = args[key];
  }
  if (Array.isArray(args.quickHidden)) {
    prefs.quickHidden = [...new Set(args.quickHidden.filter(key => typeof key === 'string' && /^[a-z]{1,32}$/.test(key)))].slice(0, 32);
  }
  const order = args.columnOrder;
  if (Array.isArray(order) && order.length === preferenceColumns.length && preferenceColumns.every(key => order.includes(key))) {
    prefs.columnOrder = order;
  }
  const widths = objectArgs(args.columnWidths);
  if (args.columnWidths === null) prefs.columnWidths = null;
  else if (preferenceColumns.every(key => typeof widths[key] === 'string' && /^\d+(?:\.\d+)?px$/.test(widths[key] as string) && Number.parseFloat(widths[key] as string) > 0 && Number.parseFloat(widths[key] as string) < 100000)) {
    prefs.columnWidths = Object.fromEntries(preferenceColumns.map(key => [key, widths[key]]));
  }
  for (const key of ['aiProviderId', 'aiModel', 'opticalTheme']) {
    const value = args[key];
    if (typeof value === 'string' && value.length <= 1024 && (key !== 'opticalTheme' || ['rose', 'iris', 'ice', 'amber'].includes(value))) prefs[key] = value;
  }
  return prefs;
}

async function readPrefs(): Promise<Record<string, unknown> | null> {
  try {
    return sanitizePrefs(JSON.parse(await readFile(prefsFile, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function legacyScanPrefs() {
  return { fastScan: !legacyFullScanMarker || !existsSync(legacyFullScanMarker) };
}

function updatePrefs(patch: Record<string, unknown>, migrate = false): Promise<Record<string, unknown>> {
  const task = prefsWriteQueue.then(async () => {
    const current = await readPrefs();
    if (migrate && current) return current;
    const scan = legacyScanPrefs();
    const next = { ...scan, ...current, ...patch };
    if (migrate && !scan.fastScan) next.fastScan = false;
    await mkdir(path.dirname(prefsFile), { recursive: true });
    await atomicWrite(prefsFile, JSON.stringify(next));
    return next;
  });
  prefsWriteQueue = task.catch(() => undefined);
  return task;
}

function guideStateFilePath(): string {
  return process.env.CONTAINER_SPACE_GUIDE_FILE || path.join(dataDir || path.join(os.homedir(), '.aicode', 'container-space-manager'), 'guide-state.json');
}

let guideStateWriteQueue: Promise<unknown> = Promise.resolve();

async function readGuideState(): Promise<{ seen: boolean; version: number }> {
  await guideStateWriteQueue;
  try {
    const parsed = JSON.parse(await readFile(guideStateFilePath(), 'utf8')) as { seen?: unknown; version?: unknown };
    return { seen: parsed?.seen === true, version: Number(parsed?.version) || 0 };
  } catch {
    return { seen: false, version: 0 };
  }
}

async function saveGuideState(seen: boolean, versionInput: number): Promise<{ seen: boolean; version: number }> {
  const version = Number.isFinite(versionInput) ? Math.max(0, Math.floor(versionInput)) : 0;
  const next = { seen, version, updatedAt: Date.now() };
  const file = guideStateFilePath();
  const task = guideStateWriteQueue.then(async () => {
    await mkdir(path.dirname(file), { recursive: true });
    await atomicWrite(file, JSON.stringify(next));
  });
  guideStateWriteQueue = task.catch(() => undefined);
  await task;
  return { seen: next.seen, version: next.version };
}

function chatStateFilePath(): string {
  return process.env.CONTAINER_SPACE_CHAT_FILE || path.join(dataDir || path.join(os.homedir(), '.aicode', 'container-space-manager'), 'chat-history.json');
}

let chatStateWriteQueue: Promise<unknown> = Promise.resolve();

function sanitizeCheckpointOps(input: unknown): Array<Record<string, unknown>> {
  const ops: Array<Record<string, unknown>> = [];
  for (const raw of Array.isArray(input) ? input : []) {
    if (ops.length >= 200) break;
    const op = objectArgs(raw);
    const kind = typeof op.kind === 'string' ? op.kind.slice(0, 20) : '';
    if (!kind) continue;
    const clean: Record<string, unknown> = { kind };
    for (const key of ['path', 'from', 'to', 'originalPath', 'trashId', 'name']) {
      if (typeof op[key] === 'string') clean[key] = (op[key] as string).slice(0, 4096);
    }
    ops.push(clean);
  }
  return ops;
}

function sanitizeChatMessage(item: unknown): Record<string, unknown> | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const message = item as Record<string, unknown>;
  const checkpoint = message.checkpoint;
  if (!checkpoint || typeof checkpoint !== 'object' || Array.isArray(checkpoint)) return message;
  const cp = checkpoint as Record<string, unknown>;
  const id = typeof cp.id === 'string' ? cp.id.slice(0, 80) : '';
  if (!id) {
    const { checkpoint: ignored, ...rest } = message;
    return rest;
  }
  const cleaned: Record<string, unknown> = { id, ops: sanitizeCheckpointOps(cp.ops) };
  if (Number.isFinite(Number(cp.revertedAt))) cleaned.revertedAt = Number(cp.revertedAt);
  return { ...message, checkpoint: cleaned };
}

function sanitizeChatState(input: unknown): { currentId: string; sessions: Array<Record<string, unknown>> } {
  const args = objectArgs(input);
  const sessions: Array<Record<string, unknown>> = [];
  for (const raw of Array.isArray(args.sessions) ? args.sessions : []) {
    if (sessions.length >= 20) break;
    const session = objectArgs(raw);
    const id = typeof session.id === 'string' ? session.id.trim().slice(0, 120) : '';
    if (!id) continue;
    let plain: Record<string, unknown>;
    try {
      const parsed = JSON.parse(JSON.stringify(session));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      plain = parsed as Record<string, unknown>;
    } catch {
      continue;
    }
    const usage = objectArgs(plain.usage);
    sessions.push({
      id,
      title: typeof plain.title === 'string' && plain.title.trim() ? plain.title.trim().slice(0, 120) : 'AI 对话',
      messages: Array.isArray(plain.messages)
        ? plain.messages.map(sanitizeChatMessage).filter((item): item is Record<string, unknown> => item !== null).slice(-500)
        : [],
      history: Array.isArray(plain.history) ? plain.history.filter(item => item && typeof item === 'object').slice(-40) : [],
      draft: typeof plain.draft === 'string' ? plain.draft.slice(0, 100000) : '',
      mode: plain.mode === 'execute' ? 'execute' : 'readonly',
      usage: {
        input: Math.max(0, Number(usage.input) || 0),
        output: Math.max(0, Number(usage.output) || 0)
      },
      createdAt: Number(plain.createdAt) || Date.now(),
      updatedAt: Number(plain.updatedAt) || Date.now()
    });
  }
  const requested = typeof args.currentId === 'string' ? args.currentId : '';
  const currentId = sessions.some(session => session.id === requested) ? requested : sessions[0]?.id || '';
  return { currentId, sessions };
}

async function readChatState(): Promise<Record<string, unknown>> {
  await chatStateWriteQueue;
  try {
    const parsed = JSON.parse(await readFile(chatStateFilePath(), 'utf8')) as Record<string, unknown>;
    return { ...sanitizeChatState(parsed), updatedAt: Number(parsed?.updatedAt) || 0 };
  } catch {
    return { currentId: '', sessions: [], updatedAt: 0 };
  }
}

async function saveChatState(input: unknown): Promise<Record<string, unknown>> {
  const sanitized = sanitizeChatState(input);
  const updatedAt = Date.now();
  const next = { ...sanitized, updatedAt, version: 1 };
  const file = chatStateFilePath();
  const task = chatStateWriteQueue.then(async () => {
    await mkdir(path.dirname(file), { recursive: true });
    await atomicWrite(file, JSON.stringify(next));
  });
  chatStateWriteQueue = task.catch(() => undefined);
  await task;
  return { ok: true, currentId: next.currentId, sessionCount: next.sessions.length, updatedAt };
}

interface NoteRecord {
  text: string;
  name?: string;
  kind?: string;
  generatedAt: number;
}

function notesFilePath(): string {
  return process.env.CONTAINER_SPACE_NOTES_FILE || path.join(os.homedir(), '.aicode', 'container-space-manager', 'entry-notes.json');
}

function sanitizeNoteText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

async function readNotesFile(): Promise<Record<string, NoteRecord>> {
  try {
    const raw = await readFile(notesFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as { notes?: Record<string, unknown> };
    const notes: Record<string, NoteRecord> = {};
    for (const [key, value] of Object.entries(parsed?.notes || {})) {
      const item = objectArgs(value);
      const text = sanitizeNoteText(item.text);
      if (!key.startsWith('/') || !text) continue;
      notes[key] = {
        text,
        name: textArg(item, 'name').slice(0, 200),
        kind: textArg(item, 'kind').slice(0, 20),
        generatedAt: Number(item.generatedAt) || 0
      };
    }
    return notes;
  } catch {
    return {};
  }
}

let notesWriteQueue: Promise<unknown> = Promise.resolve();

async function saveNotes(rawIncoming: Record<string, unknown>, overwrite = false): Promise<Record<string, unknown>> {
  const task = notesWriteQueue.then(async () => {
    const notes = await readNotesFile();
    const addedNotes: Record<string, NoteRecord> = {};
    for (const [rawPath, rawNote] of Object.entries(rawIncoming)) {
      if (!rawPath.startsWith('/') || rawPath.includes('\0') || path.resolve(rawPath) !== rawPath) continue;
      if (!overwrite && notes[rawPath]?.text) continue;
      const item = objectArgs(rawNote);
      const text = sanitizeNoteText(typeof rawNote === 'string' ? rawNote : item.text);
      if (!text) continue;
      const record: NoteRecord = {
        text,
        name: textArg(item, 'name').slice(0, 200),
        kind: textArg(item, 'kind').slice(0, 20),
        generatedAt: Date.now()
      };
      notes[rawPath] = record;
      addedNotes[rawPath] = record;
    }
    if (Object.keys(addedNotes).length) {
      const file = notesFilePath();
      await mkdir(path.dirname(file), { recursive: true });
      const temp = path.join(path.dirname(file), `.${path.basename(file)}.${randomBytes(4).toString('hex')}.tmp`);
      await writeFile(temp, JSON.stringify({ version: 1, updatedAt: Date.now(), notes }, null, 2), 'utf8');
      await rename(temp, file);
    }
    return { path: notesFilePath(), added: Object.keys(addedNotes).length, total: Object.keys(notes).length, notes: addedNotes };
  });
  notesWriteQueue = task.catch(() => undefined);
  return task;
}

function scanSnapshotFilePath(): string {
  return process.env.CONTAINER_SPACE_SCAN_SNAPSHOT_FILE || path.join(os.homedir(), '.aicode', 'container-space-manager', 'scan-snapshot.json.gz');
}

interface PersistedScanSnapshot {
  version: number;
  savedAt: number;
  jobId: string;
  rootPath: string;
  fast: boolean;
  device: string;
  startedAt: number;
  completedAt: number | null;
  indexRevision: number;
  progress: ScanProgress;
  errors: string[];
  trashDirectories: string[];
  entries: unknown[];
}

function normalizeSnapshotProgress(value: unknown, rootPath: string): ScanProgress {
  const progress = objectArgs(value);
  return {
    scannedEntries: Number(progress.scannedEntries) || 0,
    fileCount: Number(progress.fileCount) || 0,
    directoryCount: Number(progress.directoryCount) || 0,
    logicalBytes: Number(progress.logicalBytes) || 0,
    allocatedBytes: Number(progress.allocatedBytes) || 0,
    allocationFallbackCount: Number(progress.allocationFallbackCount) || 0,
    errorCount: Number(progress.errorCount) || 0,
    skippedCount: Number(progress.skippedCount) || 0,
    foldedCount: Number(progress.foldedCount) || 0,
    currentPath: typeof progress.currentPath === 'string' ? progress.currentPath : rootPath
  };
}

function snapshotEntryTuple(entry: ScanEntry): unknown[] {
  const tuple = [
    entry.path, entry.parentPath, entry.name, entry.kind, entry.size, entry.allocatedBytes,
    entry.allocationKnown ? 1 : 0, entry.modifiedAt, entry.listing || '', entry.folded ? 1 : 0,
    entry.revision || 0, entry.inode || '', entry.allocationFallbackCount || 0
  ];
  if (entry.hasUnindexedChildren) tuple.push(1);
  return tuple;
}

function entryFromSnapshotTuple(value: unknown): ScanEntry | undefined {
  if (!Array.isArray(value) || value.length < 8) return;
  const [pathValue, parentValue, nameValue, kindValue, sizeValue, allocatedValue, allocationKnownValue, modifiedValue, listingValue, foldedValue, revisionValue, inodeValue, fallbackValue, unindexedValue] = value;
  if (typeof pathValue !== 'string' || !pathValue.startsWith('/')) return;
  if (kindValue !== 'directory' && kindValue !== 'file' && kindValue !== 'symlink') return;
  const listing = typeof listingValue === 'string' && ['queued', 'reading', 'listed', 'failed', 'folded'].includes(listingValue) ? listingValue as ScanEntry['listing'] : undefined;
  return {
    path: pathValue,
    parentPath: typeof parentValue === 'string' ? parentValue : null,
    name: typeof nameValue === 'string' ? nameValue : path.basename(pathValue),
    kind: kindValue,
    size: Number(sizeValue) || 0,
    allocatedBytes: Number(allocatedValue) || 0,
    allocationKnown: Boolean(allocationKnownValue),
    modifiedAt: Number(modifiedValue) || 0,
    ...(listing ? { listing } : {}),
    ...(foldedValue ? { folded: true } : {}),
    ...(unindexedValue ? { hasUnindexedChildren: true } : {}),
    revision: Number(revisionValue) || 0,
    ...(typeof inodeValue === 'string' && inodeValue ? { inode: inodeValue } : {}),
    allocationFallbackCount: Number(fallbackValue) || 0
  };
}

const compressSnapshot = promisify(gzip);
const decompressSnapshot = promisify(gunzip);
let snapshotWriteQueue: Promise<unknown> = Promise.resolve();

async function saveScanSnapshot(job: ScanJob): Promise<void> {
  if (job.rootPath !== '/' && !process.env.CONTAINER_SPACE_SCAN_SNAPSHOT_FILE) return;
  if (!job.result) return;
  const snapshot: PersistedScanSnapshot = {
    version: 4,
    savedAt: Date.now(),
    jobId: job.id,
    rootPath: job.rootPath,
    fast: job.fast,
    device: String(job.device),
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    indexRevision: job.indexRevision,
    progress: job.progress,
    errors: job.result.errors.slice(),
    trashDirectories: job.result.trashDirectories.slice(),
    entries: Array.from(job.result.entries.values(), snapshotEntryTuple)
  };
  const payload = await compressSnapshot(JSON.stringify(snapshot), { level: 6 });
  const task = snapshotWriteQueue.then(async () => {
    if (job.id !== currentJobId || job.cancelRequested) return;
    const file = scanSnapshotFilePath();
    await mkdir(path.dirname(file), { recursive: true });
    await atomicWrite(file, payload);
  });
  snapshotWriteQueue = task.catch(() => undefined);
  await task;
}

async function restoreScanSnapshot(): Promise<ScanJob | null> {
  const raw = await readFile(scanSnapshotFilePath());
  const snapshot = JSON.parse((await decompressSnapshot(raw)).toString('utf8')) as PersistedScanSnapshot;
  if (!snapshot || snapshot.version !== 4 || typeof snapshot.rootPath !== 'string' || !Array.isArray(snapshot.entries)) return null;
  const workspace = workspaceRootPath();
  if (snapshot.rootPath !== '/' && !process.env.CONTAINER_SPACE_SCAN_SNAPSHOT_FILE) return null;
  if (isWorkspaceScanRoot(snapshot.rootPath, workspace)) return null;
  const rootStat = await lstat(snapshot.rootPath, { bigint: true });
  if (!rootStat.isDirectory() || String(rootStat.dev) !== snapshot.device) return null;
  const entries = new Map<string, ScanEntry>();
  const children = new Map<string, string[]>();
  for (const tuple of snapshot.entries) {
    const entry = entryFromSnapshotTuple(tuple);
    if (!entry || entry.path === workspace || !within(entry.path, snapshot.rootPath)) return null;
    entries.set(entry.path, entry);
    if (entry.kind === 'directory') children.set(entry.path, []);
  }
  const root = entries.get(snapshot.rootPath);
  if (!root || root.kind !== 'directory' || root.inode !== String(rootStat.ino)) return null;
  for (const entry of entries.values()) {
    if (entry === root) continue;
    const siblings = entry.parentPath && children.get(entry.parentPath);
    if (!siblings) return null;
    siblings.push(entry.path);
  }
  const result: ScanResult = {
    rootPath: snapshot.rootPath, entries, children,
    trashDirectories: Array.isArray(snapshot.trashDirectories) ? snapshot.trashDirectories.filter((item): item is string => typeof item === 'string') : [],
    progress: normalizeSnapshotProgress(snapshot.progress, snapshot.rootPath),
    errors: Array.isArray(snapshot.errors) ? snapshot.errors.filter((item): item is string => typeof item === 'string') : [],
    cancelled: false
  };
  const job: ScanJob = {
    id: snapshot.jobId || randomId(),
    rootPath: snapshot.rootPath,
    device: rootStat.dev,
    state: 'completed',
    fast: Boolean(snapshot.fast),
    startedAt: Number(snapshot.startedAt) || Number(snapshot.savedAt) || Date.now(),
    completedAt: Number(snapshot.completedAt) || Number(snapshot.savedAt) || Date.now(),
    cancelRequested: false,
    progress: result.progress,
    result,
    error: null,
    indexRevision: Number(snapshot.indexRevision) || 1
  };
  jobs.set(job.id, job);
  currentJobId = job.id;
  seedDirectoryCache(result);
  return job;
}

function startBackgroundRefresh(job: ScanJob): void {
  if (job.backgroundRefreshing || job.id !== currentJobId) return;
  job.backgroundRefreshing = true;
  const revision = job.indexRevision;
  void (async () => {
    try {
      const result = await scanDirectory(job.rootPath, {
        fast: job.fast,
        incremental: true,
        skipPaths: [workspaceRootPath()],
        shouldCancel: () => job.id !== currentJobId || job.cancelRequested || fileOperation
      });
      if (job.id !== currentJobId || job.state !== 'completed' || result.cancelled || fileOperation || job.indexRevision !== revision) return;
      job.result = result;
      job.progress = result.progress;
      job.completedAt = Date.now();
      job.indexRevision += 1;
      facetsCache = null;
      if (result.progress.foldedCount === 0) await saveScanSnapshot(job);
    } catch {
      /* 后台增量失败时保留已恢复的快照结果 */
    } finally {
      job.backgroundRefreshing = false;
      if (job.id === currentJobId && job.state === 'completed') installDirectoryWatchers(job);
    }
  })();
}

let snapshotRestorePromise: Promise<void> | null = null;

function ensureSnapshotRestored(): Promise<void> {
  if (!snapshotRestorePromise) {
    snapshotRestorePromise = restoreScanSnapshot().then(job => {
      if (job) startBackgroundRefresh(job);
    }).catch(() => undefined);
  }
  return snapshotRestorePromise;
}

const handlers: Record<string, PluginHandler> = {
  'ui.guide.get': async () => readGuideState(),

  'ui.guide.set': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    if (typeof args.seen !== 'boolean') throw new Error('引导状态无效。');
    return saveGuideState(args.seen, numberArg(args, 'version', 0));
  },

  'ui.prefs.get': async (rawArgs) => {
    const legacy = sanitizePrefs(objectArgs(rawArgs).legacy);
    if (Object.keys(legacy).length) return updatePrefs(legacy, true);
    await prefsWriteQueue;
    return await readPrefs() ?? legacyScanPrefs();
  },

  'ui.prefs.set': async (rawArgs) => {
    const patch = sanitizePrefs(rawArgs);
    if (!Object.keys(patch).length) throw new Error('插件设置无效。');
    return updatePrefs(patch);
  },

  'ui.scan.start': async (rawArgs) => {
    await ensureSnapshotRestored();
    const args = objectArgs(rawArgs);
    const input = textArg(args, 'rootPath', '/').trim() || '/';
    if (!path.isAbsolute(input)) throw new Error('扫描路径必须是绝对路径。');
    const rootPath = await realpath(path.resolve(input));
    const rootStat = await lstat(rootPath, { bigint: true });
    if (!rootStat.isDirectory()) throw new Error('扫描根路径必须是目录。');
    if (['/proc', '/sys', '/dev'].some((root) => within(rootPath, root))) {
      throw new Error('虚拟文件系统不支持扫描。');
    }
    if (isWorkspaceScanRoot(rootPath, workspaceRootPath())) {
      throw new Error('AiCode 工作区（含外部工作区）无法在插件内扫描，请先将需要处理的文件复制到容器内目录后再扫描。');
    }
    const containerStat = await lstat('/', { bigint: true });
    if (rootStat.dev !== containerStat.dev) {
      throw new Error('仅支持扫描 AiCode 容器文件系统；手机共享存储和未挂载进容器的工作区不在扫描范围内。');
    }
    const active = currentJobId ? jobs.get(currentJobId) : undefined;
    // 启动事件与页面可能同时完成路径校验，必须在最后一次 await 后判重。
    if (args.ensure === true && active && active.state !== 'failed') return statusOf(active);
    if (active?.state === 'running') throw new Error('已有扫描正在进行。');
    if (fileOperation) throw new Error('文件操作进行中，请稍后扫描。');
    for (const oldJob of jobs.values()) closeDirectoryWatchers(oldJob.id);
    jobs.clear();
    const fast = args.fast === true;
    const job: ScanJob = {
      id: randomId(),
      rootPath,
      device: rootStat.dev,
      state: 'running',
      fast,
      startedAt: Date.now(),
      completedAt: null,
      cancelRequested: false,
      progress: {
        scannedEntries: 0,
        fileCount: 0,
        directoryCount: 0,
        logicalBytes: 0,
        allocatedBytes: 0,
        allocationFallbackCount: 0,
        errorCount: 0,
        skippedCount: 0,
        foldedCount: 0,
        currentPath: rootPath
      },
      result: null,
      error: null,
      indexRevision: 0
    };
    jobs.set(job.id, job);
    currentJobId = job.id;
    void runScan(job);
    return statusOf(job);
  },

  'ui.scan.expand': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    if (job.state === 'running') throw new Error('扫描正在进行。');
    if (job.state !== 'completed') throw new Error('当前扫描未完成，请重新扫描。');
    if (fileOperation) throw new Error('文件操作进行中，请稍后继续扫描。');
    if (!job.result) throw new Error('没有可继续的扫描结果，请重新扫描。');
    if (!(job.progress.foldedCount > 0)) throw new Error('当前没有需要补全的折叠目录。');
    void expandScan(job);
    return statusOf(job);
  },

  'ui.scan.current': async () => {
    await ensureSnapshotRestored();
    const job = currentJobId ? jobs.get(currentJobId) : undefined;
    return job ? statusOf(job) : null;
  },

  'ui.scan.status': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    return statusOf(job);
  },

  'ui.scan.cancel': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    if (job.state === 'running') job.cancelRequested = true;
    return { jobId: job.id, state: job.state, cancelRequested: job.cancelRequested };
  },

  'ui.home': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = currentJobId ? jobs.get(currentJobId) : undefined;
    const emptyCategories = HOME_GROUPS.map(group => ({ key: group.key, count: 0, size: 0 }));
    const emptyCounts = { files: 0, totalBytes: 0, emptyDirs: 0, hiddenCount: 0 };
    if (!job) return { status: null, categories: emptyCategories, recent: [], counts: emptyCounts, loaded: false };
    const status = statusOf(job);
    if (job.state === 'failed' || !job.result) {
      return { status, categories: emptyCategories, recent: [], counts: emptyCounts, loaded: false };
    }
    return { status, ...facetsOf(job, job.result), loaded: true };
  },

  'ui.scan.files': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const result = readableIndex(job);
    const status = statusOf(job);
    const mode = textArg(args, 'mode', 'directory');
    let items: ScanEntry[] = [];
    let types: [string, number][] | undefined;
    let directoryPath: string | undefined;
    if (mode === 'directory') {
      directoryPath = textArg(args, 'directoryPath', result.rootPath);
      const parent = result.entries.get(directoryPath);
      if (!parent || parent.kind !== 'directory') throw new Error('目录不在当前扫描结果中，请重新扫描。');
      if (job.state === 'running') job.preferredDirectory = directoryPath;
      if (job.state === 'completed') installDirectoryWatcher(job, directoryPath);
      items = directoryEntries(result, directoryPath);
    } else if (mode === 'category') {
      const group = HOME_GROUPS.find(candidate => candidate.key === textArg(args, 'category'));
      if (!group) throw new Error('未知的文件分类。');
      const selected = textArg(args, 'extension').toUpperCase();
      const counts = new Map<string, number>();
      for (const entry of result.entries.values()) {
        if (entry.kind !== 'file' || !entry.parentPath || !group.match.includes(classify(entry.name, entry.path, entry.kind).category)) continue;
        const ext = extensionOf(entry);
        counts.set(ext, (counts.get(ext) || 0) + 1);
        if (!selected || ext === selected) items.push(entry);
      }
      types = [...counts].sort(([a], [b]) => names.compare(a, b));
    } else if (mode === 'recent') {
      items = [...result.entries.values()].filter(entry => entry.parentPath !== null && entry.kind === 'file');
    } else if (mode === 'large') {
      items = [...result.entries.values()].filter(entry => entry.parentPath !== null && entry.kind === 'file' && entry.size > 0);
    } else if (mode === 'hidden') {
      items = [...result.entries.values()].filter(entry => entry.parentPath !== null && entry.name.startsWith('.'));
    } else if (mode === 'empty') {
      items = emptyCleanupCandidates(result);
    } else if (mode === 'cache') {
      items = cacheCleanupCandidates(result);
    } else if (mode === 'search') {
      const query = textArg(args, 'query').trim().toLowerCase();
      items = query ? searchEntries(result, query) : [];
    } else {
      throw new Error('未知的浏览模式。');
    }
    const defaultSort = mode === 'recent' ? 'modified' : mode === 'directory' || mode === 'empty' || mode === 'cache' ? 'name' : 'size';
    let cleanup: { count: number; bytes: number; unknown: number } | undefined;
    if (mode === 'empty') cleanup = { count: items.length, bytes: 0, unknown: 0 };
    else if (mode === 'cache') {
      let bytes = 0;
      let unknown = 0;
      for (const entry of items) {
        if (entry.folded || entry.listing !== 'listed') unknown += 1;
        else bytes += entry.size;
      }
      cleanup = { count: items.length, bytes, unknown };
    }
    return {
      status, mode, types, directoryPath, listing: mode === 'directory' ? result.entries.get(directoryPath!)?.listing : undefined,
      partial: job.state !== 'completed', ...(cleanup ? { cleanup } : {}), ...sliceEntries(items, args, defaultSort)
    };
  },

  // 一次桥调用取同一批次的进度、列表和图；其他目录有更新时可仅传进度。
  'ui.scan.view': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId'));
    const status = statusOf(job);
    status.errors = job.result?.errors.slice(0, 12) ?? [];
    if (job.state === 'failed') return { status };
    const result = readableIndex(job);
    const directoryPath = textArg(args, 'directoryPath', result.rootPath);
    const parent = result.entries.get(directoryPath);
    if (!parent || parent.kind !== 'directory') throw new Error('目录不在当前扫描结果中，请重新扫描。');
    if (job.state === 'running') job.preferredDirectory = directoryPath;
    if (job.state === 'completed') installDirectoryWatcher(job, directoryPath);
    const query = textArg(args, 'query').trim().toLowerCase();
    const revision = query ? result.progress.scannedEntries : parent.revision;
    const selected = result.entries.get(textArg(args, 'selectedPath'));
    const info = { status, revision, listing: parent.listing, selected: selected ? entryToObject(selected) : null };
    if (args.revision === revision && job.state === 'running') return info;
    const children = directoryEntries(result, directoryPath);
    const list = sliceEntries(query ? searchEntries(result, query) : children, args);
    if (query || args.reverse === true || args.foldersFirst === true || textArg(args, 'sortBy', 'size') !== 'size') {
      children.sort((a, b) => compareEntries(a, b, 'size'));
    }
    return { ...info, list, overview: overviewOf(children, parent, 32, result) };
  },

  'ui.scan.list': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const result = readableIndex(job);
    const directoryPath = textArg(args, 'directoryPath', result.rootPath);
    const parent = result.entries.get(directoryPath);
    if (!parent || parent.kind !== 'directory') throw new Error('目录不在当前扫描结果中，请重新扫描。');
    if (job.state === 'running') job.preferredDirectory = directoryPath;
    const items = directoryEntries(result, directoryPath);
    return { jobId: job.id, directoryPath, partial: job.state !== 'completed', ...sliceEntries(items, args) };
  },

  'ui.scan.overview': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const result = readableIndex(job);
    const directoryPath = textArg(args, 'directoryPath', result.rootPath);
    const parent = result.entries.get(directoryPath);
    if (!parent || parent.kind !== 'directory') throw new Error('目录不在当前扫描结果中，请重新扫描。');
    const children = directoryEntries(result, directoryPath).sort((a, b) => compareEntries(a, b, 'size'));
    const limit = Math.min(64, Math.max(1, numberArg(args, 'limit', 64)));
    return { ...overviewOf(children, parent, limit), partial: job.state !== 'completed' };
  },

  'ui.scan.refreshDirectory': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    if (job.state !== 'completed' || !job.result || job.backgroundRefreshing) return { revision: job.indexRevision, changed: false };
    const directoryPath = path.resolve(textArg(args, 'directoryPath', job.rootPath));
    const directory = job.result.entries.get(directoryPath);
    if (!directory || directory.kind !== 'directory' || directory.listing !== 'listed') {
      return { revision: job.indexRevision, changed: false };
    }
    if (fileOperation) return { revision: job.indexRevision, changed: false };
    let names: string[];
    try {
      names = await readdir(directoryPath);
    } catch {
      const before = job.indexRevision;
      await refreshPath(job, directoryPath).catch(() => {});
      return { revision: job.indexRevision, changed: job.indexRevision !== before };
    }
    const known = new Set((job.result.children.get(directoryPath) || []).map(item => path.basename(item)));
    const trashPath = path.join(directoryPath, TRASH_DIRECTORY);
    if (job.result.trashDirectories.includes(trashPath)) known.add(TRASH_DIRECTORY);
    const current = new Set(names);
    const before = job.indexRevision;
    const force = args.force === true;
    const targets = [];
    for (const name of known) if (!current.has(name)) targets.push(name);
    for (const name of current) if (!known.has(name)) targets.push(name);
    // 宽目录中新建、移动和改名产生的差异不能被前 512 个未变化的同名项挤掉。
    if (force && targets.length < 512) {
      for (const name of known) {
        if (current.has(name)) targets.push(name);
        if (targets.length >= 512) break;
      }
    }
    for (const name of targets.slice(0, force ? 512 : 256)) {
      await refreshPath(job, path.join(directoryPath, name)).catch(() => {});
    }
    return { revision: job.indexRevision, changed: job.indexRevision !== before };
  },

  'ui.scan.search': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const result = readableIndex(job);
    const query = textArg(args, 'query').trim().toLowerCase();
    if (!query) return { query, items: [], total: 0, offset: 0, limit: 100, nextOffset: null };
    return { query, partial: job.state !== 'completed', ...sliceEntries(searchEntries(result, query), args) };
  },

  'ui.files.readChunk': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: pathname, entry } = await assertReadableScannedPath(textArg(args, 'path'));
    if (entry.kind !== 'file') throw new Error('仅支持读取普通文件。');
    return readFileChunk(pathname, numberArg(args, 'offset', 0), numberArg(args, 'length', 512 * 1024));
  },

  'ui.files.documentView': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: pathname, entry } = await assertReadableScannedPath(textArg(args, 'path'));
    if (entry.kind !== 'file') throw new Error('仅支持查看普通文件。');
    return inspectDocument(pathname);
  },

  'ui.files.archiveView': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: pathname, entry } = await assertReadableScannedPath(textArg(args, 'path'));
    if (entry.kind !== 'file') throw new Error('仅支持查看普通文件。');
    if (EXTRA_ARCHIVE.test(pathname)) {
      const { inspectExtra } = await import('./extraArchives.mjs');
      return inspectExtra(pathname);
    }
    return inspectArchive(pathname);
  },

  'ui.files.archiveEntry': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: pathname, entry } = await assertReadableScannedPath(textArg(args, 'path'));
    if (entry.kind !== 'file') throw new Error('仅支持查看普通文件。');
    const name = textArg(args, 'name');
    if (EXTRA_ARCHIVE.test(pathname)) {
      const { inspectExtra } = await import('./extraArchives.mjs');
      return inspectExtra(pathname, name);
    }
    return inspectArchiveEntry(pathname, name);
  },

  'ui.files.preview': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: pathname, entry } = await assertReadableScannedPath(textArg(args, 'path'));
    if (entry.kind !== 'file') throw new Error('仅支持预览普通文件。');
    const stat = await lstat(pathname, { bigint: true });
    if (!stat.isFile()) throw new Error('仅支持预览普通文件。');
    const handle = await open(pathname, constants.O_RDONLY | constants.O_NOFOLLOW);
    const buffer = Buffer.alloc(PREVIEW_LIMIT);
    let read;
    try {
      read = await handle.read(buffer, 0, PREVIEW_LIMIT, 0);
    } finally {
      await handle.close();
    }
    const content = buffer.subarray(0, read.bytesRead);
    const binary = content.includes(0);
    return {
      path: pathname,
      size: Number(stat.size),
      truncated: Number(stat.size) > read.bytesRead,
      binary,
      text: binary ? '' : new TextDecoder('utf-8').decode(content),
      ...classify(path.basename(pathname), pathname, 'file')
    };
  },

  'ui.files.create': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const result = requireResult(getJob());
    const parentInput = textArg(args, 'parentPath');
    if (!path.isAbsolute(parentInput)) throw new Error('父目录路径无效。');
    const parentPath = path.resolve(parentInput);
    const parentEntry = result.entries.get(parentPath);
    if (!parentEntry || parentEntry.kind !== 'directory') throw new Error('父目录不在当前扫描结果中，请重新扫描。');
    if (parentPath === '/') throw new Error('根目录受保护，不能直接新建项目。');
    const safeParent = await assertSafePath(parentPath);
    if (safeParent !== parentPath) throw new Error('目录路径已变化，请重新扫描后重试。');
    const kind = textArg(args, 'kind', 'folder') === 'file' ? 'file' : 'folder';
    const name = textArg(args, 'name').trim();
    if (!name || name === '.' || name === '..' || name === TRASH_DIRECTORY || name.includes('/') || name.includes('\\') || name.length > 255) throw new Error('名称无效。');
    const target = await assertSafePath(path.join(safeParent, name));
    if (!within(target, result.rootPath)) throw new Error('目标路径必须位于扫描根目录内。');
    await ensureFileExists(target);
    if (kind === 'folder') await mkdir(target);
    else await writeFile(target, '', { flag: 'wx' });
    queueRefresh(getJob(), target);
    return { path: target, kind };
  },

  'ui.files.rename': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: from, result, entry } = await assertScannedPath(textArg(args, 'path'));
    const name = textArg(args, 'name').trim();
    if (!name || name === '.' || name === '..' || name === TRASH_DIRECTORY || name.includes('/') || name.includes('\\')) throw new Error('名称无效。');
    const to = await assertDestinationPath(path.join(path.dirname(from), name), result.rootPath);
    if (entry.kind === 'directory' && within(to, from)) throw new Error('不能将目录重命名到自身内部。');
    await ensureFileExists(to);
    await rename(from, to);
    queueRefresh(getJob(), from);
    queueRefresh(getJob(), to);
    return { from, to };
  },

  'ui.files.move': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const { path: from, result, entry } = await assertScannedPath(textArg(args, 'path'));
    const to = await assertDestinationPath(textArg(args, 'destinationPath'), result.rootPath);
    if (entry.kind === 'directory' && within(to, from)) throw new Error('不能将目录移动到自身内部。');
    if (to === from) throw new Error('目标路径与源路径相同，请选择其他目录。');
    const parentEntry = result.entries.get(path.dirname(to));
    if (!parentEntry || parentEntry.kind !== 'directory') throw new Error('目标父目录未包含在当前扫描结果中，请重新扫描。');
    const parentStat = await lstat(path.dirname(to));
    if (!parentStat.isDirectory()) throw new Error('目标父路径不是目录。');
    await ensureFileExists(to);
    await rename(from, to);
    queueRefresh(getJob(), from);
    queueRefresh(getJob(), to);
    return { from, to };
  },

  'ui.files.copy': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob();
    const { path: from, result, entry } = await assertScannedPath(textArg(args, 'path'));
    const destinationInput = textArg(args, 'destinationPath');
    if (!destinationInput) throw new Error('需要提供目标路径。');
    const requested = await assertDestinationPath(destinationInput, result.rootPath);
    const parentEntry = result.entries.get(path.dirname(requested));
    if (!parentEntry || parentEntry.kind !== 'directory') throw new Error('目标父目录不在当前扫描结果中，请重新扫描。');
    if (requested === from && args.renameIfExists !== true) throw new Error('目标路径与源路径相同，请选择其他位置。');
    if (entry.kind === 'directory' && requested !== from && within(requested, from)) throw new Error('不能将目录复制到自身内部。');
    const to = await resolveCopyTarget(requested, entry.kind, args.renameIfExists === true);
    if (within(to, from)) throw new Error('不能将目录复制到自身内部。');
    await copyEntryRecursive(from, to);
    queueRefresh(job, to);
    return { from, to };
  },

  'ui.files.trash': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob();
    const target = await assertScannedPath(textArg(args, 'path'), job);
    return moveEntryToTrash(job, target);
  },

  'ui.files.cleanEmpty': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const explicit = Array.isArray(args.paths)
      ? [...new Set(args.paths.filter((item): item is string => typeof item === 'string' && item.length > 0).map(item => path.resolve(item)))]
      : null;
    const planned = explicit || emptyCleanupCandidates(requireResult(job)).map(entry => entry.path);
    const done: string[] = [];
    const doneItems: Array<{ path: string; id: string; name: string; kind: string; size: number }> = [];
    const failures: Array<{ path: string; message: string }> = [];
    for (const pathname of planned) {
      let safePath = pathname;
      let started = false;
      try {
        const target = await assertScannedPath(pathname, job);
        safePath = target.path;
        if (!isCleanupCandidate(target.result, target.entry)) throw new Error('该目录已不再是可清理的空目录。');
        started = true;
        const names = await readdir(safePath);
        if (names.length) throw new Error('目录中出现了文件，已跳过。');
        const moved = await moveEntryToTrash(job, target);
        done.push(safePath);
        doneItems.push({ path: safePath, id: moved.id, name: moved.name, kind: moved.kind, size: moved.size });
      } catch (error) {
        if (started) await resyncCleanupPath(job, safePath);
        failures.push({ path: safePath, message: error instanceof Error ? error.message : String(error) });
      }
    }
    return { done, doneItems, failures };
  },

  'ui.files.cleanCache': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const result = requireResult(job);
    const planned = Array.isArray(args.paths)
      ? [...new Set(args.paths.filter((item): item is string => typeof item === 'string' && item.length > 0).map(item => path.resolve(item)))]
      : cacheCleanupCandidates(result).map(entry => entry.path);
    const done: string[] = [];
    const doneItems: Array<{ path: string; id: string; name: string; kind: string; size: number }> = [];
    const failures: Array<{ path: string; message: string }> = [];
    let movedBytes = 0;
    let unknown = 0;
    for (const pathname of planned) {
      let safePath = pathname;
      let started = false;
      try {
        const target = await assertScannedPath(pathname, job);
        safePath = target.path;
        if (!isCacheCandidate(target.result, target.entry)) throw new Error('该目录不是可清理的缓存目录或状态已变化。');
        started = true;
        const moved = await moveEntryToTrash(job, target);
        done.push(safePath);
        doneItems.push({ path: safePath, id: moved.id, name: moved.name, kind: moved.kind, size: moved.size });
        if (target.entry.folded || target.entry.listing !== 'listed') unknown += 1;
        else movedBytes += target.entry.size;
      } catch (error) {
        if (started) await resyncCleanupPath(job, safePath);
        failures.push({ path: safePath, message: error instanceof Error ? error.message : String(error) });
      }
    }
    return { done, doneItems, failures, movedBytes, unknown };
  },

  'ui.scan.cleanup': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const job = getJob(textArg(args, 'jobId') || undefined);
    const result = readableIndex(job);
    const mode = textArg(args, 'mode') === 'cache' ? 'cache' : 'empty';
    const entries = mode === 'cache' ? cacheCleanupCandidates(result) : emptyCleanupCandidates(result);
    let bytes = 0;
    let unknown = 0;
    if (mode === 'cache') {
      for (const entry of entries) {
        if (entry.folded || entry.listing !== 'listed') unknown += 1;
        else bytes += entry.size;
      }
    }
    const items = entries
      .map(entry => ({
        path: entry.path, name: entry.name, size: entry.size,
        parentPath: entry.parentPath, folded: Boolean(entry.folded)
      }))
      .sort((left, right) => left.path.localeCompare(right.path, 'zh-CN'));
    return { mode, count: items.length, bytes, unknown, items, partial: job.state !== 'completed' };
  },

  'ui.chat.load': async () => readChatState(),

  'ui.chat.save': async (rawArgs) => saveChatState(rawArgs),

  'ui.notes.list': async () => ({ path: notesFilePath(), notes: await readNotesFile() }),

  'ui.notes.save': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    return saveNotes(objectArgs(args.notes), args.overwrite === true);
  },

  'ui.trash.list': async () => listTrash(),

  'ui.trash.restore': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const id = textArg(args, 'id');
    const found = await findTrashItem(id);
    if (!found) throw new Error('回收项不存在或已损坏。');
    const parentPath = path.dirname(found.directory);
    const job = getJob();
    const result = requireResult(job);
    const originalPath = await assertSafePath(path.join(parentPath, found.metadata.name));
    if (!within(originalPath, result.rootPath) || !result.entries.has(path.dirname(originalPath))) throw new Error('原目录不在当前扫描结果中，请重新扫描后重试。');
    await ensureFileExists(originalPath);
    await rename(path.join(found.directory, `${id}.item`), originalPath);
    await unlink(path.join(found.directory, `${id}.json`));
    await refreshPath(job, originalPath, true).catch(() => queueRefresh(job, originalPath));
    return { id, originalPath };
  },

  'ui.trash.purge': async (rawArgs) => {
    const args = objectArgs(rawArgs);
    const id = textArg(args, 'id');
    const found = await findTrashItem(id);
    if (!found) throw new Error('回收项不存在或已损坏。');
    await removePathRecursively(path.join(found.directory, `${id}.item`));
    await unlink(path.join(found.directory, `${id}.json`));
    return { id, permanentlyDeleted: true };
  }
};

// 预览或写操作跨越多次 await，期间不能让新任务替换用于路径校验的索引。
for (const name of ['ui.files.preview', 'ui.files.readChunk', 'ui.files.documentView', 'ui.files.archiveView', 'ui.files.archiveEntry', 'ui.files.create', 'ui.files.rename', 'ui.files.move', 'ui.files.copy', 'ui.files.trash', 'ui.files.cleanEmpty', 'ui.files.cleanCache', 'ui.trash.restore', 'ui.trash.purge']) {
  const handle = handlers[name];
  handlers[name] = async (args) => {
    const job = getJob(textArg(objectArgs(args), 'jobId') || undefined);
    requireResult(job);
    if (fileOperation) throw new Error('已有文件操作正在进行。');
    fileOperation = true;
    try { return await handle(args); }
    finally { fileOperation = false; }
  };
}

export { handlers };
