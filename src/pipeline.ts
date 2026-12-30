import fs from 'node:fs';
import path from 'node:path';
import { analyze } from './analyze/analyzer.ts';
import { TECHS, scan } from './analyze/tech.ts';
import { DENY } from './automation/safety.ts';
import { explore, loadFlow, UiAgent, type Flow } from './automation/ui-agent.ts';
import type { Config } from './core/config.ts';
import { run as exec, shell, sleep } from './core/proc.ts';
import { log, Run } from './core/run.ts';
import { BragError, type Analysis, type GameEvent, type Lang, type Recording, type Storyboard } from './core/types.ts';
import { AndroidDevice } from './device/android.ts';
import type { Device } from './device/device.ts';
import { connect } from './device/index.ts';
import { checkStoryboard, direct, placeEvents, refreshTouches } from './director/director.ts';
import { getPlatform, type Platform } from './director/platforms.ts';
import { autoStyle, getStyle, STYLES } from './director/styles.ts';
import { chooseAdapter, playGame, PACE, type Ctx } from './game/agent.ts';
import { ffmpeg, motionFps } from './recording/video.ts';
import { renderVideos, type Final } from './render/render.ts';
import { writeReport } from './report.ts';
import { readText } from './vision/ocr.ts';

export interface Options {
  root: string; config: Config; platform: Platform; langs: Lang[]; variants: number;
  apk?: string; flow?: string; os?: 'android' | 'ios'; noBuild?: boolean; appOnly?: boolean;
}

export function styleFor(a: Analysis, o: Options, variant: number): string {
  if (o.config.style !== 'auto' && variant === 0) return o.config.style;
  const id = autoStyle(a.kind, a.genre, o.platform.id, o.config.mode, a.palette, o.config.style === 'auto' ? variant : variant - 1);
  return id === o.config.style ? STYLES[(STYLES.findIndex(s => s.id === id) + 2) % STYLES.length].id : id;
}

export function checkOptions(o: Options) {
  const { platform: p, config: c } = o;
  if (c.style !== 'auto' && !getStyle(c.style)) throw new BragError(`Unknown style "${c.style}"`, `Styles: ${STYLES.map(s => s.id).join(', ')}`);
  if (p.min && c.duration < p.min || p.max && c.duration > p.max) throw new BragError(`${p.label} needs a duration of ${p.min ?? 0}-${p.max} s, not ${c.duration} s`);
}

/** Where the installable build comes from, in order: --apk, the build command, an existing artifact. */
function buildPlan(a: Analysis, o: Options): { command?: string; find: () => string | undefined; source: string } {
  if (o.apk) return { find: () => path.resolve(o.apk!), source: '--apk' };
  const b = o.config.build, tech = TECHS.find(t => t.id === a.tech), auto = tech?.androidBuild(scan(a.root));
  const newest = (re?: RegExp) => { const l = scan(a.root).files.filter(f => /\.apk$/.test(f) && (!re || re.test(f))).map(f => path.join(a.root, f)); return l.sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs)[0]; };
  if (b.command) return { command: b.command, find: () => b.artifact ? path.resolve(a.root, b.artifact) : newest(), source: 'build.command' };
  if (a.artifacts.length && (o.noBuild || !auto)) return { find: () => a.artifacts[0].path, source: 'existing artifact' };
  if (auto && !o.noBuild) return { command: auto.command, find: () => newest(auto.artifact), source: tech!.label };
  return { find: () => undefined, source: 'installed app' };
}

export function dryRun(o: Options): string {
  const a = analyze(o.root, o.config), b = buildPlan(a, o), style = getStyle(styleFor(a, o, 0))!, game = a.kind === 'game';
  let player = ''; if (game) try { const g = chooseAdapter(a, o.config); player = `${g.id} player, ${o.config.mode === 'auto' ? 'showcase' : o.config.mode} mode, up to ${o.config.recordSeconds} s`; } catch (e) { player = `BLOCKED: ${(e as Error).message}. ${(e as BragError).hint ?? ''}`; }
  return [`Project      ${a.name} (${a.tech}, ${a.kind}${a.genre ? `, ${a.genre}` : ''})`, `App id       ${a.appId ?? 'unknown: pass --app-id'}`, `Summary      ${a.tagline ?? '-'}`, `Palette      ${a.palette.join(' ') || 'taken from the screen'}`,
    `Build        ${b.command ?? '-'}  [${b.source}]`, `Recording    ${game ? player : o.flow ? `flow ${o.flow}` : 'explore the app off camera, then replay the best path on camera'}`,
    `Never taps   purchases, sign-in, sharing, deletion${o.config.avoid.length ? `, ${o.config.avoid.join(', ')}` : ''}`, `State bridge ${a.stateBridge ? (o.config.allowInstrumentation ? 'found, will be used' : 'found, off (allowInstrumentation is false)') : 'none'}`,
    `Video        ${o.config.duration} s, ${style.label}, ${o.platform.label} ${o.platform.outputs.map(x => `${x.width}x${x.height}`).join(' + ')}, ${o.langs.join(', ')}, ${o.variants} variant(s)`,
    `Story        ${game ? `hook with the strongest moment > ${a.genre ?? 'game'} gameplay in match order, best window of each part > ${o.platform.store ? '' : 'win if it happens > logo and call to action'}` : 'first screen > one scene per feature > logo and call to action'}`,
    ...(o.platform.note ? [`Note         ${o.platform.note}`] : []), ...a.notes.map(n => `Note         ${n}`), '', 'Nothing was built, installed, recorded or written.'].join('\n');
}

