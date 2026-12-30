export type Mood = 'bright' | 'epic' | 'groove' | 'minimal' | 'neon' | 'lush' | 'trap';
export interface Style {
  id: string; label: string; mood: Mood;
  /** Bars of music per scene, cycled. Fast styles cut every bar. */
  rhythm: number[]; bpm: number;
  font: 'inter' | 'fredoka' | 'sora' | 'playfair' | 'space' | 'orbitron'; weight: number; upper: boolean; tracking: number; textScale: number;
  bg: 'soft' | 'vignette' | 'mesh' | 'candy' | 'grid' | 'silk' | 'blur' | 'paper';
  text: 'rise' | 'pop' | 'blur' | 'slam' | 'type' | 'fade' | 'none';
  layouts: ('device' | 'tilt-left' | 'tilt-right' | 'full' | 'closeup')[];
  cut: 'glide' | 'flash' | 'zoom' | 'spin' | 'glitch';
  particles: 'none' | 'confetti' | 'dust' | 'sparks' | 'bubbles'; frame: 'phone' | 'none'; pair: boolean; touches: boolean;
  /** Playback speed of gameplay. */
  speed: number;
}
const s = (id: string, label: string, o: Partial<Style>): Style => ({ id, label, mood: 'groove', rhythm: [2], bpm: 112, font: 'inter', weight: 800, upper: false, tracking: -.03, textScale: 1, bg: 'mesh', text: 'rise', layouts: ['device', 'tilt-left', 'closeup', 'tilt-right'], cut: 'glide', particles: 'none', frame: 'phone', pair: true, touches: true, speed: 1.15, ...o });

export const STYLES: Style[] = [
  s('apple-minimalist', 'Apple Minimalist', { mood: 'minimal', bpm: 100, bg: 'soft', text: 'blur', layouts: ['device', 'closeup', 'tilt-right'], speed: 1 }),
  s('cinematic', 'Cinematic', { mood: 'epic', bpm: 92, bg: 'vignette', font: 'sora', weight: 700, upper: true, tracking: .06, textScale: .82, text: 'blur', cut: 'flash', particles: 'dust', layouts: ['tilt-left', 'closeup', 'tilt-right', 'device'], speed: 1 }),
  s('modern-saas', 'Modern SaaS', { font: 'space', weight: 700, bg: 'mesh', text: 'rise' }),
  s('casual-game', 'Casual Game', { mood: 'bright', bpm: 124, bg: 'candy', font: 'fredoka', weight: 700, tracking: -.01, textScale: 1.08, text: 'pop', cut: 'zoom', particles: 'confetti', rhythm: [2, 2, 1, 2] }),
  s('hypercasual-game', 'Hypercasual Game', { mood: 'bright', bpm: 132, bg: 'candy', font: 'fredoka', weight: 700, upper: true, tracking: 0, textScale: 1.2, text: 'slam', cut: 'zoom', particles: 'confetti', rhythm: [1, 2, 1], layouts: ['closeup', 'device', 'full'], speed: 1.35 }),
  s('satisfying-gameplay', 'Satisfying Gameplay', { mood: 'lush', bpm: 96, bg: 'candy', font: 'fredoka', weight: 600, textScale: .92, text: 'fade', particles: 'bubbles', rhythm: [2, 4], layouts: ['closeup', 'device', 'closeup'], pair: false, speed: 1 }),
  s('premium-luxury', 'Premium Luxury', { mood: 'lush', bpm: 84, bg: 'silk', font: 'playfair', weight: 700, tracking: -.01, textScale: 1, text: 'fade', particles: 'dust', layouts: ['tilt-right', 'device', 'tilt-left'], speed: .95 }),
  s('neon-gaming', 'Neon Gaming', { mood: 'neon', bpm: 128, bg: 'grid', font: 'orbitron', weight: 800, upper: true, tracking: .01, textScale: .8, text: 'slam', cut: 'glitch', particles: 'sparks', rhythm: [2, 1, 2] }),
  s('tiktok-viral', 'TikTok Viral', { mood: 'trap', bpm: 140, bg: 'blur', weight: 800, textScale: 1.05, text: 'pop', cut: 'zoom', rhythm: [1, 2, 1], layouts: ['full', 'closeup', 'device'], speed: 1.3 }),
  s('ugc', 'UGC Style', { mood: 'groove', bpm: 104, bg: 'blur', weight: 700, textScale: .85, text: 'type', cut: 'zoom', layouts: ['full'], frame: 'none', pair: false, speed: 1.1 }),
  s('clean-demo', 'Clean Product Demo', { mood: 'minimal', bpm: 108, bg: 'paper', weight: 700, textScale: .86, text: 'rise', layouts: ['device'], pair: false, speed: 1 }),
  s('tutorial', 'Tutorial', { mood: 'minimal', bpm: 96, bg: 'soft', weight: 700, textScale: .84, text: 'type', layouts: ['device', 'closeup'], rhythm: [2, 3], pair: false, speed: .9 }),
  s('gameplay-only', 'Gameplay Only', { mood: 'bright', bpm: 120, bg: 'blur', text: 'none', layouts: ['full'], frame: 'none', pair: false, touches: false, rhythm: [3], speed: 1 }),
  s('app-store-preview', 'App Store Preview', { mood: 'bright', bpm: 112, bg: 'blur', weight: 700, textScale: .8, text: 'fade', layouts: ['full'], frame: 'none', pair: false, touches: true, rhythm: [2, 3], speed: 1 }),
];
export const getStyle = (id: string) => STYLES.find(x => x.id === id);

export function autoStyle(kind: 'app' | 'game', genre: string | undefined, platform: string, mode: string, colors: string[], variant = 0): string {
  if (platform === 'app-store') return 'app-store-preview';
  if (mode === 'cinematic' && variant === 0) return 'cinematic';
  if (mode === 'tutorial' && variant === 0) return 'tutorial';
  const dark = colors[0] ? parseInt(colors[0].slice(1, 3), 16) + parseInt(colors[0].slice(3, 5), 16) + parseInt(colors[0].slice(5, 7), 16) < 200 : false;
  const list = kind === 'game' ? (genre === 'match3' && dark ? ['neon-gaming', 'casual-game', 'tiktok-viral'] : ['casual-game', 'satisfying-gameplay', 'tiktok-viral', 'cinematic']) : ['apple-minimalist', 'modern-saas', 'clean-demo', 'cinematic'];
  return list[variant % list.length];
}
