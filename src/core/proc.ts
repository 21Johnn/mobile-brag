import { spawn, type ChildProcess } from 'node:child_process';

export interface Result { code: number; stdout: Buffer; stderr: string }

/** Run a program without a shell. Never throws on a non-zero exit; throws if it can't start or times out. */
export function run(cmd: string, args: string[], opts: { timeout?: number; cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<Result> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, windowsHide: true });
    const out: Buffer[] = [], err: Buffer[] = [];
    const timer = opts.timeout ? setTimeout(() => { p.kill(); reject(new Error(`${cmd} ${args.slice(0, 4).join(' ')} timed out after ${opts.timeout} ms`)); }, opts.timeout) : undefined;
    p.stdout.on('data', d => out.push(d));
    p.stderr.on('data', d => err.push(d));
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => { clearTimeout(timer); resolve({ code: code ?? -1, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString() }); });
  });
}

export async function must(cmd: string, args: string[], opts: Parameters<typeof run>[2] = {}): Promise<string> {
  const r = await run(cmd, args, opts);
  if (r.code !== 0) throw new Error(`${cmd} ${args.join(' ').slice(0, 300)}\nexit ${r.code}: ${(r.stderr || r.stdout.toString()).trim().slice(-1500)}`);
  return r.stdout.toString();
}

/** Run a user-configured build command, which is a shell line by definition. */
export function shell(line: string, cwd: string, onLine: (s: string) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    const p = spawn(line, { cwd, shell: true, windowsHide: true });
    const f = (d: Buffer) => d.toString().split(/\r?\n/).filter(Boolean).forEach(onLine);
    p.stdout.on('data', f); p.stderr.on('data', f);
    p.on('error', reject); p.on('close', c => resolve(c ?? -1));
  });
}

export function background(cmd: string, args: string[]): ChildProcess {
  return spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
