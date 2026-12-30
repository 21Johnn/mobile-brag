import type { Config } from '../core/config.ts';
import { log } from '../core/run.ts';
import { sleep } from '../core/proc.ts';
import { BragError, type Analysis, type GameEvent, type Point } from '../core/types.ts';
import type { Device } from '../device/device.ts';
import type { Img } from '../vision/image.ts';
import { readText } from '../vision/ocr.ts';
import { ADAPTERS } from './adapters/index.ts';

export interface Move { kind: 'tap' | 'drag' | 'path'; points: Point[]; ms: number; label: string; impact: number; data?: any }
export interface Pace { think: [number, number]; drag: number; jitter: number; slip: number }
/** Reaction time and gesture speed (ms), aim error (fraction of a cell), chance of picking a merely good move. */
export const PACE: Record<Exclude<Config['mode'], 'auto'>, Pace> = {
  human: { think: [450, 1100], drag: 380, jitter: .16, slip: .3 },
  expert: { think: [0, 80], drag: 170, jitter: .04, slip: 0 },
  showcase: { think: [40, 200], drag: 260, jitter: .06, slip: 0 },
  tutorial: { think: [900, 1400], drag: 750, jitter: .03, slip: 0 },
  cinematic: { think: [150, 350], drag: 420, jitter: .03, slip: 0 },
};

export interface Ctx {
  device: Device; config: Config; analysis: Analysis; mode: keyof typeof PACE; pace: Pace;
  screen: { width: number; height: number };
  frame(): Promise<Img>;
  emit(e: Omit<GameEvent, 't'> & { t?: number }): void;
  rnd(): number;
  memory: Record<string, any>;
}

export interface GameAdapter<S = any> {
  id: string;
  /** Validated on a device, by the tests in tests/device. */
  validated: boolean;
  /** null: the board isn't visible right now. */
  perceive(ctx: Ctx, prev: S | null): Promise<S | null>;
  /** Moves to play before looking again, best first. Empty: nothing left to do. */
  plan(s: S, ctx: Ctx): Promise<Move[]>;
  /** Compares two states and learns from them. */
  learn(before: S, move: Move, after: S, ctx: Ctx): { ok: boolean; note?: string };
}

