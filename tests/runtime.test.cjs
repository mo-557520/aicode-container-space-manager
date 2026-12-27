const assert = require('node:assert/strict');
const { existsSync: fsExists } = require('node:fs');
const { mkdtemp, mkdir, readFile, realpath, rm, stat, symlink, utimes, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const notesFile = path.join(os.tmpdir(), `container-space-manager-notes-${process.pid}.json`);
const snapshotFile = path.join(os.tmpdir(), `container-space-manager-scan-${process.pid}.json.gz`);
const chatFile = path.join(os.tmpdir(), `container-space-manager-chat-${process.pid}.json`);
process.env.CONTAINER_SPACE_NOTES_FILE = notesFile;
process.env.CONTAINER_SPACE_SCAN_SNAPSHOT_FILE = snapshotFile;
process.env.CONTAINER_SPACE_CHAT_FILE = chatFile;
process.env.CONTAINER_SPACE_GUIDE_FILE = path.join(os.tmpdir(), `container-space-manager-guide-${process.pid}.json`);
const { afterEach, test } = require('node:test');
const { deflateRawSync, deflateSync, gzipSync } = require('node:zlib');

const rootDirectory = path.dirname(__dirname);
const { scanDirectory, PLUGIN_ID, TRASH_DIRECTORY, TRASH_MARKER } = require(path.join(rootDirectory, 'dist/runtime/scanner.js'));
const { handlers, isWorkspaceScanRoot } = require(path.join(rootDirectory, 'dist/runtime/service.js'));
const temporaryDirectories = [];

async function createTemporaryRoot() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'container-space-manager-test-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function scanRoot(root, extra = {}) {
  const realRoot = await realpath(root);
  await handlers['ui.scan.start']({ rootPath: realRoot, ...extra });
  return waitForScan();
}

