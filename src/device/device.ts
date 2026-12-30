import type { Img } from '../vision/image.ts';
import type { Point, Segment } from '../core/types.ts';

export interface UiNode {
  id: string; text: string; desc: string; cls: string; pkg: string;
  clickable: boolean; scrollable: boolean; editable: boolean; checked: boolean; enabled: boolean;
  bounds: { x: number; y: number; w: number; h: number };
}

export interface Recorder { stop(): Promise<Segment[]> }

/** Everything the agents know about a device. Gestures use physical pixels of the current orientation. */
export interface Device {
  platform: 'android' | 'ios';
  id: string;
  name: string;
  isEmulator: boolean;
  size(): Promise<{ width: number; height: number }>;
  /** Milliseconds on the clock used to stamp video frames. */
  now(): number;
  screenshot(): Promise<Buffer>;
  /** Decoded screen, by the fastest route the platform has. */
  frame(): Promise<Img>;
  /** null when the platform can't produce a hierarchy (canvas games, constant animation). */
  uiTree(): Promise<UiNode[] | null>;
  tap(p: Point): Promise<void>;
  doubleTap(p: Point): Promise<void>;
  longPress(p: Point, ms?: number): Promise<void>;
  drag(a: Point, b: Point, ms: number): Promise<void>;
  path(points: Point[], ms: number): Promise<void>;
  type(text: string): Promise<void>;
  key(k: 'back' | 'home' | 'enter'): Promise<void>;
  install(file: string): Promise<void>;
  launch(appId: string, extras?: Record<string, string | number | boolean>): Promise<void>;
  stop(appId: string): Promise<void>;
  clearData(appId: string): Promise<void>;
  foreground(): Promise<string | undefined>;
  /** Lines the app wrote with the MBRAG tag since `clearState()`. */
  readState(): Promise<string[]>;
  clearState(): Promise<void>;
  record(dir: string, opts: { maxSeconds: number }): Promise<Recorder>;
}
