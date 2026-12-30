// Builds a dependency-free Java Android project straight with aapt2/javac/d8/apksigner,
// so the demos compile on any machine with an SDK and a JDK: no Gradle, no downloads.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { register } from 'tsx/esm/api';
register();
const { sdkRoots, which } = await import('../src/core/tools.ts');

const proj = path.resolve(process.argv[2] ?? '.');
const main = path.join(proj, 'app/src/main'), out = path.join(proj, 'build');
const ver = s => s.split(/[^\d]+/).filter(Boolean).map(Number);
const newest = l => l.sort((a, b) => { const x = ver(a), y = ver(b); return (y[0] - x[0]) || ((y[1] ?? 0) - (x[1] ?? 0)); })[0];
const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
const pick = (sub, ok) => { for (const r of sdkRoots()) { const v = newest(ls(path.join(r, sub)).filter(n => ok(path.join(r, sub, n)))); if (v) return path.join(r, sub, v); } throw new Error(`No Android SDK with ${sub} found`); };
const win = process.platform === 'win32';
const bt = pick('build-tools', d => fs.existsSync(path.join(d, 'lib/d8.jar')));
const platform = path.join(pick('platforms', d => fs.existsSync(path.join(d, 'android.jar')) && ver(path.basename(d))[0] <= 36), 'android.jar');
const jbin = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin') : path.dirname(which('javac') ?? '');
const java = path.join(jbin, 'java' + (win ? '.exe' : '')), javac = path.join(jbin, 'javac' + (win ? '.exe' : '')), keytool = path.join(jbin, 'keytool' + (win ? '.exe' : ''));
const run = (c, a) => { const r = spawnSync(c, a, { encoding: 'utf8' }); if (r.status !== 0) { console.error(`${path.basename(c)} failed\n${r.error ?? ''}${r.stdout}${r.stderr}`); process.exit(1); } };
const walk = (d, ext) => ls(d).flatMap(f => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p, ext) : p.endsWith(ext) ? [p] : []; });

fs.rmSync(out, { recursive: true, force: true });
for (const d of ['gen', 'classes', 'dex']) fs.mkdirSync(path.join(out, d), { recursive: true });
const o = f => path.join(out, f), aapt = path.join(bt, 'aapt2' + (win ? '.exe' : ''));
run(aapt, ['compile', '--dir', path.join(main, 'res'), '-o', o('res.zip')]);
run(aapt, ['link', '-I', platform, '--manifest', path.join(main, 'AndroidManifest.xml'), '--java', o('gen'), '--debug-mode', '--min-sdk-version', '26', '--target-sdk-version', '34', '-o', o('base.apk'), o('res.zip')]);
run(javac, ['-nowarn', '-Xlint:-options', '-encoding', 'UTF-8', '--release', '11', '-cp', platform, '-d', o('classes'), ...walk(path.join(main, 'java'), '.java'), ...walk(o('gen'), '.java')]);
run(java, ['-cp', path.join(bt, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--debug', '--min-api', '26', '--lib', platform, '--output', o('dex'), ...walk(o('classes'), '.class')]);
// Append classes.dex with the JDK's jar tool (0 = stored is not needed for dex).
run(path.join(jbin, 'jar' + (win ? '.exe' : '')), ['uf', o('base.apk'), '-C', o('dex'), 'classes.dex']);
run(path.join(bt, 'zipalign' + (win ? '.exe' : '')), ['-f', '4', o('base.apk'), o('aligned.apk')]);
const ks = path.join(process.env.MOBILE_BRAG_HOME ?? path.join(os.homedir(), '.mobile-brag'), 'demo-debug.keystore');
if (!fs.existsSync(ks)) { fs.mkdirSync(path.dirname(ks), { recursive: true }); const tmp = `${ks}.${process.pid}`; run(keytool, ['-genkeypair', '-keystore', tmp, '-storepass', 'android', '-keypass', 'android', '-alias', 'demo', '-dname', 'CN=Mobile Brag Demo', '-keyalg', 'RSA', '-validity', '10000']); try { fs.linkSync(tmp, ks); } catch { /* a parallel build got there first */ } fs.rmSync(tmp); }
run(java, ['-jar', path.join(bt, 'lib/apksigner.jar'), 'sign', '--ks', ks, '--ks-pass', 'pass:android', '--out', o('app-debug.apk'), o('aligned.apk')]);
console.log(o('app-debug.apk'));
