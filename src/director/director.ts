import { z } from 'zod';
import type { Config } from '../core/config.ts';
import { BragError, type Analysis, type Clip, type GameEvent, type Recording, type Scene, type Storyboard } from '../core/types.ts';
import { line, verbatim } from './copy.ts';
import { getStyle, type Style } from './styles.ts';

interface Ev extends GameEvent { seg: number; at: number }

/** Places every event on the video file it was filmed in, in seconds. */
export function placeEvents(rec: Recording): Ev[] {
  return rec.events.flatMap(e => {
    const seg = rec.segments.findIndex(s => e.t >= s.startMs - 50 && e.t <= s.startMs + Math.max(s.durationMs, 0) + 1500);
    return seg < 0 ? [] : [{ ...e, seg, at: (e.t - rec.segments[seg].startMs) / 1000 }];
  }).sort((a, b) => a.seg - b.seg || a.at - b.at);
}

/** Value of a window: strong moments, density of action, variety; long idle stretches cost. */
export function scoreWindow(ev: Ev[], from: number, to: number): number {
  const inside = ev.filter(e => e.at >= from && e.at <= to - .25); if (!inside.length) return -1;
  const strong = inside.map(e => e.impact ?? .2).sort((a, b) => b - a), kinds = new Set(inside.map(e => e.type)).size;
  let gap = 0, last = from; for (const e of [...inside.filter(e => e.points), { at: to } as Ev]) { gap = Math.max(gap, e.at - last); last = e.at; }
  const errors = inside.filter(e => e.type === 'error').length;
  return strong.slice(0, 6).reduce((s, v, i) => s + v / (1 + i * .5), 0) + kinds * .12 - Math.max(0, gap - 1.4) * .5 - errors * .8;
}

function clip(rec: Recording, ev: Ev[], seg: number, from: number, to: number, speed: number, reason: string): Clip {
  const { width, height } = rec.screen;
  return { segment: seg, from: +from.toFixed(3), to: +to.toFixed(3), speed, score: +scoreWindow(ev.filter(e => e.seg === seg), from, to).toFixed(3), reason,
    touches: ev.filter(e => e.seg === seg && e.points?.length && e.at >= from - .3 && e.at < to).map(e => ({ t: +(e.at - from).toFixed(3), tEnd: +(((e.tEnd ?? e.t) - e.t) / 1000 + e.at - from).toFixed(3), points: e.points!.map(p => ({ x: +(p.x / width).toFixed(4), y: +(p.y / height).toFixed(4) })) })) };
}

class Picker {
  private taken: { seg: number; from: number; to: number }[] = [];
  constructor(private rec: Recording, private ev: Ev[]) {}
  /** Best unused window of `len` source seconds, optionally one that must contain an event type. */
  best(len: number, speed: number, reason: string, need?: GameEvent['type'], range?: [number, number]): Clip | null {
    let best: { seg: number; from: number; score: number } | null = null;
    for (const [seg, s] of this.rec.segments.entries()) {
      const dur = s.durationMs / 1000, ev = this.ev.filter(e => e.seg === seg); if (dur < 1) continue;
      const L = Math.min(len, dur);
      for (const e of ev) for (const lead of [.35, .8]) {
        const from = Math.max(0, Math.min(dur - L, e.at - lead)), to = from + L;
        if (range && (from < range[0] * dur - .01 || from > range[1] * dur)) continue;
        const inside = ev.filter(x => x.at >= from && x.at <= to - .3); if (need && !inside.some(x => x.type === need)) continue;
        const overlap = this.taken.reduce((o, t) => t.seg === seg ? o + Math.max(0, Math.min(to, t.to) - Math.max(from, t.from)) : o, 0);
        const score = scoreWindow(ev, from, to) - overlap / L * 6; if (!best || score > best.score) best = { seg, from, score };
      }
    }
    if (!best) return null;
    const to = Math.min(best.from + len, this.rec.segments[best.seg].durationMs / 1000);
    this.taken.push({ seg: best.seg, from: best.from, to });
    return clip(this.rec, this.ev, best.seg, best.from, to, speed, reason);
  }
}

/** Splits the running time in whole bars, bending the tempo slightly so the last bar ends with the video. */
export function barPlan(duration: number, bpm: number, rhythm: number[], hasOutro: boolean): { bpm: number; bar: number; scenes: number[] } {
  const bars = Math.max(3, Math.round(duration / (240 / bpm))), bar = duration / bars;
  const hook = 1, outro = hasOutro ? Math.max(1, Math.min(2, Math.round(3.2 / bar))) : 0; let left = bars - hook - outro; const mid: number[] = [];
  for (let i = 0; left > 0; i++) { const n = Math.min(left, rhythm[i % rhythm.length]); mid.push(n); left -= n; }
  if (mid.length > 1 && mid[mid.length - 1] < Math.min(...rhythm)) { const x = mid.pop()!; mid[mid.length - 1] += x; }
  return { bpm: 240 / bar, bar, scenes: [hook, ...mid, ...(outro ? [outro] : [])].map(n => n * bar) };
}

