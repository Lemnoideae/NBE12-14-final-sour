import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AudioEngine } from '../src/utils/audioEngine';
import { SampleBank, type SampleContext } from '../src/utils/sfxSamples';
import { RetroSoundManager } from '../src/utils/sound';

test('효과음 코드는 출력 장치에 직접 연결하지 않는다', () => {
  for (const file of ['sound.ts', 'sfxSamples.ts']) {
    const source = readFileSync(new URL(`../src/utils/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\bdestination\b/, '효과음은 ctx.destination이 아니라 audioEngine의 sfx 버스에 연결한다 (SCRUM-357, utils/audioEngine.ts).');
  }
});

class Node {
  connections: Node[] = [];
  connect(node: Node) { this.connections.push(node); }
  disconnect() {}
}
class Param {
  value = 1;
  setValueAtTime() { return this; }
  exponentialRampToValueAtTime() { return this; }
}
class Gain extends Node { gain = new Param(); }
class Context {
  destination = new Node();
  currentTime = 0;
  state = 'running';
  gains: Gain[] = [];
  createGain() { const gain = new Gain(); this.gains.push(gain); return gain; }
  createOscillator() { return Object.assign(new Node(), { type: '', frequency: new Param(), start() {}, stop() {} }); }
  createBufferSource() { return Object.assign(new Node(), { buffer: null, playbackRate: new Param(), start() {}, stop() {}, onended: null }); }
  decodeAudioData() { return Promise.resolve({}); }
}

test('합성음과 디코딩된 클립은 각각 sfx 버스로 연결된다', async () => {
  const ctx = new Context();
  const engine = new AudioEngine(() => ctx as unknown as AudioContext);
  const fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });
  const pop = new SampleBank(['pop'], { fetch });
  const empty = new SampleBank([]);
  const manager = new RetroSoundManager(pop, empty, empty, engine);
  manager.playTabSound();
  const sfx = engine.bus('sfx');
  assert.ok(sfx);
  assert.deepEqual(ctx.gains[2].connections, [sfx]);
  assert.notEqual(ctx.gains[2].connections[0], ctx.destination);
  await pop.load(ctx as unknown as SampleContext);
  manager.playPopSound();
  assert.deepEqual(ctx.gains[3].connections, [sfx]);
  assert.notEqual(ctx.gains[3].connections[0], ctx.destination);
});
