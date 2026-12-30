import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cascade, findMerges, findSwaps, matches, solveWordSearch } from '../../src/game/solvers.ts';

const G = (s: string) => s.trim().split(/\s+/).map(r => [...r]), N = (s: string) => s.trim().split(/\n/).map(r => r.trim().split(/\s+/).map(Number));

test('word search: all directions, accents, and no false hits', () => {
  const g = G('CATX XGXX XXOX XXXD'), f = solveWordSearch(g, ['cat', 'DOG', 'TAC', 'bird', 'x']);
  assert.deepEqual(f.map(x => x.word), ['CAT', 'DOG', 'TAC']); // DOG runs up the diagonal
  assert.deepEqual(solveWordSearch(G('DXX XOX XXG'), ['god'])[0], { word: 'GOD', from: [2, 2], to: [0, 0] });
  assert.equal(solveWordSearch(G('MACA XXXX XXXX XXXX'), ['maçã'])[0].word, 'MACA');
});
test('word search: one unread letter is tolerated in long words only, and exact hits win', () => {
  assert.equal(solveWordSearch(G('BE?CH XXXXX'), ['BEACH']).length, 1);
  assert.equal(solveWordSearch(G('B??CH XXXXX'), ['BEACH']).length, 0);
  assert.equal(solveWordSearch(G('C?T'), ['CAT']).length, 0);
  assert.deepEqual(solveWordSearch(G('BE?CH BEACH'), ['BEACH'])[0].from, [1, 0]);
});
test('match-3: finds matches, only offers swaps that clear something, and counts chains', () => {
  assert.equal(matches(N('1 1 1\n2 3 2\n3 2 3')).size, 3);
  const g = N('1 2 1\n2 1 2\n3 3 1'), sw = findSwaps(g); assert.ok(sw.length);
  for (const s of sw) { const t = g.map(r => [...r]); [t[s.a[0]][s.a[1]], t[s.b[0]][s.b[1]]] = [t[s.b[0]][s.b[1]], t[s.a[0]][s.a[1]]]; assert.ok(matches(t).size >= 3); }
  assert.equal(findSwaps(N('1 2 3\n4 5 6\n7 8 9')).length, 0);
  const c = cascade(N('4 5 2\n2 2 7\n1 1 1')); assert.equal(c.chain, 1); assert.equal(c.cleared, 3);
});
test('match-3: a real two-step cascade is counted, and unknown pieces never match', () => {
  // The vertical 1s vanish, the 2 above lands between the two 2s.
  const c = cascade(N('9 2 8\n6 1 7\n5 1 4\n2 1 2')); assert.equal(c.chain, 2); assert.equal(c.cleared, 6);
  assert.ok(!matches([[-1, -1, -1]]).size);
});
test('merge: skips empty, dead and lonely pieces, and prefers merges that lead to another', () => {
  const lv = (i: number) => i, m = findMerges(N('0 1 1\n2 0 0\n3 5 5'), new Set([0]), lv, new Map([[1, 2]]), new Set([5]));
  assert.ok(m.every(x => x.id === 1)); assert.equal(m.length, 2); assert.deepEqual(m[0].to, [0, 1]);
});