async function waitForScan() {
  let status;
  for (let index = 0; index < 200; index += 1) {
    status = await handlers['ui.scan.current']({});
    if (status.state !== 'running') return status;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Scan did not complete for ${status.rootPath}`);
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

test('scan aggregates nested logical and allocated sizes', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, '项目', 'src'), { recursive: true });
  await writeFile(path.join(root, '项目', 'src', 'main.ts'), '123456');
  await writeFile(path.join(root, 'README.md'), 'hello');
  const result = await scanDirectory(root);
  assert.equal(result.entries.get(path.join(root, '项目'))?.size, 6);
  assert.equal(result.entries.get(path.join(root, '项目', 'src'))?.size, 6);
  assert.equal(result.entries.get(root)?.size, 11);
  assert.equal(result.progress.fileCount, 2);
  assert.equal(result.progress.directoryCount, 2);
});

test('scans directories with more than the host list page limit', async () => {
  const root = await createTemporaryRoot();
  const directory = path.join(root, 'many');
  await mkdir(directory);
  await Promise.all(Array.from({ length: 520 }, (_, index) => writeFile(path.join(directory, `file-${index}.txt`), 'x')));
  const result = await scanDirectory(root);
  const children = result.children.get(directory) || [];
  assert.equal(children.length, 520);
  assert.equal(result.progress.fileCount, 520);
  assert.equal(result.entries.get(directory)?.size, 520);
});

test('symbolic links are recorded but never traversed', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, 'source'));
  await writeFile(path.join(root, 'source', 'payload.txt'), 'payload');
  await symlink(path.join(root, 'source'), path.join(root, 'source-link'));
  const result = await scanDirectory(root);
  assert.equal(result.entries.get(path.join(root, 'source-link'))?.kind, 'symlink');
  assert.equal(result.entries.has(path.join(root, 'source-link', 'payload.txt')), false);
});

test('scan cancellation returns partial data', async () => {
  const root = await createTemporaryRoot();
  await writeFile(path.join(root, 'a.txt'), 'a');
  const result = await scanDirectory(root, { shouldCancel: () => true });
  assert.equal(result.cancelled, true);
  assert.equal(result.entries.size, 1);
});

test('unmanaged recycle directories remain visible', async () => {
  const root = await createTemporaryRoot();
  const trash = path.join(root, TRASH_DIRECTORY);
  await mkdir(trash);
  await writeFile(path.join(trash, TRASH_MARKER), JSON.stringify({ pluginId: 'someone.else', version: 1 }));
  const result = await scanDirectory(root);
  assert.equal(result.trashDirectories.length, 0);
  assert.ok(result.entries.has(trash));
});

test('legacy publisher trash markers remain managed', async () => {
  const root = await createTemporaryRoot();
  const trash = path.join(root, TRASH_DIRECTORY);
  await mkdir(trash);
  await writeFile(path.join(trash, TRASH_MARKER), JSON.stringify({ pluginId: 'wxichen.container-space-manager', version: 1 }));
  const result = await scanDirectory(root);
  assert.deepEqual(result.trashDirectories, [trash]);
  assert.equal(result.entries.has(trash), false);
});

test('managed trash move, listing, restore, and permanent purge work', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, 'nested'));
  const file = path.join(root, 'nested', 'note.txt');
  await writeFile(file, 'keep me');
  let status = await scanRoot(root);
  assert.equal(status.state, 'completed');
  const trashed = await handlers['ui.files.trash']({ path: file });
  const itemPath = path.join(root, 'nested', TRASH_DIRECTORY, `${trashed.id}.item`);
  assert.equal((await readFile(itemPath, 'utf8')), 'keep me');
  const listed = await handlers['ui.trash.list']({});
  assert.equal(listed.total, 1);
  assert.equal(listed.items[0].name, 'note.txt');
  assert.ok(Number(listed.items[0].modifiedAt) > 0);
  assert.equal(listed.items[0].category, 'document');
  assert.ok(String(listed.items[0].purpose || '').length > 0);
  status = await scanRoot(root);
  await handlers['ui.trash.restore']({ id: trashed.id });
  assert.equal(await readFile(file, 'utf8'), 'keep me');
  status = await scanRoot(root);
  await handlers['ui.files.trash']({ path: file });
  const purgedList = await handlers['ui.trash.list']({});
  assert.equal(purgedList.total, 1);
  await handlers['ui.trash.purge']({ id: purgedList.items[0].id });
  await assert.rejects(readFile(file, 'utf8'));
  assert.equal((await handlers['ui.trash.list']({})).total, 0);
});

test('files copy duplicates files and directories with unique names inside the scan root', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, 'source', 'nested'), { recursive: true });
  await mkdir(path.join(root, 'dest'));
  await writeFile(path.join(root, 'source', 'nested', 'a.txt'), 'hello copy');
  await writeFile(path.join(root, 'single.txt'), 'single');
  await scanRoot(root);
  const copiedFile = await handlers['ui.files.copy']({ path: path.join(root, 'single.txt'), destinationPath: path.join(root, 'dest', 'single.txt') });
  assert.equal(copiedFile.to, path.join(root, 'dest', 'single.txt'));
  assert.equal(await readFile(path.join(root, 'dest', 'single.txt'), 'utf8'), 'single');
  const copiedDir = await handlers['ui.files.copy']({ path: path.join(root, 'source'), destinationPath: path.join(root, 'dest', 'source') });
  assert.equal(copiedDir.to, path.join(root, 'dest', 'source'));
  assert.equal(await readFile(path.join(root, 'dest', 'source', 'nested', 'a.txt'), 'utf8'), 'hello copy');
  const uniqueFile = await handlers['ui.files.copy']({ path: path.join(root, 'single.txt'), destinationPath: path.join(root, 'dest', 'single.txt'), renameIfExists: true });
  assert.equal(uniqueFile.to, path.join(root, 'dest', 'single (1).txt'));
  assert.equal(await readFile(path.join(root, 'dest', 'single (1).txt'), 'utf8'), 'single');
  const uniqueDir = await handlers['ui.files.copy']({ path: path.join(root, 'source'), destinationPath: path.join(root, 'dest', 'source'), renameIfExists: true });
  assert.equal(uniqueDir.to, path.join(root, 'dest', 'source (1)'));
  await assert.rejects(handlers['ui.files.copy']({ path: path.join(root, 'single.txt'), destinationPath: path.join(root, 'dest', 'single.txt') }), /目标路径已存在/);
  await assert.rejects(handlers['ui.files.copy']({ path: path.join(root, 'source'), destinationPath: path.join(root, 'source', 'inside') }), /自身内部/);
  await assert.rejects(handlers['ui.files.copy']({ path: path.join(root, 'single.txt'), destinationPath: path.join(root, 'missing', 'single.txt') }), /ENOENT|目标父目录|不在当前扫描|路径/);
  await handlers['ui.scan.refreshDirectory']({ directoryPath: path.join(root, 'dest'), force: true });
  const listed = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'dest') });
  assert.deepEqual(listed.items.map(item => item.name).sort(), ['single (1).txt', 'single.txt', 'source', 'source (1)'] .sort());
});

test('trash and restore update only the affected paths even directly under the scan root', async (t) => {
  const root = await realpath(await createTemporaryRoot());
  const folder = path.join(root, 'folder');
  const unrelated = path.join(root, 'unrelated');
  const file = path.join(root, 'single.txt');
  await mkdir(path.join(folder, 'nested'), { recursive: true });
  await mkdir(unrelated);
  await writeFile(path.join(unrelated, 'keep.txt'), 'stay');
  await writeFile(path.join(folder, 'nested', 'photo.jpg'), 'image');
  await writeFile(file, 'abc');
  const initial = await scanRoot(root);
  const search = async query => (await handlers['ui.scan.files']({ mode: 'search', query })).total;
  const fs = require('node:fs/promises');
  const reads = [];
  for (const method of ['opendir', 'readdir']) {
    const original = fs[method];
    t.mock.method(fs, method, (...args) => { reads.push(args[0]); return original(...args); });
  }
  const item = await handlers['ui.files.trash']({ path: file });
  assert.equal(await search('single.txt'), 0);
  assert.equal((await handlers['ui.home']({})).counts.totalBytes, 9);
  await handlers['ui.trash.restore']({ id: item.id });
  assert.equal(await search('single.txt'), 1);
  assert.equal((await handlers['ui.home']({})).counts.totalBytes, 12);
  const purge = await handlers['ui.files.trash']({ path: file });
  await handlers['ui.trash.purge']({ id: purge.id });
  assert.equal(await search('single.txt'), 0);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(reads, []);
  const dir = await handlers['ui.files.trash']({ path: folder });
  assert.equal(await search('photo.jpg'), 0);
  const removed = await handlers['ui.scan.current']({});
  assert.equal(removed.progress.directoryCount, 1);
  assert.equal(removed.progress.logicalBytes, 4);
  await handlers['ui.trash.restore']({ id: dir.id });
  assert.equal(await search('photo.jpg'), 1);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual(reads, [folder, path.join(folder, 'nested')]);
  const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: root });
  assert.equal(listing.items.find(x => x.path === folder).size, 5);
  assert.equal(listing.status.jobId, initial.jobId);
  assert.equal(listing.status.state, 'completed');
  assert.equal(listing.status.progress.logicalBytes, 9);
  assert.equal(listing.status.progress.fileCount, 2);
  assert.equal(listing.status.progress.directoryCount, 3);
  assert.equal(listing.status.progress.scannedEntries, 5);
  assert.ok(listing.status.indexRevision > initial.indexRevision);
  assert.equal((await handlers['ui.trash.list']({})).total, 0);
});

test('a directory containing only managed trash is not an empty cleanup candidate', async () => {
  const root = await createTemporaryRoot();
  const folder = path.join(root, 'folder');
  const file = path.join(folder, 'keep.txt');
  await mkdir(folder);
  await writeFile(file, 'keep');
  await scanRoot(root);
  const item = await handlers['ui.files.trash']({ path: file });
  assert.equal((await handlers['ui.home']({})).counts.emptyDirs, 0);
  await scanRoot(root);
  assert.equal((await handlers['ui.scan.files']({ mode: 'empty' })).total, 0);
  await handlers['ui.trash.restore']({ id: item.id });
  assert.equal(await readFile(file, 'utf8'), 'keep');
});

test('unreadable children block empty cleanup and are rechecked on the next quick scan', async t => {
  const root = await createTemporaryRoot();
  const dir = path.join(root, 'documents');
  const file = path.join(dir, 'keep.txt');
  await mkdir(dir);
  await writeFile(file, 'keep');
  const fs = require('node:fs/promises');
  const original = fs.lstat;
  const failingStat = t.mock.method(fs, 'lstat', async (pathname, ...args) => {
    if (pathname === file) throw new Error('unreadable');
    return original(pathname, ...args);
  });
  const first = await scanRoot(root, { fast: true });
  assert.equal(first.progress.errorCount, 1);
  assert.equal((await handlers['ui.scan.files']({ mode: 'empty' })).total, 0);
  failingStat.mock.restore();
  const second = await scanRoot(root, { fast: true });
  assert.equal(second.progress.errorCount, 0);
  assert.equal(second.progress.logicalBytes, 4);
});

test('external edits update the same job, home cache and ancestor sizes', async () => {
  const root = await realpath(await createTemporaryRoot());
  const folder = path.join(root, 'files');
  await mkdir(folder);
  const file = path.join(folder, 'live.txt');
  await writeFile(file, 'abc');
  const initial = await scanRoot(root);
  assert.equal((await handlers['ui.home']({})).counts.totalBytes, 3);
  async function checkSize(size) {
    for (let i = 0; i < 80; i++) {
      const home = await handlers['ui.home']({});
      if (home.counts.totalBytes === size) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: root });
    assert.equal(listing.status.jobId, initial.jobId);
    assert.equal(listing.items[0].size, size);
    assert.equal((await handlers['ui.home']({})).counts.totalBytes, size);
  }
  await writeFile(file, 'abcde');
  await checkSize(5);
  await rm(file);
  await checkSize(0);
  await writeFile(file, 'xyz');
  await checkSize(3);
});

test('refreshDirectory detects external deletion and addition for the visible directory', async () => {
  const root = await realpath(await createTemporaryRoot());
  const folder = path.join(root, 'folder');
  await mkdir(folder);
  const a = path.join(folder, 'a.txt');
  const b = path.join(folder, 'b.txt');
  await writeFile(a, 'abc');
  const initial = await scanRoot(root);
  assert.equal((await handlers['ui.scan.files']({ mode: 'directory', directoryPath: folder })).items.length, 1);

  await rm(a);
  await handlers['ui.scan.refreshDirectory']({ jobId: initial.jobId, directoryPath: folder });
  const afterRemove = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: folder });
  assert.equal(afterRemove.items.length, 0);
  assert.equal(afterRemove.status.progress.fileCount, 0);
  assert.ok(afterRemove.status.indexRevision > initial.indexRevision);

  await writeFile(b, 'hello');
  await handlers['ui.scan.refreshDirectory']({ jobId: initial.jobId, directoryPath: folder });
  const afterAdd = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: folder });
  assert.equal(afterAdd.items.length, 1);
  assert.equal(afterAdd.items[0].name, 'b.txt');
  assert.equal(afterAdd.status.progress.fileCount, 1);
  await writeFile(b, 'hello world');
  const forced = await handlers['ui.scan.refreshDirectory']({ jobId: initial.jobId, directoryPath: folder, force: true });
  assert.equal(forced.changed, true);
  const afterModify = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: folder });
  assert.equal(afterModify.items[0].size, 11);
  assert.equal((await handlers['ui.scan.current']({})).jobId, initial.jobId);
});

test('forced refresh in a wide directory prioritizes changed names over unchanged siblings', async t => {
  const root = await createTemporaryRoot();
  const fs = require('node:fs');
  t.mock.method(fs, 'watch', () => { throw new Error('watch unavailable'); });
  await Promise.all(Array.from({ length: 513 }, (_, index) => writeFile(path.join(root, `old-${index}`), 'a')));
  const status = await scanRoot(root);
  await writeFile(path.join(root, 'new.txt'), 'bc');
  const refreshed = await handlers['ui.scan.refreshDirectory']({ jobId: status.jobId, directoryPath: root, force: true });
  assert.equal(refreshed.changed, true);
  assert.equal((await handlers['ui.scan.current']({})).progress.logicalBytes, 515);
});

test('mutations reject unscanned paths and scan roots', async () => {
  const root = await createTemporaryRoot();
  const other = await createTemporaryRoot();
  const outside = path.join(other, 'outside.txt');
  await writeFile(outside, 'untouched');
  await scanRoot(root);
  await assert.rejects(handlers['ui.files.trash']({ path: outside }), /当前扫描结果/);
  await assert.rejects(handlers['ui.files.trash']({ path: root }), /扫描根目录不可修改/);
  assert.equal(await readFile(outside, 'utf8'), 'untouched');
});

test('moving through a symbolic link cannot escape the scanned root', async () => {
  const root = await createTemporaryRoot();
  await writeFile(path.join(root, 'source.txt'), 'safe');
  const outside = await createTemporaryRoot();
  await symlink(outside, path.join(root, 'alias'));
  await scanRoot(root);
  await assert.rejects(handlers['ui.files.move']({ path: path.join(root, 'source.txt'), destinationPath: path.join(root, 'alias', 'renamed.txt') }), /目标路径必须位于扫描根目录内/);
  assert.equal(await readFile(path.join(root, 'source.txt'), 'utf8'), 'safe');
});

test('moving a file into another directory succeeds and same path is rejected', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, 'dest'));
  const source = path.join(root, 'source.txt');
  const destination = path.join(root, 'dest', 'source.txt');
  await writeFile(source, 'move me');
  await scanRoot(root);
  await assert.rejects(handlers['ui.files.move']({ path: source, destinationPath: source }), /目标路径与源路径相同/);
  await handlers['ui.files.move']({ path: source, destinationPath: destination });
  await assert.rejects(readFile(source), /ENOENT/);
  assert.equal(await readFile(destination, 'utf8'), 'move me');
  await handlers['ui.scan.refreshDirectory']({ directoryPath: path.join(root, 'dest'), force: true });
  const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'dest') });
  assert.equal(listing.items.some(item => item.name === 'source.txt'), true);
});

test('running and cancelled scans expose a read-only root immediately', async () => {
  const root = await realpath(await createTemporaryRoot());
  const file = path.join(root, 'keep.txt');
  await writeFile(file, 'keep');
  const { jobId } = await handlers['ui.scan.start']({ rootPath: root });
  let status = await handlers['ui.scan.status']({ jobId });
  assert.equal(status.state, 'running');
  const view = await handlers['ui.scan.view']({ jobId });
  assert.equal(view.status.incomplete, true);
  assert.equal(view.list.total, view.overview.total);
  const unchanged = await handlers['ui.scan.view']({ jobId, revision: view.revision });
  assert.equal(unchanged.status.state, 'running');
  assert.equal(unchanged.list, undefined);
  assert.equal(unchanged.overview, undefined);

  const checkReadOnly = async (reason) => {
    const list = await handlers['ui.scan.list']({ jobId });
    const overview = await handlers['ui.scan.overview']({ jobId });
    assert.equal(list.directoryPath, root);
    assert.ok(Array.isArray(list.items) && Array.isArray(overview.items));
    assert.equal(overview.total, list.total);
    await assert.rejects(handlers['ui.files.trash']({ path: file }), reason);
    await assert.rejects(handlers['ui.files.preview']({ path: file }), reason);
    await assert.rejects(handlers['ui.files.readChunk']({ path: file, offset: 0, length: 16 }), reason);
    await assert.rejects(handlers['ui.files.documentView']({ path: file }), reason);
    await assert.rejects(handlers['ui.files.archiveView']({ path: file }), reason);
    await assert.rejects(handlers['ui.files.archiveEntry']({ path: file, name: 'missing.txt' }), reason);
    await assert.rejects(handlers['ui.files.create']({ parentPath: root, name: 'blocked.txt', kind: 'file' }), reason);
  };
  await checkReadOnly(/扫描仍在进行/);
  await handlers['ui.scan.cancel']({ jobId });
  const timeout = AbortSignal.timeout(5000);
  while (status.state === 'running' && !timeout.aborted) {
    await new Promise((resolve) => setImmediate(resolve));
    status = await handlers['ui.scan.status']({ jobId });
  }
  assert.equal(status.state, 'cancelled');
  assert.equal(status.incomplete, true);
  await checkReadOnly(/扫描已取消/);
  const final = await handlers['ui.scan.view']({ jobId, revision: view.revision });
  assert.equal(final.status.state, 'cancelled');
  assert.ok(final.list && final.overview);
  assert.equal(await readFile(file, 'utf8'), 'keep');
});

test('onReady exposes the live index and each ancestor includes the first nested file before completion', async () => {
  const root = await createTemporaryRoot();
  const project = path.join(root, '项目');
  const src = path.join(project, 'src');
  const ancestors = [root, project, src];
  await mkdir(path.join(src, 'later'), { recursive: true });
  await writeFile(path.join(src, 'first.txt'), 'abc');
  await writeFile(path.join(src, 'later', 'second.txt'), 'defgh');

  for (const cancel of [false, true]) {
    let live, first;
    const totals = () => ancestors.map((directory) => {
      const entry = live.entries.get(directory);
      return [entry.size, entry.allocatedBytes];
    });
    const pending = scanDirectory(root, {
      onReady(result) { live = result; },
      onProgress(progress) {
        if (progress.fileCount && !first) first = { ...progress, totals: totals() };
      },
      shouldCancel: () => cancel && Boolean(first)
    });
    assert.equal(live?.rootPath, root);
    assert.equal(live.entries.get(root).size, 0);
    assert.deepEqual(live.children.get(root), []);
    const result = await pending;
    assert.equal(result, live);
    assert.equal(first?.logicalBytes, 3);
    assert.deepEqual(first.totals, ancestors.map(() => [3, first.allocatedBytes]));
    assert.equal(result.cancelled, cancel);
    assert.equal(result.progress.fileCount, cancel ? 1 : 2);
    assert.equal(result.progress.logicalBytes, cancel ? 3 : 8);
    assert.deepEqual(totals(), ancestors.map(() => [result.progress.logicalBytes, result.progress.allocatedBytes]));
  }
});

test('mixed directories preserve byte counts, special names and classifications in handler results', async () => {
  const root = await realpath(await createTemporaryRoot());
  const special = '换行\n[草稿] #1.ts';
  for (const [directory, name, text] of [
    ['.cache', '.env', 'x'], ['node_modules', 'lib.js', 'abcd'], ['中文 项目', special, '源码']
  ]) {
    await mkdir(path.join(root, directory));
    await writeFile(path.join(root, directory, name), text);
  }
  const { state, progress } = await scanRoot(root);
  assert.equal(state, 'completed');
  assert.equal(progress.directoryCount, 3);
  assert.equal(progress.fileCount, 3);
  assert.equal(progress.logicalBytes, 11);
  const list = await handlers['ui.scan.list']({});
  assert.deepEqual(list.items.map(({ name, size, category }) => [name, size, category]), [
    ['中文 项目', 6, 'folder'], ['node_modules', 4, 'dependency'], ['.cache', 1, 'cache']
  ]);
  assert.equal(list.items.reduce((sum, entry) => sum + entry.allocatedBytes, 0), progress.allocatedBytes);
  const file = path.join(root, '中文 项目', special);
  const view = await handlers['ui.scan.view']({ directoryPath: root, selectedPath: file, query: '[草稿]', limit: 1 });
  assert.equal(view.status.state, 'completed');
  assert.equal(view.selected.name, special);
  assert.equal(view.list.total, 1);
  assert.equal(view.overview.total, 3);
  assert.equal(view.list.items[0].path, file);
  const search = await handlers['ui.scan.search']({ query: '[草稿]' });
  assert.equal(search.total, 1);
  assert.equal(search.items[0].path, path.join(root, '中文 项目', special));
  assert.equal(search.items[0].category, 'source');
  assert.ok(search.items[0].purpose);
});

test('large directory pages cover every file once and overview includes the entire remainder', async () => {
  const root = await realpath(await createTemporaryRoot());
  const directoryPath = path.join(root, '大目录');
  await mkdir(directoryPath);
  const files = Array.from({ length: 67 }, (_, i) => [`文件 ${i}.txt`, i + 1]);
  for (const [name, size] of files) await writeFile(path.join(directoryPath, name), 'x'.repeat(size));
  const { state, progress } = await scanRoot(root);
  assert.equal(state, 'completed');
  assert.equal(progress.fileCount, files.length);
  assert.equal(progress.logicalBytes, files.reduce((sum, [, size]) => sum + size, 0));
  const expected = files.slice().reverse();
  const items = [];
  const limit = 13;
  for (let offset = 0; offset < files.length; offset += limit) {
    const page = await handlers['ui.scan.list']({ directoryPath, offset, limit });
    assert.equal(page.total, files.length);
    assert.equal(page.nextOffset, offset + limit < files.length ? offset + limit : null);
    items.push(...page.items);
  }
  assert.deepEqual(items.map(({ name, size }) => [name, size]), expected);
  assert.equal(items.reduce((sum, entry) => sum + entry.allocatedBytes, 0), progress.allocatedBytes);
  const chart = await handlers['ui.scan.overview']({ directoryPath, limit: 7 });
  assert.deepEqual(chart.items.map(({ name, size }) => [name, size]), expected.slice(0, 7));
  assert.equal(chart.items[0].category, 'document');
  assert.equal(chart.total, files.length);
  assert.equal(chart.otherCount, files.length - 7);
  assert.equal(chart.items.reduce((sum, entry) => sum + entry.size, chart.otherBytes), progress.logicalBytes);
  assert.equal(chart.items.reduce((sum, entry) => sum + entry.allocatedBytes, chart.otherAllocatedBytes), progress.allocatedBytes);
});

test('home dashboard, categories, recent files, hidden entries and empty cleanup candidates match the live index', async () => {
  const root = await realpath(await createTemporaryRoot());
  const baseTime = 1_700_000_000_000;
  const files = [
    ['pics/a.jpg', 10, 1000],
    ['notes.md', 5, 10000],
    ['arch/data.zip', 4, 2000],
    ['app.apk', 3, 3000],
    ['Downloads/report.txt', 6, 4000],
    ['weixin/photo.jpg', 7, 5000],
    ['src.js', 2, 6000],
    ['conf.json', 1, 7000],
    ['.hidden', 2, 8000]
  ];
  for (const [relative, size, timeOffset] of files) {
    const pathname = path.join(root, relative);
    await mkdir(path.dirname(pathname), { recursive: true });
    await writeFile(pathname, 'x'.repeat(size));
    await utimes(pathname, new Date(baseTime + timeOffset), new Date(baseTime + timeOffset));
  }
  await mkdir(path.join(root, 'empty'));
  await mkdir(path.join(root, '.hiddenDir'));

  const status = await scanRoot(root);
  assert.equal(status.state, 'completed');
  assert.equal(status.progress.fileCount, files.length);
  assert.equal(status.progress.directoryCount, 6);

  const home = await handlers['ui.home']({});
  assert.equal(home.loaded, true);
  assert.equal(home.status.state, 'completed');
  assert.equal(home.storage, undefined);
  assert.equal(home.status.progress.logicalBytes, 40);
  assert.deepEqual(home.counts, { files: 9, totalBytes: 40, emptyDirs: 2, hiddenCount: 2 });
  const categories = Object.fromEntries(home.categories.map(({ key, count, size }) => [key, { count, size }]));
  assert.deepEqual(categories, {
    image: { count: 2, size: 17 },
    video: { count: 0, size: 0 },
    audio: { count: 0, size: 0 },
    document: { count: 2, size: 11 },
    archive: { count: 1, size: 4 },
    package: { count: 1, size: 3 }
  });
  assert.deepEqual(home.categories.map((item) => item.key), ['image', 'video', 'audio', 'document', 'archive', 'package']);
  assert.equal(home.recent.length, 6);
  assert.deepEqual(home.recent.map((item) => item.name), ['notes.md', '.hidden', 'conf.json', 'src.js', 'photo.jpg', 'report.txt']);
  assert.ok(home.recent.every((item) => item.kind === 'file' && item.purpose));

  const images = await handlers['ui.scan.files']({ mode: 'category', category: 'image' });
  assert.equal(images.mode, 'category');
  assert.equal(images.partial, false);
  assert.deepEqual(images.items.map((item) => [item.name, item.category]), [['a.jpg', 'image'], ['photo.jpg', 'image']]);
  assert.equal(images.total, 2);

  const document = await handlers['ui.scan.files']({ mode: 'category', category: 'document', sortBy: 'name' });
  assert.deepEqual(document.items.map((item) => item.name).sort(), ['notes.md', 'report.txt'].sort());
  assert.equal((await handlers['ui.scan.files']({ mode: 'category', category: 'archive' })).items[0].name, 'data.zip');
  assert.equal((await handlers['ui.scan.files']({ mode: 'category', category: 'package' })).items[0].name, 'app.apk');
  for (const removed of ['download', 'social', 'missing']) {
    await assert.rejects(handlers['ui.scan.files']({ mode: 'category', category: removed }), /未知的文件分类/);
  }

  const recent = await handlers['ui.scan.files']({ mode: 'recent', limit: 3 });
  assert.equal(recent.total, 9);
  assert.deepEqual(recent.items.map((item) => item.name), ['notes.md', '.hidden', 'conf.json']);
  assert.equal(recent.nextOffset, 3);

  const large = await handlers['ui.scan.files']({ mode: 'large', limit: 2 });
  assert.deepEqual(large.items.map((item) => [item.name, item.size]), [['a.jpg', 10], ['photo.jpg', 7]]);
  assert.equal(large.nextOffset, 2);

  const hidden = await handlers['ui.scan.files']({ mode: 'hidden', limit: 10 });
  assert.equal(hidden.total, 2);
  assert.deepEqual(hidden.items.map((item) => item.name).sort(), ['.hidden', '.hiddenDir']);
  assert.ok(hidden.items.some((item) => item.kind === 'directory'));

  const empty = await handlers['ui.scan.files']({ mode: 'empty', limit: 10 });
  assert.equal(empty.total, 2);
  assert.ok(empty.items.every((item) => item.kind === 'directory'));
  assert.deepEqual(empty.items.map((item) => item.name).sort(), ['.hiddenDir', 'empty'].sort());

  const search = await handlers['ui.scan.files']({ mode: 'search', query: 'REPORT' });
  assert.equal(search.total, 1);
  assert.equal(search.items[0].name, 'report.txt');
  const matchingJpg = await handlers['ui.scan.files']({ mode: 'search', query: 'JPG' });
  assert.deepEqual(matchingJpg.items.map((item) => item.name).sort(), ['a.jpg', 'photo.jpg']);
  assert.equal((await handlers['ui.scan.files']({ mode: 'search', query: '   ' })).total, 0);

  const pictures = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'pics') });
  assert.equal(pictures.directoryPath, path.join(root, 'pics'));
  assert.deepEqual(pictures.items.map((item) => item.name), ['a.jpg']);
  await assert.rejects(handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'missing') }), /目录不在当前扫描结果中/);
  await assert.rejects(handlers['ui.scan.files']({ mode: 'bogus' }), /未知的浏览模式/);
});

test('file creation validates parent, names and duplicates and updates the live index', async () => {
  const root = await realpath(await createTemporaryRoot());
  const directory = path.join(root, 'workspace');
  await mkdir(directory);
  await scanRoot(root);

  const folder = await handlers['ui.files.create']({ parentPath: directory, name: '新目录', kind: 'folder' });
  assert.equal(folder.path, path.join(directory, '新目录'));
  assert.equal((await stat(folder.path)).isDirectory(), true);

  const file = await handlers['ui.files.create']({ parentPath: directory, name: 'notes.txt', kind: 'file' });
  assert.equal(file.path, path.join(directory, 'notes.txt'));
  assert.equal(await readFile(file.path, 'utf8'), '');

  await assert.rejects(handlers['ui.files.create']({ parentPath: directory, name: 'notes.txt', kind: 'file' }), /目标路径已存在/);
  await assert.rejects(handlers['ui.files.create']({ parentPath: directory, name: '', kind: 'file' }), /名称无效/);
  await assert.rejects(handlers['ui.files.create']({ parentPath: directory, name: '../escape', kind: 'folder' }), /名称无效/);
  await assert.rejects(handlers['ui.files.create']({ parentPath: directory, name: TRASH_DIRECTORY, kind: 'folder' }), /名称无效/);
  await assert.rejects(handlers['ui.files.create']({ parentPath: path.join(root, 'missing'), name: 'x', kind: 'folder' }), /父目录不在当前扫描结果中/);
  await assert.rejects(handlers['ui.files.create']({ parentPath: 'relative/path', name: 'x', kind: 'folder' }), /父目录路径无效/);

  await new Promise((resolve) => setTimeout(resolve, 180));
  const liveListing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: directory, sortBy: 'name' });
  assert.deepEqual(liveListing.items.map((item) => item.name).sort(), ['notes.txt', '新目录'].sort());

  await scanRoot(root);
  const newListing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: directory, sortBy: 'name' });
  assert.deepEqual(newListing.items.map((item) => item.name).sort(), ['notes.txt', '新目录'].sort());
  const home = await handlers['ui.home']({});
  assert.equal(home.counts.files, 1);
  assert.equal(home.counts.totalBytes, 0);

  const preview = await handlers['ui.files.preview']({ path: file.path });
  assert.equal(preview.text, '');
  assert.equal(preview.binary, false);
  assert.equal(preview.category, 'document');

  await handlers['ui.files.create']({ parentPath: root, name: 'top-level-folder', kind: 'folder' });
  assert.equal((await stat(path.join(root, 'top-level-folder'))).isDirectory(), true);
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeStoredZip(entries, options = {}) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, data, method = 0] of entries) {
    const nameBuffer = Buffer.from(name);
    const dataBuffer = Buffer.from(data);
    const checksum = crc32(dataBuffer);
    const storedBuffer = method === 8 ? deflateRawSync(dataBuffer) : dataBuffer;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(options.flags || 0, 6);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(storedBuffer.length, 18);
    local.writeUInt32LE(dataBuffer.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    localParts.push(local, nameBuffer, storedBuffer);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(options.flags || 0, 8);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(storedBuffer.length, 20);
    central.writeUInt32LE(dataBuffer.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += 30 + nameBuffer.length + storedBuffer.length;
  }
  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuffer, eocd]);
}

function makeTar(entries) {
  const parts = [];
  for (const [name, data] of entries) {
    const header = Buffer.alloc(512);
    header.write(name, 0, 100, 'utf8');
    header.write('0000644\0', 100, 8, 'ascii');
    header.write('0000000\0', 108, 8, 'ascii');
    header.write('0000000\0', 116, 8, 'ascii');
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
    header.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`, 136, 12, 'ascii');
    header[156] = 48;
    header.write('ustar\0', 257, 6, 'ascii');
    const payload = Buffer.from(data);
    const padding = Buffer.alloc((512 - (payload.length % 512)) % 512);
    parts.push(header, payload, padding);
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

test('quick categories only contain document/media/archive/APK and package excludes non-APK artifacts', async () => {
  const root = await realpath(await createTemporaryRoot());
  const files = [
    ['app.apk', 12], ['bundle.aab', 11], ['lib.jar', 10], ['classes.dex', 9],
    ['Main.class', 8], ['notes.md', 7], ['main.js', 6], ['conf.json', 5],
    ['archive.zip', 4], ['archive.tar', 3], ['voice.mp3', 2], ['movie.mp4', 1]
  ];
  for (const [name, size] of files) await writeFile(path.join(root, name), Buffer.alloc(size, 1));
  await scanRoot(root);
  const home = await handlers['ui.home']({});
  const byKey = Object.fromEntries(home.categories.map((item) => [item.key, item]));
  assert.deepEqual(Object.keys(byKey), ['image', 'video', 'audio', 'document', 'archive', 'package']);
  assert.equal(byKey.document.count, 1);
  assert.equal(byKey.package.count, 1);
  assert.equal(byKey.archive.count, 3);
  const packages = await handlers['ui.scan.files']({ mode: 'category', category: 'package' });
  assert.deepEqual(packages.items.map((item) => item.name), ['app.apk']);
  const documents = await handlers['ui.scan.files']({ mode: 'category', category: 'document' });
  assert.deepEqual(documents.items.map((item) => item.name), ['notes.md']);
});

test('media chunks, document text/DOCX and archive listings work on scanned container files', async () => {
  const root = await realpath(await createTemporaryRoot());
  const image = path.join(root, 'pic.png');
  const text = path.join(root, 'note.txt');
  const docx = path.join(root, 'letter.docx');
  const zip = path.join(root, 'bundle.zip');
  const tar = path.join(root, 'bundle.tar');
  const apk = path.join(root, 'demo.apk');
  const rar = path.join(root, 'legacy.rar');
  const large = path.join(root, 'large.bin');
  await writeFile(image, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6]));
  await writeFile(text, '你好，容器\n第二行');
  await writeFile(docx, makeStoredZip([
    ['word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Hello DOCX</w:t></w:r></w:p><w:p><w:r><w:t>第二段</w:t></w:r></w:p></w:body></w:document>']
  ]));
  await writeFile(zip, makeStoredZip([
    ['dir/', ''], ['dir/a.txt', 'alpha'], ['readme.md', '# Demo']
  ]));
  await writeFile(tar, makeTar([
    ['folder/', ''], ['folder/tar.txt', 'tar-data']
  ]));
  await writeFile(apk, makeStoredZip([
    ['AndroidManifest.xml', 'binary-manifest'], ['classes.dex', 'dex-data']
  ]));
  await writeFile(rar, Buffer.from('Rar!\x1a\x07\x02legacy'));
  await writeFile(large, Buffer.alloc(600 * 1024, 7));
  await scanRoot(root);

  const first = await handlers['ui.files.readChunk']({ path: image, offset: 0, length: 4 });
  assert.equal(first.base64, Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'));
  assert.equal(first.nextOffset, 4);
  assert.equal(first.total, 10);
  assert.equal(first.done, false);
  const tail = await handlers['ui.files.readChunk']({ path: image, offset: 8, length: 100 });
  assert.equal(tail.nextOffset, 10);
  assert.equal(tail.done, true);
  const capped = await handlers['ui.files.readChunk']({ path: large, offset: 0, length: 10 * 1024 * 1024 });
  assert.equal(Buffer.from(capped.base64, 'base64').length, 512 * 1024);

  const documentText = await handlers['ui.files.documentView']({ path: text });
  assert.equal(documentText.kind, 'text');
  assert.match(documentText.text, /你好，容器/);
  assert.equal(documentText.truncated, false);
  const documentDocx = await handlers['ui.files.documentView']({ path: docx });
  assert.equal(documentDocx.kind, 'text');
  assert.match(documentDocx.text, /Hello DOCX/);
  assert.match(documentDocx.text, /第二段/);
  const archiveZip = await handlers['ui.files.archiveView']({ path: zip });
  assert.equal(archiveZip.supported, true);
  assert.equal(archiveZip.format, 'zip');
  assert.deepEqual(archiveZip.entries.map((entry) => [entry.name, entry.size, entry.directory]), [
    ['dir/', 0, true], ['dir/a.txt', 5, false], ['readme.md', 6, false]
  ]);
  const archiveTar = await handlers['ui.files.archiveView']({ path: tar });
  assert.equal(archiveTar.format, 'tar');
  assert.deepEqual(archiveTar.entries.map((entry) => [entry.name, entry.directory]), [['folder/', true], ['folder/tar.txt', false]]);
  const archiveApk = await handlers['ui.files.archiveView']({ path: apk });
  assert.equal(archiveApk.supported, true);
  assert.equal(archiveApk.format, 'apk');
  assert.deepEqual(archiveApk.entries.map((entry) => entry.name), ['AndroidManifest.xml', 'classes.dex']);
  const archiveRar = await handlers['ui.files.archiveView']({ path: rar });
  assert.equal(archiveRar.supported, false);
  assert.match(archiveRar.message, /仅支持在线展开|归档损坏|无法读取|格式异常|文件头|worker/);
});

