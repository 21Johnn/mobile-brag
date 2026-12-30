import fs from 'node:fs';
import path from 'node:path';
import { must, run } from '../core/proc.ts';
import { which } from '../core/tools.ts';
import type { Lang } from '../core/types.ts';
import { ffmpeg, probe } from '../recording/video.ts';

/** Speech with the voices already installed in the operating system: free, offline, nothing leaves the machine. */
export async function listVoices(): Promise<{ name: string; lang: string }[]> {
  if (process.platform === 'win32') { const r = await run('powershell', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | % { $_.VoiceInfo.Name + "|" + $_.VoiceInfo.Culture.Name }'], { timeout: 30000 }); return r.stdout.toString().split(/\r?\n/).filter(l => l.includes('|')).map(l => { const [name, lang] = l.trim().split('|'); return { name, lang }; }); }
  if (process.platform === 'darwin') return (await must('say', ['-v', '?'])).split('\n').map(l => /^(.+?)\s+([a-z]{2})_([A-Z]{2})\s+#/.exec(l)).filter(m => !!m).map(m => ({ name: m![1].trim(), lang: `${m![2]}-${m![3]}` }));
  return which('espeak-ng') ? [['pt-br', 'pt-BR'], ['pt', 'pt-PT'], ['en-us', 'en-US'], ['es', 'es-ES'], ['fr-fr', 'fr-FR'], ['de', 'de-DE'], ['it', 'it-IT']].map(([name, lang]) => ({ name, lang })) : [];
}
export async function pickVoice(lang: Lang, wanted?: string) { const v = await listVoices(); return v.find(x => wanted && x.name === wanted) ?? v.find(x => x.lang === lang) ?? v.find(x => x.lang.slice(0, 2) === lang.slice(0, 2) && !lang.startsWith('pt')); }

/** Speaks `text` into a 48 kHz stereo WAV no longer than `max` seconds. Returns its length. */
export async function speak(text: string, voice: string, out: string, max: number): Promise<{ seconds: number; squeezed: boolean }> {
  const raw = out.replace(/\.wav$/, process.platform === 'darwin' ? '.raw.aiff' : '.raw.wav'), txt = out.replace(/\.wav$/, '.txt'); fs.writeFileSync(txt, text, 'utf8');
  if (process.platform === 'win32') {
    const ps = path.join(path.dirname(out), 'speak.ps1');
    fs.writeFileSync(ps, 'param($In,$Out,$Voice)\nAdd-Type -AssemblyName System.Speech\n$s = New-Object System.Speech.Synthesis.SpeechSynthesizer\n$s.SelectVoice($Voice)\n$s.SetOutputToWaveFile($Out)\n$s.Speak([IO.File]::ReadAllText($In,[Text.Encoding]::UTF8))\n$s.Dispose()\n');
    await must('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, txt, raw, voice], { timeout: 60000 });
  } else if (process.platform === 'darwin') await must('say', ['-v', voice, '-o', raw, '-f', txt], { timeout: 60000 });
  else await must('espeak-ng', ['-v', voice, '-w', raw, '-f', txt], { timeout: 60000 });
  const len = (await audioLength(raw)), rate = Math.min(1.35, Math.max(1, len / max));
  await must(ffmpeg(), ['-y', '-v', 'error', '-i', raw, '-af', `atempo=${rate.toFixed(3)},aresample=48000`, '-ac', '2', '-t', String(max), out]);
  return { seconds: Math.min(max, len / rate), squeezed: len / rate > max + .05 };
}
async function audioLength(f: string) { const { ffprobePath } = await import('../core/tools.ts'); return +(await must(ffprobePath()!, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])); }
void probe;
