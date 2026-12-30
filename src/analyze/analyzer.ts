import fs from 'node:fs';
import path from 'node:path';
import type { Config } from '../core/config.ts';
import { BragError, type Analysis } from '../core/types.ts';
import { detectTech, scan, TECHS, type ProjectFiles } from './tech.ts';

const GENRES: [string, RegExp][] = [
  ['word-search', /word[\s_-]?(search|find|hunt|seek)|ca[cç]a[\s_-]?palavras|sopa[\s_-]?de[\s_-]?letras|wordsearch/gi],
  ['match3', /match[\s_-]?(3|three)|match3|three[\s_-]in[\s_-]a[\s_-]row|swap(ped)? gems?/gi],
  ['merge', /merge (game|garden|puzzle|board|chain|level|item|piece)|merg(e|ing) (two|matching|items|identical)|\b(TryMerge|CanMerge|MergeSystem|MergeBoard|MergeItem|MergeManager|OnMerge\w*|MergeGrid|MergeResult|MergeController)\b/g],
  ['sudoku', /sudoku/gi],
  ['endless-runner', /endless[\s_-]?runner|infinite[\s_-]?runner|\b(ObstacleSpawner|LaneChange|SwitchLane)\b/gi],
  ['platformer', /platformer|jogo de plataforma|\b(DoubleJump|CoyoteTime|WallJump)\b/gi],
  ['cards', /solitaire|blackjack|\bpoker\b|\b(DeckManager|DrawCard|CardHand)\b/gi],
  ['trivia', /\btrivia\b|\bquiz\b/gi],
  ['idle', /\bidle (game|clicker)|offline earnings|\bprestige\b/gi],
];
const CODE = /\.(cs|gd|dart|tsx?|jsx?|kt|java|swift|m|mm|cpp|h|lua|vue|xaml)$/;
const NOISE = /(^|\/)(test|tests|__tests__|Plugins|ThirdParty|third_party|vendor|Packages|build|dist|\.next|coverage)\//i;

const uniq = <T,>(a: T[]) => [...new Set(a)];
const human = (s: string) => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();

export function vectorToSvg(xml: string): string | undefined {
  const vw = /viewportWidth="([\d.]+)"/.exec(xml)?.[1], vh = /viewportHeight="([\d.]+)"/.exec(xml)?.[1]; if (!vw || !vh) return;
  const paths = [...xml.matchAll(/<path\b[^>]*>/g)].map(m => { const g = (k: string) => new RegExp(`android:${k}="([^"]*)"`).exec(m[0])?.[1]; const c = g('fillColor'); if (c && !/^#/.test(c)) return; const col = c && c.length === 9 ? `#${c.slice(3)}${c.slice(1, 3)}` : c; return g('pathData') ? `<path d="${g('pathData')}" fill="${col ?? 'none'}"/>` : undefined; });
  if (!paths.length || paths.some(p => !p)) return;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}">${paths.join('')}</svg>`;
}

function findIcon(p: ProjectFiles): string | undefined {
  const c = p.files.filter(f => !NOISE.test(f) && (/(^|\/)(icon|app[-_]?icon|ic_launcher|logo)[^/]*\.(png|svg|webp|jpe?g)$/i.test(f) || /AppIcon\.appiconset\/.*\.png$/.test(f) || /res\/drawable\/(icon|ic_launcher)\.xml$/.test(f)));
  const size = (f: string) => { try { return fs.statSync(path.join(p.root, f)).size; } catch { return 0; } };
  const score = (f: string) => (/AppIcon|ic_launcher|app[-_]?icon/i.test(f) ? 4 : 0) + (/(^|\/)icon\.(png|svg|xml)$/i.test(f) ? 3 : 0) + (/foreground|background|monochrome|notification|adaptive|splash|round/i.test(f) ? -4 : 0) + Math.min(3, size(f) / 40000);
  return c.sort((a, b) => score(b) - score(a))[0];
}

function palette(p: ProjectFiles): string[] {
  const votes = new Map<string, number>(), add = (h: string, w: number) => { h = h.toUpperCase(); votes.set(h, (votes.get(h) ?? 0) + w); };
  const themed = p.files.filter(f => !NOISE.test(f) && (/res\/values[^/]*\/\w+\.xml$/.test(f) || /(theme|colou?rs?|palette|tokens|tailwind\.config|app)\.(tsx?|jsx?|dart|kt|swift|json|cs|css|scss)$/i.test(f)) && !/package(-lock)?\.json/.test(f)).slice(0, 60);
  for (const f of themed) { let i = 0; for (const m of p.read(f).slice(0, 80000).matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})\b|0x[fF]{2}([0-9a-fA-F]{6})\b/g)) { const h = m[2] ?? m[1]; add('#' + (h.length === 8 ? (f.endsWith('.xml') ? h.slice(2) : h.slice(0, 6)) : h), 3 / (1 + i++ * .15)); } }
  return [...votes].sort((a, b) => b[1] - a[1]).map(v => v[0]).slice(0, 8);
}