async function prepare(run: Run, a: Analysis, o: Options): Promise<{ device: Device; appId: string }> {
  const b = buildPlan(a, o); let artifact: string | undefined;
  if (b.command) {
    log(`  building: ${b.command}`); const tail: string[] = [];
    const code = await shell(b.command, a.root, l => { tail.push(l); if (tail.length > 400) tail.shift(); }); fs.writeFileSync(run.p('build.log'), tail.join('\n'));
    if (code !== 0) throw new BragError(`The build failed (exit ${code}):\n${tail.slice(-12).join('\n')}`, `Full log: ${run.p('build.log')}. If you already have a build, pass --apk <file>.`);
  }
  artifact = b.find();
  const device = await connect(o.config.device, o.os); log(`  device: ${device.name}`);
  if (artifact) { if (!fs.existsSync(artifact)) throw new BragError(`Build artifact not found: ${artifact}`); log(`  installing ${path.basename(artifact)}`); await device.install(artifact); }
  const appId = a.appId; if (!appId) throw new BragError('The app id is unknown', 'Pass --app-id or set appId in .mobile-brag.json.');
  if (o.config.clearAppData) await device.clearData(appId);
  return { device, appId };
}

/** Gets from a title screen to the board by pressing whatever says "play". */
async function reachBoard(device: Device, a: Analysis, cfg: Config) {
  const g = chooseAdapter(a, cfg), ctx: Ctx = { device, config: cfg, analysis: a, mode: 'expert', pace: PACE.expert, screen: await device.size(), frame: () => device.frame(), emit: () => {}, rnd: Math.random, memory: {} };
  for (let i = 0; i < 9; i++) {
    if (await g.perceive(ctx, null)) return;
    const words = (await readText(await ctx.frame())).filter(w => /^(play|start|continue|tap|jogar|come[cç]ar|continuar|iniciar|jugar|empezar|jouer|spielen|gioca|skip|pular|ok|next)$/i.test(w.text) && !DENY.test(w.text)).sort((x, y) => y.box.h - x.box.h);
    if (words[0]) { log(`  pressing "${words[0].text}"`); await device.tap({ x: words[0].box.x + words[0].box.w / 2, y: words[0].box.y + words[0].box.h / 2 }); }
    await sleep(1500); ctx.memory = {};
  }
  throw new BragError('The game board never appeared', 'Give --flow with the steps from launch to the board, or set game.rows and game.cols if the grid is unusual. A screenshot is in screenshots/start.png.');
}

async function record(run: Run, a: Analysis, o: Options): Promise<Recording> {
  const { device, appId } = await prepare(run, a, o), cfg = o.config, game = a.kind === 'game' && !o.appOnly;
  const restart = async () => { await device.stop(appId); await sleep(400); await device.launch(appId, cfg.launchExtras); await sleep(1800); fs.writeFileSync(run.p('screenshots', 'start.png'), await device.screenshot()); };
  const flowFile = o.flow ? path.resolve(o.flow) : undefined; let flow: Flow | undefined = flowFile ? loadFlow(flowFile) : undefined;
  if (game) chooseAdapter(a, cfg); // fail before touching the device
  if (device instanceof AndroidDevice) await device.cleanStatusBar(true);
  try {
    if (!game && !flow) {
      log('  exploring the app (off camera)'); await restart();
      const x = await explore(device, cfg, appId, { seconds: Math.min(150, cfg.recordSeconds * 2), maxSteps: 14 }); flow = x.flow; run.write('flow.json', flow);
      run.write('exploration.json', { screens: x.screens, neverTapped: x.skipped }); if (!flow.steps.some(s => s.feature)) throw new BragError('Exploration found nothing worth showing', `Edit ${run.p('flow.json')} and pass it with --flow.`);
    }
    for (let take = 0; ; take++) {
      const events: GameEvent[] = []; await restart();
      if (game) { if (flow) await new UiAgent(device, cfg, [], appId, path.dirname(flowFile!)).play(flow); await reachBoard(device, a, cfg); }
      const rec = await device.record(run.p('raw-recordings'), { maxSeconds: cfg.recordSeconds + 60 }); let result: any, crash: unknown;
      try {
        await sleep(500);
        if (game) result = { game: await playGame(device, a, cfg, events, { seconds: cfg.recordSeconds, stopOnWin: true }) };
        else { const ui = new UiAgent(device, cfg, events, appId, flowFile ? path.dirname(flowFile) : '.'); result = { flow: await ui.play(flow!), locators: ui.used }; }
        await sleep(1200);
      } catch (e) { crash = e; }
      const segments = await rec.stop(); if (crash) throw crash;
      const r: Recording = { platform: device.platform, deviceName: device.name, segments, events, screen: await device.size() };
      const problems = await reviewTake(run, r, result, game);
      run.write('interaction-log.json', events); run.write('session.json', result);
      if (!problems.length) return r;
      problems.forEach(p => run.state.attempts.push(`take ${take + 1}: ${p}`)); run.save();
      if (take >= cfg.retries) { if (placeEvents(r).filter(e => e.points?.length).length >= 3) { run.warn(`Kept an imperfect take: ${problems.join('; ')}`); return r; } throw new BragError(`Recording failed ${take + 1} times: ${problems.join('; ')}`, 'See interaction-log.json and screenshots/.'); }
      log(`  retaking: ${problems.join('; ')}`);
    }
  } finally { if (device instanceof AndroidDevice) await device.cleanStatusBar(false).catch(() => {}); }
}

