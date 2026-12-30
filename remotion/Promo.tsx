import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Background, Particles } from './Background.tsx';
import { Phone, phoneHeight, Screen } from './Phone.tsx';
import type { PromoProps, SceneProps } from './props.ts';
import { FONT, Kinetic } from './Text.tsx';

interface Pose { x: number; y: number; w: number; rx: number; ry: number; rz: number }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: Pose, b: Pose, t: number): Pose => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t) });

/** Where the phone sits in each kind of shot. x/y is its centre in pixels. */
function pose(p: PromoProps, s: SceneProps): Pose {
  const { width: W, height: H } = p, tall = H / W > 1.5, wide = W > H, h1 = phoneHeight(p, 1), text = p.style.text !== 'none' && !!s.title;
  const areaY = wide ? .5 : text ? (tall ? .6 : .62) : .5, fitH = H * (wide ? .88 : text ? (tall ? .72 : .7) : .9), cx = wide ? (text ? .7 : .5) * W : W / 2;
  const w = Math.min(fitH / h1, W * (wide ? .4 : .76)), base: Pose = { x: cx, y: H * areaY, w, rx: 0, ry: 0, rz: 0 };
  switch (s.layout) {
    case 'tilt-left': return { ...base, w: w * .97, ry: 24, rx: 7, rz: -4 };
    case 'tilt-right': return { ...base, w: w * .97, ry: -24, rx: 7, rz: 4 };
    case 'closeup': { const k = 1.36, nw = w * k, nh = phoneHeight(p, nw), fy = Math.min(.8, Math.max(.3, s.focus.y)), y = H * areaY - (fy - .5) * nh * .55, top = H * (wide ? .02 : text ? .25 : .03); return { ...base, w: nw, y: Math.max(y, wide || !text ? y : top + nh / 2), rx: 3 }; }
    default: return base;
  }
}

const useFont = (p: PromoProps) => { const [h] = useState(() => delayRender('font')); useEffect(() => { const load = async () => { for (const f of [p.brand.font, `font-${p.style.font}.woff2`]) if (f) try { const ff = new FontFace(FONT, `url(${staticFile(f)})`, { weight: '100 900' }); await ff.load(); (document.fonts as any).add(ff); return; } catch { /* try the bundled one */ } }; load().then(() => continueRender(h), cancelRender); }, []); };

