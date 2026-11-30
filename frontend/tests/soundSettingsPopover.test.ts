import { after, afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import React from 'react';
import { JSDOM } from 'jsdom';
import { CampusAmbienceProvider } from '../src/hooks/useCampusTimePhase';
import { SoundSettingsProvider } from '../src/hooks/useSoundSettings';
import { SharedImageProvider } from '../src/hooks/useSharedImages';
import { TopHUD } from '../src/components/TopHUD';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '../src/utils/audioSettings';
import { soundManager } from '../src/utils/sound';

const assets = registerHooks({ load(url, context, nextLoad) {
  if (/\.(jpg|png|webp|svg)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default "/asset";', shortCircuit: true };
  return nextLoad(url, context);
} });
const { ChatScreen1Phone } = await import('../src/components/ChatScreen1Phone');
const { MockGameProvider } = await import('../src/hooks/useMockGame');
after(() => assets.deregister());
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { render, fireEvent, cleanup, screen, act } = await import('@testing-library/react');
afterEach(cleanup);
const props = { schoolName: '학교', schoolId: 'seoul' as never, schoolBadgeColor: '#000', schoolRegion: '서울', schoolScore: 100, rank: 1, rankDelta: null, campusLevel: 1 };
function fixture(initial: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
  const gains: [string, number][] = [];
  const targets: (string | null)[] = [];
  let saved = initial;
  const engine = { bus: () => null, unlock: async () => {}, setBusGain: (channel: 'bgm' | 'sfx', value: number) => { gains.push([channel, value]); } };
  const player = { setTarget: async (value: string | null) => { targets.push(value); }, prefetch: async () => {} };
  const store = { load: () => initial, save: (value: AudioSettings) => { saved = value; } };
  const hud = React.createElement(TopHUD, { ...props, soundEnabled: true, onToggleSound: () => {} });
  render(React.createElement(SharedImageProvider, null, React.createElement(CampusAmbienceProvider, null, React.createElement(SoundSettingsProvider, { engine, player, store, children: hud }))));
  return { gains, targets, get saved() { return saved; } };
}
function open() { fireEvent.click(screen.getByRole('button', { name: '소리 설정' })); }
test('opens settings and dismisses with escape and outside pointer', () => {
  fixture();
  const button = screen.getByRole('button', { name: '소리 설정' });
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  open(); assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(screen.getByRole('dialog', { name: '소리 설정' }).getAttribute('role'), 'dialog');
  fireEvent.keyDown(document, { key: 'Escape' });
  assert.equal(screen.queryAllByRole('dialog').length, 0); assert.equal(document.activeElement === button, true);
  open(); fireEvent.pointerDown(document.body); assert.equal(screen.queryAllByRole('dialog').length, 0);
});

test('dialog does not use a press effect class', () => {
  fixture(); open();
  assert.equal(screen.getByRole('dialog', { name: '소리 설정' }).classList.contains('pixel-plaque'), false,
    '누를 수 없는 상자에는 :active 눌림 클래스를 쓰지 않는다');
});

test('sliders appear in sound effects then background music order', () => {
  fixture(); open();
  assert.deepEqual(screen.getAllByRole('slider').map((slider) => slider.getAttribute('aria-label')), ['효과음 음량', '배경음 음량']);
});

test('opening focuses the sound effects mute button', () => {
  fixture();
  open();
  assert.equal(document.activeElement?.getAttribute('aria-label'), '효과음 음소거');
});

test('volume, mute and gain update without losing the displayed volume', () => {
  const f = fixture(); open();
  const range = screen.getByRole('slider', { name: '배경음 음량' });
  fireEvent.input(range, { target: { value: '60' } });
  assert.equal(f.saved.bgm.volume, 0.6); assert.equal(f.gains.at(-1)?.[1], 0.36);
  assert.equal(range.getAttribute('aria-valuetext'), '60%');
  const mute = screen.getByRole('button', { name: '배경음 음소거' });
  fireEvent.click(mute); assert.equal(mute.getAttribute('aria-pressed'), 'true'); assert.equal(range.getAttribute('aria-valuetext'), '60%');
  fireEvent.input(range, { target: { value: '0' } }); fireEvent.click(mute); assert.equal(f.saved.bgm.volume, 0.4);
  fireEvent.click(mute); fireEvent.input(range, { target: { value: '50' } }); assert.equal(f.saved.bgm.muted, false);
});

test('sfx change plays a single preview', (t) => {
  const spy = t.mock.method(soundManager, 'playTapSound', () => {});
  fixture(); open(); const range = screen.getByRole('slider', { name: '효과음 음량' });
  fireEvent.input(range, { target: { value: '55' } }); assert.equal(spy.mock.callCount(), 0);
  fireEvent.change(range); assert.equal(spy.mock.callCount(), 1);
});

test('selection exposes native radios, click closes, arrow selection stays open and escape steps back', async () => {
  const f = fixture(); open();
  const chooser = screen.getByRole('button', { name: /자동 · 지금/ });
  assert.equal(chooser.getAttribute('aria-expanded'), 'false'); fireEvent.click(chooser);
  const radios = screen.getAllByRole('radio');
  assert.deepEqual(radios.map((radio) => radio.getAttribute('value')), ['auto', 'dawn', 'day', 'dusk', 'night']);
  assert.deepEqual(radios.map((radio) => radio.getAttribute('aria-label')), ['자동', '아침', '정오', '저녁', '밤']);
  assert.equal((radios[0] as HTMLInputElement).checked, true);
  fireEvent.pointerDown(window); fireEvent.click(radios[4], { detail: 1 });
  assert.equal(f.saved.bgmSelection, 'night'); assert.equal(f.targets.at(-1), 'night');
  assert.equal(screen.queryAllByRole('radio').length, 0);
  fireEvent.click(screen.getByRole('button', { name: /밤/ }));
  await act(async () => { fireEvent.keyDown(screen.getByRole('radio', { name: '밤' }), { key: 'ArrowUp' }); fireEvent.click(screen.getByRole('radio', { name: '저녁' }), { detail: 0 }); });
  assert.equal(f.saved.bgmSelection, 'dusk'); assert.equal(screen.getAllByRole('radio').length, 5);
  fireEvent.keyDown(screen.getByRole('radio', { name: '저녁' }), { key: 'Escape' }); assert.equal(screen.queryAllByRole('radio').length, 0); assert.equal(screen.queryAllByRole('dialog').length, 1);
  fireEvent.keyDown(document, { key: 'Escape' }); assert.equal(screen.queryAllByRole('dialog').length, 0);
});

test('speaker icon follows both channels', () => {
  fixture(); const button = screen.getByRole('button', { name: '소리 설정' });
  assert.equal(button.querySelector('.lucide-volume-2') !== null, true); open();
  fireEvent.click(screen.getByRole('button', { name: '배경음 음소거' }));
  assert.equal(button.querySelector('.lucide-volume-2') !== null, true);
  fireEvent.click(screen.getByRole('button', { name: '효과음 음소거' }));
  assert.equal(button.querySelector('.lucide-volume-x') !== null, true);
});

test('comparison screen opens the same settings', () => {
  const engine = { bus: () => null, unlock: async () => {}, setBusGain: () => {} };
  const player = { setTarget: async () => {}, prefetch: async () => {} };
  const store = { load: () => DEFAULT_AUDIO_SETTINGS, save: () => {} };
  render(React.createElement(MockGameProvider, null, React.createElement(CampusAmbienceProvider, null,
    React.createElement(SoundSettingsProvider, { engine, player, store, children: React.createElement(ChatScreen1Phone) }))));
  open(); assert.equal(screen.getAllByRole('dialog', { name: '소리 설정' }).length, 1);
});

test('outside provider keeps existing toggle callback', () => {
  let calls = 0; render(React.createElement(SharedImageProvider, null, React.createElement(TopHUD, { ...props, soundEnabled: true, onToggleSound: () => { calls++; } })));
  fireEvent.click(screen.getByRole('button', { name: '소리 끄기' })); assert.equal(calls, 1); assert.equal(screen.queryAllByRole('dialog').length, 0);
});
