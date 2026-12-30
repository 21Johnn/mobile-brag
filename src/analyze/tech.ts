import fs from 'node:fs';
import path from 'node:path';

export interface ProjectFiles { root: string; files: string[]; has(re: RegExp): boolean; read(f: string): string }
export interface TechAdapter {
  id: string; label: string;
  /** 0..1 */
  detect(p: ProjectFiles): number;
  platforms(p: ProjectFiles): string[];
  /** Development build for Android. null: this toolchain needs a hand-written build.command. */
  androidBuild(p: ProjectFiles): { command: string; artifact: RegExp } | null;
  isGame?: boolean;
  /** How the UI agent should expect to find elements. */
  ui: 'native' | 'webview' | 'canvas';
}

const win = process.platform === 'win32';
const gradlew = win ? 'gradlew.bat' : './gradlew';
const pkg = (p: ProjectFiles, dep: string) => { try { const j = JSON.parse(p.read('package.json')); return dep in { ...j.dependencies, ...j.devDependencies }; } catch { return false; } };
const both = (p: ProjectFiles, a: RegExp, i: RegExp) => [...(p.has(a) ? ['android'] : []), ...(p.has(i) ? ['ios'] : [])];
const DEBUG_APK = /(^|\/)[^/]*debug[^/]*\.apk$/i;

