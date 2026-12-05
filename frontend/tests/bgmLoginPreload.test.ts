import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { JSDOM } from 'jsdom';
import { CampusAmbienceProvider } from '../src/hooks/useCampusTimePhase';
import { BgmPlaybackGate, SoundSettingsProvider } from '../src/hooks/useSoundSettings';
import { BgmPlayer } from '../src/utils/bgmPlayer';
import { DEFAULT_AUDIO_SETTINGS } from '../src/utils/audioSettings';
import type { BgmCache } from '../src/utils/bgmCache';
import { BGM_TRACKS } from '../src/data/bgmTracks';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}
const { render, cleanup, fireEvent, act, waitFor } = await import('@testing-library/react');
after(() => { cleanup(); dom.window.close(); });

test('login gesture silently prepares, campus plays, logout stops, next login uses persistent bytes', async (t) => {
  t.mock.method(Date, 'now', () => Date.UTC(2026, 10, 7, 3)); // noon in Seoul
  const entries = new Map<string, ArrayBuffer>();
  const cache: BgmCache = {
    match: async (url) => entries.get(url)?.slice(0) ?? null,
    put: async (url, response) => { entries.set(url, await response.arrayBuffer()); },
    prune: async () => {},
  };
  const fetches: string[] = [];
  let decodes = 0, starts = 0, stops = 0;
  const param = { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setValueCurveAtTime() {} };
  const node = () => ({ connect() {}, disconnect() {}, gain: param });
  const ctx = {
    currentTime: 0,
    decodeAudioData: async () => { decodes++; return {}; },
    createGain: node,
    createBufferSource: () => ({ buffer: null, connect() {}, disconnect() {}, start() { starts++; }, stop() { stops++; } }),
  } as unknown as AudioContext;
  const engine = {
    context: () => ctx, bus: () => node() as unknown as GainNode,
    setBusGain() {}, unlock: async () => {},
  };
  const fetch = async (url: string) => { fetches.push(url); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  const store = { load: () => DEFAULT_AUDIO_SETTINGS, save() {} };
  const player = new BgmPlayer({ engine, cache, fetch });
  const tree = (campus: boolean) => React.createElement(CampusAmbienceProvider, null,
    React.createElement(SoundSettingsProvider, { initialPlaybackEnabled: false, engine, player, store,
      children: campus ? React.createElement(BgmPlaybackGate) : null }));
  const view = render(tree(false));
  await act(async () => { fireEvent.pointerDown(window); });
  await waitFor(() => assert.equal(decodes, 1));
  assert.equal(starts, 0);
  const before = fetches.filter((url) => url === BGM_TRACKS.day.url).length;
  view.rerender(tree(true));
  await waitFor(() => assert.equal(starts, 1));
  assert.equal(fetches.filter((url) => url === BGM_TRACKS.day.url).length, before);
  assert.equal(decodes, 1);
  view.rerender(tree(false));
  await waitFor(() => assert.equal(stops, 1));
  view.unmount();
  const afterLogin = fetches.filter((url) => url === BGM_TRACKS.day.url).length;
  const next = new BgmPlayer({ engine, cache, fetch });
  const nextTree = (campus: boolean) => React.createElement(CampusAmbienceProvider, null,
    React.createElement(SoundSettingsProvider, { initialPlaybackEnabled: false, engine, player: next, store,
      children: campus ? React.createElement(BgmPlaybackGate) : null }));
  const nextView = render(nextTree(false));
  await act(async () => { fireEvent.pointerDown(window); });
  await waitFor(() => assert.equal(decodes, 2));
  nextView.rerender(nextTree(true));
  await waitFor(() => assert.equal(starts, 2));
  assert.equal(fetches.filter((url) => url === BGM_TRACKS.day.url).length, afterLogin, 'new player reuses persisted bytes without downloading');
  nextView.unmount();
});