test('AiCode workspace paths are skipped from container scans and cannot be scanned directly', async () => {
  assert.equal(isWorkspaceScanRoot('/root/workspace', '/root/workspace'), true);
  assert.equal(isWorkspaceScanRoot('/root/workspace/project', '/root/workspace'), true);
  assert.equal(isWorkspaceScanRoot('/root/workspace-other', '/root/workspace'), false);
  assert.equal(isWorkspaceScanRoot('/root', '/root/workspace'), false);
  const root = await createTemporaryRoot();
  const workspace = path.join(root, 'ws');
  await mkdir(workspace, { recursive: true });
  await writeFile(path.join(workspace, 'note.txt'), 'workspace file');
  await writeFile(path.join(root, 'outside.txt'), 'outside');
  const previous = process.env.AICODE_WORKSPACE;
  process.env.AICODE_WORKSPACE = workspace;
  try {
    const status = await scanRoot(root);
    assert.equal(status.state, 'completed');
    assert.equal(status.progress.fileCount, 1);
    const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: root, sortBy: 'name' });
    assert.deepEqual(listing.items.map((item) => item.name), ['outside.txt']);
    for (const force of [false, true]) {
      await handlers['ui.scan.refreshDirectory']({ directoryPath: root, force });
      const refreshed = await handlers['ui.scan.files']({ directoryPath: root });
      assert.deepEqual(refreshed.items.map(item => item.name), ['outside.txt']);
      assert.equal(refreshed.status.progress.fileCount, 1);
    }
    await assert.rejects(
      handlers['ui.scan.start']({ rootPath: workspace }),
      /无法在插件内扫描/
    );
  } finally {
    if (previous === undefined) delete process.env.AICODE_WORKSPACE;
    else process.env.AICODE_WORKSPACE = previous;
  }
});

