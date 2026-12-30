import fs from 'node:fs';
import path from 'node:path';
import type { Config } from '../core/config.ts';
import { must, run as exec } from '../core/proc.ts';
import { log, type Run } from '../core/run.ts';
import { browserPath, SKILL_ROOT } from '../core/tools.ts';
import { BragError, type Analysis, type Lang, type Recording, type Storyboard } from '../core/types.ts';
import { say } from '../director/copy.ts';
import type { Output, Platform } from '../director/platforms.ts';
import { getStyle } from '../director/styles.ts';
import { ffmpeg, probe, toCfr } from '../recording/video.ts';
import { vectorToSvg } from '../analyze/analyzer.ts';
import type { PromoProps } from '../../remotion/props.ts';
import { deriveBrand, readIf } from './brand.ts';
import { compose, effects, Mix, SR, writeWav, type Sfx } from './music.ts';
import { pickVoice, speak } from './narration.ts';

const HOLD = .9; // clips run on under the first moments of the outro

async function pcm(file: string, seconds: number): Promise<Mix> {
  const r = await exec(ffmpeg(), ['-v', 'error', '-stream_loop', '-1', '-i', file, '-t', String(seconds), '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-'], { timeout: 120000 });
  if (r.code !== 0) throw new BragError(`Can't read the audio file ${file}: ${r.stderr.slice(-300)}`);
  const m = new Mix(seconds), n = Math.min(m.l.length, Math.floor(r.stdout.length / 8)); for (let i = 0; i < n; i++) { m.l[i] = r.stdout.readFloatLE(i * 8); m.r[i] = r.stdout.readFloatLE(i * 8 + 4); } return m;
}

export interface Final { file: string; output: string; lang: Lang; variant: number; checks: { name: string; ok: boolean; detail: string }[] }

