#!/usr/bin/env node
// Installs, updates or removes the skill for the current user. No admin rights, and nothing outside ~/.claude/skills and ~/.mobile-brag.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.dirname(fileURLToPath(import.meta.url)), args = new Set(process.argv.slice(2));
const skills = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'skills'), dst = path.join(skills, 'mobile-brag'), home = process.env.MOBILE_BRAG_HOME ?? path.join(os.homedir(), '.mobile-brag');
const ours = () => { try { return JSON.parse(fs.readFileSync(path.join(dst, 'package.json'), 'utf8')).name === 'mobile-brag'; } catch { return false; } };
const die = m => { console.error(m); process.exit(1); };
if (args.has('--help')) { console.log('install [--uninstall] [--skip-doctor]\nRun it again to update.'); process.exit(0); }
if (fs.existsSync(dst) && !ours()) die(`${dst} exists and is not Mobile Brag. Move it first.`);

if (args.has('--uninstall')) {
  if (!fs.existsSync(dst)) die('Mobile Brag is not installed.');
  if (path.resolve(src) === path.resolve(dst)) process.chdir(os.homedir());
  fs.rmSync(dst, { recursive: true, force: true });
  console.log(`Removed ${dst}\nKept ${home} (settings, and any Android SDK or emulator you put there) and all recordings. Delete them yourself if you don't want them.`); process.exit(0);
}
if (+process.versions.node.split('.')[0] < 20) die(`Node.js 20 or later is needed; this is ${process.version}.`);

if (path.resolve(src) !== path.resolve(dst)) {
  const items = ['SKILL.md', 'README.md', 'LICENSE', 'package.json', 'package-lock.json', 'tsconfig.json', 'install.mjs', 'install.sh', 'install.ps1', 'bin', 'src', 'remotion', 'config', 'schemas', 'docs', 'scripts', 'tests', 'examples'];
  const updating = fs.existsSync(dst); fs.mkdirSync(dst, { recursive: true });
  for (const i of items) { fs.rmSync(path.join(dst, i), { recursive: true, force: true }); fs.cpSync(path.join(src, i), path.join(dst, i), { recursive: true, filter: f => !/[\\/](build|mobile-brag-output|node_modules)$/.test(f) }); }
  console.log(`${updating ? 'Updated' : 'Copied to'} ${dst}`);
}
console.log('Installing packages (about 330 MB, into the skill folder)...');
const npm = spawnSync('npm', ['ci', '--omit=dev', '--no-fund', '--no-audit'], { cwd: dst, stdio: 'inherit', shell: process.platform === 'win32' });
if (npm.status !== 0) die('npm failed. The skill files are in place; fix the problem and run the installer again.');
fs.mkdirSync(home, { recursive: true });
const cfg = path.join(home, 'config.json'); if (!fs.existsSync(cfg)) { fs.copyFileSync(path.join(dst, 'config/default.json'), cfg); console.log(`Settings: ${cfg}`); }
if (!args.has('--skip-doctor')) { console.log('\nDiagnosis\n'); spawnSync(process.execPath, [path.join(dst, 'bin/mobile-brag.mjs'), 'doctor'], { stdio: 'inherit' }); }
console.log('\nDone. In any mobile project, type /mobile-brag in Claude Code. If it is not in the menu yet, restart Claude Code.');