test('guide state persists in the plugin data file', async () => {
  const guideFile = process.env.CONTAINER_SPACE_GUIDE_FILE;
  await rm(guideFile, { force: true });
  assert.deepEqual(await handlers['ui.guide.get']({}), { seen: false, version: 0 });
  const [written, immediate] = await Promise.all([
    handlers['ui.guide.set']({ seen: true, version: 3 }),
    handlers['ui.guide.get']({})
  ]);
  assert.deepEqual(written, { seen: true, version: 3 });
  assert.deepEqual(immediate, written);
  assert.deepEqual(await handlers['ui.guide.get']({}), written);
  const stored = JSON.parse(await readFile(guideFile, 'utf8'));
  assert.equal(stored.seen, true);
  assert.equal(stored.version, 3);
  await assert.rejects(handlers['ui.guide.set']({ seen: 'yes', version: 3 }), /引导状态无效/);
  await rm(guideFile, { force: true });
});

test('reading scanned files works when the process cwd is an ancestor directory', async () => {
  const root = await createTemporaryRoot();
  await writeFile(path.join(root, 'note.txt'), 'hello');
  await scanRoot(root);
  const previous = process.cwd();
  process.chdir(path.dirname(root));
  try {
    const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: root });
    const file = listing.items.find((item) => item.name === 'note.txt');
    assert.equal(file.protected, false);
    const chunk = await handlers['ui.files.readChunk']({ path: file.path, offset: 0, length: 5 });
    assert.equal(Buffer.from(chunk.base64, 'base64').toString(), 'hello');
    const preview = await handlers['ui.files.preview']({ path: file.path });
    assert.equal(preview.text, 'hello');
  } finally {
    process.chdir(previous);
  }
});

