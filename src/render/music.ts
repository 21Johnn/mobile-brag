import fs from 'node:fs';
import type { Mood } from '../director/styles.ts';

/** Original music and effects, synthesised from scratch: no samples, no licences, and the beat grid is exact. */
export const SR = 48000;
const TAU = Math.PI * 2, midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
interface Kit { root: number; prog: number[][]; drums: number; swing: number; lead: 'pluck' | 'bell' | 'saw' | 'keys'; bass: 'sub' | 'saw' | 'round'; pad: number; arp: number }
const maj = (r: number) => [r, r + 4, r + 7, r + 11], min = (r: number) => [r, r + 3, r + 7, r + 10];
const KITS: Record<Mood, Kit> = {
  bright: { root: 60, prog: [maj(0), maj(7), min(9), maj(5)], drums: 1, swing: 0, lead: 'pluck', bass: 'round', pad: .5, arp: 1 },
  epic: { root: 57, prog: [min(0), maj(-4), maj(3), maj(-2)], drums: .85, swing: 0, lead: 'bell', bass: 'sub', pad: 1.2, arp: .5 },
  groove: { root: 58, prog: [min(0), maj(5), maj(-2), maj(3)], drums: .9, swing: .12, lead: 'keys', bass: 'round', pad: .6, arp: .8 },
  minimal: { root: 62, prog: [maj(0), min(4), maj(5), maj(5)], drums: .6, swing: 0, lead: 'keys', bass: 'round', pad: .7, arp: .7 },
  neon: { root: 57, prog: [min(0), maj(3), maj(-2), maj(-4)], drums: 1.1, swing: 0, lead: 'saw', bass: 'saw', pad: .7, arp: 1 },
  lush: { root: 60, prog: [maj(0), min(9), maj(5), maj(7)], drums: .45, swing: .06, lead: 'bell', bass: 'sub', pad: 1.1, arp: .8 },
  trap: { root: 55, prog: [min(0), min(0), maj(-4), maj(-2)], drums: 1.1, swing: 0, lead: 'bell', bass: 'sub', pad: .35, arp: .9 },
};
export type Sfx = { t: number; kind: 'whoosh' | 'tap' | 'sparkle' | 'impact' | 'riser'; gain?: number };

export class Mix {
  l: Float32Array; r: Float32Array;
  constructor(public seconds: number) { const n = Math.ceil(seconds * SR); this.l = new Float32Array(n); this.r = new Float32Array(n); }
  add(at: number, dur: number, pan: number, f: (t: number, i: number) => number) {
    const s = Math.round(at * SR), n = Math.round(dur * SR), L = Math.cos((pan + 1) * Math.PI / 4) * 1.2, R = Math.sin((pan + 1) * Math.PI / 4) * 1.2;
    for (let i = 0; i < n; i++) { const k = s + i; if (k < 0 || k >= this.l.length) continue; const v = f(i / SR, i); this.l[k] += v * L; this.r[k] += v * R; }
  }
}

