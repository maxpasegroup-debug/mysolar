import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { clientFile } from '../client/legacy/feature-files.mjs';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'client/public/dist/ui');
await mkdir(output, { recursive: true });
const stylesheet = resolve(root, 'client/components/ui/screens.css');
const css = await postcss([tailwind({ base: root, optimize: true })])
  .process(await readFile(stylesheet, 'utf8'), { from: stylesheet });
await build({
  entryPoints: {screens:resolve(root, 'client/components/ui/screens.jsx'), 'site-scroll':resolve(root, 'client/legacy/site-scroll.js'),
    'legal-centre':resolve(root, 'client/components/ui/legal-centre.jsx')},
  outdir: output,
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  alias: { 'next/image': resolve(root, 'client/components/workspace/static-image.jsx') },
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' }
});
await writeFile(resolve(output, 'screens.css'), css.css);
const legalStyle = resolve(root, 'client/components/ui/legal-centre.css');
const legalCss = await postcss([tailwind({base: root, optimize: true})])
  .process(await readFile(legalStyle, 'utf8'), {from: legalStyle});
await writeFile(resolve(output, 'legal-centre.css'), legalCss.css);
await build({
  entryPoints: [resolve(root, 'client/components/ui/landing-motion.js')],
  outfile: resolve(output, 'landing-motion.js'),
  bundle: true,
  format: 'esm',
  minify: true
});

// Keep the offline page independent of the workspace's network-loaded chunks.
await build({
  entryPoints: [resolve(root, 'client/components/ui/offline.jsx')],
  outfile: resolve(output, 'offline.js'),
  bundle: true,
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' }
});

// Keep the presenters' shared lexical scope while Next compiles the browser entry and its chunks.
const template = await readFile(resolve(root, 'client/legacy/index.html'), 'utf8');
const names = [...template.matchAll(/<script defer src="\.\/([^"]+)"><\/script>/g)].map(match => clientFile(match[1]));
const sources = await Promise.all(names.map(async name => {
  const source = await readFile(resolve(root, name), 'utf8');
  return '// ' + name + '\n' + source;
}));
const version = createHash('sha256').update(sources.join('\n')).digest('hex');
const moduleSource = [
  "'use client';",
  'export function mountWorkspace() {',
  '  Object.assign(window, { render, setInterfaceLanguage });',
  sources.join('\n;\n'),
  '}',
  // Existing event handlers close over the current presenters. A full refresh binds the edited ones once.
  "if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {",
  '  import.meta.webpackHot?.accept();',
  '  const version = ' + JSON.stringify(version) + ';',
  '  const previous = window.solarPresenterVersion;',
  '  window.solarPresenterVersion = version;',
  '  if (previous && previous !== version) location.reload();',
  '}',
].join('\n');
const directory = resolve(root, 'client/generated');
const entry = resolve(directory, 'workspace.js');
await mkdir(directory, { recursive: true });
const previous = await readFile(entry, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
if (moduleSource !== previous) {
  const temporary = entry + '.' + process.pid + '.tmp';
  await writeFile(temporary, moduleSource);
  await rename(temporary, entry);
}
