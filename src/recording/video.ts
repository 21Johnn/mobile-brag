import { must } from '../core/proc.ts';
import { ffmpegPath, ffprobePath } from '../core/tools.ts';
import { BragError } from '../core/types.ts';

export const ffmpeg = () => ffmpegPath() ?? (() => { throw new BragError('ffmpeg was not found', 'Install FFmpeg and make sure it is on PATH.'); })();
const ffprobe = () => ffprobePath() ?? (() => { throw new BragError('ffprobe was not found', 'It ships with FFmpeg.'); })();

export interface VideoInfo { width: number; height: number; duration: number; fps: number; codec: string; pixFmt: string; profile: string; level: number; audio?: { codec: string; channels: number; sampleRate: number }; size: number; bitrate: number }

export async function probe(file: string): Promise<VideoInfo> {
  const j = JSON.parse(await must(ffprobe(), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { timeout: 60000 }));
  const v = j.streams.find((s: any) => s.codec_type === 'video'), a = j.streams.find((s: any) => s.codec_type === 'audio');
  if (!v) throw new BragError(`${file} has no video stream`);
  const [n, d] = String(v.avg_frame_rate).split('/').map(Number);
  return { width: v.width, height: v.height, duration: +(v.duration ?? j.format.duration), fps: d ? n / d : 0, codec: v.codec_name, pixFmt: v.pix_fmt, profile: v.profile, level: v.level,
    audio: a && { codec: a.codec_name, channels: a.channels, sampleRate: +a.sample_rate }, size: +j.format.size, bitrate: +j.format.bit_rate };
}

/** Frames per second while something moves; stills are skipped because the recorder writes nothing for them. */
export async function motionFps(file: string): Promise<number> {
  const t = (await must(ffprobe(), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { timeout: 60000 })).split(/[\s,]+/).filter(Boolean).map(Number).sort((a, b) => a - b);
  const d = t.slice(1).map((v, i) => v - t[i]).filter(x => x < .12); return d.length > 20 ? d.length / d.reduce((a, b) => a + b, 0) : 0;
}

const MAGIC = Buffer.from('#VV1NSC0PET1ME2#');
/**
 * Android's screenrecord embeds a Winscope metadata packet: magic, u32 version,
 * i64 realtime-to-elapsed offset, u32 frame count, then one elapsed-time i64 (ns) per frame.
 * It gives the exact device time of every frame, with no guessing about encoder start-up.
 */
export function frameTimes(buf: Buffer): { first: number; last: number; count: number } | null {
  for (let at = buf.indexOf(MAGIC); at >= 0; at = buf.indexOf(MAGIC, at + 1)) {
    const o = at + MAGIC.length;
    if (o + 16 > buf.length) return null;
    const version = buf.readUInt32LE(o), count = buf.readUInt32LE(o + 12);
    if (version < 1 || version > 4 || count < 1 || o + 16 + count * 8 > buf.length) continue;
    const ms = (i: number) => Number(buf.readBigInt64LE(o + 16 + i * 8)) / 1e6;
    const first = ms(0), last = ms(count - 1);
    if (first > 0 && last >= first && last - first < 86400000) return { first, last, count };
  }
  return null;
}

/** Constant frame rate copy: screenrecord only writes a frame when the screen changes, which editors handle badly. */
export async function toCfr(src: string, dst: string, fps: number, padSeconds = 0) {
  await must(ffmpeg(), ['-y', '-v', 'error', '-i', src, '-map', '0:v:0', '-map', '0:a?', '-vf', `fps=${fps}${padSeconds > 0 ? `,tpad=stop_mode=clone:stop_duration=${padSeconds}` : ''},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-g', String(fps / 2), '-pix_fmt', 'yuv420p', '-c:a', 'aac', dst], { timeout: 600000 });
}
