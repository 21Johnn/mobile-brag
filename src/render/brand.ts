import fs from 'node:fs';
import { Img } from '../vision/image.ts';

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const hex = (c: number[]) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
export const lum = (h: string) => { const [r, g, b] = rgb(h); return .299 * r + .587 * g + .114 * b; };
const sat = (h: string) => { const c = rgb(h), M = Math.max(...c), m = Math.min(...c); return M ? (M - m) / M * Math.min(1, M / 120) : 0; };
const hue = (h: string) => { const [r, g, b] = rgb(h), M = Math.max(r, g, b), d = M - Math.min(r, g, b) || 1; return ((M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360; };
const far = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.hypot(...x.map((v, i) => v - y[i])); };
const shade = (h: string, target: number) => { let c = rgb(h) as number[]; const l = lum(h); if (l > target) c = c.map(v => v * target / l); else c = c.map(v => v + (255 - v) * (target - l) / (255 - l)); return hex(c); };

/** Dominant colours of a picture, as a fallback when the source declares no palette. */
export function colorsFrom(im: Img): string[] {
  const s = im.resize(48, 96), votes = new Map<string, { n: number; c: number[] }>();
  for (let i = 0; i < s.d.length; i += 4) { const c = [s.d[i], s.d[i + 1], s.d[i + 2]], k = c.map(v => v >> 5).join(); const v = votes.get(k) ?? { n: 0, c: [0, 0, 0] }; v.n++; c.forEach((x, j) => v.c[j] += x); votes.set(k, v); }
  return [...votes.values()].sort((a, b) => b.n - a.n).slice(0, 10).map(v => hex(v.c.map(x => x / v.n)));
}

export interface Brand { bg: string; ink: string; accent: string; accent2: string; dark: boolean }
/** Turns whatever colours the app uses into four roles with enough contrast between them. */
export function deriveBrand(colors: string[], frame?: Buffer): Brand {
  let c = colors.filter(h => /^#[0-9A-F]{6}$/i.test(h)); if (c.filter(h => sat(h) > .3).length < 2 && frame) c = [...c, ...colorsFrom(Img.png(frame))];
  const vivid = c.filter(h => sat(h) > .35).sort((a, b) => sat(b) * (1 - Math.abs(lum(b) - 110) / 260) - sat(a) * (1 - Math.abs(lum(a) - 110) / 260));
  let accent = vivid.find(h => lum(h) > 45 && lum(h) < 165) ?? vivid[0] ?? '#3D5AFE'; if (lum(accent) > 165) accent = shade(accent, 150); if (lum(accent) < 45) accent = shade(accent, 60);
  const d = (h: string) => { const x = Math.abs(hue(h) - hue(accent)); return Math.min(x, 360 - x); };
  let accent2 = vivid.filter(h => far(h, accent) > 70 && lum(h) > 75).sort((a, b) => (lum(b) + d(b)) - (lum(a) + d(a)))[0] ?? (lum(accent) > 110 ? shade(accent, 75) : shade(accent, 165)); if (lum(accent2) < 60) accent2 = shade(accent2, 150);
  const bg = c.find(h => far(h, accent) > 40 && (lum(h) < 70 || lum(h) > 225)) ?? shade(accent, 22), dark = lum(bg) < 128;
  const ink = c.find(h => Math.abs(lum(h) - lum(bg)) > 150 && sat(h) < .75) ?? (dark ? '#FFFFFF' : '#14161C');
  return { bg, ink, accent, accent2, dark };
}
export const readIf = (f?: string) => f && fs.existsSync(f) ? fs.readFileSync(f) : undefined;
