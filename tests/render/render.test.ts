// Exercises editing, rendering and export on a synthetic clip. It says nothing about device automation: see tests/device.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ConfigSchema } from '../../src/core/config.ts';
import { must } from '../../src/core/proc.ts';
import { Run } from '../../src/core/run.ts';
import type { Analysis, GameEvent, Recording } from '../../src/core/types.ts';
import { direct } from '../../src/director/director.ts';
import { getPlatform } from '../../src/director/platforms.ts';
import { ffmpeg, probe } from '../../src/recording/video.ts';
import { renderVideos, validate } from '../../src/render/render.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mbrag-render-')); after(() => fs.rmSync(dir, { recursive: true, force: true }));
const run = new Run(path.join(dir, 'run')), a = { root: dir, name: 'Sintético', kind: 'game', genre: 'match3', palette: ['#10002B', '#3A0CA3', '#F72585', '#4CC9F0'], fonts: [] } as unknown as Analysis;
const events: GameEvent[] = Array.from({ length: 14 }, (_, i) => ({ t: 1000 + i * 1300 + 600, tEnd: 1000 + i * 1300 + 850, type: 'drag', points: [{ x: 90, y: 200 }, { x: 270, y: 390 }], impact: .5 }));
const rec: Recording = { platform: 'android', deviceName: 'synthetic', events, screen: { width: 360, height: 780 }, segments: [{ file: 'take-00.mp4', startMs: 1000, durationMs: 20000, width: 360, height: 780, sync: 'frame-metadata' }] };
before(() => must(ffmpeg(), ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=360x780:rate=30:duration=20', '-pix_fmt', 'yuv420p', run.p('raw-recordings', 'take-00.mp4')]));

test('App Store preview: exact Apple format, no closing advert, from one recording', async () => {
  const cfg = ConfigSchema.parse({ duration: 15 }), p = getPlatform('app-store')!, sb = direct(a, rec, cfg, 'app-store-preview', 0, true), [f] = await renderVideos(run, a, rec, sb, cfg, p, ['en'], 0, 1);
  assert.deepEqual(f.checks.filter(c => !c.ok), []); const i = await probe(f.file);
  assert.deepEqual([i.width, i.height, i.codec, i.profile, i.pixFmt, Math.round(i.fps), i.audio!.channels, i.audio!.sampleRate], [886, 1920, 'h264', 'High', 'yuv420p', 30, 2, 48000]); assert.ok(i.level <= 40 && i.duration >= 15 && i.duration <= 30 && i.size < 500e6);
});
test('one recording gives two languages in three shapes', async () => {
  const cfg = ConfigSchema.parse({ duration: 6 }), sb = direct(a, rec, cfg, 'neon-gaming'), out = await renderVideos(run, a, rec, sb, cfg, getPlatform('all')!, ['pt-BR', 'de'], 0, 1);
  assert.equal(out.length, 6); assert.deepEqual(out.flatMap(f => f.checks.filter(c => !c.ok).map(c => `${path.basename(f.file)} ${c.name} ${c.detail}`)), []); assert.equal(new Set(out.map(f => path.basename(f.file))).size, 6);
  const text = (l: string) => JSON.parse(fs.readFileSync(run.p('remotion-project', `promo-vertical-${l}.props.json`), 'utf8')).scenes[0].title; assert.notEqual(text('pt-BR'), text('de'));
});
test('the checker catches a bad file', async () => {
  const f = path.join(dir, 'bad.mp4'); await must(ffmpeg(), ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:size=640x360:rate=25:duration=3', f]);
  const bad = (await validate(f, { id: 'x', width: 1080, height: 1920 }, 15, 30, getPlatform('tiktok')!)).filter(c => !c.ok).map(c => c.name); for (const n of ['resolution', 'duration', 'frame rate', 'audio', 'no black frames']) assert.ok(bad.includes(n), n);
});
