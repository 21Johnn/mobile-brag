import type { Style } from '../src/director/styles.ts';
export interface SceneProps {
  id: string; kind: 'hook' | 'demo' | 'pair' | 'outro'; start: number; duration: number; title: string; subtitle: string;
  layout: 'device' | 'tilt-left' | 'tilt-right' | 'full' | 'closeup'; focus: { x: number; y: number };
  clips: { file: string; touches: { t: number; tEnd: number; points: { x: number; y: number }[] }[] }[];
}
export type PromoProps = {
  width: number; height: number; fps: number; duration: number; seed: number; screen: { width: number; height: number }; platform: 'android' | 'ios'; store: boolean;
  brand: { name: string; icon?: string; font?: string; bg: string; ink: string; accent: string; accent2: string; dark: boolean };
  style: Style; scenes: SceneProps[]; audio?: string; beats?: number[];
};
