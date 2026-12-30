import type { Point } from '../core/types.ts';
import { blobs, type Img } from './image.ts';

export interface Grid { rows: number; cols: number; x0: number; y0: number; dx: number; dy: number; fill: number }
export const cellCenter = (g: Grid, r: number, c: number): Point => ({ x: g.x0 + c * g.dx, y: g.y0 + r * g.dy });

function clusters(v: number[], tol: number): { at: number; n: number }[] {
  const s = [...v].sort((a, b) => a - b), out: { at: number; n: number; sum: number }[] = [];
  for (const x of s) { const l = out[out.length - 1]; if (l && x - l.sum / l.n <= tol) { l.sum += x; l.n++; } else out.push({ at: 0, n: 1, sum: x }); }
  return out.map(c => ({ at: c.sum / c.n, n: c.n }));
}

/** Longest runs of evenly spaced positions. */
function progressions(c: { at: number; n: number }[], minStep: number): { start: number; step: number; n: number }[] {
  const out: { start: number; step: number; n: number }[] = [];
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const step0 = c[j].at - c[i].at; if (step0 < minStep) continue;
    let n = 2, last = c[j].at, end = last;
    for (;;) { const want = last + step0, hit = c.find(q => Math.abs(q.at - want) < step0 * .13); if (!hit) break; last = end = hit.at; n++; }
    if (n >= 3) out.push({ start: c[i].at, step: (end - c[i].at) / (n - 1), n });
  }
  return out;
}

/**
 * Finds a board by looking for similar-sized shapes on a regular lattice. It works for cells with
 * borders, loose pieces and bare letters, because all it relies on is the spacing of the centres.
 */
export function detectGrid(im: Img, hint: { rows?: number; cols?: number } = {}): Grid | null {
  const k = Math.min(1, 540 / im.w), s = im.resize(Math.round(im.w * k), Math.round(im.h * k));
  const all = [12, 40].flatMap(tol => blobs(s, tol)).filter(b => b.h >= s.w * .018 && b.w >= s.w * .005 && b.w <= s.w * .3 && b.h <= s.w * .3 && b.area >= 8);
  let best: { g: Grid; score: number } | null = null;
  const heights = [...new Set(all.map(b => Math.round(b.h)))].sort((a, b) => a - b);
  for (const h of heights) {
    const set = all.filter(b => b.h >= h && b.h <= h * 1.3 + 1);
    if (set.length < 9) continue;
    const pts = set.map(b => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })), tol = Math.max(1.5, h * .16);
    const ys = progressions(clusters(pts.map(p => p.y), tol).filter(c => c.n >= 2), h * .95), xs = progressions(clusters(pts.map(p => p.x), tol).filter(c => c.n >= 2), h * .95);
    for (const X of xs) for (const Y of ys) {
      const ratio = X.step / Y.step; if (ratio < .7 || ratio > 1.45) continue;
      if (hint.rows && Y.n !== hint.rows || hint.cols && X.n !== hint.cols) continue;
      const hit = new Set<number>(); const lim = Math.min(X.step, Y.step) * .2;
      for (const p of pts) { const c = Math.round((p.x - X.start) / X.step), r = Math.round((p.y - Y.start) / Y.step); if (c < 0 || r < 0 || c >= X.n || r >= Y.n) continue; if (Math.abs(X.start + c * X.step - p.x) < lim && Math.abs(Y.start + r * Y.step - p.y) < lim) hit.add(r * X.n + c); }
      const total = X.n * Y.n, fill = hit.size / total; if (fill < .55) continue;
      const score = hit.size * fill * fill * (1 - Math.abs(Math.log(ratio)) * .8) * (1 + .15 * Math.min(1, h / Y.step));
      if (!best || score > best.score) best = { score, g: { rows: Y.n, cols: X.n, x0: X.start / k, y0: Y.start / k, dx: X.step / k, dy: Y.step / k, fill } };
    }
  }
  return best?.g ?? null;
}

export interface CellLook { v: Float32Array; std: number }
export function cellLook(im: Img, g: Grid, r: number, c: number, span = .66): CellLook {
  const p = cellCenter(g, r, c), w = g.dx * span, h = g.dy * span, t = im.crop({ x: p.x - w / 2, y: p.y - h / 2, w, h }).resize(10, 10);
  const v = new Float32Array(300); let m = 0, q = 0;
  for (let i = 0; i < 100; i++) for (let j = 0; j < 3; j++) { const x = t.d[i * 4 + j]; v[i * 3 + j] = x; }
  for (let j = 0; j < 3; j++) { let a = 0, b = 0; for (let i = 0; i < 100; i++) { a += v[i * 3 + j]; b += v[i * 3 + j] ** 2; } a /= 100; q += b / 100 - a * a; m += a; }
  return { v, std: Math.sqrt(Math.max(0, q / 3)) };
}
export const lookDistance = (a: CellLook, b: CellLook) => { let s = 0; for (let i = 0; i < 300; i++) s += Math.abs(a.v[i] - b.v[i]); return s / 300; };

/** Gives every look a stable id across frames. Remembering the looks is also the cache: a known piece costs one comparison. */
export class LookBook {
  looks: CellLook[] = [];
  constructor(public threshold = 13) {}
  id(l: CellLook): number {
    let best = -1, d = this.threshold;
    this.looks.forEach((k, i) => { const x = lookDistance(k, l); if (x < d) { d = x; best = i; } });
    return best >= 0 ? best : this.looks.push(l) - 1;
  }
}