export function compose(seconds: number, bpm: number, mood: Mood, seed: number, cuts: number[], outroAt: number | null): { music: Mix; beats: number[] } {
  const k = KITS[mood], m = new Mix(seconds), drum = new Mix(seconds), beat = 60 / bpm, bar = beat * 4, bars = Math.ceil(seconds / bar - .01), beats: number[] = [];
  let s = seed * 7919 + 13; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, noise = () => rnd() * 2 - 1;
  const root = k.root + (seed % 3) - 1, end = outroAt ?? seconds;
  const kick = (t: number, g = 1) => drum.add(t, .32, 0, x => Math.sin(TAU * (46 * x + 9 * (1 - Math.exp(-x * 34)))) * Math.exp(-x * 9) * .85 * g);
  const clap = (t: number, g = 1) => { let p = 0; drum.add(t, .2, .08, x => { const n = noise(), h = n - p; p = n; return h * (Math.exp(-x * 26) + (x < .024 ? .5 * Math.exp(-((x * 1000) % 8) / 2) : 0)) * .26 * g + Math.sin(TAU * 190 * x) * Math.exp(-x * 34) * .18 * g; }); };
  const hat = (t: number, g = 1, open = false) => { let p = 0; drum.add(t, open ? .16 : .05, .3, x => { const n = noise(), h = n - p; p = n; return h * Math.exp(-x * (open ? 22 : 80)) * .1 * g; }); };
  const lead = (t: number, note: number, d: number, g: number, pan: number) => { const f = midi(note); let lp = 0; m.add(t, d, pan, x => {
    if (k.lead === 'bell') return (Math.sin(TAU * f * x + 1.6 * Math.exp(-x * 5) * Math.sin(TAU * f * 3.5 * x)) * Math.exp(-x * 3.6)) * g;
    if (k.lead === 'keys') return (Math.sin(TAU * f * x) + .35 * Math.sin(TAU * 2 * f * x) * Math.exp(-x * 7) + .12 * Math.sin(TAU * 3 * f * x) * Math.exp(-x * 12)) * Math.min(1, x * 300) * Math.exp(-x * 4.6) * g;
    const saw = 2 * ((f * x) % 1) - 1, sq = k.lead === 'saw' ? .5 * (2 * ((f * 1.006 * x) % 1) - 1) + .5 * saw : (((f * x) % 1) < .5 ? .6 : -.6), c = Math.min(.9, (.05 + .5 * Math.exp(-x * 11))); lp += c * (sq - lp); return lp * Math.min(1, x * 400) * Math.exp(-x * 6) * g * 1.1; }); };
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar, ch = k.prog[b % 4], intro = b === 0, outro = t0 >= end - .01, brk = !intro && !outro && bars > 7 && b === Math.floor(bars * .55), full = !intro && !outro && !brk;
    for (let q = 0; q < 4; q++) beats.push(t0 + q * beat);
    const pg = k.pad * (outro ? 1.2 : brk ? 1.3 : 1) * .034;
    for (const [i, n] of ch.entries()) for (const det of [-.06, .07]) { const f = midi(root + n + det); let lp = 0; m.add(t0, bar * 1.08, i % 2 ? .55 : -.55, x => { const e = Math.min(1, x * 5) * Math.min(1, Math.max(0, (bar * 1.08 - x) * 12)); const o = 2 * ((f * x) % 1) - 1; lp += .055 * (o - lp); return lp * e * pg * 2.4; }); }
    const bn = midi(root + ch[0] - 24 + (ch[0] < -2 ? 12 : 0)), bassHits = outro ? [0] : intro ? [] : k.bass === 'sub' ? [0, 2.5] : [0, 1.5, 2, 3.5];
    for (const h of bassHits) { const d = outro ? bar * 1.5 : k.bass === 'sub' ? beat * 1.4 : beat * .48; let lp = 0; m.add(t0 + h * beat, d, 0, x => { const e = Math.min(1, x * 200) * Math.min(1, (d - x) * 60) * Math.exp(-x * (outro ? 1.2 : .9)); if (k.bass === 'saw') { lp += (.05 + .12 * Math.exp(-x * 9)) * ((2 * ((bn * 2 * x) % 1) - 1) - lp); return (lp * .5 + Math.sin(TAU * bn * x) * .24) * e; } return Math.tanh(Math.sin(TAU * bn * 2 * x) * (k.bass === 'sub' ? 1.6 : 1.1) + .5 * Math.sin(TAU * bn * x)) * .27 * e; }); }
    const scale = [...ch, ch[0] + 12, ch[1] + 12, ch[2] + 12];
    for (let i = 0; i < 8; i++) { const on = [1, 0, 1, 1, 0, 1, 1, 0][(i + b * 3) % 8] || i === 0; if (!on || rnd() > k.arp + (intro ? -.2 : 0) || outro && i > 0) continue; const n = root + 12 + scale[(i * 2 + (b % 2) * 3 + Math.floor(rnd() * 2)) % scale.length], t = t0 + (i + (i % 2 ? k.swing : 0)) * beat / 2, g = (intro ? .07 : .12) * (i % 4 === 0 ? 1.15 : .85); lead(t, n, .9, g, (i % 2 ? .4 : -.4)); lead(t + beat * .75, n, .7, g * .28, i % 2 ? -.7 : .7); }
    if (outro) { if (t0 - end < .02) { kick(t0, 1.1); clap(t0, .8); for (const n of [0, 4, 7, 12, 16].map((_, i) => scale[i])) lead(t0, root + 12 + n, 2.4, .1, (rnd() - .5)); } continue; }
    if (intro) { for (let i = 4; i < 8; i++) hat(t0 + i * beat / 2, .7 * k.drums); clap(t0 + 3.5 * beat, .5 * k.drums); clap(t0 + 3.75 * beat, .7 * k.drums); continue; }
    if (brk) { for (let i = 0; i < 8; i++) hat(t0 + i * beat / 2, .6 * k.drums); for (let i = 0; i < 8; i++) if (i >= 4) clap(t0 + beat * 3 + (i - 4) * beat / 4, (.25 + i * .06) * k.drums); continue; }
    if (full) {
      const kicks = mood === 'trap' ? [0, 1.75, 2.5] : mood === 'lush' || mood === 'epic' ? [0, 2.5] : mood === 'groove' || mood === 'minimal' ? [0, 1.5, 2.75] : [0, 1, 2, 3], claps = mood === 'trap' || mood === 'epic' ? [2] : [1, 3];
      kicks.forEach(q => kick(t0 + q * beat, k.drums)); claps.forEach(q => clap(t0 + q * beat, k.drums));
      const div = mood === 'trap' ? 4 : 2; for (let i = 0; i < 4 * div; i++) hat(t0 + (i + (i % 2 ? k.swing : 0)) * beat / div, (i % div ? 1 : .6) * k.drums * (mood === 'trap' && i % 7 === 3 ? 1.4 : 1), div === 2 && i % 4 === 3);
    }
  }
  // Pump: the music ducks under each kick, which glues it to the drums.
  const kicks = beats.filter(t => t >= bar && t < end); for (const t of kicks) { const a = Math.round(t * SR), n = Math.round(beat * .55 * SR); for (let i = 0; i < n && a + i < m.l.length; i++) { const g = 1 - .32 * k.drums * (1 - i / n) ** 2; m.l[a + i] *= g; m.r[a + i] *= g; } }
  for (let i = 0; i < m.l.length; i++) { m.l[i] += drum.l[i]; m.r[i] += drum.r[i]; }
  void cuts; return { music: m, beats };
}

