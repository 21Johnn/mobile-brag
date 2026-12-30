import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Config } from '../core/config.ts';
import { sleep } from '../core/proc.ts';
import { log } from '../core/run.ts';
import { BragError, type GameEvent, type Point } from '../core/types.ts';
import type { Device, UiNode } from '../device/device.ts';
import { changed, findTemplate, Img } from '../vision/image.ts';
import { readText } from '../vision/ocr.ts';
import { DENY } from './safety.ts';

const Target = z.strictObject({
  id: z.string().optional(), desc: z.string().optional(), text: z.string().optional(),
  cls: z.string().optional(), index: z.number().int().optional(),
  image: z.string().optional().describe('PNG crop of the element, relative to the flow file'),
  at: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional().describe('Last resort: fraction of the screen'),
});
export type Target = z.infer<typeof Target>;
const Step = z.strictObject({
  action: z.enum(['tap', 'doubleTap', 'longPress', 'drag', 'swipe', 'scroll', 'type', 'back', 'enter', 'wait']),
  target: Target.optional(), to: Target.optional(), direction: z.enum(['up', 'down', 'left', 'right']).optional(),
  text: z.string().optional(), ms: z.number().optional(),
  expect: z.strictObject({ text: z.string().optional(), id: z.string().optional(), gone: z.string().optional(), change: z.boolean().optional() }).optional(),
  feature: z.string().optional().describe('What this step shows. Steps with a feature become scenes'),
  optional: z.boolean().optional().describe('Skip quietly if the target is missing, e.g. onboarding'),
});
export type Step = z.infer<typeof Step>;
export const FlowSchema = z.strictObject({ $schema: z.string().optional(), name: z.string().optional(), steps: z.array(Step).min(1) });
export type Flow = z.infer<typeof FlowSchema>;

export function loadFlow(file: string): Flow {
  let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new BragError(`Can't read flow ${file}: ${(e as Error).message}`); }
  const r = FlowSchema.safeParse(j);
  if (!r.success) throw new BragError(`Invalid flow ${file}:\n` + r.error.issues.map(i => `  ${i.path.join('.')}: ${i.message}`).join('\n'));
  return r.data;
}

const mid = (b: UiNode['bounds']): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
export const label = (n: UiNode, all: UiNode[]): string => n.text || n.desc || all.filter(k => k !== n && k.text && k.bounds.x >= n.bounds.x && k.bounds.y >= n.bounds.y && k.bounds.x + k.bounds.w <= n.bounds.x + n.bounds.w && k.bounds.y + k.bounds.h <= n.bounds.y + n.bounds.h).map(k => k.text).join(' ') || human(n.id);
const human = (s: string) => s.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');

export type Via = 'id' | 'accessibility' | 'text' | 'hierarchy' | 'image' | 'ocr' | 'position';
export function findInTree(t: Target, tree: UiNode[]): { p: Point; via: Via; node: UiNode } | null {
  const on = tree.filter(n => n.bounds.w > 1 && n.bounds.h > 1 && n.enabled), pick = (l: UiNode[]) => l[t.index ?? 0];
  const by = (via: Via, n?: UiNode) => n ? { p: mid(n.bounds), via, node: n } : null;
  return (t.id ? by('id', pick(on.filter(n => n.id === t.id))) : null)
    ?? (t.desc ? by('accessibility', pick(on.filter(n => norm(n.desc) === norm(t.desc!)))) : null)
    ?? (t.text ? by('text', pick(on.filter(n => norm(n.text) === norm(t.text!))) ?? pick(on.filter(n => norm(n.text).includes(norm(t.text!))))) : null)
    ?? (t.cls ? by('hierarchy', pick(on.filter(n => n.cls.endsWith(t.cls!)))) : null);
}

export class UiAgent {
  /** How each target was found; goes in the report. */
  used: Record<string, number> = {};
  constructor(private d: Device, private cfg: Config, private events: GameEvent[], private appId: string, private baseDir = '.') {}
  private emit(e: Omit<GameEvent, 't'> & { t?: number }) { this.events.push({ t: this.d.now(), ...e }); }
  private frame = () => this.d.frame();

  async locate(t: Target): Promise<Point | null> {
    const tree = await this.d.uiTree(), hit = tree && findInTree(t, tree);
    let via: Via | undefined = hit?.via, p = hit?.p ?? null;
    if (!p && t.image) { const m = findTemplate(await this.frame(), Img.png(fs.readFileSync(path.resolve(this.baseDir, t.image)))); if (m) { p = m; via = 'image'; } }
    if (!p && t.text) {
      const w = await readText(await this.frame()), want = norm(t.text).split(' ');
      for (let i = 0; i + want.length <= w.length && !p; i++) if (want.every((q, j) => norm(w[i + j].text).replace(/[^\p{L}\p{N}+]/gu, '') === q.replace(/[^\p{L}\p{N}+]/gu, ''))) { const a = w[i].box, b = w[i + want.length - 1].box; p = { x: (a.x + b.x + b.w) / 2, y: a.y + a.h / 2 }; via = 'ocr'; }
    }
    if (!p && t.at) { const s = await this.d.size(); p = { x: t.at.x * s.width, y: t.at.y * s.height }; via = 'position'; }
    if (via) this.used[via] = (this.used[via] ?? 0) + 1;
    return p;
  }

