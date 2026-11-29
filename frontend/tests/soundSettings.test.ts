import { after, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import React, { StrictMode } from 'react';
import { JSDOM } from 'jsdom';
import type { AudioSettings } from '../src/utils/audioSettings';
import { DEFAULT_AUDIO_SETTINGS, withAllMuteToggled } from '../src/utils/audioSettings';
import { CampusAmbienceProvider, useAmbienceControl } from '../src/hooks/useCampusTimePhase';
import { SoundSettingsProvider, useSoundSettings } from '../src/hooks/useSoundSettings';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { render, fireEvent, cleanup, act } = await import('@testing-library/react');
afterEach(() => { cleanup(); Reflect.deleteProperty(document, 'hidden'); });
after(() => dom.window.close());
const kst = (hour: number, minute = 0) => Date.UTC(2026, 10, 7, hour - 9, minute);
let settingsView: ReturnType<typeof useSoundSettings> = null;
let ambienceView: ReturnType<typeof useAmbienceControl> = null;
function Probe() {
  settingsView = useSoundSettings();
  ambienceView = useAmbienceControl();
  return null;
}
function fixture(initial: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
  const saved: AudioSettings[] = [];
  const gains: [string, number][] = [];
  const targets: (string | null)[] = [];
  const prefetched: string[] = [];
  let unlocks = 0;
  let suspends = 0;
  let resumes = 0;
  const context = { suspend: async () => { suspends++; }, resume: async () => { resumes++; } };
  const engine = {
    bus: () => ({ context } as unknown as GainNode),
    setBusGain: (name: 'bgm' | 'sfx', value: number) => { gains.push([name, value]); },
    unlock: async () => { unlocks++; },
  };
  const player = { setTarget: async (phase: string | null) => { targets.push(phase); }, prefetch: async (phase: string) => { prefetched.push(phase); } };
  const store = { load: () => initial, save: (value: AudioSettings) => { saved.push(value); } };
  const sfx = { enabled: false };
  const sound = React.createElement(SoundSettingsProvider, { engine, player, store, sfx, children: React.createElement(Probe) });
  const tree = React.createElement(CampusAmbienceProvider, { children: sound });
  return { tree, engine, player, store, sfx, saved, gains, targets, prefetched,
    get unlocks() { return unlocks; }, get suspends() { return suspends; }, get resumes() { return resumes; } };
}
function hide(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  fireEvent(document, new dom.window.Event('visibilitychange'));
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('restores settings, applies buses, prefetches before gesture and unlocks only once', async (t) => {
  t.mock.method(Date, 'now', () => kst(12));
  const f = fixture({ bgm: { volume: 0.5, muted: false }, sfx: { volume: 0.25, muted: true }, bgmSelection: 'auto' });
  render(f.tree);
  assert.deepEqual(settingsView?.settings, { bgm: { volume: 0.5, muted: false }, sfx: { volume: 0.25, muted: true }, bgmSelection: 'auto' });
  assert.ok(f.gains.some(([name, gain]) => name === 'bgm' && gain === 0.25));
  assert.ok(f.gains.some(([name, gain]) => name === 'sfx' && gain === 0));
  assert.equal(f.sfx.enabled, false);
  assert.equal(f.targets.every((value) => value === null), true);
  assert.ok(f.prefetched.includes('day'));
  assert.equal(f.prefetched.includes('dusk'), false);
  await act(async () => { fireEvent.pointerDown(window); });
  assert.equal(f.unlocks, 1);
  assert.equal(f.targets.at(-1), 'day');
  await act(async () => { fireEvent.keyDown(window, { key: 'a' }); });
  assert.equal(f.unlocks, 1);
});

test('keyboard gesture and auto override follow ambience while fixed selection does not', async (t) => {
  t.mock.method(Date, 'now', () => kst(12));
  const f = fixture(); render(f.tree);
  await act(async () => { fireEvent.keyDown(window, { key: 'a' }); });
  assert.equal(f.unlocks, 1);
  await act(async () => { ambienceView!.setOverride('night'); });
  assert.equal(settingsView?.bgmPhase, 'night');
  assert.equal(f.targets.at(-1), 'night');
  await act(async () => { settingsView!.setBgmSelection('dawn'); });
  await act(async () => { ambienceView!.setOverride('dusk'); });
  assert.equal(settingsView?.bgmPhase, 'dawn');
  assert.equal(f.targets.at(-1), 'dawn');
});

test('transition at 0.49 selects current phase but prefetches next', (t) => {
  t.mock.method(Date, 'now', () => kst(16, 49) + 48_000);
  const f = fixture(); render(f.tree);
  assert.equal(settingsView?.bgmPhase, 'day');
  assert.ok(f.prefetched.includes('day'));
  assert.ok(f.prefetched.includes('dusk'));
});

test('transition blend prefetches next phase before the boundary and selects it at 0.5', async (t) => {
  t.mock.method(Date, 'now', () => kst(16, 50));
  const f = fixture(); render(f.tree);
  assert.equal(settingsView?.bgmPhase, 'dusk');
  assert.ok(f.prefetched.includes('dusk'));
  await act(async () => { fireEvent.pointerDown(window); });
  assert.equal(f.targets.at(-1), 'dusk');
});

test('mute, zero volume and settings updates change playback, persistence and sfx', async (t) => {
  t.mock.method(Date, 'now', () => kst(12));
  const f = fixture(); render(f.tree);
  await act(async () => { fireEvent.pointerDown(window); });
  await act(async () => { settingsView!.toggleMute('bgm'); });
  assert.equal(f.targets.at(-1), null);
  const count = f.prefetched.length;
  await act(async () => { settingsView!.setBgmSelection('night'); });
  assert.equal(f.prefetched.length, count);
  await act(async () => { settingsView!.toggleMute('bgm'); });
  assert.equal(f.targets.at(-1), 'night');
  await act(async () => { settingsView!.setVolume('bgm', 0); });
  assert.equal(f.targets.at(-1), null);
  const countZero = f.prefetched.length;
  await act(async () => { settingsView!.setBgmSelection('day'); });
  assert.equal(f.prefetched.length, countZero);
  await act(async () => { settingsView!.setVolume('sfx', 0); });
  assert.equal(f.sfx.enabled, false);
  assert.equal(f.saved.at(-1)?.sfx.volume, 0);
  assert.ok(f.gains.some(([name, gain]) => name === 'sfx' && gain === 0));
});

test('all-channel toggle preserves volumes, restores defaults and updates soundOn', async () => {
  const initial = { bgm: { volume: 0, muted: false }, sfx: { volume: 0.3, muted: false }, bgmSelection: 'auto' as const };
  const muted = withAllMuteToggled(initial);
  assert.deepEqual(muted.bgm, { volume: 0, muted: true });
  assert.deepEqual(muted.sfx, { volume: 0.3, muted: true });
  const restored = withAllMuteToggled(muted);
  assert.deepEqual(restored.bgm, { volume: 0.4, muted: false });
  assert.deepEqual(restored.sfx, { volume: 0.3, muted: false });
  assert.equal(initial.sfx.muted, false);
  const f = fixture(initial); render(f.tree);
  assert.equal(settingsView?.soundOn, true);
  await act(async () => { settingsView!.toggleSound(); });
  assert.equal(settingsView?.soundOn, false);
  assert.equal(f.sfx.enabled, false);
  await act(async () => { settingsView!.toggleSound(); });
  assert.equal(settingsView?.soundOn, true);
  assert.equal(settingsView?.settings.bgm.volume, 0.4);
  assert.equal(f.sfx.enabled, true);
});

test('visibility ignores pre-gesture, cancels short hide and suspends long hide without overwriting gain', async () => {
  const f = fixture(); render(f.tree);
  const initialGains = f.gains.length;
  await act(async () => { hide(true); await wait(320); });
  assert.equal(f.gains.length, initialGains);
  assert.equal(f.suspends, 0);
  await act(async () => { hide(false); fireEvent.keyDown(window, { key: 'a' }); });
  await act(async () => { hide(true); await wait(100); hide(false); await wait(250); });
  assert.equal(f.suspends, 0);
  assert.equal(f.resumes, 1);
  await act(async () => { hide(true); await wait(320); });
  assert.equal(f.suspends, 1);
  assert.deepEqual(f.gains.at(-1), ['bgm', 0]);
  await act(async () => { settingsView!.setVolume('bgm', 0.5); });
  assert.deepEqual(f.gains.at(-1), ['bgm', 0]);
  await act(async () => { hide(false); });
  assert.equal(f.resumes, 2);
  assert.deepEqual(f.gains.at(-1), ['bgm', 0.25]);
});

test('outside provider returns null, unmount stops and removes gesture handlers', async () => {
  const outside = render(React.createElement(Probe));
  assert.equal(settingsView, null);
  outside.unmount();
  const f = fixture();
  const view = render(f.tree);
  view.unmount();
  assert.equal(f.targets.at(-1), null);
  await act(async () => { fireEvent.pointerDown(window); });
  assert.equal(f.unlocks, 0);
});

test('unmount after gesture stops the player and removes visibility handling', async () => {
  const f = fixture();
  const view = render(f.tree);
  await act(async () => { fireEvent.pointerDown(window); });
  assert.notEqual(f.targets.at(-1), null);
  view.unmount();
  assert.equal(f.targets.at(-1), null);
  await act(async () => { hide(true); await wait(320); fireEvent.pointerDown(window); });
  assert.equal(f.suspends, 0);
  assert.equal(f.unlocks, 1);
});

test('StrictMode reattaches listeners and playback remains active after gesture', async () => {
  const f = fixture();
  render(React.createElement(StrictMode, null, f.tree));
  await act(async () => { fireEvent.pointerDown(window); });
  assert.equal(f.unlocks, 1);
  assert.notEqual(f.targets.at(-1), null);
});
