// Runs the demo apps on a real emulator or phone. Nothing is mocked: where a game writes its own state to the log,
// that log is used as an independent witness of what the agent saw and did. Skipped, visibly, when there is no device.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { analyze } from '../../src/analyze/analyzer.ts';
import { explore, UiAgent } from '../../src/automation/ui-agent.ts';
import { loadConfig } from '../../src/core/config.ts';
import { must, sleep } from '../../src/core/proc.ts';
import { SKILL_ROOT } from '../../src/core/tools.ts';
import type { GameEvent } from '../../src/core/types.ts';
import { AndroidDevice, listAndroid } from '../../src/device/android.ts';
import { chooseAdapter, PACE, playGame } from '../../src/game/agent.ts';
import { ffmpeg, probe } from '../../src/recording/video.ts';
import { Img } from '../../src/vision/image.ts';
import { closeOcr } from '../../src/vision/ocr.ts';

const emu = (await listAndroid()).find(d => d.state === 'device' && d.serial.startsWith('emulator-')), skip = emu ? false : 'no emulator running'; let d: AndroidDevice;
before(async () => { if (emu) d = await AndroidDevice.open(emu.serial); }); after(closeOcr);
const setup = async (n: string, over = {}) => { const root = path.join(SKILL_ROOT, 'examples', n); await must(process.execPath, [path.join(SKILL_ROOT, 'scripts/build-demo-apk.mjs'), root], { timeout: 120000 }); const cfg = loadConfig(root, over), a = analyze(root, cfg); await d.install(path.join(root, 'build/app-debug.apk')); await d.stop(a.appId!); await d.clearState(); await d.launch(a.appId!, cfg.launchExtras); await sleep(1500); return { cfg, a }; };
const truth = async () => (await d.readState()).map(l => JSON.parse(l));

test('word search: letters read from pixels equal the real board, and the level is won', { skip, timeout: 120000 }, async () => {
  const { cfg, a } = await setup('word-search'), ctx: any = { device: d, config: cfg, analysis: a, mode: 'expert', pace: PACE.expert, screen: await d.size(), frame: () => d.frame(), emit() {}, rnd: Math.random, memory: {} };
  const seen = await chooseAdapter(a, cfg).perceive(ctx, null) as any; assert.deepEqual(seen.letters.map((r: string[]) => r.join('')), (await truth()).at(-1).grid);
  const r = await playGame(d, a, cfg, [], { seconds: 60, stopOnWin: true }), t = await truth(); assert.equal(r.wins, 1); assert.ok(t.some(x => x.event === 'win')); assert.equal(t.filter(x => x.event === 'miss').length, 0);
});
test('merge: every merge is legal and pieces evolve, without the state bridge', { skip, timeout: 120000 }, async () => {
  const { cfg, a } = await setup('merge-game'); assert.equal(cfg.allowInstrumentation, false);
  const r = await playGame(d, a, cfg, [], { seconds: 35 }), t = await truth(); assert.ok(r.moves >= 12, `${r.moves} moves`); assert.ok(r.failed <= r.moves * .1, `${r.failed} of ${r.moves} failed`); assert.ok(t.at(-1).best >= 4, `best ${t.at(-1).best}`); assert.ok(t.some(x => x.event === 'spawn'), 'found the spawner by itself'); assert.equal(t.filter(x => x.event === 'move').length, 0, 'no piece was dropped on an empty cell');
});
test('match-3: swaps are valid and the target is reached', { skip, timeout: 240000 }, async () => {
  const { cfg, a } = await setup('match3-game'), r = await playGame(d, a, cfg, [], { seconds: 200, stopOnWin: true }), t = await truth(), invalid = t.filter(x => x.event === 'invalid').length; assert.ok(invalid <= r.moves * .1, `${invalid} invalid of ${r.moves}`); assert.equal(r.wins, 1, r.stopped); assert.ok(t.some(x => x.event === 'win' && x.score >= 2500));
});
test('app: explores several screens, repeats the path, and leaves dangerous buttons alone', { skip, timeout: 300000 }, async () => {
  const { cfg, a } = await setup('water-app'), x = await explore(d, cfg, a.appId!, { seconds: 120, maxSteps: 12 }); assert.ok(x.screens >= 5, `${x.screens} screens`); assert.ok(x.skipped.includes('Delete all data')); assert.ok(x.skipped.includes('Start free trial')); assert.ok(!x.flow.steps.some(s => /delete|trial/i.test(JSON.stringify(s.target ?? ''))));
  await d.stop(a.appId!); await d.launch(a.appId!); await sleep(1500); const ev: GameEvent[] = [], ui = new UiAgent(d, cfg, ev, a.appId!), r = await ui.play(x.flow); assert.equal(r.failed, 0); assert.ok(ev.filter(e => e.type === 'feature').length >= 4);
});
test('app: typing, assertions, and recovery when the app is not in front', { skip, timeout: 200000 }, async () => {
  const { cfg, a } = await setup('water-app'), ui = new UiAgent(d, cfg, [], a.appId!); await d.key('home'); await sleep(800);
  const r = await ui.play({ steps: [{ action: 'tap', target: { id: 'onboarding_next' } }, { action: 'tap', target: { id: 'onboarding_next' } }, { action: 'tap', target: { text: 'Get started' }, expect: { id: 'progress_ring' } }, { action: 'tap', target: { id: 'nav_settings' }, expect: { text: 'Hourly reminders' } }, { action: 'type', target: { id: 'name_field' }, text: 'Bella ' }, { action: 'enter' }, { action: 'tap', target: { id: 'nav_home' }, expect: { text: 'Bella' } }] }); assert.deepEqual(r, { done: 7, failed: 0, skipped: 0 });
  const miss = await new UiAgent(d, { ...cfg, retries: 1 }, [], a.appId!).play({ steps: [{ action: 'tap', target: { id: 'does_not_exist' } }] }); assert.equal(miss.failed, 1, 'a missing target is reported, not ignored');
});
test('recording: touches line up with the picture', { skip, timeout: 120000 }, async () => {
  const { a } = await setup('water-app'); for (let i = 0; i < 3; i++) { const s = await d.size(); const b = (await d.uiTree())!.find(n => n.id === 'onboarding_next')!.bounds; void s; await d.tap({ x: b.x + b.w / 2, y: b.y + b.h / 2 }); await sleep(900); } void a;
  const nav = (await d.uiTree())!.find(n => n.id === 'nav_stats')!.bounds, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mbrag-rec-')), rec = await d.record(dir, { maxSeconds: 20 }); await sleep(1500); await d.tap({ x: nav.x + nav.w / 2, y: nav.y + nav.h / 2 }); const t = d.now() - 55; await sleep(2000); const [seg] = await rec.stop(); assert.equal(seg.sync, 'frame-metadata');
  const at = (t - seg.startMs) / 1000, f = path.join(dir, seg.file), shot = async (s: number) => { const o = path.join(dir, `${s}.png`); await must(ffmpeg(), ['-y', '-v', 'error', '-i', f, '-vf', `fps=60,trim=start=${Math.max(0, s)},scale=270:-1`, '-frames:v', '1', o]); return Img.png(fs.readFileSync(o)); }, { changed } = await import('../../src/vision/image.ts');
  assert.ok((await probe(f)).duration > 2); const before = await shot(at - .5); assert.ok(changed(before, await shot(at - .12), 10) < .02, 'nothing moves before the touch'); assert.ok(changed(before, await shot(at + .8), 10) > .02, 'the screen reacts right after it'); fs.rmSync(dir, { recursive: true, force: true });
});