/** Decides whether a take is usable; anything listed here triggers another one. */
async function reviewTake(run: Run, r: Recording, result: any, game: boolean): Promise<string[]> {
  const out: string[] = [], acts = placeEvents(r).filter(e => e.points?.length).length, errors = r.events.filter(e => e.type === 'error').length;
  if (!r.segments.length || r.segments.every(s => s.durationMs < 2000)) return ['the video is empty'];
  if (acts < (game ? 4 : 1)) out.push(`only ${acts} interactions on video`);
  if (errors > Math.max(2, acts * .5)) out.push(`${errors} failed interactions`);
  if (!game && result.flow.failed > result.flow.done) out.push('most steps of the flow failed');
  if (r.segments.some(s => s.sync === 'estimated')) run.warn('This device does not stamp video frames, so touch markers may be off by a few tenths of a second.');
  for (const s of r.segments) s.motionFps = +(await motionFps(run.p('raw-recordings', s.file))).toFixed(1);
  const slow = Math.min(...r.segments.map(s => s.motionFps || 99)); if (slow < 24) run.warn(`The device only drew ${slow} frames per second while things moved, so motion looks choppy. Close other heavy programs, or film on a physical phone.`);
  const v = await exec(ffmpeg(), ['-hide_banner', '-i', run.p('raw-recordings', r.segments[0].file), '-vf', 'blackdetect=d=3:pix_th=0.03', '-an', '-f', 'null', '-'], { timeout: 180000 });
  const black = [...v.stderr.matchAll(/black_duration:([\d.]+)/g)].reduce((s, m) => s + +m[1], 0); if (black * 1000 > r.segments[0].durationMs * .6) out.push('the picture is black (the app may block screen capture)');
  return out;
}

export async function produce(run: Run, o: Options, only?: 'record' | 'edit'): Promise<Final[]> {
  checkOptions(o); const cfg = o.config;
  const a = await run.stage<Analysis>('analyze', 'analysis.json', async () => analyze(o.root, cfg)); log(`  ${a.name}: ${a.tech} ${a.kind}${a.genre ? ` (${a.genre})` : ''}`);
  if (only === 'edit' && !run.has('recording.json')) throw new BragError(`No recording in ${run.dir}`);
  const rec = await run.stage<Recording>('record', 'recording.json', () => record(run, a, o));
  run.write('gameplay-events.json', placeEvents(rec).filter(e => !['tap', 'key'].includes(e.type)).map(({ seg, at, type, label, impact, data }) => ({ video: rec.segments[seg].file, seconds: +at.toFixed(2), type, label, impact, data })));
  log(`  ${rec.segments.reduce((s, x) => s + x.durationMs / 1000, 0).toFixed(0)} s filmed, ${rec.events.length} events`);
  if (only === 'record') { writeReport(run, a, rec, [], [], o); return []; }
  if (o.platform.store && rec.platform !== 'ios') run.warn('Apple rejects App Previews that show another platform. This file has the right format, but the footage is from Android: re-record on an iOS simulator before submitting.');
  const finals: Final[] = [], boards: Storyboard[] = [];
  for (let v = 0; v < o.variants; v++) {
    const f = v ? `storyboard-v${v + 1}.json` : 'storyboard.json';
    let sb = await run.stage<Storyboard>(`storyboard${v || ''}`, f, async () => direct(a, rec, cfg, styleFor(a, o, v), v, o.platform.store));
    sb = refreshTouches(checkStoryboard(sb, rec), rec); boards.push(sb);
    log(`  ${sb.concept} [${sb.style}]`);
    finals.push(...await run.stage<Final[]>(`render${v || ''}`, `render${v || ''}.json`, () => renderVideos(run, a, rec, sb, cfg, o.platform, o.langs, v, o.variants)));
  }
  writeReport(run, a, rec, boards, finals, o); return finals;
}
export { getPlatform };
