import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { analyze } from './analyze/analyzer.ts';
import { globalConfigPath, LANGS, loadConfig, MODES, projectConfigPath } from './core/config.ts';
import { Run } from './core/run.ts';
import { BragError, type Lang } from './core/types.ts';
import { connect } from './device/index.ts';
import { getPlatform, PLATFORMS } from './director/platforms.ts';
import { STYLES } from './director/styles.ts';
import { doctor } from './doctor.ts';
import { checkOptions, dryRun, produce, type Options } from './pipeline.ts';
import { closeOcr } from './vision/ocr.ts';

const HELP = `mobile-brag [command] [options]

Commands
  (none) | game | app   analyse, build, play, record, edit and render
  record                stop after recording (same as --record-only)
  edit                  re-edit the last recording, or --run <dir> (same as --edit-only)
  analyze               print what is known about the project, as JSON
  doctor                check tools, devices and voices
  device <shot|ui|tap|drag|type|back|text> [args]   drive the device by hand

Options
  --project <dir>       default: current folder
  --style <id>          auto, ${STYLES.map(s => s.id).join(', ')}
  --platform <id>       ${PLATFORMS.map(p => p.id).join(', ')}
  --duration <s>        6, 15, 30, 45, 60 or any number of seconds
  --mode <id>           ${MODES.join(', ')}
  --language <list>     ${LANGS.join(', ')} (comma-separated for several versions of one recording)
  --variants <n>        different style and scenes for each one
  --dry-run             show the plan and change nothing
  --run <dir>           resume or re-edit this run      --resume   continue the last run
  --apk <file>          use this build                  --no-build use the newest existing build
  --app-id <id>  --device <id>  --os android|ios  --flow <file>  --record-seconds <s>  --genre <id>
  --fps 30|60  --narration system|off  --music auto|none|<file>  --music-bpm <n>  --allow-instrumentation
  --output <dir>
`;

export async function main(argv: string[]): Promise<number> {
  try { return await cli(argv); }
  catch (e) {
    if (e instanceof BragError) { console.error(`\nError: ${e.message}${e.hint ? `\n${e.hint}` : ''}`); return 2; }
    if ((e as any)?.code?.startsWith?.('ERR_PARSE_ARGS')) { console.error(`${(e as Error).message}\n\n${HELP}`); return 2; }
    console.error(e); return 1;
  } finally { await closeOcr().catch(() => {}); }
}

async function cli(argv: string[]): Promise<number> {
  const str = { type: 'string' } as const, bool = { type: 'boolean' } as const;
  const { values: v, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { project: str, style: str, platform: str, duration: str, mode: str, language: str, variants: str, run: str, apk: str, 'app-id': str, device: str, os: str, flow: str, 'record-seconds': str, genre: str, fps: str, narration: str, music: str, 'music-bpm': str, output: str,
    'dry-run': bool, 'record-only': bool, 'edit-only': bool, resume: bool, 'no-build': bool, 'allow-instrumentation': bool, help: { type: 'boolean', short: 'h' } } });
  let cmd = positionals[0] ?? 'all'; if (v.help || cmd === 'help') { console.log(HELP); return 0; }
  if (cmd === 'doctor') return doctor();
  if (!['all', 'game', 'app', 'record', 'edit', 'analyze', 'device'].includes(cmd)) throw new BragError(`Unknown command "${cmd}"`, HELP);
  const root = path.resolve(v.project ?? '.'), num = (s: string | undefined, name: string) => { if (s === undefined) return; const n = Number(s.replace(/s$/, '')); if (!Number.isFinite(n)) throw new BragError(`--${name} must be a number`); return n; };
  const langs = (v.language?.split(',').map(s => s.trim()) ?? []) as Lang[]; for (const l of langs) if (!LANGS.includes(l)) throw new BragError(`Unknown language "${l}"`, `Languages: ${LANGS.join(', ')}`);
  const over = Object.fromEntries(Object.entries({ style: v.style, duration: num(v.duration, 'duration'), mode: v.mode, language: langs[0], device: v.device, appId: v['app-id'], recordSeconds: num(v['record-seconds'], 'record-seconds'), fps: num(v.fps, 'fps'), narration: v.narration, music: v.music, musicBpm: num(v['music-bpm'], 'music-bpm'), outputDir: v.output, allowInstrumentation: v['allow-instrumentation'], game: v.genre ? { genre: v.genre } : undefined }).filter(([, x]) => x !== undefined));
  const config = loadConfig(root, over);
  if (cmd === 'device') return deviceCmd(config.device, v.os as any, positionals.slice(1));
  const platform = getPlatform(v.platform ?? 'tiktok'); if (!platform) throw new BragError(`Unknown platform "${v.platform}"`, `Platforms: ${PLATFORMS.map(p => p.id).join(', ')}`);
  if (v.os && v.os !== 'android' && v.os !== 'ios') throw new BragError('--os must be android or ios');
  const o: Options = { root, config, platform, langs: langs.length ? langs : [config.language], variants: Math.max(1, Math.min(6, num(v.variants, 'variants') ?? 1)), apk: v.apk, flow: v.flow, os: v.os as any, noBuild: v['no-build'], appOnly: cmd === 'app' };
  if (cmd === 'analyze') { console.log(JSON.stringify(analyze(root, config), null, 2)); return 0; }
  if (cmd === 'app') config.game.genre = undefined;
  checkOptions(o); if (v['dry-run']) { console.log(dryRun(o)); return 0; }

  const only = cmd === 'record' || v['record-only'] ? 'record' : cmd === 'edit' || v['edit-only'] ? 'edit' : undefined, base = path.resolve(root, config.outputDir);
  let run: Run;
  if (v.run || v.resume || only === 'edit') { const dir = v.run ? path.resolve(v.run) : lastRun(base, only === 'edit'); if (!dir || !fs.existsSync(path.join(dir, 'state.json'))) throw new BragError(`No previous run found in ${v.run ?? base}`); run = new Run(dir); }
  else { const a = analyze(root, config); if (cmd === 'game' && a.kind !== 'game') a.notes.push('Treated as a game because you asked.'); run = Run.create(base, a.name); }
  if (only === 'edit') { // a storyboard someone wrote is kept; a generated one follows the new options
    for (let i = 0; i < 6; i++) { const f = i ? `storyboard-v${i + 1}.json` : 'storyboard.json'; run.reset(`render${i || ''}`); if (run.has(f) && run.read(f).copySource !== 'authored') run.reset(`storyboard${i || ''}`); else if (run.has(f)) { o.config.duration = run.read(f).duration; checkOptions(o); } }
  }
  console.error(`Run: ${run.dir}`);
  const finals = await produce(run, o, only);
  console.log(JSON.stringify({ run: run.dir, videos: finals.map(f => f.file), ok: finals.every(f => f.checks.every(c => c.ok)), report: run.p('report.md'), warnings: run.state.warnings }, null, 2));
  return finals.every(f => f.checks.every(c => c.ok)) ? 0 : 3;
}

