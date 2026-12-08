import {spawn} from 'node:child_process';
import {watch} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const client = fileURLToPath(new URL('../', import.meta.url));
const build = fileURLToPath(new URL('../../scripts/build-ui.mjs', import.meta.url));
const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const web = spawn(process.execPath, [next, 'dev', '--webpack', ...process.argv.slice(2)], {cwd:client, stdio:'inherit'});
let timer, builder, changed = false, closing = false;
function rebuild() {
  if (closing) return;
  if (builder) { changed = true; return; }
  builder = spawn(process.execPath, [build], {cwd:client, stdio:'inherit'});
  builder.once('exit', () => {
    builder = null;
    if (changed) { changed = false; rebuild(); }
  });
}
const watched = ['features', 'legacy', 'components/ui', 'public/src', '../shared'].map(path =>
  watch(new URL('../' + path + '/', import.meta.url), {recursive:true}, () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 150);
  })
);
function stop(signal) { web.kill(signal); }
process.once('SIGINT', () => stop('SIGINT'));
process.once('SIGTERM', () => stop('SIGTERM'));
web.on('exit', (code, signal) => {
  closing = true;
  clearTimeout(timer);
  watched.forEach(watcher => watcher.close());
  builder?.kill();
  process.exitCode = code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1);
});