  private async verify(e: Step['expect'], before: Img): Promise<string | null> {
    for (let i = 0; i < 6; i++) {
      const problems: string[] = [];
      if (e?.id || e?.text || e?.gone) {
        const tree = await this.d.uiTree() ?? [], text = tree.map(n => `${n.text} ${n.desc}`).join('\n').toLowerCase();
        if (e.id && !tree.some(n => n.id === e.id)) problems.push(`#${e.id} did not appear`);
        if (e.text && !text.includes(e.text.toLowerCase())) problems.push(`"${e.text}" did not appear`);
        if (e.gone && text.includes(e.gone.toLowerCase())) problems.push(`"${e.gone}" is still there`);
      } else if (e?.change !== false && changed(before, await this.frame()) < .002) problems.push('nothing changed on screen');
      if (!problems.length) return null;
      if (i === 5) return problems.join(', ');
      await sleep(250);
    }
    return null;
  }

  /** Permission dialogs and crashes of other apps sit on top of ours; get back to it. */
  private async recover() {
    const fg = await this.d.foreground();
    if (fg && fg !== this.appId) { log(`  recovering: ${fg} is in front`); if (/permissioncontroller/.test(fg)) { const p = await this.locate({ id: 'permission_deny_button' }); if (p) { await this.d.tap(p); return; } } await this.d.key('back'); await sleep(700); if (await this.d.foreground() !== this.appId) { await this.d.launch(this.appId); await sleep(1500); } }
  }

  async step(s: Step, i: number): Promise<boolean> {
    const size = await this.d.size(), W = size.width, H = size.height;
    if (s.action === 'wait') { await sleep(s.ms ?? 800); return true; }
    let why = '';
    for (let attempt = 0; attempt <= this.cfg.retries; attempt++) {
      if (attempt) await this.recover();
      const before = await this.frame(); let p: Point | null = null, to: Point | null = null;
      if (s.target) { p = await this.locate(s.target); if (!p) { why = 'target not found'; if (s.optional) return false; await sleep(500); continue; } }
      if (s.to) { to = await this.locate(s.to); if (!to) { why = 'destination not found'; continue; } }
      const c = p ?? { x: W / 2, y: H / 2 }; let ms = 40, pts = [c], type: GameEvent['type'] = 'tap';
      switch (s.action) {
        case 'tap': await this.d.tap(c); break;
        case 'doubleTap': await this.d.doubleTap(c); break;
        case 'longPress': ms = s.ms ?? 700; await this.d.longPress(c, ms); break;
        case 'drag': if (!to) throw new BragError(`Step ${i + 1}: drag needs "to"`); ms = s.ms ?? 500; pts = [c, to]; type = 'drag'; await this.d.drag(c, to, ms); break;
        case 'swipe': case 'scroll': {
          const k = s.direction ?? 'up', dx = k === 'left' ? -1 : k === 'right' ? 1 : 0, dy = k === 'up' ? -1 : k === 'down' ? 1 : 0; ms = s.ms ?? (s.action === 'scroll' ? 600 : 260); type = 'drag';
          pts = [{ x: c.x - dx * W * .3, y: c.y - dy * H * .22 }, { x: c.x + dx * W * .3, y: c.y + dy * H * .22 }]; await this.d.drag(pts[0], pts[1], ms); break;
        }
        case 'type': type = 'type'; if (p) { await this.d.tap(p); await sleep(350); } await this.d.type(s.text ?? ''); break;
        case 'back': type = 'key'; pts = []; await this.d.key('back'); break;
        case 'enter': type = 'key'; pts = []; await this.d.key('enter'); break;
      }
      const end = this.d.now() - 15;
      const bad = await this.verify(s.expect, before);
      if (!bad) { this.emit({ t: end - ms, tEnd: end, type, points: pts, label: s.feature ?? s.target?.text ?? s.target?.id ?? s.action, impact: s.feature ? .7 : .3, data: { step: i } }); if (s.feature) this.emit({ t: end, type: 'feature', label: s.feature, impact: .7, data: { step: i } }); return true; }
      why = bad;
    }
    if (s.optional) return false;
    this.emit({ type: 'error', label: `step ${i + 1} (${s.action} ${JSON.stringify(s.target ?? '')}): ${why}` });
    log(`  step ${i + 1} failed: ${why}`);
    return false;
  }