/** Order matters only for ties: frameworks that embed a native project come before the native ones. */
export const TECHS: TechAdapter[] = [
  { id: 'unity', label: 'Unity', isGame: true, ui: 'canvas', detect: p => p.has(/^ProjectSettings\/ProjectSettings\.asset$/) ? 1 : 0, platforms: () => ['android', 'ios'], androidBuild: () => null },
  { id: 'godot', label: 'Godot', isGame: true, ui: 'canvas', detect: p => p.has(/^project\.godot$/) ? 1 : 0, platforms: () => ['android', 'ios'],
    androidBuild: p => p.has(/^export_presets\.cfg$/) ? { command: 'godot --headless --export-debug Android build/app-debug.apk', artifact: DEBUG_APK } : null },
  { id: 'cocos2d', label: 'Cocos', isGame: true, ui: 'canvas', detect: p => p.has(/^\.cocos-project\.json$/) || p.has(/(^|\/)cocos2d\//) || pkg(p, 'cc') || p.has(/^settings\/v2\/packages\/engine\.json$/) ? .95 : 0, platforms: () => ['android', 'ios'], androidBuild: () => null },
  { id: 'flutter', label: 'Flutter', ui: 'native', detect: p => p.has(/^pubspec\.yaml$/) && /\bflutter:/.test(p.read('pubspec.yaml')) ? 1 : 0, platforms: p => both(p, /^android\//, /^ios\//), androidBuild: () => ({ command: 'flutter build apk --debug', artifact: DEBUG_APK }) },
  { id: 'expo', label: 'Expo', ui: 'native', detect: p => pkg(p, 'expo') ? 1 : 0, platforms: () => ['android', 'ios'],
    androidBuild: p => p.has(/^android\/gradlew/) ? { command: `cd android && ${gradlew} assembleDebug`, artifact: DEBUG_APK } : null },
  { id: 'react-native', label: 'React Native', ui: 'native', detect: p => pkg(p, 'react-native') ? .9 : 0, platforms: p => both(p, /^android\//, /^ios\//), androidBuild: () => ({ command: `cd android && ${gradlew} assembleDebug`, artifact: DEBUG_APK }) },
  { id: 'ionic', label: 'Ionic', ui: 'webview', detect: p => pkg(p, '@ionic/core') || pkg(p, '@ionic/react') || pkg(p, '@ionic/angular') || pkg(p, '@ionic/vue') ? .95 : 0, platforms: p => both(p, /^android\//, /^ios\//), androidBuild: () => ({ command: `npx cap sync android && cd android && ${gradlew} assembleDebug`, artifact: DEBUG_APK }) },
  { id: 'capacitor', label: 'Capacitor', ui: 'webview', detect: p => pkg(p, '@capacitor/core') ? .85 : 0, platforms: p => both(p, /^android\//, /^ios\//), androidBuild: () => ({ command: `npx cap sync android && cd android && ${gradlew} assembleDebug`, artifact: DEBUG_APK }) },
  { id: 'maui', label: '.NET MAUI', ui: 'native', detect: p => p.files.some(f => f.endsWith('.csproj') && !f.slice(0, -7).includes('/node_modules/') && /<UseMaui>\s*true/i.test(p.read(f))) ? 1 : 0, platforms: () => ['android', 'ios'],
    androidBuild: p => { const f = p.files.find(f => f.endsWith('.csproj') && /<UseMaui>\s*true/i.test(p.read(f))), t = f && /net\d+\.\d+-android/.exec(p.read(f))?.[0]; return f && t ? { command: `dotnet build "${f}" -f ${t} -c Debug -p:EmbedAssembliesIntoApk=true`, artifact: /-Signed\.apk$/ } : null; } },
  { id: 'kotlin', label: 'Android (Kotlin)', ui: 'native', detect: p => p.has(/AndroidManifest\.xml$/) && p.has(/src\/.*\.kt$/) ? .7 : 0, platforms: () => ['android'], androidBuild: p => p.has(/^gradlew/) ? { command: `${gradlew} assembleDebug`, artifact: DEBUG_APK } : null },
  { id: 'java-android', label: 'Android (Java)', ui: 'native', detect: p => p.has(/AndroidManifest\.xml$/) && p.has(/src\/.*\.java$/) ? .6 : 0, platforms: () => ['android'], androidBuild: p => p.has(/^gradlew/) ? { command: `${gradlew} assembleDebug`, artifact: DEBUG_APK } : null },
  { id: 'swiftui', label: 'SwiftUI', ui: 'native', detect: p => p.has(/\.xcodeproj\//) && p.files.filter(f => f.endsWith('.swift')).slice(0, 60).some(f => /import SwiftUI/.test(p.read(f))) ? .7 : 0, platforms: () => ['ios'], androidBuild: () => null },
  { id: 'uikit', label: 'UIKit', ui: 'native', detect: p => p.has(/\.xcodeproj\//) && p.has(/\.(swift|m|mm)$/) ? .5 : 0, platforms: () => ['ios'], androidBuild: () => null },
];

const SKIP = new Set(['node_modules', '.git', 'Library', 'Temp', 'obj', 'bin', 'Pods', '.gradle', '.dart_tool', 'DerivedData', '.expo', 'PackageCache', 'mobile-brag-output', 'brag-output', '.idea', '.vs', 'NDK']);
export function scan(root: string, max = 30000): ProjectFiles {
  const files: string[] = [], q = [''];
  while (q.length && files.length < max) {
    const d = q.shift()!;
    let e: fs.Dirent[]; try { e = fs.readdirSync(path.join(root, d), { withFileTypes: true }); } catch { continue; }
    for (const x of e) { const r = d ? `${d}/${x.name}` : x.name; if (x.isDirectory()) { if (!SKIP.has(x.name)) q.push(r); } else files.push(r); }
  }
  const cache = new Map<string, string>();
  return { root, files, has: re => files.some(f => re.test(f)), read: f => { let s = cache.get(f); if (s === undefined) { try { s = fs.readFileSync(path.join(root, f), 'utf8'); } catch { s = ''; } cache.set(f, s); } return s; } };
}
export function detectTech(p: ProjectFiles): { tech: TechAdapter; confidence: number } | null {
  let best: { tech: TechAdapter; confidence: number } | null = null;
  for (const tech of TECHS) { const c = tech.detect(p); if (c > (best?.confidence ?? 0)) best = { tech, confidence: c }; }
  return best;
}