/** Apps change screens faster than games build up: enough scenes for every feature, about 2.5 to 4 s each. */
function appRhythm(duration: number, bpm: number, features: number): number[] { const bar = 240 / bpm, room = duration - bar - Math.max(bar, 3.2); return [Math.max(1, Math.round(Math.max(2.4, Math.min(4, room / Math.max(1, features))) / bar))]; }

export function direct(a: Analysis, rec: Recording, cfg: Config, styleId: string, variant = 0, store = false): Storyboard {
  const style: Style = getStyle(styleId)!, ev = placeEvents(rec), game = a.kind === 'game';
  if (!ev.some(e => e.points?.length)) throw new BragError('The recording has no usable interactions', 'Check interaction-log.json, then record again.');
  const bpm = cfg.music !== 'none' && cfg.musicBpm ? cfg.musicBpm : style.bpm, plan = barPlan(cfg.duration, bpm, game ? style.rhythm : appRhythm(cfg.duration, bpm, ev.filter(e => e.type === 'feature').length), !store);
  const nMid = plan.scenes.length - (store ? 1 : 2), pick = new Picker(rec, ev), genre = a.genre ?? 'game', has = (k: string) => !!line(k, 0, a), key = (k: string) => has(`${genre}.${k}`) ? `${genre}.${k}` : `game.${k}`;
  const scenes: Scene[] = [], src = (d: number) => d * style.speed, counts: Record<string, number> = {};
  const next = (k: string) => { const n = counts[k] ?? variant; counts[k] = n + 1; return line(k, n, a); };
  const layout = (i: number) => style.layouts[(i + variant) % style.layouts.length];

  if (game) {
    const winEv = ev.find(e => e.type === 'win'), win = winEv && nMid >= 2 ? (() => { const d = src(plan.scenes[nMid]), dur = rec.segments[winEv.seg].durationMs / 1000, from = Math.max(0, Math.min(dur - d, winEv.at - d * .3)); return clip(rec, ev, winEv.seg, from, Math.min(dur, from + d), style.speed, 'win'); })() : null;
    const hook = pick.best(src(plan.scenes[0]), style.speed, 'hook: strongest moment', ev.some(e => e.type === 'combo') ? 'combo' : undefined) ?? pick.best(src(plan.scenes[0]), style.speed, 'hook')!;
    scenes.push({ id: 'hook', kind: 'hook', duration: plan.scenes[0], title: next(key('hook')), clips: [hook], layout: style.layouts.includes('closeup') ? 'closeup' : layout(0) });
    const free = nMid - (win ? 1 : 0), clips: { d: number; c: Clip }[] = [];
    // Walk through the match in thirds so the board visibly progresses, taking the best window of each part.
    for (let i = 0; i < free; i++) { const d = plan.scenes[i + 1], r: [number, number] = [i / free * .92, Math.min(1, (i + 1.35) / free)]; const c = pick.best(src(d), style.speed, `best of part ${i + 1}/${free}`, undefined, r) ?? pick.best(src(d), style.speed, 'best remaining'); if (c) clips.push({ d, c }); }
    clips.sort((x, y) => x.c.segment - y.c.segment || x.c.from - y.c.from);
    const pairAt = style.pair && free >= 4 ? Math.floor(free / 2) : -1;
    clips.forEach(({ d, c }, i) => {
      const inside = ev.filter(e => e.seg === c.segment && e.at >= c.from && e.at <= c.to - .3), n = (t: string) => inside.filter(e => e.type === t).length;
      const k = i === 0 ? key('move') : n('combo') >= 2 ? 'combo' : n('reward') && has(`${genre}.reward`) ? `${genre}.reward` : inside.some(e => e.label === 'cascade') ? 'cascade' : n('combo') ? 'combo' : key('move');
      if (i === pairAt) {
        const others = [pick.best(src(d), style.speed, 'side screen'), pick.best(src(d), style.speed, 'side screen')].filter(x => !!x) as Clip[];
        if (others.length === 2) { scenes.push({ id: `scene-${i + 1}`, kind: 'pair', duration: d, title: next('pair'), clips: [c, ...others], layout: 'device' }); return; }
      }
      const last = [...c.touches].pop()?.points.at(-1);
      scenes.push({ id: `scene-${i + 1}`, kind: 'demo', duration: d, title: next(k), clips: [c], layout: layout(i), focus: last });
    });
    if (win) scenes.push({ id: 'win', kind: 'demo', duration: plan.scenes[nMid], title: next('win'), clips: [win], layout: 'device' });
  } else {
    const feats = ev.filter(e => e.type === 'feature'), steps = feats.map(f => ({ f, tap: ev.find(e => e.points?.length && e.data?.step === f.data?.step && e.seg === f.seg) ?? f }));
    if (!steps.length) throw new BragError('No feature was demonstrated in the recording', 'Give at least one step of the flow a "feature".');
    // One scene per feature, each with its own caption; spread over the list when there are more features than scenes.
    const chosen = steps.length <= nMid ? steps : Array.from({ length: nMid }, (_, i) => steps[Math.round(i * (steps.length - 1) / Math.max(1, nMid - 1))]);
    const at = (s: (typeof steps)[0], d: number, why: string) => { const dur = rec.segments[s.f.seg].durationMs / 1000, L = Math.min(src(d), dur), from = Math.max(0, Math.min(dur - L, s.tap.at - .5)); return clip(rec, ev, s.f.seg, from, from + L, style.speed, why); };
    const mids = plan.scenes.slice(1, 1 + chosen.length), spare = plan.scenes.slice(1 + chosen.length, 1 + nMid).reduce((x, y) => x + y, 0); if (mids.length) for (let i = 0; i < mids.length; i++) mids[i] += spare / mids.length;
    const first = ev.find(e => e.points?.length)!;
    scenes.push({ id: 'hook', kind: 'hook', duration: plan.scenes[0], title: next('app.hook'), clips: [at({ f: { ...first }, tap: first }, plan.scenes[0], 'hook: first screen')], layout: layout(0) });
    chosen.forEach((s, i) => { const c = at(s, mids[i], s.f.label ?? 'feature'), focus = s.tap.points?.[0]; scenes.push({ id: `scene-${i + 1}`, kind: 'demo', duration: mids[i], title: verbatim(s.f.label ?? ''), clips: [c], layout: layout(i), focus: focus && { x: focus.x / rec.screen.width, y: focus.y / rec.screen.height } }); });
  }
  if (!store) scenes.push({ id: 'outro', kind: 'outro', duration: plan.scenes[plan.scenes.length - 1], title: verbatim(a.name), subtitle: line(game ? 'cta.game' : 'cta.app', 0, a), clips: [] });
  // Dropped scenes (not enough material) give their time to the ones that stayed.
  const demos = scenes.filter(s => s.kind !== 'outro'), missing = cfg.duration - scenes.reduce((s, x) => s + x.duration, 0); if (Math.abs(missing) > .001) demos.forEach(s => s.duration += missing / demos.length);
  scenes.forEach(s => { s.duration = +s.duration.toFixed(4); if (style.text === 'none' && s.kind !== 'outro') { delete s.title; delete s.subtitle; } });
  return { concept: game ? `${a.name}: real ${genre} gameplay, building from the first move to ${ev.some(e => e.type === 'win') ? 'the win' : 'the biggest moment'}` : `${a.name}: ${scenes.filter(s => s.kind === 'demo').length} features, one gesture each`,
    style: styleId, duration: cfg.duration, bpm: +plan.bpm.toFixed(3), seed: 7 + variant * 101, scenes, brand: { name: a.name, colors: a.palette, icon: a.icon, font: a.fonts[0] }, copySource: 'template' };
}

