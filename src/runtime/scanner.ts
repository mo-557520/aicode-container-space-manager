import { lstat, opendir, readdir, readFile } from 'node:fs/promises';
import type { BigIntStats } from 'node:fs';
import path from 'node:path';

export const TRASH_DIRECTORY = '.container-space-trash';
export const TRASH_MARKER = '.container-space-manager.json';
export const PLUGIN_ID = 'mo-557.container-space-manager';
export const LEGACY_PLUGIN_IDS = ['wxichen.container-space-manager'];
export function isPluginMarkerId(value: unknown): boolean {
  return value === PLUGIN_ID || (typeof value === 'string' && LEGACY_PLUGIN_IDS.includes(value));
}

export type EntryKind = 'directory' | 'file' | 'symlink';

export interface ScanEntry {
  path: string;
  parentPath: string | null;
  name: string;
  kind: EntryKind;
  size: number;
  allocatedBytes: number;
  allocationKnown: boolean;
  modifiedAt: number;
  listing?: 'queued' | 'reading' | 'listed' | 'failed' | 'folded';
  folded?: boolean;
  hasUnindexedChildren?: boolean;
  revision?: number;
  inode?: string;
  allocationFallbackCount?: number;
}

export interface ScanProgress {
  scannedEntries: number;
  fileCount: number;
  directoryCount: number;
  logicalBytes: number;
  allocatedBytes: number;
  allocationFallbackCount: number;
  errorCount: number;
  skippedCount: number;
  foldedCount: number;
  currentPath: string;
}

export interface ScanResult {
  rootPath: string;
  entries: Map<string, ScanEntry>;
  children: Map<string, string[]>;
  trashDirectories: string[];
  progress: ScanProgress;
  errors: string[];
  cancelled: boolean;
}

interface ScanOptions {
  shouldCancel?: () => boolean;
  onReady?: (result: ScanResult) => void;
  onProgress?: (progress: ScanProgress) => void;
  preferredDirectory?: () => string | undefined;
  fast?: boolean;
  incremental?: boolean;
  refreshFiles?: boolean;
  skipPaths?: string[];
}

interface CachedDirectory {
  inode?: string;
  modifiedAt: number;
  entries: ScanEntry[];
}

interface RootDirectoryCache {
  rootInode?: string;
  dirs: Map<string, CachedDirectory>;
}

const VIRTUAL_ROOTS = new Set(['/proc', '/sys', '/dev']);
const MAX_DIRECTORIES = 8;
const BATCH_SIZE = 32;
const MAX_CACHED_ROOTS = 4;
const directoryCaches = new Map<string, RootDirectoryCache>();

function getDirectoryCache(rootPath: string, rootInode: string): RootDirectoryCache {
  let cache = directoryCaches.get(rootPath);
  if (!cache) {
    cache = { rootInode, dirs: new Map() };
    directoryCaches.set(rootPath, cache);
  } else {
    directoryCaches.delete(rootPath);
    directoryCaches.set(rootPath, cache);
    if (cache.rootInode && cache.rootInode !== rootInode) cache.dirs.clear();
    cache.rootInode = rootInode;
  }
  while (directoryCaches.size > MAX_CACHED_ROOTS) {
    const oldest = directoryCaches.keys().next().value;
    if (!oldest) break;
    directoryCaches.delete(oldest);
  }
  return cache;
}

export function invalidateDirectory(rootPath: string, directoryPath: string): void {
  directoryCaches.get(rootPath)?.dirs.delete(directoryPath);
}

function snapshotScanEntry(entry: ScanEntry): ScanEntry {
  const base = { path: entry.path, parentPath: entry.parentPath, name: entry.name, kind: entry.kind, modifiedAt: entry.modifiedAt };
  if (entry.kind === 'directory') {
    return { ...base, size: 0, allocatedBytes: 0, allocationKnown: true, inode: entry.inode, allocationFallbackCount: 0 };
  }
  return { ...base, size: entry.size, allocatedBytes: entry.allocatedBytes, allocationKnown: entry.allocationKnown };
}

