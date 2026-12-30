import fs from 'node:fs';
import path from 'node:path';

export const log = (s: string) => console.error(s);

/** A run directory with checkpoints: a finished stage is skipped when the run is resumed. */
export class Run {
  state: { stages: Record<string, { done: string; ms: number }>; warnings: string[]; attempts: string[] };
  constructor(public dir: string) {
    for (const d of ['raw-recordings', 'screenshots', 'final', 'thumbnails']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    this.state = fs.existsSync(this.p('state.json')) ? this.read('state.json') : { stages: {}, warnings: [], attempts: [] };
  }
  static create(base: string, name: string): Run {
    const id = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
    let dir = path.join(base, slug, id);
    for (let i = 2; fs.existsSync(dir); i++) dir = path.join(base, slug, `${id}-${i}`);
    return new Run(dir);
  }
  p(...f: string[]) { return path.join(this.dir, ...f); }
  has(f: string) { return fs.existsSync(this.p(f)); }
  read<T = any>(f: string): T { return JSON.parse(fs.readFileSync(this.p(f), 'utf8')); }
  write(f: string, v: unknown) { fs.writeFileSync(this.p(f), JSON.stringify(v, null, 2)); }
  save() { this.write('state.json', this.state); }
  warn(s: string) { if (!this.state.warnings.includes(s)) { this.state.warnings.push(s); this.save(); } log(`  ! ${s}`); }
  reset(...stages: string[]) { for (const s of stages) delete this.state.stages[s]; this.save(); }
  async stage<T>(name: string, output: string, fn: () => Promise<T>): Promise<T> {
    if (this.state.stages[name] && this.has(output)) { log(`= ${name} (checkpoint)`); return this.read<T>(output); }
    log(`> ${name}`);
    const t = Date.now();
    const v = await fn();
    this.write(output, v);
    this.state.stages[name] = { done: new Date().toISOString(), ms: Date.now() - t };
    this.save();
    return v;
  }
}