export function effects(seconds: number, list: Sfx[], seed: number): Mix {
  const m = new Mix(seconds); let s = seed * 31 + 5; const noise = () => ((s = (s * 48271) % 2147483647) / 2147483647) * 2 - 1;
  for (const { t, kind, gain: g = 1 } of list) {
    if (kind === 'whoosh') { let a = 0, b = 0; m.add(t - .22, .5, 0, x => { const e = Math.sin(Math.min(1, x / .5) * Math.PI) ** 2, c = .02 + .22 * e; a += c * (noise() - a); b += c * .25 * (a - b); return (a - b) * e * .5 * g; }); }
    if (kind === 'tap') m.add(t, .07, 0, x => Math.sin(TAU * (900 * x + 700 * Math.exp(-x * 60) / 60)) * Math.exp(-x * 60) * .13 * g);
    if (kind === 'sparkle') [0, 4, 7, 12].forEach((n, i) => m.add(t + i * .055, .5, (i % 2 ? .5 : -.5), x => Math.sin(TAU * midi(84 + n) * x) * Math.exp(-x * 9) * .07 * g));
    if (kind === 'impact') { let a = 0; m.add(t, 1.2, 0, x => { a += .12 * (noise() - a); return (Math.sin(TAU * (38 * x + 5 * (1 - Math.exp(-x * 20)))) * Math.exp(-x * 3.6) * .6 + a * Math.exp(-x * 7) * .5) * g; }); }
    if (kind === 'riser') { let a = 0, p = 0; m.add(t - 1.6, 1.6, 0, x => { const q = x / 1.6; const n = noise(); a += (.03 + .5 * q * q) * (n - a); const h = a - p * .6; p = a; return h * q * q * .32 * g; }); }
  }
  return m;
}

export function writeWav(file: string, m: Mix) {
  const n = m.l.length, b = Buffer.alloc(44 + n * 4); let peak = .001; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(m.l[i]), Math.abs(m.r[i])); const g = peak > .95 ? .95 / peak : 1;
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(Math.tanh(m.l[i] * g) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.tanh(m.r[i] * g) * 32767), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
