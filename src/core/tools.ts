import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const HOME = process.env.MOBILE_BRAG_HOME ?? path.join(os.homedir(), '.mobile-brag');
const exe = process.platform === 'win32' ? '.exe' : '';

export function which(name: string): string | undefined {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) for (const e of exts) {
    const f = path.join(dir, name + e);
    try { if (dir && fs.statSync(f).isFile()) return f; } catch { /* next */ }
  }
}

/** Unity ships a full SDK, which is often the only one on a game developer's machine. */
function unitySdks(): string[] {
  const bases = process.platform === 'win32' ? ['C:/Program Files/Unity/Hub/Editor'] : process.platform === 'darwin' ? ['/Applications/Unity/Hub/Editor'] : [path.join(os.homedir(), 'Unity/Hub/Editor')];
  const tail = process.platform === 'darwin' ? 'PlaybackEngines/AndroidPlayer/SDK' : 'Editor/Data/PlaybackEngines/AndroidPlayer/SDK';
  return bases.flatMap(b => { try { return fs.readdirSync(b).map(v => path.join(b, v, tail)); } catch { return []; } });
}

export function sdkRoots(): string[] {
  const h = os.homedir();
  return [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, path.join(HOME, 'android-sdk'),
    path.join(process.env.LOCALAPPDATA ?? h, 'Android/Sdk'), path.join(h, 'Library/Android/sdk'), path.join(h, 'Android/Sdk'), ...unitySdks()]
    .filter((p): p is string => !!p && fs.existsSync(p));
}

export function inSdk(rel: string): string | undefined {
  for (const r of sdkRoots()) { const f = path.join(r, rel + exe); if (fs.existsSync(f)) return f; }
}

export const adbPath = () => process.env.MOBILE_BRAG_ADB ?? which('adb') ?? inSdk('platform-tools/adb');
export const emulatorPath = () => which('emulator') ?? inSdk('emulator/emulator');
export const ffmpegPath = () => which('ffmpeg');
export const ffprobePath = () => which('ffprobe');

/** Reuse a Chromium already on the machine; otherwise Remotion downloads its own on first render. */
export function browserPath(): string | undefined {
  if (process.env.MOBILE_BRAG_BROWSER) return process.env.MOBILE_BRAG_BROWSER;
  const base = process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
    : process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Caches/ms-playwright') : path.join(os.homedir(), '.cache/ms-playwright');
  try {
    for (const d of fs.readdirSync(base).filter(d => d.startsWith('chromium_headless_shell')).sort().reverse())
      for (const sub of fs.readdirSync(path.join(base, d)))
        for (const n of ['chrome-headless-shell', 'headless_shell']) {
          const f = path.join(base, d, sub, n + exe);
          if (fs.existsSync(f)) return f;
        }
  } catch { /* none */ }
}