test('protected directories allow read-only viewing while mutations stay blocked', async () => {
  const root = await realpath(await createTemporaryRoot());
  const previousHome = process.env.HOME;
  process.env.HOME = root;
  try {
    const protectedDir = path.join(root, '.aicode', 'shots');
    await mkdir(protectedDir, { recursive: true });
    const photo = path.join(protectedDir, 'photo.png');
    const note = path.join(protectedDir, 'note.txt');
    const photoBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await writeFile(photo, photoBytes);
    await writeFile(note, 'protected note');
    const status = await scanRoot(root);
    assert.equal(status.state, 'completed');
    const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: protectedDir, sortBy: 'name' });
    const photoEntry = listing.items.find(item => item.name === 'photo.png');
    assert.equal(photoEntry.protected, true);
    const chunk = await handlers['ui.files.readChunk']({ path: photo, offset: 0, length: photoBytes.length });
    assert.deepEqual(Buffer.from(chunk.base64, 'base64'), photoBytes);
    const preview = await handlers['ui.files.preview']({ path: note });
    assert.equal(preview.text, 'protected note');
    const documentView = await handlers['ui.files.documentView']({ path: note });
    assert.equal(documentView.kind, 'text');
    assert.match(documentView.text, /protected note/);
    await assert.rejects(handlers['ui.files.rename']({ path: photo, name: 'renamed.png' }), /受保护/);
    await assert.rejects(handlers['ui.files.trash']({ path: photo }), /受保护/);
    await assert.rejects(handlers['ui.files.move']({ path: photo, destinationPath: protectedDir }), /受保护/);
    assert.equal((await readFile(photo)).equals(photoBytes), true);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  }
});

test('extended real-world formats map to the six quick categories', async () => {
  const root = await realpath(await createTemporaryRoot());
  const files = [
    ['photo.jxl', 12, 'image'], ['raw.dng', 11, 'image'], ['icon.ico', 10, 'image'],
    ['clip.mov', 9, 'video'], ['old.rmvb', 8, 'video'],
    ['song.flac', 7, 'audio'], ['ring.amr', 6, 'audio'],
    ['book.epub', 5, 'document'], ['sheet.xlsx', 4, 'document'], ['slides.pptx', 3, 'document'], ['doc.pdf', 2, 'document'], ['text.rtf', 1, 'document'],
    ['bundle.7z', 1, 'archive'], ['disk.iso', 1, 'archive'], ['lib.jar', 1, 'archive'],
    ['app.apk', 1, 'package'], ['bundle.aab', 1, 'other'],
    ['style.css', 1, 'source'], ['settings.plist', 1, 'config']
  ];
  for (const [name, size] of files) await writeFile(path.join(root, name), Buffer.alloc(size, 1));
  await scanRoot(root);
  const home = await handlers['ui.home']({});
  const categories = Object.fromEntries(home.categories.map((item) => [item.key, item.count]));
  assert.deepEqual(categories, { image: 3, video: 2, audio: 2, document: 5, archive: 3, package: 1 });
  const packages = await handlers['ui.scan.files']({ mode: 'category', category: 'package' });
  assert.deepEqual(packages.items.map((item) => item.name), ['app.apk']);
  const documents = await handlers['ui.scan.files']({ mode: 'category', category: 'document', sortBy: 'name' });
  assert.deepEqual(documents.items.map((item) => item.name).sort(), ['book.epub', 'doc.pdf', 'sheet.xlsx', 'slides.pptx', 'text.rtf'].sort());
  const styles = await handlers['ui.scan.files']({ mode: 'category', category: 'image' });
  assert.equal(styles.items.length, 3);
  const source = (await handlers['ui.scan.files']({ mode: 'search', query: 'style.css' })).items[0];
  assert.equal(source.category, 'source');
  const config = (await handlers['ui.scan.files']({ mode: 'search', query: 'settings.plist' })).items[0];
  assert.equal(config.category, 'config');
});

test('viewers decode UTF-16 text, RTF, ODS/ODP/EPUB, TAR.GZ entries and binary previews safely', async () => {
  const root = await realpath(await createTemporaryRoot());
  const utf16 = path.join(root, '中文.txt');
  const gb18030 = path.join(root, 'settings.conf');
  const rtf = path.join(root, 'note.rtf');
  const odt = path.join(root, 'letter.odt');
  const ods = path.join(root, 'sheet.ods');
  const odp = path.join(root, 'slides.odp');
  const epub = path.join(root, 'book.epub');
  const tarGz = path.join(root, 'bundle.tar.gz');
  const binaryZip = path.join(root, 'binary.zip');
  await writeFile(utf16, Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from([0x4f, 0x60, 0x59, 0x7d])]));
  await writeFile(gb18030, Buffer.from([0xd6, 0xd0, 0xce, 0xc4]));
  await writeFile(rtf, '{\\rtf1\\ansi\\deff0 Hello \\u20320?\\par Second line}');
  await writeFile(odt, makeStoredZip([
    ['content.xml', '<office:document-content><office:body><office:text><text:p>ODT paragraph one</text:p><text:p>ODT paragraph two</text:p></office:text></office:body></office:document-content>']
  ]));
  await writeFile(ods, makeStoredZip([
    ['content.xml', '<office:document-content><office:body><office:spreadsheet><table:table table:name="Sheet"><table:table-row><table:table-cell><text:p>A</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell><text:p>C</text:p></table:table-cell></table:table-row></table:table></office:spreadsheet></office:body></office:document-content>']
  ]));
  await writeFile(odp, makeStoredZip([
    ['content.xml', '<office:document-content><office:body><office:presentation><draw:page><draw:frame><draw:text-box><text:p>Page one</text:p></draw:text-box></draw:frame></draw:page><draw:page><draw:frame><draw:text-box><text:p>Page two</text:p></draw:text-box></draw:frame></draw:page></office:presentation></office:body></office:document-content>']
  ]));
  await writeFile(epub, makeStoredZip([
    ['META-INF/container.xml', '<container><rootfile full-path="OPS/package.opf"/></container>'],
    ['OPS/package.opf', '<package><manifest><item id="one" href="chapter%201.xhtml" media-type="application/xhtml+xml"/><item id="two" href="chapter2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>'],
    ['OPS/chapter 1.xhtml', '<html><head><script>do not execute</script></head><body><h1>Chapter one</h1><p>First chapter</p></body></html>'],
    ['OPS/chapter2.xhtml', '<html><body><p>Second chapter</p></body></html>']
  ]));
  await writeFile(tarGz, gzipSync(makeTar([['folder/note.txt', 'tar gzip text']])));
  await writeFile(binaryZip, makeStoredZip([['payload.bin', Buffer.from([0, 1, 2, 0xff])], ['image.svg', '<svg><script>alert(1)</script></svg>']]));
  await scanRoot(root);

  const utf16View = await handlers['ui.files.documentView']({ path: utf16 });
  assert.equal(utf16View.kind, 'text');
  assert.equal(utf16View.text, '你好');
  const gb18030View = await handlers['ui.files.documentView']({ path: gb18030 });
  assert.equal(gb18030View.kind, 'text');
  assert.equal(gb18030View.text, '中文');
  const odtView = await handlers['ui.files.documentView']({ path: odt });
  assert.equal(odtView.kind, 'text');
  assert.match(odtView.text, /ODT paragraph one/);
  assert.match(odtView.text, /ODT paragraph two/);
  const rtfView = await handlers['ui.files.documentView']({ path: rtf });
  assert.equal(rtfView.kind, 'text');
  assert.match(rtfView.text, /Hello/);
  assert.match(rtfView.text, /你/);
  assert.match(rtfView.text, /Second line/);
  const odsView = await handlers['ui.files.documentView']({ path: ods });
  assert.equal(odsView.kind, 'text');
  assert.match(odsView.text, /A\t\t\tC/);
  const odpView = await handlers['ui.files.documentView']({ path: odp });
  assert.equal(odpView.kind, 'text');
  assert.match(odpView.text, /Page one/);
  assert.match(odpView.text, /Page two/);
  const epubView = await handlers['ui.files.documentView']({ path: epub });
  assert.equal(epubView.kind, 'text');
  assert.match(epubView.text, /First chapter/);
  assert.match(epubView.text, /Second chapter/);
  assert.doesNotMatch(epubView.text, /do not execute/);
  const tarView = await handlers['ui.files.archiveView']({ path: tarGz });
  assert.equal(tarView.format, 'tar.gz');
  assert.deepEqual(tarView.entries.map((entry) => entry.name), ['folder/note.txt']);
  const tarEntry = await handlers['ui.files.archiveEntry']({ path: tarGz, name: 'folder/note.txt' });
  assert.equal(tarEntry.kind, 'text');
  assert.equal(tarEntry.text, 'tar gzip text');
  const binaryEntry = await handlers['ui.files.archiveEntry']({ path: binaryZip, name: 'payload.bin' });
  assert.equal(binaryEntry.kind, 'binary');
  assert.match(binaryEntry.hex, /^00 01 02 ff$/);
  const svgEntry = await handlers['ui.files.archiveEntry']({ path: binaryZip, name: 'image.svg' });
  assert.equal(svgEntry.kind, 'image');
  assert.equal(svgEntry.mime, 'image/svg+xml');
  assert.doesNotMatch(Buffer.from(svgEntry.base64, 'base64').toString('utf8'), /<script/i);
});

