import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { cellCenter, cellLook, detectGrid, LookBook } from '../../src/vision/grid.ts';
import { changed, findTemplate, Img } from '../../src/vision/image.ts';
import { closeOcr, readLetters } from '../../src/vision/ocr.ts';

after(closeOcr);
const canvas = (w: number, h: number, c = [20, 40, 30]) => { const d = new Uint8Array(w * h * 4); for (let i = 0; i < d.length; i += 4) d.set([...c, 255], i); return new Img(w, h, d); };
const rect = (m: Img, x: number, y: number, w: number, h: number, c: number[]) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m.d.set([...c, 255], (j * m.w + i) * 4); };
const FONT: Record<string, string[]> = { L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'], T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'], E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'], H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'] };

test('finds a 6x5 board of cells and ignores other shapes', () => {
  const m = canvas(1080, 2000); rect(m, 100, 80, 700, 120, [250, 200, 60]);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) rect(m, 80 + c * 190, 600 + r * 190, 170, 170, (r + c) % 3 ? [60, 90, 80] : [220, 90, 90]);
  const g = detectGrid(m)!; assert.equal(g.rows, 6); assert.equal(g.cols, 5); const p = cellCenter(g, 5, 4); assert.ok(Math.abs(p.x - 925) < 8 && Math.abs(p.y - 1635) < 8);
});
test('returns nothing for a screen without a board', () => { const m = canvas(1080, 2000); rect(m, 100, 300, 880, 160, [200, 200, 200]); rect(m, 100, 900, 880, 160, [200, 80, 80]); assert.equal(detectGrid(m), null); });
test('look book groups equal pieces and separates different ones', () => {
  const m = canvas(600, 600); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) rect(m, 20 + c * 200, 20 + r * 200, 160, 160, c === 1 ? [200, 40, 40] : [40, 40, 200]);
  const g = detectGrid(m)!, b = new LookBook(), id = (r: number, c: number) => b.id(cellLook(m, g, r, c)); assert.equal(id(0, 0), id(2, 2)); assert.notEqual(id(0, 0), id(0, 1)); assert.equal(b.looks.length, 2);
});
test('reads a board of letters', async () => {
  const rows = ['LTEH', 'HELT', 'TELL', 'EHTL'], m = canvas(900, 900, [250, 245, 235]), k = 14;
  rows.forEach((s, r) => [...s].forEach((ch, c) => FONT[ch].forEach((line, y) => [...line].forEach((v, x) => { if (v === 'X') rect(m, 80 + c * 200 + x * k, 70 + r * 200 + y * k, k, k, [30, 20, 80]); }))));
  const g = detectGrid(m)!; assert.deepEqual([g.rows, g.cols], [4, 4]); assert.deepEqual((await readLetters(m, g)).grid.map(r => r.join('')), rows);
});
test('template search and change detection', () => {
  const m = canvas(540, 960); rect(m, 300, 600, 80, 80, [240, 240, 240]); rect(m, 320, 620, 40, 40, [200, 30, 30]); const hit = findTemplate(m, m.crop({ x: 280, y: 580, w: 120, h: 120 }))!; assert.ok(Math.abs(hit.x - 340) < 6 && Math.abs(hit.y - 640) < 6);
  const n = canvas(540, 960); assert.equal(findTemplate(n, m.crop({ x: 280, y: 580, w: 120, h: 120 })), null); assert.equal(changed(m, m), 0); assert.ok(changed(m, n) > .005);
});
