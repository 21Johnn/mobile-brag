import { BragError } from '../core/types.ts';
import { emulatorPath, adbPath } from '../core/tools.ts';
import { log } from '../core/run.ts';
import { AndroidDevice, bootAvd, listAndroid, listAvds } from './android.ts';
import { IosSimulator, listIos } from './ios.ts';
import type { Device } from './device.ts';

export async function connect(want: string | undefined, platform: 'android' | 'ios' | undefined): Promise<Device> {
  if (platform !== 'android') {
    const sims = await listIos(), s = sims.find(s => s.udid === want || s.name === want) ?? (platform === 'ios' && !want ? sims.find(s => s.state === 'Booted') ?? sims.find(s => /iPhone/.test(s.name)) : undefined);
    if (s) return IosSimulator.open(s.udid, s.name, s.state);
    if (platform === 'ios') throw new BragError('No iOS simulator available', process.platform === 'darwin' ? 'Install an iOS runtime in Xcode.' : 'iOS simulators need macOS with Xcode. Run the skill on a Mac, then use --edit-only here with the recorded run.');
  }
  if (!adbPath()) throw new BragError('adb was not found', 'Run: mobile-brag doctor');
  const devs = await listAndroid(), ready = devs.filter(d => d.state === 'device');
  if (want) {
    const d = ready.find(d => d.serial === want); if (d) return AndroidDevice.open(d.serial);
    if ((await listAvds()).includes(want)) return AndroidDevice.open(ready.find(d => d.serial.startsWith('emulator-'))?.serial ?? (log(`  booting ${want}`), await bootAvd(want)));
    throw new BragError(`Device "${want}" not found`, `Connected: ${devs.map(d => `${d.serial} (${d.state})`).join(', ') || 'none'}. Emulators: ${(await listAvds()).join(', ') || 'none'}.`);
  }
  // Prefer an emulator: a run taps on whatever it is pointed at, and a phone is somebody's phone.
  const d = ready.find(d => d.serial.startsWith('emulator-')) ?? (ready.length === 1 ? ready[0] : undefined);
  if (d) return AndroidDevice.open(d.serial);
  if (ready.length > 1) throw new BragError('Several devices are connected', `Pick one with --device: ${ready.map(d => d.serial).join(', ')}`);
  const avd = emulatorPath() ? (await listAvds())[0] : undefined;
  if (avd) { log(`  booting ${avd}`); return AndroidDevice.open(await bootAvd(avd)); }
  throw new BragError('No Android device or emulator', devs.some(d => d.state === 'unauthorized') ? 'Accept the USB debugging prompt on the phone.' : 'Connect a phone with USB debugging, or create an emulator. Run: mobile-brag doctor');
}
