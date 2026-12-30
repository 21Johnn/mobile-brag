import path from 'node:path';
import { SKILL_ROOT, HOME } from '../core/tools.ts';
import type { Rect } from '../core/types.ts';
import { cellCenter, type Grid } from './grid.ts';
import { Img } from './image.ts';

type Worker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
let worker: Promise<Worker> | undefined;
/** Local Tesseract; the language data comes from the installed package, so nothing is downloaded. */
const get = () => worker ??= import('tesseract.js').then(async t => t.createWorker('eng', 1, { langPath: path.join(SKILL_ROOT, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int'), gzip: true, cacheMethod: 'none', cachePath: HOME }));
export async function closeOcr() { if (worker) { await (await worker).terminate(); worker = undefined; } }

export interface Word { text: string; conf: number; box: Rect }
/** Dark-on-white copy of either the light or the dark strokes, judged against the local average. */
function strokes(im: Img, light: boolean): Img {
  const g = im.gray(), { w, h } = im, I = new Float64Array((w + 1) * (h + 1)), R = Math.max(12, Math.round(w / 36));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  const o = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R), m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    if (light ? g[y * w + x] - m > 28 : m - g[y * w + x] > 28) { const i = (y * w + x) * 4; o[i] = o[i + 1] = o[i + 2] = 0; }
  }
  return new Img(w, h, o);
}

/** Text on a screen, for light and dark lettering alike. Boxes are in source pixels. */
export async function readText(im: Img, region?: Rect): Promise<Word[]> {
  const w = await get(), src = region ? im.crop(region) : im, out: Word[] = [];
  await w.setParameters({ tessedit_pageseg_mode: '11' as any, tessedit_char_whitelist: '', user_defined_dpi: '220' });
  for (const light of [true, false]) {
    const r = await w.recognize(strokes(src, light).toPng(), {}, { blocks: true });
    for (const x of (r.data.blocks ?? []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words)) {
      const v: Word = { text: x.text.trim(), conf: x.confidence, box: { x: x.bbox.x0 + (region?.x ?? 0), y: x.bbox.y0 + (region?.y ?? 0), w: x.bbox.x1 - x.bbox.x0, h: x.bbox.y1 - x.bbox.y0 } };
      if (v.conf < 45 || !/[\p{L}\p{N}]/u.test(v.text)) continue;
      const same = out.findIndex(q => Math.abs(q.box.x + q.box.w / 2 - v.box.x - v.box.w / 2) < v.box.w / 2 && Math.abs(q.box.y + q.box.h / 2 - v.box.y - v.box.h / 2) < v.box.h / 2);
      if (same < 0) out.push(v); else if (out[same].conf < v.conf) out[same] = v;
    }
  }
  return out;
}

/** Binary glyph (ink = dark on white), tightly cropped. Works for light-on-dark cells too. */
function glyph(im: Img, g: Grid, r: number, c: number): { mask: Uint8Array; w: number; h: number } | null {
  const p = cellCenter(g, r, c), t = im.crop({ x: p.x - g.dx * .42, y: p.y - g.dy * .42, w: g.dx * .84, h: g.dy * .84 }), a = t.gray();
  const hist = new Array(256).fill(0); a.forEach(v => hist[v | 0]++);
  let sum = 0; hist.forEach((n, i) => sum += n * i); let wB = 0, sB = 0, best = -1, th = 128; // Otsu
  for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = a.length - wB; if (!wF) break; sB += i * hist[i]; const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2; if (v > best) { best = v; th = i; } }
  let dark = 0; a.forEach(v => { if (v < th + 1) dark++; }); const inkDark = dark < a.length / 2;
  const m = new Uint8Array(a.length); a.forEach((v, i) => { m[i] = (v < th + 1) === inkDark ? 1 : 0; });
  // Keep ink connected to the central area only, dropping cell borders and neighbours.
  const keep = new Uint8Array(m.length), st: number[] = [];
  for (let y = Math.floor(t.h * .25); y < t.h * .75; y++) for (let x = Math.floor(t.w * .25); x < t.w * .75; x++) { const i = y * t.w + x; if (m[i] && !keep[i]) { keep[i] = 1; st.push(i); } }
  while (st.length) { const i = st.pop()!, x = i % t.w; for (const [q, ok] of [[i - 1, x > 0], [i + 1, x < t.w - 1], [i - t.w, i >= t.w], [i + t.w, i + t.w < m.length]] as [number, boolean][]) if (ok && m[q] && !keep[q]) { keep[q] = 1; st.push(q); } }
  let x0 = t.w, x1 = -1, y0 = t.h, y1 = -1;
  for (let i = 0; i < keep.length; i++) if (keep[i]) { const x = i % t.w, y = (i / t.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0 || y1 - y0 < t.h * .15) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = keep[(y + y0) * t.w + x + x0];
  return { mask: o, w, h };
}

/**
 * Reads a board of single letters. Identical glyphs are grouped first, so each distinct letter is
 * recognised as a row of its own copies (which Tesseract reads far better than one lone character).
 */
export async function readLetters(im: Img, g: Grid): Promise<{ grid: string[][]; confidence: number }> {
  const N = 24, groups: { sig: Float32Array; aspect: number; cells: [number, number][]; g: { mask: Uint8Array; w: number; h: number } }[] = [], grid = Array.from({ length: g.rows }, () => Array(g.cols).fill('?'));
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
    const q = glyph(im, g, r, c); if (!q) continue;
    const sig = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, n = 0; for (let j = Math.floor(y * q.h / N); j < Math.max(Math.floor(y * q.h / N) + 1, (y + 1) * q.h / N); j++) for (let i = Math.floor(x * q.w / N); i < Math.max(Math.floor(x * q.w / N) + 1, (x + 1) * q.w / N); i++) if (j < q.h && i < q.w) { s += q.mask[j * q.w + i]; n++; } sig[y * N + x] = n ? s / n : 0; }
    const aspect = q.w / q.h, hit = groups.find(k => Math.abs(k.aspect - aspect) < .09 && k.sig.reduce((s, v, i) => s + Math.abs(v - sig[i]), 0) / (N * N) < .075);
    if (hit) hit.cells.push([r, c]); else groups.push({ sig, aspect, cells: [[r, c]], g: q });
  }
  const w = await get(); let conf = 0, total = 0;
  await w.setParameters({ tessedit_pageseg_mode: '7' as any, tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' });
  for (const k of groups) {
    const H = 48, W = Math.max(4, Math.round(k.g.w * H / k.g.h)), copies = 4, gap = 14, iw = copies * (W + gap) + 40, ih = H + 40, d = new Uint8Array(iw * ih * 4).fill(255);
    for (let n = 0; n < copies; n++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (k.g.mask[Math.floor(y * k.g.h / H) * k.g.w + Math.floor(x * k.g.w / W)]) { const i = ((y + 20) * iw + 20 + n * (W + gap) + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
    let ch = '?', cf = 0;
    if (k.aspect < .32) { ch = 'I'; cf = 95; } // a bare vertical bar
    else {
      const png = new Img(iw, ih, d).toPng();
      let r = await w.recognize(png);
      if (!/[A-Z]/.test(r.data.text)) { await w.setParameters({ tessedit_pageseg_mode: '8' as any }); r = await w.recognize(png); await w.setParameters({ tessedit_pageseg_mode: '7' as any }); }
      const votes: Record<string, number> = {};
      for (const x of r.data.text.replace(/[^A-Z]/g, '')) votes[x] = (votes[x] ?? 0) + 1;
      const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]; if (top) { ch = top[0]; cf = r.data.confidence * Math.min(1, top[1] / copies); }
    }
    for (const [r, c] of k.cells) grid[r][c] = ch; conf += cf * k.cells.length; total += k.cells.length;
  }
  return { grid, confidence: total ? conf / total / 100 : 0 };
}
