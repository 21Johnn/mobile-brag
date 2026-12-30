import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PromoProps } from './props.ts';

export const FONT = 'BragDisplay';
/** Largest size at which the text fits the box, counting word wraps with an average glyph width. */
export function fit(text: string, boxW: number, maxLines: number, max: number, wide: number): number {
  for (let s = max; s > max * .35; s *= .96) { let lines = 1, x = 0, ok = true; for (const w of text.split(' ')) { const l = w.length * s * wide; if (l > boxW) { ok = false; break; } if (x + l > boxW) { lines++; x = 0; } x += l + s * .28; } if (ok && lines <= maxLines) return s; }
  return max * .35;
}

export const Kinetic: React.FC<{ p: PromoProps; text: string; dur: number; width: number; size: number; align: 'left' | 'center'; color: string; lines?: number; highlight?: boolean; plate?: boolean }> = ({ p, text, dur, width, size, align, color, lines = 2, highlight, plate }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), st = p.style, T = st.upper ? text.toLocaleUpperCase() : text; if (!T || st.text === 'none') return null;
  const wide = (st.font === 'orbitron' ? .82 : st.font === 'fredoka' ? .54 : .56) + (st.upper && st.font !== 'orbitron' ? .1 : 0) + Math.max(0, st.tracking), s = fit(T, width, lines, size * st.textScale, wide), words = T.split(' '), out = interpolate(f, [dur * fps - 7, dur * fps - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const chip = p.style.bg === 'blur';
  const body = <div style={{ width: plate ? 'auto' : width, maxWidth: width, textAlign: align, fontFamily: `${FONT}, sans-serif`, fontWeight: st.weight, fontSize: s, lineHeight: 1.06, letterSpacing: `${st.tracking}em`, color: plate ? '#fff' : color, ...(plate ? { background: 'rgba(10,10,14,.86)', padding: `${s * .28}px ${s * .5}px`, borderRadius: s * .42 } : {}), opacity: out * (plate ? Math.min(1, f / 4) : 1), transform: `translateY(${(1 - out) * -s * .3}px)`, textShadow: plate ? undefined : chip ? `0 ${s * .04}px ${s * .22}px rgba(0,0,0,.65), 0 0 ${s * .04}px rgba(0,0,0,.6)` : st.bg === 'candy' ? `0 ${s * .055}px 0 rgba(0,0,0,.2)` : st.bg === 'grid' ? `0 0 ${s * .4}px ${p.brand.accent}` : undefined }}>
    {words.map((w, i) => {
      const d = i * (st.text === 'slam' ? 2.4 : 3) * fps / 30, k = spring({ frame: f - d, fps, config: st.text === 'pop' ? { damping: 14, stiffness: 190, mass: .6 } : st.text === 'slam' ? { damping: 15, stiffness: 330, mass: .5 } : { damping: 20, stiffness: 130 } });
      const css: React.CSSProperties = st.text === 'pop' ? { transform: `scale(${k}) rotate(${(1 - k) * -9}deg)` } : st.text === 'slam' ? { transform: `scale(${2.1 - 1.1 * k})`, opacity: Math.min(1, k * 2) } : st.text === 'blur' ? { filter: `blur(${(1 - k) * s * .22}px)`, opacity: k, transform: `translateY(${(1 - k) * s * .22}px)` } : st.text === 'fade' ? { opacity: k } : st.text === 'type' ? { opacity: f >= d ? 1 : 0 } : { transform: `translateY(${(1 - k) * 105}%)` };
      const hi = highlight && i === words.length - 1;
      return <React.Fragment key={i}><span style={{ display: 'inline-block', overflow: st.text === 'rise' ? 'hidden' : undefined, verticalAlign: 'top', padding: st.text === 'rise' ? '.04em .02em .16em' : undefined, marginBottom: st.text === 'rise' ? '-.16em' : undefined }}><span style={{ display: 'inline-block', color: hi ? p.brand.accent2 : undefined, ...css }}>{w}</span></span>{i < words.length - 1 ? ' ' : ''}</React.Fragment>;
    })}
  </div>;
  return plate ? <div style={{ width, display: 'flex', justifyContent: align === 'left' ? 'flex-start' : 'center' }}>{body}</div> : body;
};