test('long UTF-8 text, gzip aliases and repeated spreadsheet cells stay readable within preview limits', async () => {
  const root = await realpath(await createTemporaryRoot());
  const text = path.join(root, 'notes.txt');
  const gzip = path.join(root, 'notes.txt.GZIP');
  const ods = path.join(root, 'table.ods');
  const xlsx = path.join(root, 'table.xlsx');
  await writeFile(text, 'a' + '测'.repeat(360000));
  await writeFile(gzip, gzipSync('压缩内容'));
  await writeFile(ods, makeStoredZip([['content.xml', '<table:table table:name="数据"><table:table-row table:number-rows-repeated="350"><table:table-cell table:number-columns-repeated="900"><text:p>例</text:p></table:table-cell></table:table-row></table:table>']]));
  await writeFile(xlsx, makeStoredZip([['xl/worksheets/sheet1.xml', '<worksheet><row><c r="A1"><v>1</v></c><c r="C1"><v>3</v></c></row></worksheet>']]));
  await scanRoot(root);
  const preview = await handlers['ui.files.documentView']({ path: text });
  assert.equal(preview.kind, 'text');
  assert.equal(preview.truncated, true);
  assert.equal(preview.text.length, 256 * 1024);
  assert.equal(preview.text.slice(0, 4), 'a测测测');
  const listing = await handlers['ui.files.archiveView']({ path: gzip });
  assert.equal(listing.entries[0].name, 'notes.txt');
  assert.equal((await handlers['ui.files.archiveEntry']({ path: gzip, name: 'notes.txt' })).text, '压缩内容');
  const table = await handlers['ui.files.documentView']({ path: ods });
  assert.equal(table.truncated, true);
  assert.match(table.text, /^数据\n例\t例/);
  assert.ok(table.text.length <= 256 * 1024);
  assert.match((await handlers['ui.files.documentView']({ path: xlsx })).text, /1\t\t3/);
});

test('the archive display limit does not hide document parts after item 500', async () => {
  const root = await realpath(await createTemporaryRoot());
  const assets = Array.from({ length: 501 }, (_, i) => [`media/asset${i}.dat`, '']);
  const cases = [
    ['book.xlsx', [['xl/sharedStrings.xml', '<sst><si><t>Late sheet</t></si></sst>'],
      ['xl/worksheets/sheet1.xml', '<worksheet><row><c t="s"><v>0</v></c></row></worksheet>']], 'Late sheet'],
    ['talk.pptx', [['ppt/slides/slide1.xml', '<a:p><a:t>Late slide</a:t></a:p>']], 'Late slide'],
    ['novel.epub', [['OPS/late.xhtml', '<p>Late chapter</p>']], 'Late chapter']
  ];
  for (const [file, parts] of cases) await writeFile(path.join(root, file), makeStoredZip([...assets, ...parts]));
  await scanRoot(root);
  const listing = await handlers['ui.files.archiveView']({ path: path.join(root, 'novel.epub') });
  assert.equal(listing.entries.length, 500);
  assert.equal(listing.total, 502);
  assert.equal(listing.truncated, true);
  for (const [file, , expected] of cases) {
    const view = await handlers['ui.files.documentView']({ path: path.join(root, file) });
    assert.equal(view.kind, 'text', `${file}: ${view.message}`);
    assert.ok(view.text.includes(expected), `${file}: expected ${expected}`);
  }
});

test('xlsx, pptx, PDF text and archive entry viewing work', async () => {
  const root = await realpath(await createTemporaryRoot());
  const xlsx = path.join(root, 'book.xlsx');
  const pptx = path.join(root, 'slides.pptx');
  const pdf = path.join(root, 'doc.pdf');
  const zip = path.join(root, 'bundle.zip');
  await writeFile(xlsx, makeStoredZip([
    ['xl/sharedStrings.xml', '<sst><si><t>Alpha</t></si><si><t>Beta</t></si></sst>'],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c></row></sheetData></worksheet>']
  ]));
  await writeFile(pptx, makeStoredZip([
    ['ppt/slides/slide1.xml', '<p:sld><a:p><a:r><a:t>Slide One</a:t></a:r></a:p></p:sld>']
  ]));
  const compressed = deflateSync(Buffer.from('BT /F1 12 Tf (Hello PDF) Tj ET'));
  await writeFile(pdf, Buffer.concat([
    Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF\n')
  ]));
  const icon = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  await writeFile(zip, makeStoredZip([
    ['docs/readme.txt', 'archive readme'], ['icons/icon.png', icon]
  ]));
  await scanRoot(root);

  const xlsxView = await handlers['ui.files.documentView']({ path: xlsx });
  assert.equal(xlsxView.kind, 'text');
  assert.match(xlsxView.text, /Alpha\t42/);
  assert.match(xlsxView.text, /Beta/);
  const pptxView = await handlers['ui.files.documentView']({ path: pptx });
  assert.equal(pptxView.kind, 'text');
  assert.match(pptxView.text, /Slide One/);
  const pdfView = await handlers['ui.files.documentView']({ path: pdf });
  assert.equal(pdfView.kind, 'text');
  assert.match(pdfView.text, /Hello PDF/);
  const archiveText = await handlers['ui.files.archiveEntry']({ path: zip, name: 'docs/readme.txt' });
  assert.equal(archiveText.kind, 'text');
  assert.equal(archiveText.text, 'archive readme');
  const archiveImage = await handlers['ui.files.archiveEntry']({ path: zip, name: 'icons/icon.png' });
  assert.equal(archiveImage.kind, 'image');
  assert.equal(archiveImage.mime, 'image/png');
  assert.deepEqual(Buffer.from(archiveImage.base64, 'base64'), icon);
  const missingEntry = await handlers['ui.files.archiveEntry']({ path: zip, name: 'missing.txt' });
  assert.equal(missingEntry.supported, false);
});

test('fast scan folds dependency and cache directories while full scan expands them', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, 'node_modules', 'pkg'), { recursive: true });
  await writeFile(path.join(root, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;');
  await mkdir(path.join(root, '.gradle', 'caches'), { recursive: true });
  await writeFile(path.join(root, '.gradle', 'caches', 'x.bin'), '12345');
  await mkdir(path.join(root, 'src'), { recursive: true });
  await writeFile(path.join(root, 'src', 'app.js'), 'app');

  const fastStatus = await scanRoot(root, { fast: true });
  assert.equal(fastStatus.state, 'completed');
  assert.equal(fastStatus.progress.foldedCount, 2);
  assert.equal(fastStatus.progress.fileCount, 1);
  const fastView = await handlers['ui.scan.view']({ jobId: fastStatus.jobId, directoryPath: root });
  const nodeModules = fastView.list.items.find((item) => item.name === 'node_modules');
  assert.equal(nodeModules.folded, true);
  assert.equal(nodeModules.listing, 'folded');
  const foldedListing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'node_modules') });
  assert.equal(foldedListing.listing, 'folded');
  assert.equal(foldedListing.total, 0);
  assert.equal(await handlers['ui.files.readChunk']({ path: path.join(root, 'node_modules', 'pkg', 'index.js'), offset: 0, length: 4 })
    .then(() => 'read', (error) => /当前扫描结果/.test(error.message) ? 'blocked' : 'other'), 'blocked');

  const expandStarted = await handlers['ui.scan.expand']({ jobId: fastStatus.jobId });
  assert.equal(expandStarted.jobId, fastStatus.jobId);
  assert.equal(expandStarted.state, 'running');
  const expanded = await waitForScan();
  assert.equal(expanded.state, 'completed');
  assert.equal(expanded.jobId, fastStatus.jobId);
  assert.equal(expanded.progress.foldedCount, 0);
  assert.equal(expanded.progress.fileCount, 3);
  const expandedListing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'node_modules', 'pkg') });
  assert.equal(expandedListing.items[0].name, 'index.js');
  assert.equal(await handlers['ui.files.readChunk']({ path: path.join(root, 'node_modules', 'pkg', 'index.js'), offset: 0, length: 4 })
    .then((chunk) => Buffer.from(chunk.base64, 'base64').toString(), 'rejected'), 'modu');

  const fullStatus = await scanRoot(root);
  assert.equal(fullStatus.state, 'completed');
  assert.equal(fullStatus.progress.foldedCount, 0);
  assert.equal(fullStatus.progress.fileCount, 3);
  const fullListing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'node_modules', 'pkg') });
  assert.equal(fullListing.items[0].name, 'index.js');
});

test('fast refresh keeps newly added dependency trees folded until expansion', async () => {
  const root = await createTemporaryRoot();
  const deps = path.join(root, 'node_modules');
  const fast = await scanRoot(root, { fast: true });
  await mkdir(deps);
  await writeFile(path.join(deps, 'dep.js'), '1234');
  await handlers['ui.scan.refreshDirectory']({ directoryPath: root });
  const listing = await handlers['ui.scan.files']({ directoryPath: deps });
  assert.equal(listing.listing, 'folded');
  assert.equal(listing.total, 0);
  assert.equal(listing.status.progress.foldedCount, 1);
  await writeFile(path.join(deps, 'another.js'), '56');
  await new Promise(resolve => setTimeout(resolve, 250));
  assert.equal((await handlers['ui.scan.current']({})).progress.fileCount, 0);
  await handlers['ui.scan.expand']({ jobId: fast.jobId });
  const expanded = await waitForScan();
  assert.equal(expanded.jobId, fast.jobId);
  assert.equal(expanded.progress.foldedCount, 0);
  assert.equal(expanded.progress.logicalBytes, 6);
});

test('cancelling expansion keeps the partial result read-only and preserves the last complete snapshot', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, '.cache'));
  await writeFile(path.join(root, '.cache', 'sample'), '123');
  await scanRoot(root);
  const original = await readFile(snapshotFile);
  const { jobId } = await scanRoot(root, { fast: true });
  await handlers['ui.scan.expand']({ jobId });
  await handlers['ui.scan.cancel']({ jobId });
  const cancelled = await waitForScan();
  assert.equal(cancelled.state, 'cancelled');
  assert.equal(cancelled.jobId, jobId);
  await assert.rejects(handlers['ui.scan.expand']({ jobId }), /请重新扫描/);
  await assert.rejects(handlers['ui.files.create']({ jobId, parentPath: root, name: 'x' }), /扫描已取消/);
  assert.deepEqual(await readFile(snapshotFile), original);
});

