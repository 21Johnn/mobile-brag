import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { analyze, vectorToSvg } from '../../src/analyze/analyzer.ts';
import { detectTech, scan } from '../../src/analyze/tech.ts';
import { DENY } from '../../src/automation/safety.ts';
import { ConfigSchema, loadConfig } from '../../src/core/config.ts';
import { SKILL_ROOT } from '../../src/core/tools.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mbrag-')); after(() => fs.rmSync(tmp, { recursive: true }));
const project = (n: string, files: Record<string, string>) => { const d = path.join(tmp, n); for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); } return d; };
const pkg = (deps: object) => JSON.stringify({ name: 'x', dependencies: deps }), X = 'App.xcodeproj/project.pbxproj', M = 'app/src/main/AndroidManifest.xml';

const CASES: Record<string, Record<string, string>> = {
  unity: { 'ProjectSettings/ProjectSettings.asset': '  productName: Foo' }, godot: { 'project.godot': 'config/name="Foo"' }, cocos2d: { '.cocos-project.json': '{}' }, flutter: { 'pubspec.yaml': 'name: foo\nflutter:\n  assets:', 'android/build.gradle': '' },
  expo: { 'package.json': pkg({ expo: '1', 'react-native': '1' }) }, 'react-native': { 'package.json': pkg({ 'react-native': '1' }), 'android/gradlew': '' }, ionic: { 'package.json': pkg({ '@ionic/react': '1', '@capacitor/core': '1' }) }, capacitor: { 'package.json': pkg({ '@capacitor/core': '1' }) },
  maui: { 'Foo.csproj': '<UseMaui>true</UseMaui><TargetFrameworks>net9.0-android</TargetFrameworks>' }, kotlin: { [M]: '', 'app/src/main/java/A.kt': '' }, 'java-android': { [M]: '', 'app/src/main/java/A.java': '' }, swiftui: { [X]: '', 'A.swift': 'import SwiftUI' }, uikit: { [X]: '', 'A.swift': 'import UIKit' },
};
for (const [id, files] of Object.entries(CASES)) test(`detects ${id}`, () => assert.equal(detectTech(scan(project(id, files)))?.tech.id, id));
test('rejects a folder that is not a mobile project', () => { assert.throws(() => analyze(project('web', { 'index.html': '' }), ConfigSchema.parse({})), /mobile project/); });

const demo = (n: string) => { const r = path.join(SKILL_ROOT, 'examples', n); return analyze(r, loadConfig(r)); };
test('classifies the demos from their sources', () => {
  assert.deepEqual(['merge-game', 'word-search', 'match3-game', 'water-app'].map(demo).map(a => [a.name, a.kind, a.genre]), [['Merge Garden', 'game', 'merge'], ['Word Voyage', 'game', 'word-search'], ['Gem Rush', 'game', 'match3'], ['Sipwell', 'app', undefined]]);
  assert.ok(demo('word-search').words!.includes('LISBON')); assert.equal(demo('merge-game').palette[0], '#173F35'); assert.equal(demo('merge-game').stateBridge, true);
});
test('merging arrays does not make an app a merge game', () => { const a = analyze(project('crm', { 'package.json': pkg({ expo: '1' }), 'README.md': 'A CRM for small teams.', 'src/a.ts': 'mergeItems(a,b); merge(x); mergeItems(c)' }), ConfigSchema.parse({})); assert.equal(a.kind, 'app'); });
test('config: precedence, unknown keys and bad values', () => {
  const d = project('cfg', { '.mobile-brag.json': '{"style":"cinematic","duration":15,"game":{"rows":6}}' }), c = loadConfig(d, { duration: 45, game: { genre: 'merge' } }); assert.equal(c.style, 'cinematic'); assert.equal(c.duration, 45); assert.deepEqual([c.game.rows, c.game.genre], [6, 'merge']);
  assert.throws(() => loadConfig(d, { fps: 24 }), /fps/); assert.throws(() => loadConfig(project('bad', { '.mobile-brag.json': '{"stile":"x"}' })), /stile/i);
});
test('deny list covers money, accounts and deletion, in several languages, without blocking navigation', () => {
  for (const s of ['Buy now', 'Start free trial', 'Subscribe', 'Delete all data', 'Sign in', 'Comprar', 'Assinar', 'Excluir conta', 'R$ 9,90', '$4.99', 'Remove ads', 'Log out', 'Teste grátis', 'Kaufen']) assert.ok(DENY.test(s), s);
  for (const s of ['Next', 'Stats', 'Play', 'Settings', 'Get started', 'Jogar', 'Add 250 ml', 'Próximo', 'Loading']) assert.ok(!DENY.test(s), s);
});
test('vector icons become SVG, or are refused when they use more than flat paths', () => { assert.match(vectorToSvg('<vector android:viewportWidth="10" android:viewportHeight="10"><path android:fillColor="#80FF0000" android:pathData="M0,0h10"/></vector>')!, /fill="#FF000080"/); assert.equal(vectorToSvg('<vector android:viewportWidth="10" android:viewportHeight="10"><path android:fillColor="@color/x" android:pathData="M0"/></vector>'), undefined); });
