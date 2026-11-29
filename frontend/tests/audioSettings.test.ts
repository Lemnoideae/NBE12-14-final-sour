import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from '../src/utils/audioEngine';
import { AUDIO_SETTINGS_KEY, DEFAULT_AUDIO_SETTINGS, channelGain, createAudioSettingsStore, isAudible, parseAudioSettings, withAllMuteToggled, withMuteToggled, withVolume } from '../src/utils/audioSettings';

test('parse validates individual fields, clamps and rounds volumes', () => {
  assert.deepEqual(parseAudioSettings(null), DEFAULT_AUDIO_SETTINGS);
  assert.deepEqual(parseAudioSettings('{'), DEFAULT_AUDIO_SETTINGS);
  assert.deepEqual(parseAudioSettings(JSON.stringify({ bgm: { volume: 0.43, muted: 'no' }, sfx: { volume: -1, muted: true }, bgmSelection: 'night' })), {
    bgm: { volume: 0.45, muted: false }, sfx: { volume: 0, muted: true }, bgmSelection: 'night',
  });
  assert.deepEqual(parseAudioSettings(JSON.stringify({ bgm: { volume: 2, muted: true }, sfx: { volume: 'x', muted: false }, bgmSelection: 'invalid' })), {
    bgm: { volume: 1, muted: true }, sfx: { volume: 0.8, muted: false }, bgmSelection: 'auto',
  });
  assert.equal(parseAudioSettings('{"bgm":{"volume":1e999}}').bgm.volume, 0.4);
});

test('store round trips and tolerates storage access errors', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  const store = createAudioSettingsStore(() => storage);
  store.save(DEFAULT_AUDIO_SETTINGS);
  assert.ok(values.has(AUDIO_SETTINGS_KEY));
  assert.deepEqual(store.load(), DEFAULT_AUDIO_SETTINGS);
  const broken = createAudioSettingsStore(() => ({ getItem: () => { throw Error(); }, setItem: () => { throw Error(); } }));
  assert.deepEqual(broken.load(), DEFAULT_AUDIO_SETTINGS);
  assert.doesNotThrow(() => broken.save(DEFAULT_AUDIO_SETTINGS));
  const getter = createAudioSettingsStore(() => { throw Error(); });
  assert.deepEqual(getter.load(), DEFAULT_AUDIO_SETTINGS);
  assert.doesNotThrow(() => getter.save(DEFAULT_AUDIO_SETTINGS));
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('denied'); } });
    const defaultStore = createAudioSettingsStore();
    assert.deepEqual(defaultStore.load(), DEFAULT_AUDIO_SETTINGS);
    assert.doesNotThrow(() => defaultStore.save(DEFAULT_AUDIO_SETTINGS));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('volume and mute operations preserve input and follow audibility rules', () => {
  const muted = { volume: 0.5, muted: true };
  assert.deepEqual(withVolume(muted, 0.3), { volume: 0.3, muted: false });
  assert.deepEqual(muted, { volume: 0.5, muted: true });
  assert.equal(isAudible(withVolume(muted, 0)), false);
  assert.deepEqual(withMuteToggled({ volume: 0, muted: false }, 0.8), { volume: 0.8, muted: false });
  assert.deepEqual(withMuteToggled({ volume: 0.5, muted: false }, 0.8), { volume: 0.5, muted: true });
  assert.equal(channelGain({ volume: 0.5, muted: false }), 0.25);
  assert.equal(channelGain(muted), 0);
});

test('all-channel toggle mutes both or restores their nonzero and default volumes', () => {
  const initial = { bgm: { volume: 0, muted: false }, sfx: { volume: 0.3, muted: false }, bgmSelection: 'auto' as const };
  const muted = withAllMuteToggled(initial);
  assert.deepEqual(muted, { bgm: { volume: 0, muted: true }, sfx: { volume: 0.3, muted: true }, bgmSelection: 'auto' });
  assert.deepEqual(withAllMuteToggled(muted), { bgm: { volume: 0.4, muted: false }, sfx: { volume: 0.3, muted: false }, bgmSelection: 'auto' });
  assert.equal(initial.sfx.muted, false);
});

class FakeGain {
  gain = { value: 1, calls: [] as number[][], setTargetAtTime(value: number, time: number, constant: number) { this.calls.push([value, time, constant]); } };
  connections: unknown[] = [];
  connect(node: unknown) { this.connections.push(node); }
}
class FakeContext {
  currentTime = 12;
  state = 'suspended';
  destination = {};
  gains: FakeGain[] = [];
  resumes = 0;
  createGain() { const gain = new FakeGain(); this.gains.push(gain); return gain; }
  resume() { this.resumes++; return Promise.resolve(); }
}

test('engine lazily creates buses, remembers gain and smooths later changes', async () => {
  const ctx = new FakeContext();
  let created = 0;
  const engine = new AudioEngine(() => { created++; return ctx as unknown as AudioContext; });
  assert.equal(engine.bus('sfx'), null);
  engine.setBusGain('sfx', 0.25);
  assert.equal(created, 0);
  assert.equal(engine.context(), ctx as unknown as AudioContext);
  assert.equal(ctx.gains[0].gain.value, 0.25);
  assert.deepEqual(ctx.gains.map((gain) => gain.connections), [[ctx.destination], [ctx.destination]]);
  engine.setBusGain('bgm', 0.4);
  assert.deepEqual(ctx.gains[1].gain.calls, [[0.4, 12, 0.03]]);
  await engine.unlock();
  assert.equal(ctx.resumes, 1);
});

test('engine safely handles an unavailable context', async () => {
  const engine = new AudioEngine(() => null);
  engine.setBusGain('sfx', 0.2);
  assert.equal(engine.bus('sfx'), null);
  assert.equal(engine.context(), null);
  await engine.unlock();
});

test('unlock tolerates a rejected resume', async () => {
  const ctx = new FakeContext();
  ctx.resume = () => Promise.reject(new Error('denied'));
  const engine = new AudioEngine(() => ctx as unknown as AudioContext);
  await assert.doesNotReject(engine.unlock());
});
