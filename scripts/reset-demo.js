// Ricrea demo-app/ da demo-template/ con un repository git pulito. Usalo prima di ogni prova della demo.
import { cpSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'demo-template');
const dst = path.join(root, 'demo-app');

if (existsSync(dst)) rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true });

const git = (...args) => execFileSync('git', args, { cwd: dst, stdio: 'pipe' });
git('init', '-q', '-b', 'main');
git('config', 'user.name', 'Sonar');
git('config', 'user.email', 'sonar@example.invalid');
git('config', 'core.autocrlf', 'false');
git('add', '-A');
git('commit', '-q', '-m', 'Stato iniziale della demo');

console.log('demo-app ricreata con un repository git pulito.');
