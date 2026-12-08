import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const mode = process.argv[2];
if (!['dev', 'start'].includes(mode)) throw new Error('Choose dev or start.');
function runWorkspace(name) {
  // npm_execpath is the actual npm CLI script on both Windows and Unix.
  return spawn(process.execPath, [process.env.npm_execpath, 'run', mode, '--workspace', name], {
    cwd:root, stdio:'inherit', detached:process.platform !== 'win32'
  });
}
const api = runWorkspace('@my-solar/server');
const web = runWorkspace('@my-solar/client');
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of [api, web]) {
    try {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {stdio:'ignore'});
      else process.kill(-child.pid, 'SIGTERM');
    } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
}
for (const child of [api, web]) {
  child.on('error', () => stop(1));
  child.on('exit', (code, signal) => stop(code ?? (signal ? 1 : 0)));
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
