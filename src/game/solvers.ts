/** Pure game logic: no device, no pixels. */
export type Cell = [number, number];

export interface Found { word: string; from: Cell; to: Cell }
/** Finds words in 8 directions. '?' marks a letter the vision could not read and matches anything, once per word. */
export function solveWordSearch(grid: string[][], words: string[]): Found[] {
  const R = grid.length, C = grid[0]?.length ?? 0, out: Found[] = [];
  for (const raw of new Set(words.map(w => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()))) {
    if (raw.length < 2) continue;
    let best: (Found & { wild: number }) | null = null;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const er = r + dr * (raw.length - 1), ec = c + dc * (raw.length - 1);
      if (er < 0 || ec < 0 || er >= R || ec >= C) continue;
      let wild = 0, ok = true;
      for (let i = 0; i < raw.length && ok; i++) { const g = grid[r + dr * i][c + dc * i]; if (g === '?') wild++; else if (g !== raw[i]) ok = false; }
      if (ok && wild <= (raw.length >= 4 ? 1 : 0) && (!best || wild < best.wild)) best = { word: raw, from: [r, c], to: [er, ec], wild };
    }
    if (best) out.push({ word: best.word, from: best.from, to: best.to });
  }
  return out;
}

const copy = (g: number[][]) => g.map(r => [...r]);
export function matches(g: number[][]): Set<number> {
  const R = g.length, C = g[0].length, m = new Set<number>();
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const k = g[r][c]; if (k < 0) continue;
    if (c + 2 < C && g[r][c + 1] === k && g[r][c + 2] === k) for (let i = 0; i < 3; i++) m.add(r * C + c + i);
    if (r + 2 < R && g[r + 1][c] === k && g[r + 2][c] === k) for (let i = 0; i < 3; i++) m.add((r + i) * C + c);
  }
  return m;
}
/** Plays a cascade to the end. Pieces falling in from outside are unknown (-1) and never match, so the result is a lower bound. */
export function cascade(start: number[][]): { cleared: number; chain: number; first: number; board: number[][] } {
  const g = copy(start), C = g[0].length; let cleared = 0, chain = 0, first = 0;
  for (let m = matches(g); m.size; m = matches(g)) {
    chain++; cleared += m.size; if (chain === 1) first = m.size;
    for (const i of m) g[(i / C) | 0][i % C] = -2;
    for (let c = 0; c < C; c++) { const col = g.map(r => r[c]).filter(v => v !== -2); while (col.length < g.length) col.unshift(-1); g.forEach((r, i) => r[c] = col[i]); }
  }
  return { cleared, chain, first, board: g };
}
export interface Swap { a: Cell; b: Cell; cleared: number; chain: number; first: number; value: number }
export function findSwaps(g: number[][]): Swap[] {
  const out: Swap[] = [];
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[0].length; c++) for (const [dr, dc] of [[0, 1], [1, 0]]) {
    const y = r + dr, x = c + dc; if (y >= g.length || x >= g[0].length || g[r][c] === g[y][x] || g[r][c] < 0 || g[y][x] < 0) continue;
    const t = copy(g); [t[r][c], t[y][x]] = [t[y][x], t[r][c]];
    const s = cascade(t); if (!s.cleared) continue;
    // Bigger first matches build power-ups; low rows disturb more pieces, so luck adds cascades.
    out.push({ a: [r, c], b: [y, x], cleared: s.cleared, chain: s.chain, first: s.first, value: s.cleared + (s.chain - 1) * 6 + (s.first - 3) * 3 + r / g.length });
  }
  return out.sort((a, b) => b.value - a.value);
}

export interface Merge { from: Cell; to: Cell; id: number; value: number }
/**
 * Ranks merges. `next` is what the agent has learnt so far (piece -> piece it becomes), which lets it
 * prefer merges whose product immediately has a partner on the board.
 */
export function findMerges(g: number[][], empty: Set<number>, level: (id: number) => number, next: Map<number, number>, dead: Set<number>): Merge[] {
  const at = new Map<number, Cell[]>();
  g.forEach((row, r) => row.forEach((id, c) => { if (id >= 0 && !empty.has(id) && !dead.has(id)) at.set(id, [...(at.get(id) ?? []), [r, c]]); }));
  const out: Merge[] = [];
  for (const [id, cells] of at) for (let i = 0; i < cells.length; i++) for (let j = 0; j < cells.length; j++) {
    if (i === j) continue;
    const a = cells[i], b = cells[j], d = Math.hypot(a[0] - b[0], a[1] - b[1]), n = next.get(id), mates = n === undefined ? [] : at.get(n) ?? [];
    // Drop next to the future partner so the chain continues with a short drag.
    const near = mates.length ? Math.min(...mates.map(m => Math.hypot(m[0] - b[0], m[1] - b[1]))) : 0;
    out.push({ from: a, to: b, id, value: level(id) * 2 + (mates.length ? 3 - near * .15 : 0) - d * .25 });
  }
  return out.sort((a, b) => b.value - a.value);
}
