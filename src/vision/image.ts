import { PNG } from 'pngjs';
import type { Rect } from '../core/types.ts';

/** RGBA raster with the few operations the agents need. */
export class Img {
  constructor(public w: number, public h: number, public d: Uint8Array) {}
  static png(b: Buffer) { const p = PNG.sync.read(b); return new Img(p.width, p.height, p.data); }
  toPng(): Buffer { const p = new PNG({ width: this.w, height: this.h }); p.data = Buffer.from(this.d); return PNG.sync.write(p); }
  crop(r: Rect): Img {
    const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y)), w = Math.max(1, Math.min(this.w - x0, Math.round(r.w))), h = Math.max(1, Math.min(this.h - y0, Math.round(r.h)));
    const o = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) o.set(this.d.subarray(((y0 + y) * this.w + x0) * 4, ((y0 + y) * this.w + x0 + w) * 4), y * w * 4);
    return new Img(w, h, o);
  }
  /** Box-filter resize; good for shrinking, nearest-neighbour when enlarging. */
  resize(w: number, h: number): Img {
    const o = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor(y * this.h / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * this.h / h));
      for (let x = 0; x < w; x++) {
        const x0 = Math.floor(x * this.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * this.w / w));
        let r = 0, g = 0, b = 0, n = 0;
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * this.w + i) * 4; r += this.d[k]; g += this.d[k + 1]; b += this.d[k + 2]; n++; }
        const k = (y * w + x) * 4; o[k] = r / n; o[k + 1] = g / n; o[k + 2] = b / n; o[k + 3] = 255;
      }
    }
    return new Img(w, h, o);
  }
  gray(): Float32Array { const g = new Float32Array(this.w * this.h); for (let i = 0; i < g.length; i++) g[i] = .299 * this.d[i * 4] + .587 * this.d[i * 4 + 1] + .114 * this.d[i * 4 + 2]; return g; }
}

/** Mean absolute channel difference, 0..255. Sizes must match. */
export function diff(a: Img, b: Img): number {
  let s = 0; const n = a.w * a.h;
  for (let i = 0; i < n * 4; i += 4) s += Math.abs(a.d[i] - b.d[i]) + Math.abs(a.d[i + 1] - b.d[i + 1]) + Math.abs(a.d[i + 2] - b.d[i + 2]);
  return s / n / 3;
}

/** Share of a 54x108 thumbnail that visibly changed, 0..1. */
export function changed(a: Img, b: Img, threshold = 18): number {
  const A = a.resize(54, 108), B = b.resize(54, 108); let c = 0;
  for (let i = 0; i < A.d.length; i += 4) if (Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > threshold * 3) c++;
  return c / (A.w * A.h);
}

export interface Blob extends Rect { area: number; color: [number, number, number] }

/** Connected regions of similar colour. Neighbours are compared to the region's seed, so gradients split gently. */
export function blobs(im: Img, tol = 26): Blob[] {
  const { w, h, d } = im, seen = new Uint8Array(w * h), out: Blob[] = [], stack: number[] = [];
  // Seed from flat pixels first: an anti-aliased edge pixel sits between two colours and would bridge them.
  const flat = (p: number) => p % w < w - 1 && p + w < w * h && [1, w].every(o => Math.abs(d[p * 4] - d[(p + o) * 4]) + Math.abs(d[p * 4 + 1] - d[(p + o) * 4 + 1]) + Math.abs(d[p * 4 + 2] - d[(p + o) * 4 + 2]) < 9);
  for (let pass = 0; pass < 2; pass++) for (let s = 0; s < w * h; s++) {
    if (seen[s] || pass === 0 && !flat(s)) continue;
    seen[s] = 1; stack.push(s);
    const R = d[s * 4], G = d[s * 4 + 1], B = d[s * 4 + 2];
    let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0;
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p / w) | 0; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, y > 0], [p + w, y < h - 1]] as [number, boolean][]) {
        if (!ok || seen[q]) continue;
        const k = q * 4;
        if (Math.abs(d[k] - R) <= tol && Math.abs(d[k + 1] - G) <= tol && Math.abs(d[k + 2] - B) <= tol) { seen[q] = 1; stack.push(q); }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area: n, color: [R, G, B] });
  }
  return out;
}

/** Normalised cross-correlation template search on a shrunken image. Returns the centre in source pixels. */
export function findTemplate(im: Img, tpl: Img, minScore = .82): { x: number; y: number; score: number } | null {
  const k = Math.min(1, 270 / im.w), A = im.resize(Math.round(im.w * k), Math.round(im.h * k)), T = tpl.resize(Math.max(6, Math.round(tpl.w * k)), Math.max(6, Math.round(tpl.h * k)));
  const a = A.gray(), t = T.gray(), n = t.length; const tm = t.reduce((s, v) => s + v, 0) / n; let tv = 0; for (let i = 0; i < n; i++) { t[i] -= tm; tv += t[i] * t[i]; }
  if (tv < n) return null; // a flat template matches everything
  let best = { x: 0, y: 0, score: -1 };
  for (let y = 0; y + T.h <= A.h; y++) for (let x = 0; x + T.w <= A.w; x++) {
    let s = 0, s2 = 0, c = 0;
    for (let j = 0; j < T.h; j++) for (let i = 0; i < T.w; i++) { const v = a[(y + j) * A.w + x + i]; s += v; s2 += v * v; c += v * t[j * T.w + i]; }
    const v = s2 - s * s / n; if (v < n) continue; // a flat patch has no pattern to compare
    const score = c / Math.sqrt(v * tv);
    if (score > best.score) best = { x: (x + T.w / 2) / k, y: (y + T.h / 2) / k, score };
  }
  return best.score >= minScore ? best : null;
}
