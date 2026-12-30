import React from 'react';
import { Composition } from 'remotion';
import { Promo } from './Promo.tsx';
import type { PromoProps } from './props.ts';

const empty: PromoProps = { width: 1080, height: 1920, fps: 30, duration: 1, seed: 1, screen: { width: 1080, height: 2340 }, platform: 'android', store: false, brand: { name: '', bg: '#111111', ink: '#FFFFFF', accent: '#4488FF', accent2: '#88CCFF', dark: true }, scenes: [], style: {} as any };
/** Size and length come from the props the pipeline writes; open Studio with --props to edit a finished run. */
export const Root: React.FC = () => <Composition id="Promo" component={Promo} defaultProps={empty} width={1080} height={1920} fps={30} durationInFrames={30}
  calculateMetadata={({ props }) => ({ width: props.width, height: props.height, fps: props.fps, durationInFrames: Math.max(1, Math.round(props.duration * props.fps)) })} />;
