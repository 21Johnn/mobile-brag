import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { background, must, run, sleep } from '../core/proc.ts';
import { which } from '../core/tools.ts';
import { BragError, type Point, type Segment } from '../core/types.ts';
import { probe } from '../recording/video.ts';
import { Img } from '../vision/image.ts';
import type { Device, Recorder, UiNode } from './device.ts';

/**
 * iOS Simulator: simctl for lifecycle, screenshots and video; idb for touches and the accessibility tree.
 * NOT VALIDATED: written against the simctl/idb documentation on a Windows machine. See docs/CAPABILITIES.md.
 */
export async function listIos(): Promise<{ udid: string; name: string; state: string }[]> {
  if (process.platform !== 'darwin') return [];
  const r = await run('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { timeout: 30000 }).catch(() => null);
  if (!r || r.code !== 0) return [];
  return Object.entries(JSON.parse(r.stdout.toString()).devices as Record<string, any[]>).filter(([k]) => /iOS/.test(k)).flatMap(([, v]) => v).map(d => ({ udid: d.udid, name: d.name, state: d.state }));
}

export class IosSimulator implements Device {
  platform = 'ios' as const; isEmulator = true; private scale = 3;
  private constructor(public id: string, public name: string) {}
  static async open(udid: string, name: string, state: string) {
    if (!which('idb')) throw new BragError('idb was not found', 'It sends touches to the simulator: brew install facebook/fb/idb-companion && pipx install fb-idb');
    if (state !== 'Booted') { await must('xcrun', ['simctl', 'boot', udid]); await must('xcrun', ['simctl', 'bootstatus', udid, '-b'], { timeout: 180000 }); }
    const d = new IosSimulator(udid, name);
    const j = JSON.parse(await must('idb', ['describe', '--udid', udid, '--json'], { timeout: 30000 }));
    d.scale = j.screen_dimensions?.density ?? 3;
    return d;
  }
  private idb(...a: string[]) { return must('idb', [...a, '--udid', this.id], { timeout: 60000 }); }
  private pt = (v: number) => String(Math.round(v / this.scale));
  now() { return performance.now(); }
  async size() { const b = await this.screenshot(); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; }
  async screenshot() { const f = path.join(os.tmpdir(), `mbrag-${process.pid}.png`); await must('xcrun', ['simctl', 'io', this.id, 'screenshot', f], { timeout: 30000 }); const b = fs.readFileSync(f); fs.rmSync(f); return b; }
  async frame() { return Img.png(await this.screenshot()); }
  async uiTree(): Promise<UiNode[] | null> {
    const r = await run('idb', ['ui', 'describe-all', '--udid', this.id, '--json'], { timeout: 30000 }); if (r.code !== 0) return null;
    try {
      return (JSON.parse(r.stdout.toString()) as any[]).map(e => ({ id: e.AXUniqueId ?? '', text: e.AXLabel ?? '', desc: e.AXLabel ?? '', cls: e.type ?? '', pkg: '', clickable: /Button|Cell|Link|Switch|Tab/.test(e.type ?? ''), scrollable: /Scroll|Table|Collection/.test(e.type ?? ''), editable: /TextField|TextArea|SearchField/.test(e.type ?? ''), checked: e.AXValue === '1', enabled: e.enabled !== false,
        bounds: { x: e.frame.x * this.scale, y: e.frame.y * this.scale, w: e.frame.width * this.scale, h: e.frame.height * this.scale } }));
    } catch { return null; }
  }
  async tap(p: Point) { await this.idb('ui', 'tap', this.pt(p.x), this.pt(p.y)); }
  async doubleTap(p: Point) { await this.tap(p); await this.tap(p); }
  async longPress(p: Point, ms = 700) { await this.idb('ui', 'tap', this.pt(p.x), this.pt(p.y), '--duration', String(ms / 1000)); }
  async drag(a: Point, b: Point, ms: number) { await this.idb('ui', 'swipe', this.pt(a.x), this.pt(a.y), this.pt(b.x), this.pt(b.y), '--duration', String(ms / 1000)); }
  async path(pts: Point[], ms: number) { await this.drag(pts[0], pts[pts.length - 1], ms); }
  async type(t: string) { await this.idb('ui', 'text', t); }
  async key(k: 'back' | 'home' | 'enter') {
    if (k === 'enter') await this.idb('ui', 'key', '40');
    else if (k === 'home') await this.idb('ui', 'button', 'HOME');
    else { const s = await this.size(); await this.drag({ x: 2, y: s.height / 2 }, { x: s.width * .7, y: s.height / 2 }, 250); }
  }
  async install(f: string) { await must('xcrun', ['simctl', 'install', this.id, f], { timeout: 120000 }); }
  async launch(id: string, extras: Record<string, string | number | boolean> = {}) { await must('xcrun', ['simctl', 'launch', this.id, id, ...Object.entries(extras).flatMap(([k, v]) => [`-${k}`, String(v)])], { timeout: 60000 }); }
  async stop(id: string) { await run('xcrun', ['simctl', 'terminate', this.id, id]); }
  async clearData() { throw new BragError('Clearing app data is not supported on iOS', 'Uninstall and reinstall the app.'); }
  async foreground() { return undefined; }
  async readState() { return []; }
  async clearState() { /* no bridge on iOS yet */ }
  async record(dir: string): Promise<Recorder> {
    const file = path.join(dir, 'take-00.mov'), p = background('xcrun', ['simctl', 'io', this.id, 'recordVideo', '--codec=h264', '--force', file]);
    // simctl prints "Recording started" when the first frame is in.
    const startMs = await new Promise<number>((ok, no) => { const t = setTimeout(() => no(new BragError('Simulator recording did not start')), 15000); const f = (b: Buffer) => { if (/Recording started/i.test(b.toString())) { clearTimeout(t); ok(this.now()); } }; p.stderr!.on('data', f); p.stdout!.on('data', f); p.on('error', no); });
    return { stop: async (): Promise<Segment[]> => { await sleep(300); p.kill('SIGINT'); await new Promise(r => p.on('close', r)); const i = await probe(file); return [{ file: path.basename(file), startMs, durationMs: i.duration * 1000, width: i.width, height: i.height, sync: 'estimated' }]; } };
  }
}