  async play(flow: Flow): Promise<{ done: number; failed: number; skipped: number }> {
    const r = { done: 0, failed: 0, skipped: 0 };
    for (const [i, s] of flow.steps.entries()) { const ok = await this.step(s, i); if (ok) r.done++; else if (s.optional) r.skipped++; else r.failed++; await sleep(s.feature ? 1100 : 500); }
    return r;
  }
}

const sig = (t: UiNode[]) => t.filter(n => n.id || n.text).map(n => `${n.id}:${n.editable ? '' : n.text.replace(/\d+/g, '#')}`).sort().join('|');
const PRIMARY = /\b(next|continue|get started|start|begin|skip|got it|ok|allow|close|not now|pr[oó]ximo|continuar|come[cç]ar|pular|agora n[aã]o|entendi|siguiente|empezar|suivant|commencer|weiter|los|avanti|inizia)\b/i;

/**
 * Explores the app off camera and returns a repeatable flow. Greedy: from each screen it tries the
 * controls it hasn't used, preferring ones that lead forward, and never touches the deny list.
 */
export async function explore(d: Device, cfg: Config, appId: string, opts: { seconds: number; maxSteps: number }): Promise<{ flow: Flow; screens: number; skipped: string[] }> {
  const used = new Set<string>(), screens = new Map<string, number>(), steps: Step[] = [], skipped = new Set<string>(), deadline = Date.now() + opts.seconds * 1000; let stuck = 0;
  const avoid = cfg.avoid.map(norm);
  while (Date.now() < deadline && steps.length < opts.maxSteps && stuck < 4) {
    const tree = await d.uiTree();
    if (!tree) { stuck++; await sleep(500); continue; }
    if (tree.length && tree[0].pkg !== appId && await d.foreground() !== appId) { await d.key('back'); await sleep(600); if (await d.foreground() !== appId) { await d.launch(appId); await sleep(1200); } steps.pop(); stuck++; continue; }
    const s = sig(tree); screens.set(s, (screens.get(s) ?? 0) + 1);
    const { height } = await d.size();
    const options = tree.filter(n => n.pkg === appId && n.enabled && (n.clickable || n.editable) && n.bounds.w > 20 && n.bounds.h > 20 && n.bounds.w * n.bounds.h < (d ? 1 : 1) * height * height * .3).map(n => ({ n, name: label(n, tree), key: `${n.id || n.cls}:${n.editable ? '' : label(n, tree)}` })).filter(o => {
      if (!o.name) return false;
      if (DENY.test(o.name) || DENY.test(human(o.n.id)) || avoid.some(a => norm(o.name).includes(a))) { skipped.add(o.name); return false; }
      return true;
    });
    const fresh = options.filter(o => !used.has(o.key) || PRIMARY.test(o.name) && (screens.get(s) ?? 0) < 2 && !used.has(o.key + s));
    // Content first, bottom tabs once the screen itself is exhausted.
    const rank = (o: (typeof options)[0]) => (PRIMARY.test(o.name) ? 5 : 0) + (o.n.bounds.y > height * .86 ? -2 : 1) + (o.n.editable ? -.5 : 0) - (used.has(o.key) ? 3 : 0);
    const o = fresh.sort((a, b) => rank(b) - rank(a) || a.n.bounds.y - b.n.bounds.y || a.n.bounds.x - b.n.bounds.x)[0];
    if (!o) { const before = s; await d.key('back'); await sleep(700); const t = await d.uiTree(); if (!t || sig(t) === before || await d.foreground() !== appId) { if (await d.foreground() !== appId) await d.launch(appId); break; } steps.push({ action: 'back' }); stuck++; continue; }
    used.add(o.key); used.add(o.key + s);
    const target: Target = { ...(o.n.id ? { id: o.n.id } : {}), ...(o.n.desc ? { desc: o.n.desc } : {}), ...(o.n.text && !o.n.editable ? { text: o.n.text } : {}) };
    if (!Object.keys(target).length) target.text = o.name;
    const before = await d.frame();
    if (o.n.editable) { await d.tap(mid(o.n.bounds)); await sleep(400); await d.type('a'); await sleep(200); await d.key('enter'); used.add(o.key); if (await d.foreground() === appId) await d.key('back'); await sleep(500); const t = await d.uiTree(); if (t && sig(t) !== s) steps.push({ action: 'tap', target, optional: true }); continue; }
    await d.tap(mid(o.n.bounds)); await sleep(900);
    if (changed(before, await d.frame()) < .002) { stuck++; continue; }
    stuck = 0; const primary = PRIMARY.test(o.name);
    steps.push({ action: 'tap', target, ...(primary ? { optional: true } : { feature: o.name.replace(/^\W+/, '') }) });
    log(`  explored: ${o.name}`);
  }
  if (!steps.length) throw new BragError('The app exposes no controls the UI agent can use', 'It may draw its own interface. Describe the steps in a flow file, using "text", "image" or "at" targets.');
  return { flow: { steps }, screens: screens.size, skipped: [...skipped] };
}