const WIN = /\b(you win|victory|level (complete|clear(ed)?|up)|complete[d!]?|well done|congratulations|venceu|vit[oó]ria|n[ií]vel (completo|conclu[ií]do)|parab[eé]ns|victoria|ganaste|nivel completado|victoire|gagn[eé]|niveau termin[eé]|gewonnen|geschafft|vittoria|hai vinto|livello completato)\b/i;
const LOSE = /\b(game over|no more moves|you lose|out of moves|time'?s up|try again|fim de jogo|perdeu|sem movimentos|fin del juego|perdu|verloren|hai perso)\b/i;
const NEXT = /\b(next|continue|play|tap|ok|pr[oó]ximo|continuar|jogar|toque|siguiente|jugar|suivant|continuer|jouer|weiter|spielen|avanti|continua|gioca)\b/i;

export interface GameResult { adapter: string; mode: string; moves: number; failed: number; wins: number; losses: number; stopped: string; state?: any }

export function chooseAdapter(a: Analysis, cfg: Config): GameAdapter {
  const g = cfg.game.genre ?? a.genre, hit = ADAPTERS.find(x => x.id === g);
  if (!hit) throw new BragError(g ? `There is no automatic player for the "${g}" genre yet` : 'Could not tell which genre this game is',
    `Players available: ${ADAPTERS.map(x => x.id).join(', ')}. Set game.genre in .mobile-brag.json, or script the match with a flow file (see docs/EXTENDING.md).`);
  return hit;
}

export async function playGame(device: Device, analysis: Analysis, config: Config, events: GameEvent[], opts: { seconds: number; stopOnWin?: boolean }): Promise<GameResult> {
  const adapter = chooseAdapter(analysis, config), mode = config.mode === 'auto' ? 'showcase' : config.mode, pace = PACE[mode];
  let seed = 1234; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ctx: Ctx = {
    device, config, analysis, mode, pace, screen: await device.size(), rnd, memory: {},
    frame: () => device.frame(),
    emit: e => { events.push({ t: device.now(), ...e }); },
  };
  const res: GameResult = { adapter: adapter.id, mode, moves: 0, failed: 0, wins: 0, losses: 0, stopped: 'time' };
  const useBridge = config.allowInstrumentation && analysis.stateBridge; let seen = 0;
  if (useBridge) await device.clearState();
  const deadline = Date.now() + opts.seconds * 1000;
  let state: any = null, pending: Move[] = [], lost = 0, streak = 0, idle = 0;

  while (Date.now() < deadline) {
    const now = await adapter.perceive(ctx, state);
    if (useBridge) seen = await pumpBridge(device, ctx, seen, res);
    if (!now) {
      // The board vanished: a result screen, a pop-up, or a transition.
      const im = await ctx.frame(), words = await readText(im), text = words.map(w => w.text).join(' ');
      const won = WIN.test(text) || (config.game.winText ?? []).some(t => text.toLowerCase().includes(t.toLowerCase()));
      if (won || LOSE.test(text)) {
        if (won) { res.wins++; if (!useBridge) ctx.emit({ type: 'win', impact: 1, label: text.slice(0, 80) }); } else { res.losses++; ctx.emit({ type: 'lose', impact: .1 }); }
        log(`  ${won ? 'won' : 'lost'} after ${res.moves} moves`);
        await sleep(1500);
        if (won && opts.stopOnWin) { res.stopped = 'win'; break; }
        const next = words.filter(w => NEXT.test(w.text)).sort((a, b) => b.box.h - a.box.h)[0];
        const p = next ? { x: next.box.x + next.box.w / 2, y: next.box.y + next.box.h / 2 } : { x: ctx.screen.width / 2, y: ctx.screen.height * .52 };
        await device.tap(p); ctx.emit({ type: 'tap', points: [p], label: 'next level' }); await sleep(800);
        if ((await adapter.perceive(ctx, null)) === null) { res.stopped = won ? 'win' : 'lose'; break; }
        state = null; pending = []; lost = 0; continue;
      }
      if (++lost > 4) { res.stopped = 'board not recognised'; ctx.emit({ type: 'error', label: res.stopped }); break; }
      await sleep(600); continue;
    }
    lost = 0;
    // Moves planned together touch different cells, so each can be judged on the same pair of states.
    if (state) for (const m of pending) {
      const v = adapter.learn(state, m, now, ctx);
      if (v.ok) streak = 0; else { res.failed++; streak++; ctx.emit({ type: 'error', label: v.note ?? 'move had no effect' }); }
    }
    if (streak > 5 + config.retries) { res.stopped = 'moves stopped working'; break; }
    state = now; pending = [];
    const plan = await adapter.plan(now, ctx);
    if (!plan.length) { if (++idle > 3) { res.stopped = 'no moves left'; break; } await sleep(500); continue; }
    idle = 0;
    for (const [i, m] of plan.entries()) {
      if (Date.now() > deadline) break;
      await sleep(pace.think[0] + rnd() * (pace.think[1] - pace.think[0]));
      await perform(ctx, m); res.moves++;
      if (!m.data?.spawn || i === plan.length - 1) pending.push(m);
    }
  }
  if (useBridge) { await sleep(500); await pumpBridge(device, ctx, seen, res); }
  res.state = ctx.memory.last;
  return res;
}

export async function perform(ctx: Ctx, m: Move) {
  const { device } = ctx;
  if (m.kind === 'tap') await device.tap(m.points[0]);
  else if (m.kind === 'drag') await device.drag(m.points[0], m.points[1], m.ms);
  else await device.path(m.points, m.ms);
  // The command returns as the gesture ends, so timing it backwards excludes start-up latency.
  const end = device.now() - 15;
  ctx.emit({ t: end - (m.kind === 'tap' ? 40 : m.ms), tEnd: end, type: m.kind, points: m.points, label: m.label, impact: m.impact, data: m.data?.info });
}

/** Optional development bridge: JSON lines the app logs with the MBRAG tag. See docs/STATE-BRIDGE.md. */
async function pumpBridge(device: Device, ctx: Ctx, seen: number, res: GameResult): Promise<number> {
  const lines = await device.readState();
  for (const l of lines.slice(seen)) {
    let s: any; try { s = JSON.parse(l); } catch { continue; }
    const last = ctx.memory.last; ctx.memory.last = s;
    const t = device.now() - 150;
    if (s.event === 'win') ctx.emit({ t, type: 'win', impact: 1, data: { score: s.score } });
    else if (s.event === 'combo') ctx.emit({ t, type: 'combo', impact: Math.min(.95, .55 + .1 * (s.combo ?? 1)), label: `x${s.combo}`, data: { combo: s.combo, score: s.score } });
    else if (s.event === 'unlock') ctx.emit({ t, type: 'reward', impact: .8, data: { best: s.best } });
    else if (last && s.score > last.score) ctx.emit({ t, type: 'progress', impact: .4, data: { score: s.score } });
  }
  return lines.length;
}
