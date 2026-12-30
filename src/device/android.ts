import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { XMLParser } from 'fast-xml-parser';
import { must, run, sleep, type Result } from '../core/proc.ts';
import { log } from '../core/run.ts';
import { adbPath, emulatorPath, sdkRoots, HOME } from '../core/tools.ts';
import { BragError, type Point, type Segment } from '../core/types.ts';
import { frameTimes, probe } from '../recording/video.ts';
import { Img } from '../vision/image.ts';
import type { Device, Recorder, UiNode } from './device.ts';

const adb = () => { const a = adbPath(); if (!a) throw new BragError('adb was not found', 'Install Android platform-tools or set ANDROID_HOME.'); return a; };
/**
 * Unity, Android Studio and other tools restart the shared adb server whenever they start, which would cut a take
 * short. Emulators are therefore driven through a private server; "--one-device none" keeps it off USB phones.
 */
const PORT = process.env.MOBILE_BRAG_ADB_PORT ?? '5038';
let own: Promise<unknown> | undefined;
const base = (serial: string) => serial.startsWith('emulator-') ? ['-P', PORT, '-s', serial] : ['-s', serial];
const privateServer = async (serial: string, again = false) => {
  if (!serial.startsWith('emulator-')) return;
  if (again) own = undefined;
  await (own ??= run(adb(), ['-P', PORT, '--one-device', 'none', 'start-server'], { timeout: 20000 }).then(() => run(adb(), [...base(serial), 'wait-for-device'], { timeout: 20000 })).catch(() => null));
};
/** The connection to the device broke before the command ran, as opposed to the command failing. */
const DROPPED = /daemon not running|device offline|device '[^']*' not found|no devices\/emulators|connection reset|cannot connect to daemon|protocol fault|closed$/im;
async function resilient(serial: string, args: string[], timeout: number): Promise<Result> {
  await privateServer(serial);
  for (let i = 0; ; i++) {
    const r = await run(adb(), [...base(serial), ...args], { timeout });
    if (r.code === 0 || i >= 3 || !DROPPED.test(r.stderr.trim())) return r;
    log(`  adb connection dropped, reconnecting (${r.stderr.trim().split(/\r?\n/).pop()})`);
    await privateServer(serial, true); await run(adb(), [...base(serial), 'wait-for-device'], { timeout: 30000 }).catch(() => null); await sleep(400);
  }
}
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const r = Math.round;

export async function listAndroid(): Promise<{ serial: string; state: string; model: string }[]> {
  if (!adbPath()) return [];
  // Ask both servers: the shared one may be restarting at this very moment.
  await run(adb(), ['-P', PORT, '--one-device', 'none', 'start-server'], { timeout: 20000 }).catch(() => null);
  const [shared, mine] = await Promise.all([[], ['-P', PORT]].map(a => run(adb(), [...a, 'devices', '-l'], { timeout: 20000 }).then(r => r.stdout.toString(), () => '')));
  const seen = new Set<string>();
  return [...mine.split(/\r?\n/).filter(l => l.startsWith('emulator-')), ...shared.split(/\r?\n/)].filter(l => { const s = l.split(/\s/)[0]; return !!s && !seen.has(s) && !!seen.add(s); })
    .join('\n').split('\n').map(l => /^(\S+)\s+(device|offline|unauthorized)\b(.*)$/.exec(l.trim())).filter(m => !!m)
    .map(m => ({ serial: m![1], state: m![2], model: /model:(\S+)/.exec(m![3])?.[1] ?? m![1] }));
}

export async function listAvds(): Promise<string[]> {
  const e = emulatorPath();
  if (!e) return [];
  const r = await run(e, ['-list-avds'], { timeout: 20000, env: emulatorEnv() });
  return r.stdout.toString().split(/\r?\n/).map(s => s.trim()).filter(s => /^[\w.-]+$/.test(s));
}

function emulatorEnv(): NodeJS.ProcessEnv {
  const root = sdkRoots().find(s => fs.existsSync(path.join(s, 'emulator')));
  const own = path.join(HOME, 'avd');
  return { ...process.env, ...(root ? { ANDROID_HOME: root, ANDROID_SDK_ROOT: root } : {}), ...(fs.existsSync(own) && !process.env.ANDROID_AVD_HOME ? { ANDROID_AVD_HOME: own } : {}) };
}