function cacheDirectory(cache: RootDirectoryCache, result: ScanResult, parent: ScanEntry): void {
  // 条目被跳过或读取失败时，不能用不完整的子项列表代替下次枚举。
  if (parent.hasUnindexedChildren || parent.listing !== 'listed') {
    cache.dirs.delete(parent.path);
    return;
  }
  cache.dirs.set(parent.path, {
    inode: parent.inode,
    modifiedAt: parent.modifiedAt,
    entries: result.children.get(parent.path)!.map(child => snapshotScanEntry(result.entries.get(child)!))
  });
}

// 这些目录内部文件量极大且可重新生成，快速扫描只保留目录节点，完整扫描仍会展开。
const FAST_FOLD_NAMES = new Set([
  'node_modules', '.git', '.gradle', '.pub-cache', '.npm', '.yarn', '.pnpm-store',
  '.cache', '.dartServer', '.venvs', 'venvs', '.venv', 'venv', '__pycache__',
  'site-packages', '.m2', '.cargo', '.rustup', '.android', 'android-vm-build'
]);

const IMAGE_EXTENSIONS = new Set(['.png', '.apng', '.jpg', '.jpeg', '.jfif', '.jpe', '.pjp', '.pjpeg', '.jp2', '.jpf', '.jpx', '.j2k', '.webp', '.gif', '.bmp', '.svg', '.svgz', '.ico', '.cur', '.icns', '.dib', '.xbm', '.xpm', '.exr', '.hdr', '.xcf', '.heic', '.heif', '.avif', '.jxl', '.tif', '.tiff', '.psd', '.ai', '.eps', '.dds', '.tga', '.pnm', '.ppm', '.pgm', '.pbm', '.raw', '.cr2', '.cr3', '.nef', '.arw', '.dng', '.orf', '.raf', '.pef', '.srw', '.x3f']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.m4v', '.mkv', '.mov', '.qt', '.webm', '.avi', '.flv', '.wmv', '.asf', '.3gp', '.3g2', '.3gpp', '.3gpp2', '.mxf', '.m2v', '.h264', '.h265', '.hevc', '.mpg', '.mpeg', '.ogv', '.rm', '.rmvb', '.vob', '.mts', '.m2ts', '.m2t', '.mpe', '.f4v']);
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a', '.m4b', '.m4r', '.weba', '.aifc', '.au', '.snd', '.mp2', '.mpa', '.adts', '.alac', '.wv', '.aac', '.ogg', '.oga', '.opus', '.wma', '.amr', '.mid', '.midi', '.aiff', '.aif', '.ape', '.ac3', '.dts', '.mka', '.caf']);
const DOCUMENT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.rst', '.adoc', '.csv', '.tsv', '.pdf', '.doc', '.docx', '.docm', '.dot', '.dotx', '.dotm', '.xls', '.xlsx', '.xlt', '.xltx', '.xltm', '.xlsm', '.xlsb', '.ppt', '.pptx', '.pptm', '.pps', '.ppsx', '.ppsm', '.pot', '.potx', '.potm', '.odt', '.ott', '.ods', '.ots', '.otp', '.odg', '.odf', '.abw', '.vsd', '.vsdx', '.pages', '.numbers', '.keynote', '.ics', '.vtt', '.srt', '.ass', '.text', '.org', '.nfo', '.asciidoc', '.odp', '.rtf', '.epub', '.mobi', '.azw', '.azw3', '.djvu', '.xps', '.oxps', '.tex', '.wps', '.et', '.dps', '.fb2', '.chm']);
const ARCHIVE_EXTENSIONS = new Set(['.zip', '.zipx', '.rar', '.7z', '.tar', '.gz', '.gzip', '.bz', '.z', '.zstd', '.lzma', '.tlz', '.br', '.arc', '.ar', '.cpio', '.aar', '.whl', '.kmz', '.cbz', '.cbr', '.cb7', '.nupkg', '.tgz', '.bz2', '.tbz', '.tbz2', '.xz', '.txz', '.zst', '.tzst', '.lz', '.lz4', '.jar', '.war', '.ear', '.iso', '.dmg', '.img', '.cab', '.arj', '.lzh', '.lha', '.ace', '.uue', '.pk3', '.pak']);
const PACKAGE_EXTENSIONS = new Set(['.apk']);
const SOURCE_EXTENSIONS = new Set(['.ts', '.cts', '.html', '.htm', '.xhtml', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.pyi', '.java', '.kt', '.kts', '.go', '.rs', '.c', '.h', '.cpp', '.cc', '.cxx', '.cs', '.swift', '.dart', '.rb', '.php', '.sh', '.bash', '.zsh', '.vue', '.svelte', '.astro', '.sql', '.lua', '.r', '.jl', '.pl', '.ex', '.exs', '.erl', '.hs', '.ml', '.mli', '.clj', '.cljs', '.scala', '.groovy', '.gradle', '.bat', '.cmd', '.ps1', '.vbs', '.css', '.scss', '.sass', '.less', '.styl', '.graphql', '.gql', '.proto', '.thrift', '.zig', '.nim', '.v']);
const CONFIG_EXTENSIONS = new Set(['.json', '.jsonc', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.xml', '.xsl', '.xslt', '.plist', '.properties', '.conf', '.config', '.editorconfig', '.lock', '.sum']);

export function classify(name: string, pathname: string, kind: EntryKind): { category: string; purpose: string } {
  const lowerName = name.toLowerCase();
  const lowerPath = pathname.toLowerCase();
  const extension = path.extname(lowerName);

  if (kind === 'directory') {
    if (lowerName === 'node_modules' || lowerName === 'vendor' || lowerName === '.gradle' || lowerName === '.m2') {
      return { category: 'dependency', purpose: '依赖或构建缓存目录，通常由包管理器或构建工具生成。' };
    }
    if (lowerName === 'build' || lowerName === 'dist' || lowerName === 'target' || lowerName === 'out') {
      return { category: 'build', purpose: '常见的构建输出目录，内容可能可由项目重新生成。' };
    }
    if (lowerName === '.git') {
      return { category: 'repository', purpose: 'Git 版本控制数据目录。' };
    }
    if (lowerName === '.cache' || lowerName === 'cache' || lowerName === 'caches') {
      return { category: 'cache', purpose: '名称表明这是缓存目录；删除前应确认应用可以重新生成内容。' };
    }
    if (lowerName === 'logs' || lowerName === 'log') {
      return { category: 'logs', purpose: '名称表明这是日志目录。' };
    }
    return { category: 'folder', purpose: '目录；用途需结合其中的文件与项目结构判断。' };
  }

  if (kind === 'symlink') {
    return { category: 'link', purpose: '符号链接；扫描器不会跟随链接读取目标。' };
  }
  if (SOURCE_EXTENSIONS.has(extension) || (extension === '.mts' && lowerName.endsWith('.d.mts'))) {
    return { category: 'source', purpose: '源代码文件；具体职责需查看文件内容和引用关系。' };
  }
  if (CONFIG_EXTENSIONS.has(extension) || lowerName === '.env') {
    return { category: 'config', purpose: '配置或数据描述文件；请先检查内容再修改。' };
  }
  if (DOCUMENT_EXTENSIONS.has(extension)) {
    return { category: 'document', purpose: '文档文件；可点开查看文字内容或文档结构。' };
  }
  if (PACKAGE_EXTENSIONS.has(extension)) {
    return { category: 'package', purpose: 'Android 安装包（APK）文件。' };
  }
  if (ARCHIVE_EXTENSIONS.has(extension)) {
    return { category: 'archive', purpose: '归档或磁盘映像；支持的格式可浏览目录和内部文件。' };
  }
  if (IMAGE_EXTENSIONS.has(extension)) {
    return { category: 'image', purpose: '图像文件，预览效果取决于图片编码。' };
  }
  if (VIDEO_EXTENSIONS.has(extension)) {
    return { category: 'video', purpose: '视频文件，播放需要设备支持对应编码。' };
  }
  if (AUDIO_EXTENSIONS.has(extension)) {
    return { category: 'audio', purpose: '音频文件，播放需要设备支持对应编码。' };
  }
  if (['.db', '.sqlite', '.sqlite3'].includes(extension)) {
    return { category: 'database', purpose: '数据库文件；不要在不了解其用途时移动或删除。' };
  }
  if (extension === '.log' || lowerPath.includes('/logs/')) {
    return { category: 'logs', purpose: '日志文件；通常记录程序运行信息。' };
  }
  if (lowerPath.includes('/.cache/') || lowerPath.includes('/cache/')) {
    return { category: 'cache', purpose: '路径位于缓存目录；内容可能可由应用重新生成。' };
  }
  return { category: 'other', purpose: '未识别的文件类型，可尝试查看文本或原始字节。' };
}

export function foldForFastScan(entry: ScanEntry): boolean {
  if (entry.kind !== 'directory' || !FAST_FOLD_NAMES.has(entry.name)) return false;
  entry.listing = 'folded';
  entry.folded = true;
  entry.revision = 1;
  return true;
}

function bytes(value: bigint): number {
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return Number(value > max ? max : value);
}

function allocatedSize(stat: BigIntStats): { allocatedBytes: number; allocationKnown: boolean } {
  const fileSize = bytes(stat.size);
  const blocks = stat.blocks;
  if (typeof blocks === 'bigint' && (blocks > 0n || stat.size === 0n)) {
    return { allocatedBytes: bytes(blocks * 512n), allocationKnown: true };
  }
  return { allocatedBytes: fileSize, allocationKnown: false };
}

export async function isManagedTrashDirectory(directoryPath: string): Promise<boolean> {
  try {
    const markerPath = path.join(directoryPath, TRASH_MARKER);
    const markerStat = await lstat(markerPath);
    if (!markerStat.isFile() || markerStat.size > 4096) return false;
    const marker = JSON.parse(await readFile(markerPath, 'utf8')) as { pluginId?: unknown; version?: unknown };
    return isPluginMarkerId(marker.pluginId) && marker.version === 1;
  } catch {
    return false;
  }
}

export function entryFromStat(pathname: string, parentPath: string, stat: BigIntStats): ScanEntry | undefined {
  const kind = stat.isDirectory() ? 'directory' : stat.isSymbolicLink() ? 'symlink' : stat.isFile() ? 'file' : null;
  if (!kind) return;
  const allocation = kind === 'directory' ? null : allocatedSize(stat);
  return {
    path: pathname, name: path.basename(pathname), parentPath, kind,
    size: allocation ? bytes(stat.size) : 0,
    allocatedBytes: allocation?.allocatedBytes ?? 0, allocationKnown: allocation?.allocationKnown ?? true,
    modifiedAt: Number(stat.mtimeMs),
    ...(kind === 'directory' ? { inode: String(stat.ino), allocationFallbackCount: 0 } : {})
  };
}

async function processQueue(result: ScanResult, rootEntry: ScanEntry, queue: ScanEntry[], options: ScanOptions): Promise<void> {
  const { entries, children, progress, errors, trashDirectories } = result;
  const rootStat = await lstat(result.rootPath, { bigint: true });
  const rootDev = rootStat.dev;
  if (!rootEntry.inode) {
    rootEntry.inode = String(rootStat.ino);
    rootEntry.modifiedAt = Number(rootStat.mtimeMs);
  }
  const skipPaths = new Set((options.skipPaths || []).map((item) => path.resolve(item)));
  const cache = options.incremental ? getDirectoryCache(result.rootPath, String(rootStat.ino)) : null;
  if (cache) {
    for (const item of skipPaths) cache.dirs.delete(path.dirname(item));
  }
  let cursor = 0;
  const cancelled = () => {
    if (options.shouldCancel?.()) result.cancelled = true;
    return result.cancelled;
  };

  const report = (): void => options.onProgress?.({ ...progress });
  const recordError = (pathname: string, error: unknown): void => {
    progress.errorCount += 1;
    if (errors.length < 100) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${pathname}: ${message}`);
    }
  };

  async function inspect(parent: ScanEntry, name: string): Promise<ScanEntry | undefined> {
    const pathname = parent.path === '/' ? '/' + name : parent.path + '/' + name;
    if (VIRTUAL_ROOTS.has(pathname) || skipPaths.has(pathname)) {
      progress.skippedCount++;
      return;
    }
    let stat: BigIntStats;
    try {
      stat = await lstat(pathname, { bigint: true });
    } catch (error) {
      recordError(pathname, error);
      return;
    }
    // 不跨文件系统边界：手机共享存储与未挂载进容器的工作区目录不纳入容器扫描。
    if (stat.dev !== rootDev) {
      progress.skippedCount++;
      return;
    }
    const entry = entryFromStat(pathname, parent.path, stat);
    if (!entry) {
      progress.skippedCount++;
      return;
    }
    if (entry.kind === 'directory' && name === TRASH_DIRECTORY && await isManagedTrashDirectory(pathname)) {
      trashDirectories.push(pathname);
      progress.skippedCount++;
      return;
    }
    return entry;
  }

  let schedule: () => void;
  function commitEntries(parent: ScanEntry, batch: Array<ScanEntry | undefined>): void {
    // 同步提交整批及其祖先增量，避免页面读到子项已出现、父级仍为旧值的快照。
    const siblings = children.get(parent.path)!;
    let size = 0, allocated = 0, fallback = 0;
    for (const entry of batch) {
      if (!entry) {
        parent.hasUnindexedChildren = true;
        continue;
      }
      if (entries.has(entry.path)) continue;
      entries.set(entry.path, entry);
      siblings.push(entry.path);
      progress.scannedEntries++;
      if (entry.kind === 'directory') {
        progress.directoryCount++;
        children.set(entry.path, []);
        if (options.fast && foldForFastScan(entry)) {
          progress.foldedCount++;
        } else {
          entry.listing = 'queued';
          entry.folded = false;
          entry.revision = 0;
          queue.push(entry);
        }
      } else {
        progress.fileCount++;
        size += entry.size;
        allocated += entry.allocatedBytes;
        if (!entry.allocationKnown) fallback++;
      }
    }
    progress.currentPath = parent.path;
    progress.logicalBytes += size;
    progress.allocatedBytes += allocated;
    progress.allocationFallbackCount += fallback;
    let ancestor: ScanEntry | undefined = parent;
    while (ancestor) {
      ancestor.size += size;
      ancestor.allocatedBytes += allocated;
      ancestor.allocationFallbackCount = (ancestor.allocationFallbackCount ?? 0) + fallback;
      if (fallback) ancestor.allocationKnown = false;
      ancestor.revision = (ancestor.revision ?? 0) + 1;
      ancestor = ancestor.parentPath ? entries.get(ancestor.parentPath) : undefined;
    }
    report();
    schedule();
  }

  async function indexBatch(parent: ScanEntry, names: string[]): Promise<void> {
    const batch = await Promise.all(names.map(name => inspect(parent, name)));
    if (cancelled()) return;
    commitEntries(parent, batch);
  }

  function markDirectoryListed(parent: ScanEntry): void {
    parent.listing = 'listed';
    if (parent.folded) {
      parent.folded = false;
      if (progress.foldedCount > 0) progress.foldedCount -= 1;
    }
  }

  async function scanOne(parent: ScanEntry): Promise<void> {
    parent.listing = 'reading';
    try {
      let snapshot: CachedDirectory | undefined;
      if (cache) {
        const dirStat = parent === rootEntry ? rootStat : await lstat(parent.path, { bigint: true });
        if (!dirStat.isDirectory() || dirStat.dev !== rootDev) {
          recordError(parent.path, new Error('目录已不存在或不在当前文件系统'));
          parent.listing = 'failed';
          return;
        }
        parent.inode = String(dirStat.ino);
        parent.modifiedAt = Number(dirStat.mtimeMs);
        // 原地修改文件不改变父目录时间，手动完整扫描和展开时必须重新取文件元数据。
        const cached = options.refreshFiles ? undefined : cache.dirs.get(parent.path);
        if (cached && cached.inode === parent.inode && cached.modifiedAt === parent.modifiedAt) snapshot = cached;
      }
      if (snapshot) {
        if (!cancelled()) {
          commitEntries(parent, snapshot.entries.map(entry => ({ ...entry })));
          markDirectoryListed(parent);
        }
        return;
      }
      if (parent === rootEntry) {
        // 根目录可能很宽；首批无需等待所有名称枚举完成。
        const dir = await opendir(parent.path, { bufferSize: 128 });
        let batch: string[] = [];
        for await (const item of dir) {
          if (cancelled()) return;
          batch.push(item.name);
          if (batch.length >= BATCH_SIZE) {
            await indexBatch(parent, batch);
            batch = [];
          }
        }
        if (batch.length && !cancelled()) await indexBatch(parent, batch);
      } else {
        const names = await readdir(parent.path);
        for (let i = 0; i < names.length && !cancelled(); i += BATCH_SIZE) {
          await indexBatch(parent, names.slice(i, i + BATCH_SIZE));
        }
      }
      if (!cancelled()) {
        markDirectoryListed(parent);
        if (cache) cacheDirectory(cache, result, parent);
      } else if (cache) {
        cache.dirs.delete(parent.path);
      }
    } catch (error) {
      if (!(error as NodeJS.ErrnoException).syscall) throw error;
      recordError(parent.path, error);
      parent.listing = 'failed';
      cache?.dirs.delete(parent.path);
    } finally {
      parent.revision = (parent.revision ?? 0) + 1;
    }
  }

  let active = 0;
  await new Promise<void>((resolve, reject) => {
    function finished() {
      active--;
      schedule();
    }
    schedule = () => {
      while (active < MAX_DIRECTORIES && cursor < queue.length && !cancelled()) {
        const preferred = options.preferredDirectory?.();
        const next = preferred && entries.get(preferred);
        const dir = next && next.listing === 'queued' ? next : queue[cursor++];
        // 优先处理过的目录仍在原队列中，游标追上时不能再次遍历。
        if (dir.listing !== 'queued') continue;
        active++;
        void scanOne(dir).then(finished, error => {
          result.cancelled = true;
          reject(error);
        });
      }
      if (active === 0) resolve();
    };
    schedule();
  });
  if (cache && !options.fast && !result.cancelled) {
    for (const key of cache.dirs.keys()) {
      const entry = entries.get(key);
      if (!entry || entry.kind !== 'directory') cache.dirs.delete(key);
    }
  }
  report();
}

export function seedDirectoryCache(result: ScanResult): void {
  const rootEntry = result.entries.get(result.rootPath);
  if (!rootEntry?.inode) return;
  const cache = getDirectoryCache(result.rootPath, rootEntry.inode);
  cache.dirs.clear();
  for (const trash of result.trashDirectories) {
    const parent = result.entries.get(path.dirname(trash));
    if (parent) parent.hasUnindexedChildren = true;
  }
  for (const entry of result.entries.values()) {
    if (entry.kind === 'directory' && entry.inode && entry.path !== '/') cacheDirectory(cache, result, entry);
  }
}

export async function scanDirectory(rootPath: string, options: ScanOptions = {}): Promise<ScanResult> {
  const root = path.resolve(rootPath);
  const entries = new Map<string, ScanEntry>();
  const children = new Map<string, string[]>();
  const trashDirectories: string[] = [];
  const errors: string[] = [];
  const progress: ScanProgress = {
    scannedEntries: 0,
    fileCount: 0,
    directoryCount: 0,
    logicalBytes: 0,
    allocatedBytes: 0,
    allocationFallbackCount: 0,
    errorCount: 0,
    skippedCount: 0,
    foldedCount: 0,
    currentPath: root
  };
  const result: ScanResult = { rootPath: root, entries, children, trashDirectories, progress, errors, cancelled: false };
  const rootEntry: ScanEntry = {
    path: root, parentPath: null, name: path.basename(root) || root, kind: 'directory',
    size: 0, allocatedBytes: 0, allocationKnown: true, modifiedAt: 0, listing: 'queued', revision: 0
  };
  entries.set(root, rootEntry);
  children.set(root, []);
  options.onReady?.(result);
  await processQueue(result, rootEntry, [rootEntry], options);
  return result;
}

// 在现有快速扫描结果上只展开折叠目录，已索引的其他部分保持不变。
export async function expandFoldedDirectories(result: ScanResult, options: ScanOptions = {}): Promise<ScanResult> {
  const folded: ScanEntry[] = [];
  for (const entry of result.entries.values()) {
    if (entry.folded) folded.push(entry);
  }
  if (!folded.length) return result;
  const rootEntry = result.entries.get(result.rootPath);
  if (!rootEntry) throw new Error('扫描根目录不存在。');
  result.cancelled = false;
  for (const dir of folded) {
    dir.listing = 'queued';
    dir.revision = (dir.revision ?? 0) + 1;
  }
  await processQueue(result, rootEntry, folded, { ...options, fast: false });
  return result;
}
