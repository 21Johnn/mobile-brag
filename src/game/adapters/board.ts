import { sleep } from '../../core/proc.ts';
import type { Point } from '../../core/types.ts';
import { cellCenter, cellLook, detectGrid, LookBook, lookDistance, type CellLook, type Grid } from '../../vision/grid.ts';
import type { Img } from '../../vision/image.ts';
import type { Ctx } from '../agent.ts';

export interface Board { im: Img; grid: Grid; ids: number[][]; looks: CellLook[][] }

export const jittered = (ctx: Ctx, g: Grid, r: number, c: number): Point => {
  const p = cellCenter(g, r, c), j = ctx.pace.jitter;
  return { x: p.x + (ctx.rnd() - .5) * 2 * j * g.dx, y: p.y + (ctx.rnd() - .5) * 2 * j * g.dy };
};

/**
 * Reads the board as piece ids. The lattice is located once and re-checked by content afterwards.
 * An unfamiliar cell is only given a new id once it has looked the same twice: before that it is an animation.
 */
export async function readBoard(ctx: Ctx, book: LookBook, opts: { settle: boolean }): Promise<Board | null> {
  const m = ctx.memory, hint = { rows: ctx.config.game.rows, cols: ctx.config.game.cols };
  let prev: Board | null = null;
  for (let tries = 0; tries < 14; tries++) {
    const im = await ctx.frame();
    const grid: Grid | null = m.grid ?? detectGrid(im, hint);
    if (!grid) return null;
    const looks = Array.from({ length: grid.rows }, (_, r) => Array.from({ length: grid.cols }, (_, c) => cellLook(im, grid, r, c)));
    const known = (l: CellLook) => book.looks.some(k => lookDistance(k, l) < book.threshold);
    const strange = looks.flat().filter(l => !known(l)).length;
    // A result panel covering the board turns many cells unfamiliar at once, and they stay that way.
    if (m.grid && strange > looks.flat().length * .3 && tries >= 2 && prev && looks.flat().every((l, i) => lookDistance(l, prev!.looks.flat()[i]) < 4)) { m.grid = undefined; return null; }
    const calm = prev ? looks.every((row, r) => row.every((l, c) => lookDistance(l, prev!.looks[r][c]) < 5)) : false;
    if (calm || (!opts.settle && strange === 0)) {
      m.grid = grid;
      return { im, grid, looks, ids: looks.map(row => row.map(l => book.id(l))) };
    }
    prev = { im, grid, looks, ids: [] };
    await sleep(30);
  }
  return null;
}
