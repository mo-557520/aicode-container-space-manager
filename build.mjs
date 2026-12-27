import { createRequire } from 'node:module';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);

function loadBabel(packageName, systemPath) {
  try {
    return require(packageName);
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return require(systemPath);
  }
}

const { transformFileSync } = loadBabel('@babel/core', '/usr/share/nodejs/@babel/core/lib/index.js');
const presetTypescript = loadBabel('@babel/preset-typescript', '/usr/share/nodejs/@babel/preset-typescript/lib/index.js');
const presetEnv = loadBabel('@babel/preset-env', '/usr/share/nodejs/@babel/preset-env/lib/index.js');
const commonjs = loadBabel('@babel/plugin-transform-modules-commonjs', '/usr/share/nodejs/@babel/plugin-transform-modules-commonjs/lib/index.js');

const root = process.cwd();
const outDir = path.join(root, 'dist');
const runtimeDir = path.join(outDir, 'runtime');
await mkdir(runtimeDir, { recursive: true });

const runtimeFiles = ['scanner.ts', 'viewers.ts', 'service.ts', 'sdk.ts', 'index.ts'];
for (const filename of runtimeFiles) {
  const source = path.join(root, 'src', 'runtime', filename);
  const target = path.join(runtimeDir, filename.replace(/\.ts$/, '.js'));
  const result = transformFileSync(source, {
    filename: source,
    sourceType: 'module',
    presets: [
      [presetTypescript, { onlyRemoveTypeImports: true }],
      [presetEnv, { targets: { node: '12' }, modules: false }]
    ],
    plugins: [[commonjs, { loose: true }]]
  });
  if (!result?.code) throw new Error(`无法转换 ${filename}`);
  await writeFile(target, result.code, 'utf8');
}

await writeFile(path.join(outDir, 'main.js'), "module.exports = require('./runtime/index.js');\n", 'utf8');
const pages = path.join(outDir, 'pages');
const modules = path.join(root, 'node_modules');
await mkdir(pages, { recursive: true });
for (const filename of ['index.html', 'main.js', 'app.css', 'optical-glass.css', 'optical-glass.js', 'mp4.js', 'pdf.js']) {
  await copyFile(path.join(root, 'src/pages', filename), path.join(pages, filename));
}
await copyFile(path.join(root, 'src/assets/icon.png'), path.join(outDir, 'icon.png'));
const pdf = path.join(modules, 'pdfjs-dist');
const targetPdf = path.join(pages, 'pdfjs');
await mkdir(targetPdf, { recursive: true });
for (const name of ['pdf.min', 'pdf.worker.min']) {
  await copyFile(path.join(pdf, 'legacy/build', `${name}.mjs`), path.join(targetPdf, `${name}.js`));
}
await copyFile(path.join(pdf, 'LICENSE'), path.join(targetPdf, 'LICENSE'));
for (const collection of ['standard_fonts', 'cmaps', 'wasm', 'iccs']) {
  const src = path.join(pdf, collection);
  const dst = path.join(targetPdf, collection);
  await mkdir(dst, { recursive: true });
  for (const name of await readdir(src)) await copyFile(path.join(src, name), path.join(dst, name));
}
// The host serves .js as JavaScript; ES module loading rejects the generic .mjs MIME type.
const mp4 = path.join(modules, 'mp4box');
const targetMp4 = path.join(pages, 'mp4box');
await mkdir(targetMp4, { recursive: true });
await copyFile(path.join(mp4, 'LICENSE'), path.join(targetMp4, 'LICENSE'));
for (const name of await readdir(path.join(mp4, 'dist'))) {
  if (!name.endsWith('.mjs') || name === 'mp4box.simple.mjs') continue;
  const js = await readFile(path.join(mp4, 'dist', name), 'utf8');
  await writeFile(path.join(targetMp4, name.replace(/\.mjs$/, '.js')), js.replace(/\.mjs(?=["'])/g, '.js'));
}
await writeFile(path.join(targetMp4, 'NOTICE.txt'), 'MP4Box.js 2.6.0: ES module filenames and references changed from .mjs to .js.\n');
for (const name of ['libarchive-node.mjs', 'worker-bundle-node.mjs', 'libarchive.wasm']) {
  await copyFile(path.join(modules, 'libarchive.js/dist', name), path.join(runtimeDir, name));
}
for (const name of ['libarchive.js', 'comlink']) {
  await copyFile(path.join(modules, name, 'LICENSE'), path.join(runtimeDir, `LICENSE-${name}.txt`));
}
for (const name of await readdir(path.join(root, 'src/runtime'))) {
  if (name.endsWith('.mjs')) await copyFile(path.join(root, 'src/runtime', name), path.join(runtimeDir, name));
}
console.log(`Built runtime and page sources into ${outDir}`);
