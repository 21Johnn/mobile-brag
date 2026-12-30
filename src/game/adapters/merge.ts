import type { Point } from '../../core/types.ts';
import { DENY } from '../../automation/safety.ts';
import { LookBook, lookDistance } from '../../vision/grid.ts';
import { blobs } from '../../vision/image.ts';
import { readText } from '../../vision/ocr.ts';
import type { Ctx, GameAdapter, Move } from '../agent.ts';
import { findMerges } from '../solvers.ts';
import { jittered, readBoard, type Board } from './board.ts';

interface Brain { book: LookBook; empty: Set<number>; next: Map<number, number>; dead: Set<number>; miss: Map<number, number>; seen: Set<number>; spawner?: Point; tried: Point[]; candidates?: Point[] }
const brain = (ctx: Ctx): Brain => ctx.memory.merge ??= { book: new LookBook(11), empty: new Set(), next: new Map(), dead: new Set(), miss: new Map(), seen: new Set(), tried: [] };
const level = (b: Brain) => (id: number): number => { let n = 1, cur = id; for (let i = 0; i < 30; i++) { const p = [...b.next].find(([, v]) => v === cur)?.[0]; if (p === undefined) break; cur = p; n++; } return n; };
const free = (b: Brain, s: Board) => s.ids.flat().filter(i => b.empty.has(i)).length;

/** Buttons outside the board that could add a piece: solid, wide shapes, nearest the bottom first. */
async function spawnerCandidates(ctx: Ctx, s: Board): Promise<Point[]> {
  const k = 360 / s.im.w, sm = s.im.resize(360, Math.round(s.im.h * k)), g = s.grid, top = (g.y0 - g.dy * .6) * k, bottom = (g.y0 + (g.rows - .4) * g.dy) * k;
  const text = await readText(s.im);
  return blobs(sm, 20).filter(b => b.w > 40 && b.w < 300 && b.h > 18 && b.h < 110 && b.area > b.w * b.h * .5 && (b.y > bottom || b.y + b.h < top))
    .map(b => ({ x: (b.x + b.w / 2) / k, y: (b.y + b.h / 2) / k, b }))
    .filter(q => { const label = text.filter(t => t.box.x >= q.b.x / k - 5 && t.box.x + t.box.w <= (q.b.x + q.b.w) / k + 5 && t.box.y >= q.b.y / k - 5 && t.box.y + t.box.h <= (q.b.y + q.b.h) / k + 5).map(t => t.text).join(' '); return !DENY.test(label); })
    .sort((a, b) => b.y - a.y || b.b.area - a.b.area).map(({ x, y }) => ({ x, y }));
}

export const merge: GameAdapter<Board> = {
  id: 'merge', validated: true,
  async perceive(ctx) {
    const b = brain(ctx), s = await readBoard(ctx, b.book, { settle: false });
    if (!s) return null;
    // An empty slot is a plain surface; anything drawn on it raises the variance.
    s.looks.flat().forEach((l, i) => { if (l.std < 7) b.empty.add(s.ids.flat()[i]); });
    for (const id of s.ids.flat()) if (!b.empty.has(id) && !b.seen.has(id)) b.seen.add(id);
    return s;
  },
  async plan(s, ctx) {
    const b = brain(ctx), lv = level(b), all = findMerges(s.ids, b.empty, lv, b.next, b.dead);
    if (all.length) {
      let pick = all[0];
      if (ctx.rnd() < ctx.pace.slip) pick = all[Math.floor(ctx.rnd() * Math.min(4, all.length))];
      // Cinematic: small merges first, so the take builds up to the big one.
      if (ctx.mode === 'cinematic') pick = [...all].sort((x, y) => lv(x.id) - lv(y.id) || y.value - x.value)[0];
      // Showcase and expert line up independent merges and play them without stopping to look, like someone who has read the board.
      const batch = [pick], busy = new Set([String(pick.from), String(pick.to)]), size = ctx.mode === 'expert' ? 4 : ctx.mode === 'showcase' ? 3 : 1;
      for (const m of all) if (batch.length < size && !busy.has(String(m.from)) && !busy.has(String(m.to))) { batch.push(m); busy.add(String(m.from)); busy.add(String(m.to)); }
      return batch.map((pick): Move => { const fresh = !b.next.has(pick.id); return { kind: 'drag', points: [jittered(ctx, s.grid, ...pick.from), jittered(ctx, s.grid, ...pick.to)], ms: ctx.pace.drag, label: 'merge',
        impact: Math.min(.8, .3 + lv(pick.id) * .08 + (fresh ? .12 : 0)), data: { ...pick, info: { level: lv(pick.id) } } }; });
    }
    const room = free(b, s); if (!room) return [];
    if (ctx.config.game.spawner) b.spawner = { x: ctx.config.game.spawner.x * ctx.screen.width, y: ctx.config.game.spawner.y * ctx.screen.height };
    const at = b.spawner ?? (b.candidates ??= await spawnerCandidates(ctx, s)).find(c => !b.tried.includes(c));
    if (!at) return [];
    const n = b.spawner ? Math.max(1, Math.min(6, room - 1)) : 1;
    return Array.from({ length: n }, (): Move => ({ kind: 'tap', points: [at], ms: 40, label: 'add piece', impact: .08, data: { spawn: true, at, room } }));
  },
  learn(before, move, after, ctx) {
    const b = brain(ctx), d = move.data;
    if (d.spawn) {
      const ok = free(b, after) < free(b, before);
      if (ok) b.spawner = d.at; else if (!b.spawner) b.tried.push(d.at);
      return { ok: ok || !!b.spawner, note: 'that button does not add pieces' };
    }
    const [fr, fc] = d.from, [tr, tc] = d.to, now = after.ids[tr][tc];
    const ok = b.empty.has(after.ids[fr][fc]) && lookDistance(before.looks[tr][tc], after.looks[tr][tc]) > 5;
    if (ok) {
      b.miss.delete(d.id);
      if (now !== d.id && !b.empty.has(now) && !b.next.has(d.id)) { b.next.set(d.id, now); ctx.emit({ type: 'reward', impact: Math.min(.9, .5 + level(b)(now) * .06), label: 'new piece', data: { level: level(b)(now) } }); }
      return { ok };
    }
    const n = (b.miss.get(d.id) ?? 0) + 1; b.miss.set(d.id, n);
    if (n >= 3) b.dead.add(d.id); // top of the chain, or a piece that never merges
    return { ok: false, note: 'pieces did not merge' };
  },
};