test('expanding folded directories clears folded state when directory cache exists', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, 'node_modules', 'pkg'), { recursive: true });
  await writeFile(path.join(root, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;');
  await writeFile(path.join(root, 'app.js'), 'app');
  const cached = await scanRoot(root);
  assert.equal(cached.state, 'completed');
  assert.equal(cached.progress.foldedCount, 0);
  const fast = await scanRoot(root, { fast: true });
  assert.equal(fast.progress.foldedCount, 1);
  await writeFile(path.join(root, 'node_modules', 'pkg', 'index.js'), 'changed');
  await handlers['ui.scan.expand']({ jobId: fast.jobId });
  const expanded = await waitForScan();
  assert.equal(expanded.progress.logicalBytes, 10);
  assert.equal(expanded.state, 'completed');
  assert.equal(expanded.progress.foldedCount, 0);
  const listing = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: path.join(root, 'node_modules') });
  assert.equal(listing.listing, 'listed');
  assert.equal(listing.items[0].name, 'pkg');
  await assert.rejects(handlers['ui.scan.expand']({ jobId: fast.jobId }), /没有需要补全的折叠目录/);
});

test('notes file persists notes and skips existing paths', async () => {
  await rm(notesFile, { force: true });
  const first = await handlers['ui.notes.save']({
    notes: {
      '/root/a': { text: '  测试说明\n第二行  ', name: 'a', kind: 'file' },
      '/root/b': '第二个说明'
    }
  });
  assert.equal(first.path, notesFile);
  assert.equal(first.added, 2);
  assert.equal(first.total, 2);
  assert.equal(first.notes['/root/a'].text, '测试说明 第二行');
  const stored = JSON.parse(await readFile(notesFile, 'utf8'));
  assert.equal(stored.version, 1);
  assert.equal(stored.notes['/root/a'].text, '测试说明 第二行');

  const second = await handlers['ui.notes.save']({
    notes: {
      '/root/a': { text: '不应覆盖' },
      '/root/c': { text: '第三项' },
      'relative/path': { text: '应跳过' }
    }
  });
  assert.equal(second.added, 1);
  assert.equal(second.total, 3);
  assert.equal(second.notes['/root/a'], undefined);
  assert.equal(second.notes['/root/c'].text, '第三项');

  const listed = await handlers['ui.notes.list']({});
  assert.equal(listed.path, notesFile);
  assert.equal(listed.notes['/root/a'].text, '测试说明 第二行');
  assert.equal(listed.notes['/root/c'].text, '第三项');
  assert.equal(listed.notes['relative/path'], undefined);
  const overwritten = await handlers['ui.notes.save']({ notes: { '/root/a': { text: '重新生成的说明' } }, overwrite: true });
  assert.equal(overwritten.added, 1);
  assert.equal(overwritten.total, 3);
  assert.equal(overwritten.notes['/root/a'].text, '重新生成的说明');
  const afterOverwrite = await handlers['ui.notes.list']({});
  assert.equal(afterOverwrite.notes['/root/a'].text, '重新生成的说明');
  await rm(notesFile, { force: true });
});

test('manual full scan rechecks in-place file edits; quick scans keep confirmed changes', async () => {
  const root = await createTemporaryRoot();
  const file = path.join(root, 'a.txt');
  await writeFile(file, 'abc');
  const initial = await scanRoot(root);
  await writeFile(file, 'longertext');
  const full = await scanRoot(root);
  assert.notEqual(full.jobId, initial.jobId);
  assert.equal(full.progress.logicalBytes, 10);
  await writeFile(file, 'edit');
  await handlers['ui.scan.refreshDirectory']({ directoryPath: root, force: true });
  assert.equal((await handlers['ui.home']({})).counts.totalBytes, 4);
  const quick = await scanRoot(root, { fast: true });
  assert.equal(quick.progress.logicalBytes, 4);
});

test('parallel directory scans do not double count skipped children on cache hits', async () => {
  const root = await createTemporaryRoot();
  const skipPaths = [];
  for (let i = 0; i < 8; i++) {
    const dir = path.join(root, String(i));
    const skip = path.join(dir, 'skip');
    await mkdir(skip, { recursive: true });
    skipPaths.push(skip);
  }
  const options = { incremental: true, skipPaths };
  const first = await scanDirectory(root, options);
  const second = await scanDirectory(root, options);
  assert.equal(first.progress.skippedCount, 8);
  assert.equal(second.progress.skippedCount, 8);
  assert.equal(second.progress.directoryCount, 8);
  assert.equal((await scanDirectory(root, { incremental: true })).progress.directoryCount, 16);
});

test('incremental scan reuses unchanged directories and rescan changed directory', async () => {
  const root = await createTemporaryRoot();
  const project = path.join(root, 'project');
  const nested = path.join(project, 'nested');
  await mkdir(nested, { recursive: true });
  await writeFile(path.join(root, 'top.txt'), 'top');
  await writeFile(path.join(project, 'one.txt'), 'one');
  await writeFile(path.join(nested, 'two.txt'), 'two');

  const first = await scanDirectory(root, { incremental: true });
  assert.equal(first.entries.get(root)?.size, 9);
  assert.equal(first.entries.get(project)?.size, 6);
  assert.equal(first.progress.fileCount, 3);

  await writeFile(path.join(project, 'new.txt'), 'new');
  const future = new Date(Date.now() + 3000);
  await utimes(project, future, future);
  const second = await scanDirectory(root, { incremental: true });
  assert.equal(second.entries.has(path.join(project, 'new.txt')), true);
  assert.equal(second.entries.get(root)?.size, 12);
  assert.equal(second.entries.get(project)?.size, 9);
  assert.equal(second.progress.fileCount, 4);

  await rm(path.join(project, 'one.txt'));
  const later = new Date(Date.now() + 6000);
  await utimes(project, later, later);
  const third = await scanDirectory(root, { incremental: true });
  assert.equal(third.entries.has(path.join(project, 'one.txt')), false);
  assert.equal(third.entries.get(root)?.size, 9);
  assert.equal(third.entries.get(project)?.size, 6);
  assert.equal(third.progress.fileCount, 3);
});

test('scan snapshot restores once on restart and background incremental updates changed files', async t => {
  await rm(snapshotFile, { force: true });
  const root = await createTemporaryRoot();
  const realRoot = await realpath(root);
  await writeFile(path.join(root, 'a.txt'), 'a');
  const first = await scanRoot(root);
  assert.equal(first.state, 'completed');
  assert.equal(first.progress.fileCount, 1);
  const saved = await stat(snapshotFile);
  assert.ok(saved.size > 0);

  await writeFile(path.join(root, 'b.txt'), 'bb');
  const future = new Date(Date.now() + 3000);
  await utimes(root, future, future);

  for (const key of Object.keys(require.cache)) {
    if (key.endsWith('/dist/runtime/scanner.js') || key.endsWith('/dist/runtime/service.js')) delete require.cache[key];
  }
  const fresh = require(path.join(rootDirectory, 'dist/runtime/service.js'));
  const fs = require('node:fs/promises');
  const originalRead = fs.readFile;
  const originalRename = fs.rename;
  let savedRefresh = false;
  t.mock.method(fs, 'rename', async (from, to) => {
    await originalRename(from, to);
    if (to === snapshotFile) savedRefresh = true;
  });
  let reads = 0;
  t.mock.method(fs, 'readFile', (file, ...args) => {
    if (file === snapshotFile) reads++;
    return originalRead(file, ...args);
  });
  const [restored, concurrent] = await Promise.all([fresh.handlers['ui.scan.current']({}), fresh.handlers['ui.scan.current']({})]);
  assert.equal(concurrent.jobId, restored.jobId);
  assert.equal(reads, 1);
  assert.equal(restored.state, 'completed');
  assert.equal(restored.rootPath, realRoot);

  let current = restored;
  for (let index = 0; index < 300 && !savedRefresh; index += 1) {
    await new Promise(resolve => setTimeout(resolve, 10));
    current = await fresh.handlers['ui.scan.current']({});
  }
  assert.ok(savedRefresh);
  assert.equal(current.progress.fileCount, 2);
  const listing = await fresh.handlers['ui.scan.files']({ jobId: current.jobId, mode: 'directory', directoryPath: realRoot });
  assert.deepEqual(listing.items.map(item => item.name).sort(), ['a.txt', 'b.txt']);
  await rm(snapshotFile, { force: true });
});

test('empty cleanup moves candidates into trash instead of deleting, and exposes all candidates', async () => {
  const root = await createTemporaryRoot();
  const empty = path.join(root, 'empty');
  const leaf = path.join(root, 'chain', 'leaf');
  const keep = path.join(root, 'keep');
  await mkdir(empty);
  await mkdir(leaf, { recursive: true });
  await mkdir(keep);
  await writeFile(path.join(keep, 'file.txt'), 'keep');
  await scanRoot(root);
  const listed = await handlers['ui.scan.files']({ mode: 'empty' });
  assert.equal(listed.total, 2);
  assert.deepEqual(listed.cleanup, { count: 2, bytes: 0, unknown: 0 });
  const all = await handlers['ui.scan.cleanup']({ mode: 'empty' });
  assert.equal(all.count, 2);
  assert.deepEqual(all.items.map(item => path.relative(root, item.path)).sort(), ['chain/leaf', 'empty'].sort());
  const cleaned = await handlers['ui.files.cleanEmpty']({});
  assert.equal(cleaned.failures.length, 0);
  assert.equal(cleaned.doneItems.length, 2);
  assert.ok(cleaned.doneItems.every(item => /^[a-f0-9]{32}$/.test(item.id) && item.kind === 'directory'));
  assert.deepEqual(cleaned.done.map(item => path.relative(root, item)).sort(), [path.join('chain', 'leaf'), 'empty'].sort());
  await assert.rejects(stat(empty));
  await assert.rejects(stat(leaf));
  assert.equal(fsExists(path.join(root, TRASH_DIRECTORY)), true);
  assert.equal(await readFile(path.join(keep, 'file.txt'), 'utf8'), 'keep');
  assert.equal((await handlers['ui.scan.files']({ mode: 'empty' })).total, 0);
  const trash = await handlers['ui.trash.list']({});
  assert.equal(trash.total, 2);
  assert.deepEqual(trash.items.map(item => item.name).sort(), ['empty', 'leaf']);
  assert.deepEqual(trash.items.map(item => item.id).sort(), cleaned.doneItems.map(item => item.id).sort());
  assert.ok(trash.items.every(item => item.kind === 'directory'));
  const status = await handlers['ui.scan.current']({});
  assert.equal(status.progress.directoryCount, 2);
  const leafItem = trash.items.find(item => item.name === 'leaf');
  const emptyItem = trash.items.find(item => item.name === 'empty');
  await handlers['ui.trash.purge']({ id: emptyItem.id });
  await assert.rejects(stat(path.join(root, TRASH_DIRECTORY, `${emptyItem.id}.item`)));
  assert.equal((await handlers['ui.trash.list']({})).total, 1);
  await handlers['ui.trash.restore']({ id: leafItem.id });
  assert.equal((await stat(leaf)).isDirectory(), true);
  assert.equal((await handlers['ui.trash.list']({})).total, 0);
});