function lastRun(base: string, recorded: boolean): string | undefined {
  try { return fs.readdirSync(base).flatMap(p => fs.readdirSync(path.join(base, p)).map(r => path.join(base, p, r))).filter(d => fs.existsSync(path.join(d, recorded ? 'recording.json' : 'state.json'))).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]; } catch { return; }
}

/** Lets Claude look at the device and act on it one step at a time. */
async function deviceCmd(want: string | undefined, os: 'android' | 'ios' | undefined, a: string[]): Promise<number> {
  const d = await connect(want, os), s = await d.size(), n = a.slice(1).map(Number), at = (i: number) => { if (!(n[i] >= 0 && n[i] <= 1 && n[i + 1] >= 0 && n[i + 1] <= 1)) throw new BragError('Coordinates are fractions of the screen, from 0 to 1'); return { x: n[i] * s.width, y: n[i + 1] * s.height }; };
  switch (a[0]) {
    case 'shot': { const f = path.resolve(a[1] ?? 'screen.png'); fs.writeFileSync(f, await d.screenshot()); console.log(f); break; }
    case 'ui': console.log(JSON.stringify((await d.uiTree())?.filter(x => x.id || x.text || x.desc).map(x => ({ id: x.id || undefined, text: x.text || undefined, desc: x.desc || undefined, clickable: x.clickable, at: { x: +((x.bounds.x + x.bounds.w / 2) / s.width).toFixed(3), y: +((x.bounds.y + x.bounds.h / 2) / s.height).toFixed(3) } })) ?? 'No hierarchy: work from a screenshot', null, 1)); break;
    case 'text': { const { readText } = await import('./vision/ocr.ts'), { Img } = await import('./vision/image.ts'); console.log(JSON.stringify((await readText(Img.png(await d.screenshot()))).map(w => ({ text: w.text, x: +((w.box.x + w.box.w / 2) / s.width).toFixed(3), y: +((w.box.y + w.box.h / 2) / s.height).toFixed(3) })))); break; }
    case 'tap': await d.tap(at(0)); break;
    case 'drag': await d.drag(at(0), at(2), n[4] || 300); break;
    case 'type': await d.type(a.slice(1).join(' ')); break;
    case 'back': await d.key('back'); break;
    default: throw new BragError('device needs one of: shot [file], ui, text, tap x y, drag x1 y1 x2 y2 [ms], type <text>, back');
  }
  return 0;
}
void globalConfigPath; void projectConfigPath;