export async function bootAvd(name: string, headless = true): Promise<string> {
  const { spawn } = await import('node:child_process');
  const before = new Set((await listAndroid()).map(d => d.serial));
  fs.mkdirSync(HOME, { recursive: true });
  const logFd = fs.openSync(path.join(HOME, 'emulator.log'), 'w');
  const p = spawn(emulatorPath()!, ['-avd', name, '-no-boot-anim', '-no-audio', '-gpu', process.env.MOBILE_BRAG_GPU ?? 'host', ...(headless ? ['-no-window'] : [])],
    { detached: true, stdio: ['ignore', logFd, logFd], env: emulatorEnv(), windowsHide: true });
  p.unref();
  for (let i = 0; i < 180; i++) {
    await sleep(1000);
    if (p.exitCode !== null) break;
    const d = (await listAndroid()).find(d => !before.has(d.serial) && d.state === 'device');
    if (d && (await run(adb(), [...base(d.serial), 'shell', 'getprop', 'sys.boot_completed'], { timeout: 8000 }).catch(() => null))?.stdout.toString().trim() === '1') {
      await sleep(2500);
      return d.serial;
    }
  }
  throw new BragError(`Emulator ${name} did not boot`, `See ${path.join(HOME, 'emulator.log')}`);
}

export function parseUiXml(xml: string): UiNode[] {
  const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', processEntities: true, htmlEntities: true }).parse(xml);
  const out: UiNode[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(n.bounds ?? '');
    if (b) {
      const [x1, y1, x2, y2] = b.slice(1).map(Number);
      const cls = String(n.class ?? '');
      out.push({
        id: String(n['resource-id'] ?? '').replace(/^.*:id\//, ''), text: String(n.text ?? ''), desc: String(n['content-desc'] ?? ''), cls, pkg: String(n.package ?? ''),
        clickable: n.clickable === 'true', scrollable: n.scrollable === 'true', editable: /EditText/.test(cls), checked: n.checked === 'true', enabled: n.enabled !== 'false',
        bounds: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
      });
    }
    walk(n.node);
  };
  walk(doc.hierarchy);
  return out;
}

export class AndroidDevice implements Device {
  platform = 'android' as const;
  name = ''; isEmulator = false;
  private clock = 0; // device boottime minus host monotonic, ms
  private constructor(public id: string) {}

  static async open(serial: string): Promise<AndroidDevice> {
    const d = new AndroidDevice(serial);
    const props = await d.sh('getprop ro.product.model; getprop ro.kernel.qemu; getprop ro.boot.qemu; getprop ro.build.version.release');
    const [model, q1, q2, rel] = props.split(/\r?\n/).map(s => s.trim());
    d.isEmulator = q1 === '1' || q2 === '1' || serial.startsWith('emulator-');
    d.name = `${model} (Android ${rel})`;
    await d.syncClock();
    return d;
  }
  async sh(cmd: string, timeout = 30000) {
    const o = await resilient(this.id, ['shell', cmd], timeout);
    if (o.code !== 0) throw new Error(`adb shell ${cmd.slice(0, 200)}\nexit ${o.code}: ${(o.stderr || o.stdout.toString()).trim().slice(-800)}`);
    return o.stdout.toString();
  }

  /** Keep the sample with the shortest round trip; /proc/uptime has 10 ms resolution. */
  async syncClock() {
    let best = Infinity;
    for (let i = 0; i < 7; i++) {
      const a = performance.now();
      const up = parseFloat(await this.sh('cat /proc/uptime')) * 1000;
      const b = performance.now();
      if (b - a < best) { best = b - a; this.clock = up + 5 - (a + b) / 2; }
    }
  }
  now() { return performance.now() + this.clock; }

  async size() {
    const out = await this.sh('dumpsys window displays | grep -m1 -o "cur=[0-9]*x[0-9]*"');
    const m = /cur=(\d+)x(\d+)/.exec(out);
    if (!m) throw new BragError('Could not read the display size');
    return { width: +m[1], height: +m[2] };
  }
  async screenshot() {
    const o = await resilient(this.id, ['exec-out', 'screencap', '-p'], 20000);
    if (o.code !== 0 || o.stdout.length < 100) throw new Error('screencap failed: ' + o.stderr);
    return o.stdout;
  }
  private rawOk = true;
  /**
   * Two ways to get a picture: the device's PNG encoder, or raw pixels squeezed by gzip. Which is faster depends
   * on the device, the picture and the load, so both are timed, and the slower one is tried again now and then.
   */
  async frame(): Promise<Img> {
    const c = this.cost, n = this.frames++, other = c.raw <= c.png ? 'png' : 'raw', best = other === 'png' ? 'raw' : 'png';
    const how = !this.rawOk ? 'png' : n < 2 ? (n ? 'png' : 'raw') : n % 25 === 0 ? other : best;
    const t = performance.now(), im = how === 'raw' ? await this.rawFrame() : Img.png(await this.screenshot());
    if (!im) { this.rawOk = false; return Img.png(await this.screenshot()); }
    const ms = performance.now() - t; c[how] = c[how] ? c[how] * .6 + ms * .4 : ms;
    return im;
  }
  private cost = { raw: 0, png: 0 }; private frames = 0;
  private async rawFrame(): Promise<Img | null> {
    const o = await resilient(this.id, ['exec-out', 'screencap | gzip -1'], 20000);
    try {
      const b = gunzipSync(o.stdout), w = b.readUInt32LE(0), h = b.readUInt32LE(4), fmt = b.readUInt32LE(8), head = b.length - w * h * 4;
      if ((fmt === 1 || fmt === 2) && head >= 12 && head <= 32) return new Img(w, h, b.subarray(head));
    } catch { /* no gzip on the device, or an unusual pixel format */ }
    return null;
  }
  async uiTree() {
    const o = await resilient(this.id, ['exec-out', 'uiautomator dump /dev/tty'], 25000).catch(() => null);
    const s = o?.stdout.toString('utf8') ?? '';
    const a = s.indexOf('<?xml'), b = s.lastIndexOf('</hierarchy>');
    return a < 0 || b < 0 ? null : parseUiXml(s.slice(a, b + 12));
  }
  async tap(p: Point) { await this.sh(`input tap ${r(p.x)} ${r(p.y)}`); }
  async doubleTap(p: Point) { const c = `input tap ${r(p.x)} ${r(p.y)}`; await this.sh(`${c} & ${c}; wait`); }
  async longPress(p: Point, ms = 700) { await this.sh(`input swipe ${r(p.x)} ${r(p.y)} ${r(p.x)} ${r(p.y)} ${ms}`); }
  async drag(a: Point, b: Point, ms: number) { await this.sh(`input swipe ${r(a.x)} ${r(a.y)} ${r(b.x)} ${r(b.y)} ${r(ms)}`); }
  async path(points: Point[], ms: number) {
    if (points.length === 2) return this.drag(points[0], points[1], ms);
    // One shell script, so host latency doesn't add stutter between the points.
    const wait = Math.max(0, ms / points.length - 45) / 1000;
    const ev = (k: string, p: Point) => `input motionevent ${k} ${r(p.x)} ${r(p.y)}`;
    await this.sh([ev('DOWN', points[0]), ...points.slice(1).map(p => `sleep ${wait.toFixed(3)}; ${ev('MOVE', p)}`), ev('UP', points[points.length - 1])].join('; '), 30000 + ms);
  }
  async type(text: string) {
    if (!/^[\x20-\x7e]*$/.test(text)) throw new BragError('adb can only type ASCII text', 'Use demo data without accents, or let the app pre-fill it.');
    await this.sh(`input text ${q(text.replace(/ /g, '%s'))}`);
  }
  async key(k: 'back' | 'home' | 'enter') { await this.sh(`input keyevent ${{ back: 4, home: 3, enter: 66 }[k]}`); }

  async install(file: string) {
    const o = await resilient(this.id, ['install', '-r', '-g', file], 300000);
    const msg = o.stdout.toString() + o.stderr;
    if (o.code !== 0 || !/Success/.test(msg)) {
      const abi = /NO_MATCHING_ABIS/.test(msg);
      throw new BragError(`Install failed: ${msg.trim().slice(-400)}`, abi ? 'The APK has no native code for this device. Build it for x86_64, or use a physical ARM phone.'
        : /UPDATE_INCOMPATIBLE/.test(msg) ? 'A build signed with another key is installed. Uninstall it yourself if its data does not matter.' : undefined);
    }
  }
  async launch(appId: string, extras: Record<string, string | number | boolean> = {}) {
    const cmp = (await this.sh(`cmd package resolve-activity --brief -c android.intent.category.LAUNCHER ${q(appId)}`)).trim().split(/\r?\n/).pop()!;
    if (!cmp.includes('/')) throw new BragError(`${appId} is not installed or has no launcher activity`);
    const ex = Object.entries(extras).map(([k, v]) => typeof v === 'number' ? `--ei ${q(k)} ${Math.trunc(v)}` : typeof v === 'boolean' ? `--ez ${q(k)} ${v}` : `--es ${q(k)} ${q(v)}`).join(' ');
    const o = await this.sh(`am start -W -n ${q(cmp)} ${ex}`, 60000);
    if (/Error/.test(o)) throw new BragError(`Could not launch ${appId}: ${o.trim()}`);
  }
  async stop(appId: string) { await this.sh(`am force-stop ${q(appId)}`); }
  async clearData(appId: string) {
    if (!this.isEmulator) throw new BragError('Refusing to wipe app data on a physical device');
    await this.sh(`pm clear ${q(appId)}`);
  }
  async foreground() {
    return /mCurrentFocus=.*?\s([\w.]+)\//.exec(await this.sh('dumpsys window | grep mCurrentFocus; true'))?.[1];
  }
  async clearState() { await this.sh('logcat -c'); }
  async readState() {
    return (await this.sh('logcat -d -v raw -s MBRAG:I')).split(/\r?\n/).filter(l => l && !l.startsWith('---'));
  }
  async crashed(appId: string) { return (await this.sh('logcat -d -b crash -v raw | tail -40; true')).includes(appId); }

  async record(dir: string, { maxSeconds }: { maxSeconds: number }): Promise<Recorder> {
    await this.syncClock();
    const help = await resilient(this.id, ['shell', 'screenrecord --help'], 10000);
    // Older builds stop at 180 s; newer ones document 0 as "no limit".
    const unlimited = /time-limit[\s\S]{0,200}\b0\b/.test(help.stdout.toString() + help.stderr);
    const files: { remote: string; started: number }[] = [], stamp = Date.now().toString(36);
    // The recorder runs detached on the device: an adb connection can drop halfway through a take.
    const start = async (): Promise<string> => {
      const remote = `/sdcard/mbrag-${stamp}-${files.length}.mp4`;
      files.push({ remote, started: this.now() });
      return (await this.sh(`screenrecord --bit-rate 20000000 ${unlimited ? '--time-limit 0 ' : ''}${remote} >/data/local/tmp/mbrag.log 2>&1 & echo $!`)).trim();
    };
    const alive = async (pid: string) => (await resilient(this.id, ['shell', `kill -0 ${pid} 2>/dev/null && echo yes; true`], 10000).catch(() => ({ stdout: Buffer.from('yes') }))).stdout.toString().includes('yes');
    let pid = await start(), stopping = false;
    await sleep(1300); // the encoder needs a moment before the first frame
    if (!await alive(pid)) throw new BragError('Screen recording did not start: ' + (await this.sh('cat /data/local/tmp/mbrag.log')).trim(), 'Apps that set FLAG_SECURE cannot be recorded.');
    const deadline = Date.now() + maxSeconds * 1000 + 60000;
    // Where the 180 s limit applies, chain takes; the timeline records the gap.
    const watch = (async () => { while (!stopping && Date.now() < deadline) { await sleep(unlimited ? 3000 : 400); if (!stopping && !await alive(pid) && !stopping) pid = await start(); } })();
    return {
      stop: async () => {
        await sleep(400);
        stopping = true; await watch;
        await this.sh(`kill -INT ${pid}; true`);
        for (let i = 0; i < 40 && await alive(pid); i++) await sleep(150);
        const segs: Segment[] = [];
        for (const [i, f] of files.entries()) {
          const file = path.join(dir, `take-${String(i).padStart(2, '0')}.mp4`);
          const got = await resilient(this.id, ['pull', f.remote, file], 180000); if (got.code !== 0) throw new Error(`Could not copy the recording: ${got.stderr.trim()}`);
          await this.sh(`rm -f ${f.remote}`);
          const info = await probe(file);
          const ft = frameTimes(fs.readFileSync(file));
          segs.push({ file: path.basename(file), width: info.width, height: info.height, durationMs: info.duration * 1000,
            startMs: ft ? ft.first : f.started + 350, sync: ft ? 'frame-metadata' : 'estimated' });
        }
        return segs;
      },
    };
  }

  /** Clean clock and battery for the status bar. Emulators only, since it touches device settings. */
  async cleanStatusBar(on: boolean) {
    if (!this.isEmulator) return;
    const b = 'am broadcast -a com.android.systemui.demo -e command';
    await resilient(this.id, ['shell', on
      ? `settings put global sysui_demo_allowed 1; ${b} enter; ${b} clock -e hhmm 0941; ${b} battery -e level 100 -e plugged false; ${b} network -e wifi show -e level 4 -e fully true; ${b} notifications -e visible false`
      : `${b} exit; settings delete global sysui_demo_allowed`], 30000);
  }
}
