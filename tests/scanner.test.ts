import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { PLUGIN_ID, TRASH_DIRECTORY, TRASH_MARKER, scanDirectory } from '../src/runtime/scanner';

const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'container-space-manager-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

test('scans nested files and aggregates directory sizes', async () => {
  const root = await temporaryDirectory();
  await mkdir(path.join(root, '项目', 'src'), { recursive: true });
  await writeFile(path.join(root, '项目', 'src', 'main.ts'), '123456');
  await writeFile(path.join(root, 'README.md'), 'hello');

  const result = await scanDirectory(root);
  const project = result.entries.get(path.join(root, '项目'));
  const source = result.entries.get(path.join(root, '项目', 'src'));
  const rootEntry = result.entries.get(root);

  assert.equal(project?.size, 6);
  assert.equal(source?.size, 6);
  assert.equal(rootEntry?.size, 11);
  assert.equal(result.progress.fileCount, 2);
  assert.equal(result.progress.directoryCount, 2);
});

test('records symbolic links without following their targets', async () => {
  const root = await temporaryDirectory();
  await mkdir(path.join(root, 'source'));
  await writeFile(path.join(root, 'source', 'payload.txt'), 'payload');
  await symlink(path.join(root, 'source'), path.join(root, 'source-link'));

  const result = await scanDirectory(root);

  assert.equal(result.entries.get(path.join(root, 'source-link'))?.kind, 'symlink');
  assert.equal(result.entries.has(path.join(root, 'source-link', 'payload.txt')), false);
  assert.equal(result.progress.fileCount, 2);
});

test('separates only recycle directories marked by this plugin', async () => {
  const root = await temporaryDirectory();
  const trashPath = path.join(root, TRASH_DIRECTORY);
  await mkdir(trashPath);
  await writeFile(path.join(trashPath, TRASH_MARKER), JSON.stringify({ pluginId: PLUGIN_ID, version: 1 }));
  await writeFile(path.join(trashPath, '00000000000000000000000000000000.item'), 'stored');
  await writeFile(path.join(root, 'normal.txt'), 'normal');

  const result = await scanDirectory(root);

  assert.deepEqual(result.trashDirectories, [trashPath]);
  assert.equal(result.children.get(root)?.includes(trashPath), false);
  assert.equal(result.entries.has(path.join(trashPath, '00000000000000000000000000000000.item')), false);
});

test('returns a partial snapshot when cancelled', async () => {
  const root = await temporaryDirectory();
  await writeFile(path.join(root, 'a.txt'), 'a');
  const result = await scanDirectory(root, { shouldCancel: () => true });

  assert.equal(result.cancelled, true);
  assert.equal(result.entries.size, 1);
  assert.equal(result.progress.fileCount, 0);
});
