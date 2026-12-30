import { sleep } from '../../core/proc.ts';
import { cellCenter, cellLook, detectGrid, lookDistance, type Grid } from '../../vision/grid.ts';
import type { Img } from '../../vision/image.ts';
import { readLetters, readText } from '../../vision/ocr.ts';
import type { GameAdapter } from '../agent.ts';
import { solveWordSearch, type Found } from '../solvers.ts';

interface State { im: Img; grid: Grid; letters: string[][]; todo: Found[]; total: number }

export const wordSearch: GameAdapter<State> = {
  id: 'word-search', validated: true,
  async perceive(ctx, prev) {
    const im = await ctx.frame();
    if (prev?.todo.length) return { ...prev, im };
    if (prev) { await sleep(900); return null; } // all words done: let the agent look for a result screen
    const grid = detectGrid(im, { rows: ctx.config.game.rows, cols: ctx.config.game.cols });
    if (!grid || grid.rows < 4 || grid.cols < 4) return null;
    const { grid: letters } = await readLetters(im, grid);
    if (letters.flat().filter(l => l === '?').length > letters.flat().length * .25) return null;
    const x0 = grid.x0 - grid.dx * .6, y0 = grid.y0 - grid.dy * .6, x1 = grid.x0 + (grid.cols - .4) * grid.dx, y1 = grid.y0 + (grid.rows - .4) * grid.dy;
    const shown = (await readText(im)).filter(w => !(w.box.x + w.box.w / 2 > x0 && w.box.x + w.box.w / 2 < x1 && w.box.y + w.box.h / 2 > y0 && w.box.y + w.box.h / 2 < y1)).map(w => w.text.replace(/[^\p{L}]/gu, '')).filter(w => w.length >= 3 && w.length <= Math.max(grid.rows, grid.cols));
    let todo = solveWordSearch(letters, shown);
    // The list may be hidden or stylised; fall back on words given in the config or found in the source.
    if (todo.length < 2) todo = solveWordSearch(letters, [...shown, ...(ctx.config.game.words ?? []), ...(ctx.analysis.words ?? [])]);
    if (!todo.length) return null;
    ctx.memory.letters = letters.map(r => r.join(''));
    // Showcase saves the longest word for last; the others go top to bottom, as a person scans.
    todo.sort((a, b) => ctx.mode === 'human' || ctx.mode === 'tutorial' ? a.from[0] - b.from[0] : a.word.length - b.word.length);
    return { im, grid, letters, todo, total: todo.length };
  },
  async plan(s, ctx) {
    const w = s.todo[0]; if (!w) return [];
    const a = cellCenter(s.grid, ...w.from), b = cellCenter(s.grid, ...w.to), n = w.word.length;
    return [{ kind: 'drag', points: [a, b], ms: Math.round(n * ctx.pace.drag * .42 + 160), label: w.word, impact: Math.min(.8, .35 + n * .05 + (s.total - s.todo.length) * .03), data: { word: w, info: { word: w.word } } }];
  },
  learn(before, move, after) {
    const { word } = move.data as { word: Found }, n = word.word.length - 1, dr = Math.sign(word.to[0] - word.from[0]), dc = Math.sign(word.to[1] - word.from[1]);
    let hit = 0; for (let i = 0; i <= n; i++) if (lookDistance(cellLook(before.im, before.grid, word.from[0] + dr * i, word.from[1] + dc * i, .8), cellLook(after.im, after.grid, word.from[0] + dr * i, word.from[1] + dc * i, .8)) > 9) hit++;
    const ok = hit >= (n + 1) * .6, tries = move.data.word.tries = (move.data.word.tries ?? 0) + 1;
    if (ok || tries >= 2) after.todo = after.todo.filter(w => w !== word);
    return { ok, note: `"${word.word}" was not accepted` };
  },
};