export function analyze(root: string, cfg: Config): Analysis {
  if (!fs.existsSync(root)) throw new BragError(`${root} does not exist`);
  const p = scan(root), hit = detectTech(p), notes: string[] = [];
  if (!hit) throw new BragError('This folder does not look like a mobile project', `Looked for: ${TECHS.map(t => t.label).join(', ')}. Run it from the project root, or pass --app-id to film an app that is already installed.`);
  const { tech } = hit;
  const code = p.files.filter(f => CODE.test(f) && !NOISE.test(f)).slice(0, 900);
  const readmes = p.files.filter(f => /^(README|docs\/README|CLAUDE)[^/]*\.md$/i.test(f)), readme = readmes.map(f => p.read(f)).join('\n').slice(0, 40000), userDoc = readmes.filter(f => /README/i.test(f)).map(f => p.read(f)).join('\n').slice(0, 40000);
  const json = (f: string) => { try { return JSON.parse(p.read(f)); } catch { return {}; } };
  const first = (re: RegExp) => p.files.find(f => re.test(f) && !NOISE.test(f));

  const strings = first(/res\/values\/\w+\.xml$/) ? p.files.filter(f => /res\/values\/\w+\.xml$/.test(f)).map(f => p.read(f)).join('') : '';
  const unity = tech.id === 'unity' ? p.read('ProjectSettings/ProjectSettings.asset') : '';
  const appJson = json('app.json'), cfgText = p.read('app.config.ts') || p.read('app.config.js'), lit = (k: string) => new RegExp('\\b' + k + ':\\s*["\'`]([^"\'`$]+)["\'`]').exec(cfgText)?.[1];
  const expo = appJson.expo ?? (appJson.name ? appJson : { name: lit('name'), android: { package: lit('package') } }), plist = first(/(^|\/)Info\.plist$/), plistText = plist ? p.read(plist) : '';
  const name = [/^\s*productName:\s*(.+)$/m.exec(unity)?.[1], expo.displayName ?? expo.name, /<string name="app_name"[^>]*>([^<]+)</.exec(strings)?.[1], /CFBundleDisplayName<\/key>\s*<string>([^<$]+)</.exec(plistText)?.[1],
    /<ApplicationTitle>([^<]+)/.exec(p.files.filter(f => f.endsWith('.csproj')).slice(0, 5).map(f => p.read(f)).join(''))?.[1], /config\/name="([^"]+)"/.exec(p.read('project.godot'))?.[1], json('capacitor.config.json').appName, /^name:\s*(\S+)/m.exec(p.read('pubspec.yaml'))?.[1], json('package.json').name, path.basename(root)].find(Boolean)!.trim();
  const gradle = p.files.filter(f => /(^|\/)build\.gradle(\.kts)?$/.test(f)).map(f => p.read(f)).join('\n'), manifest = first(/src\/main\/AndroidManifest\.xml$/);
  const appId = cfg.appId ?? [expo.android?.package, /applicationId\s*=?\s*["']([\w.]+)["']/.exec(gradle)?.[1], /applicationIdentifier:[\s\S]{0,200}?Android:\s*(\S+)/.exec(unity)?.[1], json('capacitor.config.json').appId, manifest && /package="([\w.]+)"/.exec(p.read(manifest))?.[1]].find(Boolean);

  // Prose counts far more than code: "merge" in a source file may be about arrays.
  const prose = `${name}\n${readme}\n${json('package.json').description ?? ''}`, names = code.map(f => path.basename(f)).join('\n'), body = code.slice(0, 400).map(f => p.read(f).slice(0, 60000)).join('\n');
  const genres = GENRES.map(([g, re]) => { const n = (s: string) => [...s.matchAll(re)]; const a = n(prose), b = n(names), c = n(body); return { g, prose: a.length, score: Math.min(6, a.length) * 3 + Math.min(5, b.length) * 2 + Math.min(10, c.length) * .5, ev: uniq([...a, ...b, ...c].map(m => m[0])).slice(0, 5) }; }).sort((a, b) => b.score - a.score);
  const gameWords = [...prose.matchAll(/\b(game|gameplay|jogo|puzzle|player|high ?score)\b/gi)].length;
  // Learning apps mention quizzes and streaks too, so the looser genres need the word "game" as well.
  const clear = genres[0].prose > 0 && ['word-search', 'match3', 'merge', 'sudoku', 'endless-runner', 'platformer'].includes(genres[0].g);
  const kind = cfg.game.genre || tech.isGame || clear || gameWords >= 2 && genres[0].score >= 3 ? 'game' : 'app';
  const genre = cfg.game.genre ?? (kind === 'game' && genres[0].score >= 3 ? genres[0].g : undefined);

  const para = userDoc.replace(/```[\s\S]*?```/g, '').split(/\n\s*\n/).map(s => s.replace(/^\s*#+.*$/gm, '').replace(/[*_`>]|!?\[([^\]]*)\]\([^)]*\)/g, '$1').trim()).find(s => s.length > 25 && !/^[-|<\d]/.test(s) && !/claude|this file|badge/i.test(s.slice(0, 80)));
  const bullets = [...userDoc.matchAll(/^\s*[-*]\s+\**([^\n*:`|]{4,70})/gm)].map(m => m[1].trim()).filter(s => !/^(npm|npx|yarn|run|install|cd|git|see|\[|src|\.)/i.test(s));
  const screens = uniq([...code.filter(f => /(Screen|Page|Activity|Fragment|ViewController|View)\.\w+$/.test(f)).map(f => human(path.basename(f).replace(/\.\w+$/, ''))), ...p.files.filter(f => /^(src\/)?app\/.*\.(tsx|jsx)$/.test(f) && !/_layout|\+/.test(f)).map(f => human(path.basename(f).replace(/\.\w+$/, '')))]).slice(0, 40);
  const langs = uniq(p.files.flatMap(f => [/res\/values-([a-z]{2})(-r[A-Z]{2})?\//.exec(f)?.[1], /([a-z]{2})(-[A-Z]{2})?\.lproj\//.exec(f)?.[1], /(?:locales?|i18n|lang|translations|l10n)\/(?:app_)?([a-z]{2})(?:[-_][A-Z]{2})?(?:\/|\.(?:json|arb|ts))/.exec(f)?.[1]]).filter((x): x is string => !!x));
  const words = genre === 'word-search' ? uniq([...body.matchAll(/["']([A-ZÀ-Ý]{3,14})["']/g)].map(m => m[1])).slice(0, 400) : undefined;
  const constant = (k: string) => { const m = new RegExp(`\\b(?:${k})\\b\\s*(?::\\s*\\w+\\s*)?=\\s*(\\d{1,2})\\b`, 'i').exec(body); return m ? +m[1] : undefined; };
  const sq = constant('GRID_?SIZE|BOARD_?SIZE|SIZE'), rows = constant('ROWS|ROW_?COUNT|BOARD_?HEIGHT') ?? sq, cols = constant('COLS|COLUMNS|COL_?COUNT|BOARD_?WIDTH') ?? sq;
  const premium = uniq([...body.matchAll(/\b(RevenueCat|StoreKit|BillingClient|in[_-]?app[_-]?purchase|UnityPurchasing|AdMob|RewardedAd|paywall|subscription|premium)\b/gi)].map(m => m[1].toLowerCase())).slice(0, 10);
  const artifacts = p.files.filter(f => /\.apk$/.test(f) && !/unaligned|unsigned|(^|\/)(base|aligned)\.apk$/.test(f)).map(f => ({ path: path.join(root, f), platform: 'android' as const, mtime: fs.statSync(path.join(root, f)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);

  let icon = findIcon(p); if (icon) icon = path.join(root, icon);
  if (!readme) notes.push('No README: the script relies on source names only.');
  if (kind === 'game' && !genre) notes.push('Game genre not recognised. Set game.genre in .mobile-brag.json.');
  if (tech.ui === 'canvas' && kind === 'game') notes.push('The engine draws its own UI, so the agents work from the screen image.');
  return {
    root, name, tech: tech.id, techConfidence: hit.confidence, kind, genre, genreEvidence: genre ? genres.find(g => g.g === genre)?.ev : undefined, platforms: tech.platforms(p), appId,
    description: para?.slice(0, 600), tagline: para?.split(/(?<=[.!?])\s/)[0]?.slice(0, 140), features: uniq(bullets).slice(0, 12), screens, languages: langs, palette: palette(p), icon,
    fonts: p.files.filter(f => /\.(ttf|otf)$/i.test(f) && !NOISE.test(f) && !/icon|symbol|emoji/i.test(f)).slice(0, 8).map(f => path.join(root, f)), words, grid: kind === 'game' && rows && cols && rows >= 3 && cols >= 3 && rows <= 14 && cols <= 14 ? { rows, cols } : undefined,
    premium, uiTests: p.files.filter(f => /(^|\/)(\.?maestro|e2e|androidTest|UITests)\/.+\.(ya?ml|[jt]sx?|kt|java|swift)$/.test(f)).slice(0, 20),
    stateBridge: /["']MBRAG["']/.test(body), artifacts, notes,
  };
}
