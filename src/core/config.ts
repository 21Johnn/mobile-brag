import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { HOME } from './tools.ts';
import { BragError } from './types.ts';

export const LANGS = ['pt-BR', 'pt-PT', 'en', 'es', 'fr', 'de', 'it'] as const;
export const MODES = ['auto', 'human', 'expert', 'showcase', 'tutorial', 'cinematic'] as const;

export const ConfigSchema = z.strictObject({
  $schema: z.string().optional(),
  device: z.string().optional().describe('adb serial, AVD name or iOS simulator UDID'),
  fps: z.union([z.literal(30), z.literal(60)]).default(30),
  language: z.enum(LANGS).default('en'),
  style: z.string().default('auto'),
  duration: z.number().min(5).max(180).default(30),
  mode: z.enum(MODES).default('auto'),
  outputDir: z.string().default('mobile-brag-output'),
  retries: z.number().int().min(0).max(10).default(2).describe('Attempts to redo a failed interaction or take'),
  recordSeconds: z.number().min(5).max(900).default(75).describe('Upper bound for one recording session'),
  allowInstrumentation: z.boolean().default(false).describe('Use a development state bridge if the app has one'),
  clearAppData: z.boolean().default(false).describe('Wipe the app data before recording. Emulators only'),
  music: z.string().default('auto').describe('"auto" (synthesised, original), "none", or a path to a file you have the rights to'),
  musicBpm: z.number().optional().describe('Tempo of your own music file, for cutting on the beat'),
  narration: z.enum(['off', 'system']).default('off').describe('"system" uses the voices installed in the OS'),
  voice: z.string().optional(),
  build: z.object({ command: z.string(), artifact: z.string() }).partial().default({}),
  appId: z.string().optional(),
  launchExtras: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}).describe('Android intent extras, e.g. a deterministic seed your debug build reads'),
  avoid: z.array(z.string()).default([]).describe('Extra labels the UI agent must never tap'),
  game: z.object({
    genre: z.string().optional(),
    rows: z.number().int().optional(), cols: z.number().int().optional(),
    words: z.array(z.string()).optional(),
    spawner: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional().describe('Merge games: button that adds a piece, as a fraction of the screen'),
    winText: z.array(z.string()).optional(),
  }).default({}),
});
export type Config = z.infer<typeof ConfigSchema>;

export const globalConfigPath = () => path.join(HOME, 'config.json');
export const projectConfigPath = (root: string) => path.join(root, '.mobile-brag.json');

function read(file: string): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { throw new BragError(`${file} is not valid JSON: ${(e as Error).message}`); }
}

/** Precedence: command line > project > global > defaults. */
export function loadConfig(root: string, cli: Record<string, unknown> = {}): Config {
  const g = read(globalConfigPath()), p = read(projectConfigPath(root));
  const merged: Record<string, unknown> = { ...g, ...p, ...cli };
  for (const k of ['game', 'build', 'launchExtras']) merged[k] = { ...(g[k] as object), ...(p[k] as object), ...(cli[k] as object) };
  const r = ConfigSchema.safeParse(merged);
  if (!r.success) throw new BragError('Invalid configuration:\n' + r.error.issues.map(i => `  ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n'));
  return r.data;
}
