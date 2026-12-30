import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findInTree } from '../../src/automation/ui-agent.ts';
import { ConfigSchema } from '../../src/core/config.ts';
import type { Analysis, GameEvent, Recording } from '../../src/core/types.ts';
import { parseUiXml } from '../../src/device/android.ts';
import { COPY, LANG_LIST } from '../../src/director/copy.ts';
import { barPlan, checkStoryboard, direct, placeEvents } from '../../src/director/director.ts';
import { STYLES } from '../../src/director/styles.ts';
import { frameTimes } from '../../src/recording/video.ts';
import { deriveBrand, lum } from '../../src/render/brand.ts';
import { compose } from '../../src/render/music.ts';

const analysis = { name: 'Demo', kind: 'game', genre: 'merge', palette: [], fonts: [] } as unknown as Analysis;
function recording(win: boolean): Recording {
  const events: GameEvent[] = []; for (let i = 0; i < 40; i++) { const t = 50000 + 1500 + i * 1400; events.push({ t, tEnd: t + 260, type: 'drag', points: [{ x: 100, y: 200 }, { x: 540, y: 1170 }], impact: .3 + (i % 7) * .05 }); if (i % 5 === 4) events.push({ t: t + 400, type: 'combo', impact: .8 }); }
  if (win) events.push({ t: 50000 + 57800, type: 'win', impact: 1 });
  return { platform: 'android', deviceName: 'test', screen: { width: 1080, height: 2340 }, events, segments: [{ file: 'a.mp4', startMs: 50000, durationMs: 60000, width: 1080, height: 2340, sync: 'frame-metadata' }] };
}
test('storyboards fill the exact duration for every style and length', () => {
  for (const s of STYLES) for (const duration of [6, 15, 30, 45, 60]) for (const store of [false, true]) {
    const sb = direct(analysis, recording(true), ConfigSchema.parse({ duration }), s.id, 0, store), sum = sb.scenes.reduce((a, x) => a + x.duration, 0);
    assert.ok(Math.abs(sum - duration) < .02, `${s.id} ${duration}: ${sum}`); checkStoryboard(sb, recording(true)); assert.equal(sb.scenes.some(x => x.kind === 'outro'), !store);
    for (const c of sb.scenes.flatMap(x => x.clips)) { assert.ok(c.from >= 0 && c.to <= 60.001 && c.to > c.from); for (const q of c.touches) for (const p of q.points) assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1); }
  }
});
test('a win is claimed only when one was filmed, and it is on screen', () => {
  const yes = direct(analysis, recording(true), ConfigSchema.parse({ duration: 30 }), 'casual-game'), no = direct(analysis, recording(false), ConfigSchema.parse({ duration: 30 }), 'casual-game'), w = yes.scenes.find(s => s.id === 'win')!;
  assert.ok(w.clips[0].from < 57.8 && w.clips[0].to > 57.8); assert.ok(!JSON.stringify(no.scenes).includes(COPY.win[0].en!));
});
test('variants differ', () => { const c = ConfigSchema.parse({}); assert.notDeepEqual(direct(analysis, recording(true), c, 'casual-game', 0).scenes, direct(analysis, recording(true), c, 'casual-game', 1).scenes); });
test('events land on the right segment and gaps are dropped', () => { const r = recording(false); r.segments = [{ ...r.segments[0], durationMs: 10000 }, { ...r.segments[0], file: 'b.mp4', startMs: 70000, durationMs: 10000 }]; const e = placeEvents(r); assert.ok(e.every(x => x.at < 11.6)); assert.ok(e.some(x => x.seg === 1)); assert.ok(e.length < r.events.length); });
test('hand edits are checked', () => { const r = recording(false), sb = direct(analysis, r, ConfigSchema.parse({ duration: 15 }), 'cinematic'); assert.throws(() => checkStoryboard({ ...sb, duration: 20 }, r), /add up/); const bad = structuredClone(sb); bad.scenes[0].clips[0].segment = 9; assert.throws(() => checkStoryboard(bad, r), /segment 9/); assert.throws(() => checkStoryboard({ ...sb, style: 'nope' }, r), /unknown style/); });
test('bars always add up', () => { for (const d of [6, 15, 23.5, 60]) for (const b of [84, 112, 140]) { const p = barPlan(d, b, [2, 1], true); assert.ok(Math.abs(p.scenes.reduce((a, x) => a + x, 0) - d) < 1e-6); if (d >= 15) assert.ok(Math.abs(p.bpm / b - 1) < .15); /* a very short video has too few bars to keep the tempo */ } });
test('every built-in line exists in all seven languages', () => { for (const [k, l] of Object.entries(COPY)) for (const t of l) for (const g of LANG_LIST) assert.ok(t[g], `${k} ${g}`); });
test('screenrecord frame metadata is parsed, and garbage is not', () => { const n = 3, b = Buffer.alloc(200); b.write('#VV1NSC0PET1ME2#', 20); let o = 36; b.writeUInt32LE(2, o); b.writeBigInt64LE(123n, o + 4); b.writeUInt32LE(n, o + 12); for (let i = 0; i < n; i++) b.writeBigInt64LE(BigInt(5e9 + i * 33e6), o + 16 + i * 8); assert.deepEqual(frameTimes(b), { first: 5000, last: 5066, count: 3 }); assert.equal(frameTimes(Buffer.alloc(100)), null); b.writeUInt32LE(9999, o + 12); assert.equal(frameTimes(b), null); });
test('brand roles keep contrast, even with no palette', () => { for (const p of [[], ['#FFFFFF'], ['#173F35', '#2E7D4F', '#FFD54F', '#F6FFF2'], ['#F3FAFD', '#0B7FAB', '#12B5CB', '#0A2E3D'], ['#000000', '#111111']]) { const b = deriveBrand(p); assert.ok(Math.abs(lum(b.bg) - lum(b.ink)) > 120, p.join()); assert.ok(lum(b.accent) <= 166 && lum(b.accent) >= 44); } });
test('music is audible, does not clip much, and is repeatable', () => { const a = compose(4, 120, 'bright', 7, [], 3), b = compose(4, 120, 'bright', 7, [], 3); assert.deepEqual(a.music.l.slice(9000, 9100), b.music.l.slice(9000, 9100)); let s = 0; for (const v of a.music.l) { assert.ok(Number.isFinite(v)); s += v * v; } const rms = Math.sqrt(s / a.music.l.length); assert.ok(rms > .02 && rms < .5, String(rms)); });
test('UI targets resolve by id, then label, then text, then class; disabled nodes never', () => {
  const n = (a: string) => `<node ${a} package="p" enabled="${a.includes('off') ? 'false' : 'true'}" clickable="true" bounds="[0,0][100,50]"/>`;
  const t = parseUiXml(`<?xml version='1.0'?><hierarchy rotation="0">${n('resource-id="p:id/go" text="Start &amp; go" class="a.Button"')}${n('text="Help" content-desc="Get help" class="a.TextView"')}${n('text="off" class="a.EditText"')}</hierarchy>`);
  assert.equal(t[0].text, 'Start & go'); assert.equal(findInTree({ id: 'go', text: 'Help' }, t)!.via, 'id'); assert.equal(findInTree({ id: 'gone', desc: 'get help' }, t)!.via, 'accessibility'); assert.equal(findInTree({ text: 'start' }, t)!.via, 'text'); assert.equal(findInTree({ cls: 'EditText' }, t), null);
});
