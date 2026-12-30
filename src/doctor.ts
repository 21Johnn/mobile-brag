import fs from 'node:fs';
import path from 'node:path';
import { run } from './core/proc.ts';
import { adbPath, browserPath, emulatorPath, ffmpegPath, ffprobePath, sdkRoots, SKILL_ROOT, which } from './core/tools.ts';
import { listAndroid, listAvds } from './device/android.ts';
import { listIos } from './device/ios.ts';
import { listVoices } from './render/narration.ts';

export async function doctor(): Promise<number> {
  let bad = 0; const line = (ok: boolean | null, name: string, detail: string, fix?: string) => { if (ok === false) bad++; console.log(`${ok ? '[ok]  ' : ok === null ? '[--]  ' : '[FAIL]'} ${name.padEnd(18)} ${detail}${!ok && fix ? `\n${' '.repeat(26)}${fix}` : ''}`); };
  const mac = process.platform === 'darwin', win = process.platform === 'win32';
  line(+process.versions.node.split('.')[0] >= 20, 'Node.js', process.version, 'Version 20 or later is needed.');
  line(fs.existsSync(path.join(SKILL_ROOT, 'node_modules/remotion')), 'Packages', SKILL_ROOT, 'Run npm install in this folder.');
  const ff = ffmpegPath(); line(!!ff && !!ffprobePath(), 'FFmpeg', ff ? (await run(ff, ['-version'])).stdout.toString().split('\n')[0].trim().slice(0, 60) : 'not found', win ? 'winget install Gyan.FFmpeg' : mac ? 'brew install ffmpeg' : 'Install the ffmpeg package of your distribution.');
  line(browserPath() ? true : null, 'Render browser', browserPath() ?? 'none yet', 'Remotion downloads Chrome Headless Shell (about 100 MB) on the first render.');
  const adb = adbPath(); line(!!adb || mac ? !!adb || null : false, 'adb', adb ?? 'not found', win ? 'winget install Google.PlatformTools' : mac ? 'brew install --cask android-platform-tools' : 'Install android-sdk-platform-tools.');
  line(sdkRoots().length ? true : null, 'Android SDK', sdkRoots()[0] ?? 'not found', 'Only needed to build Android projects.');
  const devs = await listAndroid().catch(() => []), avds = await listAvds().catch(() => []);
  line(devs.some(d => d.state === 'device') || avds.length ? true : null, 'Android devices', [...devs.map(d => `${d.serial} (${d.state})`), ...avds.map(a => `${a} (emulator)`)].join(', ') || 'none', emulatorPath() ? 'Create an emulator, or connect a phone with USB debugging.' : 'Connect a phone with USB debugging, or install the Android Emulator.');
  const x = mac ? await run('xcrun', ['simctl', 'help']).catch(() => null) : null; line(mac ? x?.code === 0 : null, 'iOS simulators', mac ? `${(await listIos()).length} available` : 'only on macOS', mac ? 'Install Xcode.' : undefined); if (mac) line(which('idb') ? true : null, 'idb', which('idb') ?? 'not found', 'Sends touches to iOS simulators: brew install facebook/fb/idb-companion && pipx install fb-idb');
  const v = await listVoices().catch(() => []); line(v.length ? true : null, 'Voices', v.length ? [...new Set(v.map(q => q.lang))].join(', ') : 'none', 'Narration is optional.');
  const android = !!adb && (devs.some(d => d.state === 'device') || avds.length > 0); console.log(`\nReady to film: Android ${android ? 'yes' : 'no'}, iOS ${mac && x?.code === 0 && which('idb') ? 'yes (not validated by the test suite)' : 'no'}. Editing existing recordings: ${ff ? 'yes' : 'no'}.`);
  return bad ? 1 : 0;
}
