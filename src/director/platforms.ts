export interface Output { id: string; width: number; height: number }
export interface Platform { id: string; label: string; outputs: Output[]; store: boolean; min?: number; max?: number; fps?: number; bitrate: string; level: string; note?: string }
const V = { id: 'vertical', width: 1080, height: 1920 }, H = { id: 'horizontal', width: 1920, height: 1080 }, S = { id: 'square', width: 1080, height: 1080 }, F = { id: 'feed', width: 1080, height: 1350 };
const p = (id: string, label: string, outputs: Output[], o: Partial<Platform> = {}): Platform => ({ id, label, outputs, store: false, bitrate: '14M', level: '4.2', ...o });
export const PLATFORMS: Platform[] = [
  p('tiktok', 'TikTok', [V]), p('reels', 'Instagram Reels', [V]), p('shorts', 'YouTube Shorts', [V], { max: 180 }),
  p('youtube', 'YouTube', [H], { bitrate: '16M' }), p('feed', 'Instagram Feed', [F]), p('square', 'Square ad', [S]),
  p('meta-ads', 'Meta Ads', [V, F, S]), p('google-ads', 'Google Ads', [H, V, S]),
  // developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications, checked 2026-12-30:
  // H.264 progressive up to High 4.0, 10-12 Mbps target, 15-30 s, 500 MB, 886x1920 accepted for every current iPhone size.
  p('app-store', 'App Store Preview', [{ id: 'app-store', width: 886, height: 1920 }], { store: true, min: 15, max: 30, fps: 30, bitrate: '11M', level: '4.0', note: 'Apple only accepts footage captured from the app itself, on an Apple device or simulator.' }),
  p('google-play', 'Google Play promo video', [H], { bitrate: '16M', note: 'Google Play takes a YouTube link: upload the file there first, with ads turned off.' }),
  p('all', 'Vertical, horizontal and square', [V, H, S]),
];
export const getPlatform = (id: string) => PLATFORMS.find(x => x.id === id);