test('empty cleanup skips directories that gained files after scanning and resyncs the index', async () => {
  const root = await createTemporaryRoot();
  const victim = path.join(root, 'victim');
  await mkdir(victim);
  await scanRoot(root);
  await writeFile(path.join(victim, 'late.txt'), 'new');
  const result = await handlers['ui.files.cleanEmpty']({});
  assert.equal(result.done.length, 0);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0].message, /出现了文件|不再是/);
  assert.equal(await readFile(path.join(victim, 'late.txt'), 'utf8'), 'new');
  assert.equal((await handlers['ui.scan.files']({ mode: 'empty' })).total, 0);
  const dir = await handlers['ui.scan.files']({ mode: 'directory', directoryPath: root });
  assert.equal(dir.items.find(item => item.path === victim)?.size, 3);
  assert.equal((await handlers['ui.trash.list']({})).total, 0);
});

test('cache cleanup moves directories into trash, preserves symlink targets, and reports moved size', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, '.cache', 'nested'), { recursive: true });
  await writeFile(path.join(root, '.cache', 'nested', 'blob.bin'), '12345');
  await mkdir(path.join(root, 'project', 'cache'), { recursive: true });
  await writeFile(path.join(root, 'project', 'cache', 'data'), '123');
  await mkdir(path.join(root, 'project', 'node_modules', 'pkg'), { recursive: true });
  await writeFile(path.join(root, 'project', 'node_modules', 'pkg', 'index.js'), 'kept');
  await mkdir(path.join(root, '.cargo', 'registry', 'index'), { recursive: true });
  await writeFile(path.join(root, '.cargo', 'registry', 'index', 'meta'), '1234');
  await writeFile(path.join(root, 'outside.txt'), 'safe');
  await symlink(path.join(root, 'outside.txt'), path.join(root, '.cache', 'outside-link'));
  await scanRoot(root);
  const cache = await handlers['ui.scan.files']({ mode: 'cache' });
  assert.equal(cache.total, 3);
  assert.equal(cache.cleanup.count, 3);
  assert.equal(cache.cleanup.unknown, 0);
  assert.ok(cache.cleanup.bytes > 12);
  assert.deepEqual(cache.items.map(item => path.relative(root, item.path)).sort(), ['.cache', path.join('.cargo', 'registry'), path.join('project', 'cache')].sort());
  const all = await handlers['ui.scan.cleanup']({ mode: 'cache' });
  assert.equal(all.count, 3);
  assert.equal(all.bytes, cache.cleanup.bytes);
  assert.equal(all.unknown, 0);
  const cleaned = await handlers['ui.files.cleanCache']({});
  assert.equal(cleaned.failures.length, 0);
  assert.equal(cleaned.done.length, 3);
  assert.equal(cleaned.doneItems.length, 3);
  assert.ok(cleaned.doneItems.every(item => /^[a-f0-9]{32}$/.test(item.id)));
  assert.equal(cleaned.movedBytes, cache.cleanup.bytes);
  assert.equal(cleaned.unknown, 0);
  for (const removed of ['.cache', path.join('project', 'cache'), path.join('.cargo', 'registry')]) await assert.rejects(stat(path.join(root, removed)));
  assert.equal(await readFile(path.join(root, 'outside.txt'), 'utf8'), 'safe');
  assert.equal(await readFile(path.join(root, 'project', 'node_modules', 'pkg', 'index.js'), 'utf8'), 'kept');
  assert.equal((await handlers['ui.scan.files']({ mode: 'cache' })).total, 0);
  const trash = await handlers['ui.trash.list']({});
  assert.equal(trash.total, 3);
  assert.deepEqual(trash.items.map(item => item.name).sort(), ['.cache', 'cache', 'registry']);
  const cacheItem = trash.items.find(item => item.name === '.cache');
  await handlers['ui.trash.purge']({ id: cacheItem.id });
  assert.equal(await readFile(path.join(root, 'outside.txt'), 'utf8'), 'safe');
  assert.equal((await handlers['ui.trash.list']({})).total, 2);
  const home = await handlers['ui.home']({});
  assert.equal(home.counts.totalBytes, 'safe'.length + 'kept'.length);
  const status = await handlers['ui.scan.current']({});
  assert.equal(status.progress.directoryCount, 4);
});

test('fast scan folded cache directories move to trash with unknown size accounting', async () => {
  const root = await createTemporaryRoot();
  await mkdir(path.join(root, '.npm', '_cacache'), { recursive: true });
  await writeFile(path.join(root, '.npm', '_cacache', 'blob'), '123456');
  await scanRoot(root, { fast: true });
  const cache = await handlers['ui.scan.files']({ mode: 'cache' });
  assert.equal(cache.total, 1);
  assert.equal(cache.items[0].folded, true);
  assert.deepEqual(cache.cleanup, { count: 1, bytes: 0, unknown: 1 });
  const all = await handlers['ui.scan.cleanup']({ mode: 'cache' });
  assert.equal(all.count, 1);
  assert.equal(all.items[0].folded, true);
  const cleaned = await handlers['ui.files.cleanCache']({});
  assert.equal(cleaned.failures.length, 0);
  assert.equal(cleaned.done.length, 1);
  assert.equal(cleaned.movedBytes, 0);
  assert.equal(cleaned.unknown, 1);
  await assert.rejects(stat(path.join(root, '.npm')));
  const trash = await handlers['ui.trash.list']({});
  assert.equal(trash.total, 1);
  assert.equal(trash.items[0].name, '.npm');
});

test('chat history persists in plugin data file and reloads sessions with messages and drafts', async () => {
  const rawCheckpoint = {
    id: 'cp-1', revertedAt: 123,
    ops: [
      { kind: 'trash', path: '/tmp/a', trashId: 'abc', extra: 'drop' },
      { kind: 'create', path: 'x'.repeat(5000) },
      { kind: '' },
      ...Array.from({ length: 205 }, (_, index) => ({ kind: 'move', from: `/a/${index}`, to: `/b/${index}` }))
    ]
  };
  const sessionOne = {
    id: 'chat-one', title: '旧会话', messages: [
      { role: 'user', content: '旧消息', checkpoint: rawCheckpoint },
      { role: 'user', content: '无检查点id', checkpoint: { ops: [] } }
    ], history: [{ role: 'user', content: '旧消息' }],
    draft: '旧草稿', plan: [], selected: [], forwarded: '', mode: 'readonly', usage: { input: 1, output: 2 }, createdAt: 10, updatedAt: 20
  };
  const sessionTwo = {
    id: 'chat-two', title: '缓存清理分析',
    messages: [
      { role: 'user', content: '分析缓存' },
      { role: 'assistant', task: true, content: '完成', finalContent: '完成', steps: [{ kind: 'text', text: '过程' }], taskState: 'done', startedAt: 1, durationMs: 5, usage: { input: 3, output: 4 }, expanded: false, meta: '已完成 1s' }
    ],
    history: [{ role: 'user', content: '分析缓存' }],
    draft: '继续', plan: [{ path: '/tmp/cache', reason: '可清理' }], selected: [0], forwarded: '已发送', mode: 'execute',
    usage: { input: 5, output: 6 }, createdAt: 30, updatedAt: 40
  };
  const saved = await handlers['ui.chat.save']({ currentId: 'chat-two', sessions: [{ title: '缺少 id' }, sessionOne, sessionTwo] });
  assert.equal(saved.ok, true);
  assert.equal(saved.currentId, 'chat-two');
  assert.equal(saved.sessionCount, 2);
  const raw = JSON.parse(await readFile(chatFile, 'utf8'));
  assert.equal(raw.version, 1);
  assert.equal(raw.currentId, 'chat-two');
  assert.equal(raw.sessions.length, 2);
  assert.deepEqual(raw.sessions[1].messages[1].steps, [{ kind: 'text', text: '过程' }]);
  const loaded = await handlers['ui.chat.load']({});
  assert.equal(loaded.currentId, 'chat-two');
  assert.equal(loaded.sessions.length, 2);
  assert.equal(loaded.sessions[0].id, 'chat-one');
  assert.equal(loaded.sessions[0].draft, '旧草稿');
  assert.equal(loaded.sessions[0].messages[0].checkpoint.id, 'cp-1');
  assert.equal(loaded.sessions[0].messages[0].checkpoint.revertedAt, 123);
  assert.equal(loaded.sessions[0].messages[0].checkpoint.ops.length, 200);
  assert.deepEqual(loaded.sessions[0].messages[0].checkpoint.ops[0], { kind: 'trash', path: '/tmp/a', trashId: 'abc' });
  assert.equal(loaded.sessions[0].messages[0].checkpoint.ops[1].path.length, 4096);
  assert.equal(loaded.sessions[0].messages[1].checkpoint, undefined);
  assert.equal(loaded.sessions[1].id, 'chat-two');
  assert.equal(loaded.sessions[1].mode, 'execute');
  assert.equal(loaded.sessions[1].messages[0].content, '分析缓存');
  assert.equal(loaded.sessions[1].messages[1].finalContent, '完成');
  assert.equal(raw.sessions[1].plan, undefined);
  assert.equal(raw.sessions[1].selected, undefined);
  assert.equal(raw.sessions[1].forwarded, undefined);
  assert.ok(loaded.updatedAt > 0);

  const many = Array.from({ length: 24 }, (_, index) => ({ id: `s-${index}`, title: `会话 ${index}`, messages: [], updatedAt: index + 1 }));
  const limited = await handlers['ui.chat.save']({ currentId: 'missing', sessions: many });
  assert.equal(limited.sessionCount, 20);
  assert.equal(limited.currentId, 's-0');
  const after = await handlers['ui.chat.load']({});
  assert.equal(after.currentId, 's-0');
  assert.equal(after.sessions.length, 20);
});
