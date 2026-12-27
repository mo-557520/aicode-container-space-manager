const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
process.env.CONTAINER_SPACE_SCAN_SNAPSHOT_FILE = path.join(os.tmpdir(), `container-space-manager-startup-scan-${process.pid}.json.gz`);
const manifest = require('../plugin.json');

test('plugin does not auto scan on startup and persists the chosen scan mode', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csm-prefs-'));
  const previous = process.env.AICODE_DATA_DIR;
  process.env.AICODE_DATA_DIR = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.AICODE_DATA_DIR;
    else process.env.AICODE_DATA_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  function coldStart() {
    for (const name of ['service.js', 'scanner.js', 'sdk.js']) {
      const file = require.resolve(`../dist/runtime/${name}`);
      delete require.cache[file];
    }
    return require('../dist/runtime/service.js').handlers;
  }
  assert.equal(manifest.runtime.resident, true);
  assert.equal((manifest.contributes.hooks || []).some((hook) => hook.event === 'app.started'), false);
  const handlers = coldStart();
  assert.equal(typeof handlers['hooks.boot'], 'undefined');
  assert.equal(await handlers['ui.scan.current']({}), null);
  assert.deepEqual(await handlers['ui.prefs.get']({}), { fastScan: true });
  fs.writeFileSync(path.join(dir, 'full-scan.enabled'), '');
  const migrated = await handlers['ui.prefs.get']({ legacy: { theme: 'light', fastScan: true, aiNotesAuto: true, unrecognized: 'discarded' } });
  assert.deepEqual(migrated, { fastScan: false, theme: 'light', aiNotesAuto: true });
  const [,, saved] = await Promise.all([
    handlers['ui.prefs.set']({ theme: 'dark', fastScan: true }),
    handlers['ui.prefs.set']({ aiNotesExpanded: false, aiProviderId: 'provider', aiModel: 'model', opticalTheme: 'ice' }),
    handlers['ui.prefs.get']({})
  ]);
  const expected = { theme: 'dark', fastScan: true, aiNotesAuto: true, aiNotesExpanded: false, aiProviderId: 'provider', aiModel: 'model', opticalTheme: 'ice' };
  assert.deepEqual(saved, expected);
  const restarted = coldStart();
  assert.deepEqual(await restarted['ui.prefs.get']({ legacy: { theme: 'light', fastScan: false } }), expected);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'preferences.json'), 'utf8')), expected);
  await assert.rejects(restarted['ui.prefs.set']({ columnWidths: { name: '0px', date: '1px', type: '2px', size: '3px' } }), /插件设置无效/);
  await assert.rejects(restarted['ui.prefs.set']({ opticalTheme: 'invalid' }), /插件设置无效/);
  fs.writeFileSync(path.join(dir, 'preferences.json'), '{');
  await assert.rejects(restarted['ui.prefs.set']({ theme: 'light' }), SyntaxError);
  assert.equal(fs.readFileSync(path.join(dir, 'preferences.json'), 'utf8'), '{');
});
