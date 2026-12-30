import React from 'react';
import { AbsoluteFill, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PromoProps, SceneProps } from './props.ts';

/** Rings and a trail where the agent really touched, taken from the interaction log. */
export const Touches: React.FC<{ list: SceneProps['clips'][0]['touches']; w: number; h: number; color: string }> = ({ list, w, h, color }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), t = f / fps;
  return <>{list.map((q, i) => {
    if (t < q.t - .05 || t > q.tEnd + .35) return null;
    const k = Math.min(1, Math.max(0, (t - q.t) / Math.max(.03, q.tEnd - q.t))), n = q.points.length - 1, s = Math.min(n, Math.floor(k * n)), a = q.points[s], b = q.points[Math.min(n, s + 1)], u = k * n - s, x = (a.x + (b.x - a.x) * u) * w, y = (a.y + (b.y - a.y) * u) * h, r = w * .052, out = Math.max(0, (t - q.tEnd) / .35), fade = interpolate(t, [q.t - .05, q.t + .02], [0, 1], { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' }) * (1 - out), x0 = q.points[0].x * w, y0 = q.points[0].y * h, len = Math.hypot(x - x0, y - y0);
    return <React.Fragment key={i}>
      {len > 4 && <div style={{ position: 'absolute', left: x0, top: y0 - r * .3, width: len, height: r * .6, borderRadius: r, transformOrigin: '0 50%', transform: `rotate(${Math.atan2(y - y0, x - x0)}rad)`, background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55))', opacity: fade }} />}
      <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: 'rgba(255,255,255,.42)', border: `${w * .006}px solid #fff`, boxShadow: `0 ${w * .008}px ${w * .03}px rgba(0,0,0,.35)`, opacity: fade, transform: `scale(${1 - .12 * k})` }} />
      {out > 0 && <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', border: `${w * .008}px solid ${color}`, opacity: 1 - out, transform: `scale(${1 + out * 1.7})` }} />}
    </React.Fragment>;
  })}</>;
};

/** The screen shows each scene's clip in turn, so one phone can live through the whole video. */
export const Screen: React.FC<{ p: PromoProps; w: number; h: number; pick?: number; cover?: boolean }> = ({ p, w, h, pick = 0, cover }) => {
  const { fps } = useVideoConfig(), k = p.screen.width / p.screen.height, vw = cover ? Math.max(w, h * k) : w, vh = vw / k;
  return <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#000' }}>{p.scenes.map((s, i) => {
    const c = s.clips[pick]; if (!c) return null;
    const from = Math.round(s.start * fps), next = p.scenes[i + 1], hold = next && !next.clips.length ? Math.round(.9 * fps) : 0, dur = Math.round((s.start + s.duration) * fps) - from + hold;
    return <Sequence key={s.id} from={from} durationInFrames={dur} layout="none"><div style={{ position: 'absolute', left: (w - vw) / 2, top: (h - vh) / 2, width: vw, height: vh }}><OffthreadVideo src={staticFile(c.file)} muted style={{ width: vw, height: vh, display: 'block' }} />{p.style.touches && <Touches list={c.touches} w={vw} h={vh} color={p.brand.accent2} />}</div></Sequence>;
  })}</div>;
};

export const Phone: React.FC<{ p: PromoProps; w: number; pick?: number; glare: number }> = ({ p, w, pick, glare }) => {
  const b = w * .03, sw = w - b * 2, sh = sw * p.screen.height / p.screen.width, h = sh + b * 2, ios = p.platform === 'ios', r = w * (ios ? .15 : .115), metal = p.brand.dark ? 'linear-gradient(120deg,#6d7078,#24262b 22%,#3b3e45 50%,#17181c 78%,#777b84)' : 'linear-gradient(120deg,#fdfdfd,#a9adb6 22%,#e7e9ee 50%,#8f949f 78%,#f7f8fa)';
  const btn = (side: 'left' | 'right', top: number, hh: number) => <div style={{ position: 'absolute', [side]: -w * .008, top: h * top, width: w * .014, height: h * hh, borderRadius: w * .006, background: metal }} />;
  return <div style={{ position: 'relative', width: w, height: h }}>
    {ios ? <>{btn('left', .17, .035)}{btn('left', .235, .065)}{btn('left', .315, .065)}{btn('right', .25, .1)}</> : <>{btn('right', .2, .1)}{btn('right', .33, .055)}</>}
    <div style={{ position: 'absolute', inset: 0, borderRadius: r, background: metal, boxShadow: `0 ${w * .1}px ${w * .22}px rgba(0,0,0,.42), 0 ${w * .02}px ${w * .05}px rgba(0,0,0,.3)` }} />
    <div style={{ position: 'absolute', inset: w * .008, borderRadius: r - w * .008, background: '#050506' }} />
    <div style={{ position: 'absolute', left: b, top: b, width: sw, height: sh, borderRadius: r - b, overflow: 'hidden' }}>
      <Screen p={p} w={sw} h={sh} pick={pick} />
      <AbsoluteFill style={{ background: `linear-gradient(115deg, transparent ${glare * 100 - 16}%, rgba(255,255,255,.17) ${glare * 100}%, transparent ${glare * 100 + 9}%)` }} />
    </div>
  </div>;
};
export const phoneHeight = (p: PromoProps, w: number) => w * .94 * p.screen.height / p.screen.width + w * .06;
