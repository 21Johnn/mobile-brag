export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

/** One entry of the timeline. `t` is device CLOCK_BOOTTIME in ms, so it can be matched to video frames. */
export interface GameEvent {
  t: number;
  type: 'tap' | 'drag' | 'path' | 'type' | 'key' | 'screen' | 'feature' | 'move' | 'combo' | 'reward' | 'win' | 'lose' | 'progress' | 'error';
  /** Gesture end, for drag/path. */
  tEnd?: number;
  points?: Point[];
  label?: string;
  /** 0..1, how good this moment looks in an edit. */
  impact?: number;
  data?: Record<string, unknown>;
}

export interface Segment {
  file: string;
  /** Device boot-time ms of the first video frame. */
  startMs: number;
  durationMs: number;
  width: number;
  height: number;
  /** How startMs was obtained; 'estimated' is only good to a few hundred ms. */
  sync: 'frame-metadata' | 'estimated';
  /** Measured frames per second while the picture moves. */
  motionFps?: number;
}

export interface Recording {
  platform: 'android' | 'ios';
  deviceName: string;
  segments: Segment[];
  events: GameEvent[];
  screen: { width: number; height: number };
}

export interface Analysis {
  root: string;
  name: string;
  tech: string;
  techConfidence: number;
  kind: 'app' | 'game';
  genre?: string;
  genreEvidence?: string[];
  platforms: string[];
  appId?: string;
  description?: string;
  tagline?: string;
  features: string[];
  screens: string[];
  languages: string[];
  palette: string[];
  icon?: string;
  fonts: string[];
  words?: string[];
  grid?: { rows: number; cols: number };
  premium: string[];
  uiTests: string[];
  stateBridge: boolean;
  artifacts: { path: string; platform: 'android' | 'ios'; mtime: number }[];
  notes: string[];
}

export interface Clip {
  segment: number;
  /** Seconds inside the segment file. */
  from: number;
  to: number;
  speed: number;
  score: number;
  reason: string;
  /** Gestures relative to clip start, in source seconds; coordinates normalised 0..1. */
  touches: { t: number; tEnd: number; points: Point[] }[];
}

export type Lang = 'pt-BR' | 'pt-PT' | 'en' | 'es' | 'fr' | 'de' | 'it';
export type Localized = Partial<Record<Lang, string>>;

export interface Scene {
  id: string;
  kind: 'hook' | 'demo' | 'pair' | 'outro';
  duration: number;
  title?: Localized;
  subtitle?: Localized;
  narration?: Localized;
  clips: Clip[];
  layout?: 'device' | 'tilt-left' | 'tilt-right' | 'full' | 'closeup';
  /** Normalised point the closeup camera aims at. */
  focus?: Point;
}

export interface Storyboard {
  concept: string;
  style: string;
  duration: number;
  bpm: number;
  seed: number;
  scenes: Scene[];
  brand: { name: string; colors: string[]; icon?: string; font?: string };
  /** Marks text written by the built-in templates rather than by a person or Claude. */
  copySource: 'template' | 'authored';
}

export class BragError extends Error {
  constructor(message: string, public hint?: string) { super(message); }
}