const Loc = z.record(z.string(), z.string()).optional(), Pt = z.object({ x: z.number(), y: z.number() });
/** Guards hand-edited storyboards. */
export const StoryboardSchema = z.object({
  concept: z.string(), style: z.string().refine(s => !!getStyle(s), 'unknown style'), duration: z.number().positive(), bpm: z.number().min(40).max(220), seed: z.number(), copySource: z.enum(['template', 'authored']),
  brand: z.object({ name: z.string(), colors: z.array(z.string()), icon: z.string().optional(), font: z.string().optional() }),
  scenes: z.array(z.object({ id: z.string(), kind: z.enum(['hook', 'demo', 'pair', 'outro']), duration: z.number().min(.4), title: Loc, subtitle: Loc, narration: Loc, layout: z.enum(['device', 'tilt-left', 'tilt-right', 'full', 'closeup']).optional(), focus: Pt.optional(),
    clips: z.array(z.object({ segment: z.number().int(), from: z.number().min(0), to: z.number(), speed: z.number().min(.25).max(4), score: z.number(), reason: z.string(), touches: z.array(z.object({ t: z.number(), tEnd: z.number(), points: z.array(Pt) })) }).refine(c => c.to > c.from, '"to" must be after "from"')) })).min(1),
});
export function checkStoryboard(v: unknown, rec: Recording): Storyboard {
  const r = StoryboardSchema.safeParse(v); if (!r.success) throw new BragError('storyboard.json is invalid:\n' + r.error.issues.map(i => `  ${i.path.join('.')}: ${i.message}`).join('\n'));
  const s = r.data as Storyboard, sum = s.scenes.reduce((a, x) => a + x.duration, 0);
  if (Math.abs(sum - s.duration) > .15) throw new BragError(`Scene durations add up to ${sum.toFixed(2)} s but the storyboard says ${s.duration} s`);
  for (const sc of s.scenes) for (const c of sc.clips) { const g = rec.segments[c.segment]; if (!g) throw new BragError(`${sc.id}: there is no recording segment ${c.segment}`); if (c.from * 1000 > g.durationMs) throw new BragError(`${sc.id}: clip starts after the end of the recording`); }
  return s;
}

/** Re-derives the touches of every clip, so an editor can move a window without keeping them in step by hand. */
export function refreshTouches(s: Storyboard, rec: Recording): Storyboard {
  const ev = placeEvents(rec);
  return { ...s, scenes: s.scenes.map(sc => ({ ...sc, clips: sc.clips.map(c => ({ ...clip(rec, ev, c.segment, c.from, c.to, c.speed, c.reason) })) })) };
}