export async function renderVideos(run: Run, a: Analysis, rec: Recording, sb: Storyboard, cfg: Config, platform: Platform, langs: Lang[], variant: number, variants: number): Promise<Final[]> {
  const style = getStyle(sb.style)!, fps = platform.fps ?? cfg.fps, tag = variants > 1 ? `-v${variant + 1}` : '', pub = run.p('remotion-project', 'public'); fs.mkdirSync(pub, { recursive: true }); fs.mkdirSync(run.p('selected-clips'), { recursive: true });
  // 1. Constant frame rate copies of the takes that are used, then one small file per clip.
  const used = [...new Set(sb.scenes.flatMap(s => s.clips.map(c => c.segment)))], cfr: Record<number, string> = {};
  for (const i of used) { const dst = run.p('raw-recordings', `cfr${fps}-${String(i).padStart(2, '0')}.mp4`); if (!fs.existsSync(dst)) await toCfr(run.p('raw-recordings', rec.segments[i].file), dst, fps, 3); cfr[i] = dst; }
  let start = 0; const scenes: PromoProps['scenes'] = [], jobs: (() => Promise<unknown>)[] = [];
  for (const s of sb.scenes) {
    const clips = s.clips.map((c, n) => {
      const name = `clip${tag}-${s.id}-${n}.mp4`, len = s.duration + HOLD;
      jobs.push(() => must(ffmpeg(), ['-y', '-v', 'error', '-ss', c.from.toFixed(3), '-t', ((len + .2) * c.speed).toFixed(3), '-i', cfr[c.segment], '-an', '-vf', `setpts=PTS/${c.speed},fps=${fps},scale='min(1080,iw)':-2,tpad=stop_mode=clone:stop_duration=${len.toFixed(2)}`, '-t', len.toFixed(3), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-g', '15', '-pix_fmt', 'yuv420p', run.p('selected-clips', name)], { timeout: 180000 }).then(() => fs.copyFileSync(run.p('selected-clips', name), path.join(pub, name))));
      return { file: name, touches: c.touches.map(q => ({ t: q.t / c.speed, tEnd: q.tEnd / c.speed, points: q.points })) };
    });
    scenes.push({ id: s.id, kind: s.kind, start: +start.toFixed(4), duration: s.duration, title: '', subtitle: '', layout: s.layout ?? 'device', focus: s.focus ?? { x: .5, y: .5 }, clips }); start += s.duration;
  }
  for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(j => j()));
  // 2. Identity.
  let icon: string | undefined;
  if (sb.brand.icon && fs.existsSync(sb.brand.icon)) { const ext = path.extname(sb.brand.icon).toLowerCase(); if (ext === '.xml') { const svg = vectorToSvg(fs.readFileSync(sb.brand.icon, 'utf8')); if (svg) { icon = 'icon.svg'; fs.writeFileSync(path.join(pub, icon), svg); } } else { icon = 'icon' + ext; fs.copyFileSync(sb.brand.icon, path.join(pub, icon)); } }
  if (!icon && !platform.store) run.warn('No usable app icon found: the closing shot shows the name only.');
  const fontFile = { inter: 'inter/files/inter-latin-800-normal', fredoka: 'fredoka/files/fredoka-latin-700-normal', sora: 'sora/files/sora-latin-700-normal', playfair: 'playfair-display/files/playfair-display-latin-700-normal', space: 'space-grotesk/files/space-grotesk-latin-700-normal', orbitron: 'orbitron/files/orbitron-latin-800-normal' }[style.font];
  fs.copyFileSync(path.join(SKILL_ROOT, 'node_modules/@fontsource', fontFile + '.woff2'), path.join(pub, `font-${style.font}.woff2`));
  let font: string | undefined; if (sb.brand.font && fs.existsSync(sb.brand.font)) { font = 'brand' + path.extname(sb.brand.font); fs.copyFileSync(sb.brand.font, path.join(pub, font)); }
  const shot = run.p('screenshots', 'start.png'), brand = { name: sb.brand.name, icon, font, ...deriveBrand(sb.brand.colors, readIf(shot)) };

  // 3. Sound that doesn't depend on the language.
  const outro = scenes.find(s => s.kind === 'outro'), cuts = scenes.slice(1).map(s => s.start), withMusic = cfg.music !== 'none', synth = withMusic && cfg.music === 'auto';
  const { music: made, beats } = compose(sb.duration, sb.bpm, style.mood, sb.seed, cuts, outro?.start ?? null);
  const bed = synth ? made : withMusic ? await pcm(path.resolve(a.root, cfg.music), sb.duration) : new Mix(sb.duration);
  const sfx: Sfx[] = []; if (withMusic) {
    cuts.forEach(t => sfx.push({ t, kind: 'whoosh', gain: .8 })); if (outro) sfx.push({ t: outro.start, kind: 'riser' }, { t: outro.start + .5, kind: 'impact' }, { t: outro.start + .75, kind: 'sparkle' });
    for (const s of scenes) for (const c of s.clips.slice(0, 1)) for (const q of c.touches) if (q.t > 0 && q.t < s.duration - .05) sfx.push({ t: s.start + (a.genre === 'merge' || a.genre === 'match3' ? q.tEnd : q.t), kind: 'tap' });
  }
  const fx = effects(sb.duration, sfx, sb.seed);

  const { bundle } = await import('@remotion/bundler'), { renderMedia, renderStill, selectComposition } = await import('@remotion/renderer');
  const props: { lang: Lang; out: Output; props: PromoProps; stem: string }[] = [];
  for (const lang of langs) {
    const L = langs.length > 1 ? `-${lang}` : '', texts = sb.scenes.map(s => ({ title: say(s.title, lang), subtitle: say(s.subtitle, lang) }));
    // 4. Narration, with the bed ducked under it.
    const mix = new Mix(sb.duration), duck = new Float32Array(mix.l.length).fill(1);
    if (cfg.narration === 'system') {
      const v = await pickVoice(lang, cfg.voice);
      if (!v) run.warn(`No ${lang} voice is installed in this system, so the ${lang} version has no narration.`);
      else for (const [i, s] of scenes.entries()) {
        const text = say(sb.scenes[i].narration ?? sb.scenes[i].title, lang); if (!text) continue;
        const f = run.p('remotion-project', `voice${tag}${L}-${s.id}.wav`), at = s.start + .12, r = await speak(text, v.name, f, s.duration - .2); if (r.squeezed) run.warn(`Narration of ${s.id} (${lang}) is too long for its scene and was cut.`);
        const m = await pcm(f, r.seconds), o = Math.round(at * SR); for (let k = 0; k < m.l.length && o + k < mix.l.length; k++) { mix.l[o + k] += m.l[k] * 1.1; mix.r[o + k] += m.r[k] * 1.1; }
        const ramp = SR * .15; for (let k = Math.max(0, o - ramp); k < Math.min(duck.length, o + m.l.length + ramp); k++) { const d = k < o ? (o - k) / ramp : k > o + m.l.length ? (k - o - m.l.length) / ramp : 0; duck[k] = Math.min(duck[k], .3 + .7 * d); }
      }
    }
    const fade = SR * .6; for (let k = 0; k < mix.l.length; k++) { const e = Math.min(1, (mix.l.length - k) / fade) * duck[k]; mix.l[k] += (bed.l[k] + fx.l[k]) * e; mix.r[k] += (bed.r[k] + fx.r[k]) * e; }
    const audio = `mix${tag}${L}.wav`; writeWav(path.join(pub, audio), mix);
    for (const out of platform.outputs) {
      const q: PromoProps = { width: out.width, height: out.height, fps, duration: sb.duration, seed: sb.seed, screen: rec.screen, platform: rec.platform, store: platform.store, brand, style, scenes: scenes.map((s, i) => ({ ...s, ...texts[i] })), audio, beats: synth || cfg.musicBpm ? beats : undefined };
      const stem = `promo-${out.id}${L}${tag}`; fs.writeFileSync(run.p('remotion-project', `${stem}.props.json`), JSON.stringify(q, null, 2)); props.push({ lang, out, props: q, stem });
    }
  }
  // 5. Render.
  const browserExecutable = browserPath() ?? null, outDir = run.p('remotion-project', 'bundle');
  const serveUrl = await bundle({ entryPoint: path.join(SKILL_ROOT, 'remotion/index.ts'), publicDir: pub, outDir, rootDir: SKILL_ROOT, enableCaching: true });
  const finals: Final[] = [], os = await import('node:os'), concurrency = Math.max(1, Math.min(6, Math.floor(os.cpus().length / 2), Math.floor(os.freemem() / 6e8) || 1));
  for (const j of props) {
    const inputProps = j.props as unknown as Record<string, unknown>, composition = await selectComposition({ serveUrl, id: 'Promo', inputProps, browserExecutable }), master = run.p('remotion-project', `${j.stem}.master.mp4`), t = Date.now(); let shown = 0;
    await renderMedia({ serveUrl, composition, inputProps, codec: 'h264', crf: 14, x264Preset: 'veryfast', pixelFormat: 'yuv420p', colorSpace: 'bt709', audioCodec: 'aac', audioBitrate: '320k', outputLocation: master, concurrency, browserExecutable, offthreadVideoCacheSizeInBytes: 400_000_000, onProgress: ({ progress }) => { if (progress - shown >= .25) { shown = progress; log(`  ${j.stem} ${Math.round(progress * 100)}%`); } } });
    const file = run.p('final', `${j.stem}.mp4`); await exportFor(master, file, platform, fps); fs.rmSync(master);
    await renderStill({ serveUrl, composition, inputProps, frame: Math.min(composition.durationInFrames - 1, Math.round(sb.scenes[0].duration * fps * .7)), output: run.p('thumbnails', `${j.stem}.png`), browserExecutable });
    const checks = await validate(file, j.out, sb.duration, fps, platform); finals.push({ file, output: j.out.id, lang: j.lang, variant, checks });
    log(`  ${path.relative(process.cwd(), file)}  ${((Date.now() - t) / 1000).toFixed(0)} s  ${checks.every(c => c.ok) ? 'ok' : 'PROBLEMS: ' + checks.filter(c => !c.ok).map(c => `${c.name} (${c.detail})`).join(', ')}`);
  }
  fs.rmSync(outDir, { recursive: true, force: true });
  return finals;
}

async function exportFor(src: string, dst: string, p: Platform, fps: number) {
  const max = parseInt(p.bitrate);
  await must(ffmpeg(), ['-y', '-v', 'error', '-i', src, '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level:v', p.level, '-b:v', p.bitrate, '-maxrate', `${max + 1}M`, '-bufsize', `${max * 2}M`, '-vf', 'scale=out_range=tv,format=yuv420p', '-color_range', 'tv', '-r', String(fps), '-g', String(fps * 2), '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:a', 'aac', '-b:a', '256k', '-ac', '2', '-movflags', '+faststart', dst], { timeout: 900000 });
}

/** Checks the finished file itself, not what the pipeline meant to write. */
export async function validate(file: string, out: Output, duration: number, fps: number, p: Platform): Promise<Final['checks']> {
  const i = await probe(file), c: Final['checks'] = [], add = (name: string, ok: boolean, detail: string) => c.push({ name, ok, detail });
  add('resolution', i.width === out.width && i.height === out.height, `${i.width}x${i.height}`); add('codec', i.codec === 'h264' && i.pixFmt === 'yuv420p', `${i.codec} ${i.profile} ${i.pixFmt}`);
  add('duration', Math.abs(i.duration - duration) < .15 && (!p.min || i.duration >= p.min - .01) && (!p.max || i.duration <= p.max + .05), `${i.duration.toFixed(2)} s`); add('frame rate', Math.abs(i.fps - fps) < .1, `${i.fps.toFixed(2)}`);
  add('audio', i.audio?.codec === 'aac' && i.audio.channels === 2, i.audio ? `${i.audio.codec} ${i.audio.channels}ch ${i.audio.sampleRate} Hz` : 'none'); if (p.store) add('size', i.size < 500e6, `${(i.size / 1e6).toFixed(1)} MB`);
  const r = await exec(ffmpeg(), ['-hide_banner', '-i', file, '-vf', 'blackdetect=d=0.4:pix_th=0.06,freezedetect=n=0.0005:d=2.5', '-af', 'volumedetect', '-f', 'null', '-'], { timeout: 300000 });
  const black = [...r.stderr.matchAll(/black_start:([\d.]+).*?black_duration:([\d.]+)/g)], still = [...r.stderr.matchAll(/freeze_duration: ([\d.]+)/g)], vol = /mean_volume: (-?[\d.]+|-inf)/.exec(r.stderr)?.[1];
  add('no black frames', !black.length, black.length ? `${black[0][2]} s at ${black[0][1]} s` : 'none'); add('no frozen picture', !still.length, still.length ? `${still[0][1]} s` : 'none'); add('level', !vol || vol === '-inf' ? false : +vol > -40, `${vol} dB mean`);
  return c;
}
