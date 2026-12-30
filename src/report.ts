import fs from 'node:fs';
import path from 'node:path';
import type { Run } from './core/run.ts';
import { SKILL_ROOT } from './core/tools.ts';
import type { Analysis, Recording, Storyboard } from './core/types.ts';
import { say } from './director/copy.ts';
import type { Options } from './pipeline.ts';
import type { Final } from './render/render.ts';

export function writeReport(run: Run, a: Analysis, rec: Recording, boards: Storyboard[], finals: Final[], o: Options) {
  const s = run.has('session.json') ? run.read('session.json') : {}, n = (t: string) => rec.events.filter(e => e.type === t).length, rel = (f: string) => path.relative(run.dir, f).replace(/\\/g, '/'), g = s.game, L: string[] = [];
  L.push(`# ${a.name}: production report`, '', `${a.tech} ${a.kind}${a.genre ? `, ${a.genre}` : ''}. Filmed on ${rec.deviceName}.`, '', '## Videos', '');
  if (!finals.length) L.push('None yet: this run only recorded.'); for (const f of finals) L.push(`- \`${rel(f.file)}\` (${f.lang}): ${f.checks.every(c => c.ok) ? 'all checks passed' : 'PROBLEMS: ' + f.checks.filter(c => !c.ok).map(c => `${c.name}: ${c.detail}`).join('; ')}`);
  L.push('', '## What was filmed', '', `- ${rec.segments.length} segment(s) at ${rec.segments.map(x => `${x.width}x${x.height}, ${x.motionFps ?? '?'} fps in motion`).join('; ')}`, `- ${rec.segments.length} take(s), ${(rec.segments.reduce((x, y) => x + y.durationMs, 0) / 1000).toFixed(1)} s, touches aligned by ${rec.segments.every(x => x.sync === 'frame-metadata') ? 'the timestamp of each frame' : 'estimate'}`);
  if (g) L.push(`- Player: ${g.adapter}, ${g.mode} mode. ${g.moves} actions, ${g.failed} without effect, ${g.wins} win(s), ${g.losses} loss(es). Stopped because: ${g.stopped}.`, `- Moments: ${n('combo')} combos, ${n('reward')} new pieces or rewards, ${n('win')} wins`);
  if (s.flow) L.push(`- Flow: ${s.flow.done} steps done, ${s.flow.failed} failed, ${s.flow.skipped} skipped`, `- Elements found by: ${Object.entries(s.locators ?? {}).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}`, `- Features: ${rec.events.filter(e => e.type === 'feature').map(e => e.label).join(', ')}`);
  for (const [i, b] of boards.entries()) { L.push('', `## Storyboard${boards.length > 1 ? ` ${i + 1}` : ''}: ${b.style}`, '', b.concept + '.', ''); for (const c of b.scenes) L.push(`- ${c.duration.toFixed(1)} s **${say(c.title, o.langs[0]) || c.id}**${c.clips[0] ? `: ${c.clips.map(k => `${k.from.toFixed(1)}-${k.to.toFixed(1)} s (${k.reason})`).join(', ')}` : ''}`); if (b.copySource === 'template') L.push('', 'The on-screen lines are the built-in templates. Rewrite them in the storyboard for a video that sounds like this app.'); }
  if (run.has('exploration.json')) { const x = run.read('exploration.json'); if (x.neverTapped.length) L.push('', '## Left alone for safety', '', ...x.neverTapped.map((t: string) => `- ${t}`)); }
  const bad = [...run.state.attempts, ...run.state.warnings, ...rec.events.filter(e => e.type === 'error').slice(0, 8).map(e => `During filming: ${e.label}`)]; L.push('', '## Problems and limits', '', ...(bad.length ? bad.map(x => `- ${x}`) : ['- None']));
  L.push('', '## Tools and cost', '', `- ${rec.platform === 'ios' ? 'simctl, idb' : 'adb, screenrecord'}, FFmpeg, Remotion, Tesseract (local)`, `- Music: ${o.config.music === 'auto' ? 'original, synthesised for this video' : o.config.music}`, '- External API calls: 0. Cost: 0.', '', '## Change something', '', '- Edit `storyboard.json`, then run `mobile-brag edit --run <this folder>`. The takes are reused.');
  const props = fs.existsSync(run.p('remotion-project')) ? fs.readdirSync(run.p('remotion-project')).find(f => f.endsWith('.props.json')) : undefined;
  if (props) L.push(`- Or open it in Remotion Studio, from \`${SKILL_ROOT}\`: \`npx remotion studio remotion/index.ts --public-dir "${run.p('remotion-project', 'public')}" --props "${run.p('remotion-project', props)}"\``);
  fs.writeFileSync(run.p('report.md'), L.join('\n') + '\n');
}
