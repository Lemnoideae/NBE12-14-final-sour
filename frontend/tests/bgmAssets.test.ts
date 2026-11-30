// Asset and track contract sensor; repair processed loops with scripts/bgm/cut-loops.py and update CREDITS.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import loops from '../src/assets/bgm/loops.json';
import type { CampusPhase } from '../src/data/campusAmbience';
import { BGM_OPTIONS, BGM_TRACKS, resolveBgmPhase } from '../src/data/bgmTracks';

const DIR = join(import.meta.dirname, '..', 'src', 'assets', 'bgm');
const PHASES: CampusPhase[] = ['dawn', 'day', 'dusk', 'night'];
const REPAIR = 'scripts/bgm/cut-loops.py로 다시 만들고 loops.json과 CREDITS.md 표를 맞춘다.';

test('loop metadata and folder contain exactly the four registered tracks', () => {
  assert.deepEqual(Object.keys(loops).sort(), [...PHASES].sort(), REPAIR);
  const files = PHASES.map((phase) => loops[phase].file).sort();
  const actual = readdirSync(DIR).filter((name) => name.endsWith('.mp3')).sort();
  assert.deepEqual(actual, files, REPAIR);
});

test('each loop fits its bar count, processed file size and approximate file duration', () => {
  for (const phase of PHASES) {
    const { file, loopStartS, loopEndS, bars, bpm } = loops[phase];
    const bytes = statSync(join(DIR, file)).size;
    const expected = bars * 4 * 60 / bpm;
    assert.ok(loopStartS > 0 && loopStartS < loopEndS, `${phase}: invalid loop points. ${REPAIR}`);
    assert.ok(Math.abs((loopEndS - loopStartS) - expected) / expected <= 0.01, `${phase}: loop length differs from ${bars} bars at ${bpm} bpm. ${REPAIR}`);
    assert.ok(bytes > 0 && bytes <= 3 * 1024 * 1024, `${file}: ${bytes} bytes exceeds the processed size limit. ${REPAIR}`);
    // CBR 128 kbps byte length is an approximate duration check, not a decoder measurement.
    assert.ok(bytes * 8 / 128000 >= loopEndS, `${file}: approximate duration ends before the loop. ${REPAIR}`);
  }
});

test('credits list every file exactly once and retain the commercial-use warning', () => {
  const credits = readFileSync(join(DIR, 'CREDITS.md'), 'utf8');
  const rows = credits.split('\n').flatMap((line) => /^\|\s*(\S+\.mp3)\s*\|/.exec(line)?.[1] ?? []);
  assert.deepEqual(rows.sort(), PHASES.map((phase) => loops[phase].file).sort(), REPAIR);
  assert.match(credits, /Not cleared for commercial use/, `Restore the commercial-use warning in CREDITS.md. ${REPAIR}`);
});

test('track URLs and loop points agree with metadata', () => {
  assert.deepEqual(Object.keys(BGM_TRACKS).sort(), [...PHASES].sort(), 'Register exactly four phases in src/data/bgmTracks.ts.');
  for (const phase of PHASES) {
    const track = BGM_TRACKS[phase];
    assert.equal(track.phase, phase, `Fix the phase in bgmTracks.ts for ${phase}.`);
    assert.equal(basename(fileURLToPath(track.url)), loops[phase].file, `Match the URL for ${phase} to loops.json.`);
    assert.equal(track.loopStartS, loops[phase].loopStartS, `Use the loop start from loops.json for ${phase}.`);
    assert.equal(track.loopEndS, loops[phase].loopEndS, `Use the loop end from loops.json for ${phase}.`);
  }
});

test('fixed selections override ambience regardless of blend', () => {
  for (const phase of PHASES) {
    for (const blend of [0, 0.7]) {
      assert.equal(resolveBgmPhase(phase, { phase: 'day', next: 'night', blend }), phase);
    }
  }
});

test('automatic selection switches at the particle colour boundary and respects overrides', () => {
  for (const [blend, expected] of [[0, 'dawn'], [0.49, 'dawn'], [0.5, 'day'], [1, 'day']] as const) {
    assert.equal(resolveBgmPhase('auto', { phase: 'dawn', next: 'day', blend }), expected);
  }
  assert.equal(resolveBgmPhase('auto', { phase: 'dusk', next: 'dusk', blend: 0 }), 'dusk');
});

test('background music options expose the agreed labels and order', () => {
  assert.deepEqual(BGM_OPTIONS, [
    { value: 'auto', label: '자동' }, { value: 'dawn', label: '아침' }, { value: 'day', label: '정오' },
    { value: 'dusk', label: '저녁' }, { value: 'night', label: '밤' },
  ]);
});
