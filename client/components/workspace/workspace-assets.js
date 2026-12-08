import 'server-only';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Keep stylesheet precedence identical on the Next workspace and the standalone HTML shell.
const project = existsSync(join(process.cwd(), 'legacy/index.html')) ? process.cwd() : join(process.cwd(), 'client');
const template = readFileSync(join(project, 'legacy/index.html'), 'utf8');
export const stylesheets = [...template.matchAll(/<link rel="stylesheet" href="\.(\/[\w./-]+\.css)">/g)].map(match => match[1]);
