import type { GameAdapter } from '../agent.ts';
import { merge } from './merge.ts';
import { wordSearch } from './word-search.ts';
import { match3 } from './match3.ts';

/** Register new genres here. docs/EXTENDING.md walks through writing one. */
export const ADAPTERS: GameAdapter[] = [merge, wordSearch, match3];
