import { LookBook } from '../../vision/grid.ts';
import type { Ctx, GameAdapter } from '../agent.ts';
import { findSwaps } from '../solvers.ts';
import { jittered, readBoard, type Board } from './board.ts';

interface Brain { book: LookBook; bad: Set<string> }
const brain = (ctx: Ctx): Brain => ctx.memory.match3 ??= { book: new LookBook(12), bad: new Set() };
const key = (s: Board, m: { a: number[]; b: number[] }) => `${m.a}-${m.b}-${s.ids[m.a[0]][m.a[1]]}-${s.ids[m.b[0]][m.b[1]]}`;

export const match3: GameAdapter<Board> = {
  id: 'match3', validated: true,
  perceive: ctx => readBoard(ctx, brain(ctx).book, { settle: true }),
  async plan(s, ctx) {
    const b = brain(ctx), all = findSwaps(s.ids).filter(m => !b.bad.has(key(s, m)));
    if (!all.length) return [];
    const m = ctx.rnd() < ctx.pace.slip ? all[Math.floor(ctx.rnd() * Math.min(5, all.length))] : all[0];
    return [{ kind: 'drag', points: [jittered(ctx, s.grid, ...m.a), jittered(ctx, s.grid, ...m.b)], ms: Math.max(140, ctx.pace.drag * .8), label: 'swap',
      impact: Math.min(.95, .3 + (m.cleared - 3) * .06 + (m.chain - 1) * .22), data: { ...m, info: { cleared: m.cleared, chain: m.chain } } }];
  },
  learn(before, move, after, ctx) {
    const moved = after.ids.flat().filter((id, i) => id !== before.ids.flat()[i]).length;
    if (moved === 0) { brain(ctx).bad.add(key(before, move.data)); return { ok: false, note: 'swap was rejected' }; }
    // Far more of the board changed than the first match explains: a cascade happened.
    const extra = moved - move.data.cleared * before.grid.rows * .6;
    if (move.data.chain > 1 || extra > 6) ctx.emit({ type: 'progress', impact: Math.min(.9, .5 + move.data.chain * .12), label: 'cascade', data: { cells: moved } });
    return { ok: true };
  },
};