export const Promo: React.FC<PromoProps> = p => {
  useFont(p);
  const f = useCurrentFrame(), { fps, width: W, height: H } = useVideoConfig(), t = f / fps, st = p.style; if (!p.scenes.length) return null;
  const i = Math.max(0, p.scenes.findLastIndex(s => t >= s.start - .0001)), s = p.scenes[i], prev = p.scenes[i - 1], since = t - s.start, wide = W > H, tall = H / W > 1.5;
  const lastBeat = p.beats?.findLast(b => b <= t + .001), pulse = lastBeat === undefined ? 0 : Math.exp(-(t - lastBeat) * 7);
  const outro = p.scenes.find(x => x.kind === 'outro'), full = (x?: SceneProps) => !!x && (x.layout === 'full' || st.frame === 'none') && x.kind !== 'outro';
  const camT = spring({ frame: (since) * fps, fps, config: { damping: 19, stiffness: 105, mass: .8 } }), punch = i > 0 ? Math.exp(-since * 9) : 0;

  let cur = pose(p, s);
  if (s.kind === 'outro' && prev) { const q = pose(p, prev); cur = { ...q, y: H * 1.75, rx: 34, w: q.w * .8 }; }
  const from = prev ? pose(p, prev) : { ...cur, y: H * 1.5, rx: 30, ry: 0 };
  const enter = s.kind === 'outro' ? interpolate(since, [0, .55], [0, 1], { extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) }) : camT, q = blend(from, cur, enter), hook = i === 0;
  const drift = Math.sin(t * .9) * 1, spinY = st.cut === 'spin' && i > 0 && s.kind !== 'outro' ? (1 - camT) * 180 : 0, h = phoneHeight(p, q.w), burst = outro && t >= outro.start ? t - outro.start : s.id === 'win' ? since - .6 : -1;
  const showPhone = !full(s) || (outro && s === outro), pairK = s.kind === 'pair' ? spring({ frame: (since - .08) * fps, fps, config: { damping: 16, stiffness: 95 } }) * interpolate(since, [s.duration - .28, s.duration], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  const persp = Math.max(W, H) * 1.5, tr = (x: Pose) => `translate(-50%, -50%) rotateX(${x.rx + drift * .8}deg) rotateY(${x.ry + drift * 2.2 + spinY}deg) rotateZ(${x.rz}deg) scale(${1 + punch * (st.cut === 'zoom' ? .07 : .025) + pulse * .004})`;
  const textW = wide ? W * .42 : W * (st.bg === 'blur' ? .84 : .88), size = wide ? H * .125 : W * (tall ? .106 : .084), ink = st.bg === 'candy' || st.bg === 'blur' || st.bg === 'grid' || st.bg === 'vignette' || st.bg === 'silk' ? '#FFFFFF' : p.brand.ink;
  const flash = i > 0 && (st.cut === 'flash' || st.cut === 'glitch' || full(s)) ? Math.exp(-since * 13) * (st.cut === 'flash' ? .75 : .3) : 0, glitch = st.cut === 'glitch' && i > 0 && since < .16;

  return <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
    <AbsoluteFill style={{ transform: glitch ? `translateX(${(f % 2 ? 1 : -1) * W * .012}px)` : undefined, filter: glitch ? `hue-rotate(${f % 2 ? 40 : -40}deg) saturate(1.6)` : undefined }}>
      <Background p={p} pulse={pulse} />
      {st.bg === 'blur' && s.kind !== 'outro' && <AbsoluteFill style={{ filter: `blur(${Math.max(W, H) * .022}px) brightness(.62) saturate(1.25)`, transform: 'scale(1.18)' }}><Screen p={{ ...p, style: { ...st, touches: false } }} w={W} h={H} cover /></AbsoluteFill>}
      {st.bg === 'blur' && s.kind === 'outro' && <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 42%, ${p.brand.accent}, ${p.brand.bg} 85%)`, opacity: Math.min(1, since * 4) }} />}
      <Particles p={p} burst={burst} />

      {full(s) && (() => { const k = p.screen.width / p.screen.height, a = W / H, near = a / k < 1.32 && a / k > .76, vh = near ? Math.max(H, W / k) : H, vw = vh * k; const z = 1 + punch * .06 + since * .008; return <div style={{ position: 'absolute', left: (W - vw) / 2, top: (H - vh) / 2, width: vw, height: vh, transform: `scale(${z})`, overflow: 'hidden', borderRadius: near ? 0 : H * .02 }}><Screen p={p} w={vw} h={vh} /></div>; })()}

      {showPhone && <div style={{ position: 'absolute', inset: 0, perspective: persp, transformStyle: 'preserve-3d' }}>
        {pairK > .001 && [1, 2].map(n => { const d = n === 1 ? -1 : 1, w2 = q.w * .84; return s.clips[n] && <div key={n} style={{ position: 'absolute', left: q.x + d * q.w * (wide ? .92 : .66) * pairK, top: q.y + h * .03, opacity: Math.min(1, pairK * 2), transform: `translate(-50%,-50%) translateZ(${-q.w * .25}px) rotateY(${d * -26}deg) rotateZ(${d * 5}deg)` }}><Phone p={p} w={w2} pick={n} glare={-1} /></div>; })}
        <div style={{ position: 'absolute', left: q.x, top: q.y, transform: tr(q), willChange: 'transform' }}><Phone p={p} w={q.w} glare={(t * .28 + i * .17) % 2.2 - .4} /></div>
      </div>}

      {p.scenes.map(x => x.kind === 'outro' || !x.title ? null : <Sequence key={x.id} from={Math.round(x.start * fps)} durationInFrames={Math.max(1, Math.round(x.duration * fps))} layout="none">
        <div style={{ position: 'absolute', left: wide ? W * .07 : (W - textW) / 2, top: wide ? 0 : H * (p.store ? .055 : tall ? .062 : .035), height: wide ? H : H * (tall ? .155 : .18), display: 'flex', alignItems: 'center' }}>
          <Kinetic p={p} text={x.title} dur={x.duration} width={textW} size={size * (full(x) ? .72 : x.kind === 'hook' ? 1.12 : 1)} align={wide ? 'left' : 'center'} color={ink} lines={wide ? 3 : 2} highlight={x.kind === 'hook' && st.bg !== 'candy'} plate={full(x)} />
        </div></Sequence>)}

      {outro && t >= outro.start && <Outro p={p} s={outro} t={t - outro.start} ink={ink} pulse={pulse} />}
      {st.bg === 'vignette' && !p.store && <><div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: H * .035, background: '#000' }} /><div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: H * .035, background: '#000' }} /></>}
    </AbsoluteFill>
    {flash > .01 && <AbsoluteFill style={{ background: '#fff', opacity: flash }} />}
    {p.audio && <Audio src={staticFile(p.audio)} />}
  </AbsoluteFill>;
};

const Outro: React.FC<{ p: PromoProps; s: SceneProps; t: number; ink: string; pulse: number }> = ({ p, s, t, ink, pulse }) => {
  const { fps, width: W, height: H } = useVideoConfig(), m = Math.min(W, H), k = (d: number, damping = 12) => spring({ frame: (t - d) * fps, fps, config: { damping, stiffness: 140, mass: .7 } }), a = k(.32), c = k(.75, 14), icon = m * .29, up = p.style.upper;
  const btnBg = p.style.bg === 'candy' ? '#FFFFFF' : p.brand.accent2, lum = [1, 3, 5].reduce((x, i, j) => x + parseInt(btnBg.slice(i, i + 2), 16) * [.299, .587, .114][j], 0);
  return <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: Math.min(1, t * 6) }}>
    {p.brand.icon && <div style={{ width: icon, height: icon, borderRadius: icon * .23, overflow: 'hidden', border: `${icon * .025}px solid rgba(255,255,255,.35)`, transform: `scale(${a * (1 + pulse * .05)}) rotate(${(1 - a) * -25 + Math.sin(t * 2.2) * 3}deg)`, boxShadow: `0 ${icon * .12}px ${icon * .4}px rgba(0,0,0,.35)`, position: 'relative', flexShrink: 0 }}><Img src={staticFile(p.brand.icon)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /><div style={{ position: 'absolute', inset: 0, background: `linear-gradient(115deg, transparent ${t * 90 - 60}%, rgba(255,255,255,.55) ${t * 90 - 45}%, transparent ${t * 90 - 30}%)` }} /></div>}
    <div style={{ marginTop: m * .06 }}><Sequence from={Math.round((s.start + .45) * fps)} layout="none"><Kinetic p={{ ...p, style: { ...p.style, text: p.style.text === 'none' ? 'fade' : p.style.text } }} text={s.title} dur={99} width={W * .86} size={m * .135} align="center" color={ink} lines={2} /></Sequence></div>
    {s.subtitle && <div style={{ marginTop: m * .06, padding: `${m * .03}px ${m * .07}px`, borderRadius: m, background: btnBg, color: lum > 150 ? '#14141a' : '#fff', fontFamily: `${FONT}, sans-serif`, fontWeight: p.style.weight, fontSize: m * .052 * Math.min(1, 20 / s.subtitle.length), letterSpacing: `${Math.max(-.01, p.style.tracking)}em`, transform: `scale(${c * (1 + Math.max(0, Math.sin((t - 1.2) * 5.5)) * .025)})`, boxShadow: `0 ${m * .014}px ${m * .05}px rgba(0,0,0,.28)` }}>{up ? s.subtitle.toLocaleUpperCase() : s.subtitle}</div>}
  </AbsoluteFill>;
};
