import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BGM_TRACKS, resolveBgmPhase } from '../data/bgmTracks';
import type { CampusPhase } from '../data/campusAmbience';
import { useCampusTimePhase } from './useCampusTimePhase';
import { audioEngine, type AudioEngine } from '../utils/audioEngine';
import { BgmPlayer } from '../utils/bgmPlayer';
import { soundManager } from '../utils/sound';
import {
  channelGain, createAudioSettingsStore, DEFAULT_AUDIO_SETTINGS, isAudible, withMuteToggled, withVolume,
  type AudioSettings, type BgmSelection,
} from '../utils/audioSettings';

type Channel = 'bgm' | 'sfx';
type Engine = Pick<AudioEngine, 'bus' | 'setBusGain' | 'unlock'>;
type Player = Pick<BgmPlayer, 'setTarget' | 'prefetch'> & Partial<Pick<BgmPlayer, 'predecode' | 'warmCache' | 'pruneCache'>>;
type Store = ReturnType<typeof createAudioSettingsStore>;
type SoundSettingsValue = {
  settings: AudioSettings;
  setVolume: (channel: Channel, volume: number) => void;
  toggleMute: (channel: Channel) => void;
  setBgmSelection: (selection: BgmSelection) => void;
  bgmPhase: CampusPhase;
  setPlaybackEnabled: (enabled: boolean) => void;
};
const SoundSettingsContext = createContext<SoundSettingsValue | null>(null);
let defaultPlayer: BgmPlayer | undefined;
const getDefaultPlayer = () => defaultPlayer ??= new BgmPlayer();
const defaultStore = createAudioSettingsStore();

/** Sound settings and background music lifetime for every screen inside CampusGame (including demo comparison views). */
export function SoundSettingsProvider({ children, engine = audioEngine, player, store = defaultStore, sfx = soundManager, initialPlaybackEnabled = true }: {
  children: React.ReactNode; engine?: Engine; player?: Player; store?: Store; sfx?: { enabled: boolean }; initialPlaybackEnabled?: boolean;
}) {
  const [activePlayer] = useState(() => player ?? getDefaultPlayer());
  const [settings, setSettings] = useState(() => store.load());
  const [unlocked, setUnlocked] = useState(false);
  const [playbackEnabled, setPlaybackEnabled] = useState(initialPlaybackEnabled);
  const unlockedRef = useRef(false);
  const bgmRef = useRef(settings.bgm);
  bgmRef.current = settings.bgm;
  const ambience = useCampusTimePhase();
  const bgmPhase = resolveBgmPhase(settings.bgmSelection, ambience);
  const audible = isAudible(settings.bgm);
  const prepareRef = useRef({ audible, bgmPhase, next: ambience.next, blend: false });
  prepareRef.current = { audible, bgmPhase, next: ambience.next, blend: settings.bgmSelection === 'auto' && ambience.blend > 0 };

  const setVolume = useCallback((channel: Channel, value: number) => {
    setSettings((previous) => ({ ...previous, [channel]: withVolume(previous[channel], value) }));
  }, []);
  const toggleMute = useCallback((channel: Channel) => {
    setSettings((previous) => ({ ...previous, [channel]: withMuteToggled(previous[channel], DEFAULT_AUDIO_SETTINGS[channel].volume) }));
  }, []);
  const setBgmSelection = useCallback((selection: BgmSelection) => {
    setSettings((previous) => ({ ...previous, bgmSelection: selection }));
  }, []);

  useEffect(() => {
    store.save(settings);
    engine.setBusGain('sfx', channelGain(settings.sfx));
    const hidden = typeof document !== 'undefined' && document.hidden && unlockedRef.current && engine.bus('bgm');
    engine.setBusGain('bgm', hidden ? 0 : channelGain(settings.bgm));
    sfx.enabled = isAudible(settings.sfx);
  }, [settings, engine, store, sfx]);

  useEffect(() => {
    if (unlockedRef.current) return;
    const onGesture = () => {
      if (unlockedRef.current) return;
      unlockedRef.current = true;
      void engine.unlock(); // Call synchronously inside the user gesture.
      const prepare = prepareRef.current;
      if (prepare.audible) {
        void activePlayer.predecode?.(prepare.bgmPhase);
        if (prepare.blend && prepare.next !== prepare.bgmPhase) void activePlayer.predecode?.(prepare.next);
      }
      setUnlocked(true);
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
  }, [engine, activePlayer]);

  useEffect(() => { void activePlayer.pruneCache?.(); }, [activePlayer]);

  useEffect(() => {
    void activePlayer.setTarget(unlocked && audible && playbackEnabled ? bgmPhase : null);
  }, [activePlayer, unlocked, audible, playbackEnabled, bgmPhase]);

  useEffect(() => {
    if (!unlocked || !audible || playbackEnabled) return;
    void activePlayer.predecode?.(bgmPhase);
    if (settings.bgmSelection === 'auto' && ambience.blend > 0 && ambience.next !== bgmPhase) void activePlayer.predecode?.(ambience.next);
  }, [activePlayer, unlocked, audible, playbackEnabled, bgmPhase, settings.bgmSelection, ambience.blend, ambience.next]);

  useEffect(() => {
    if (!audible) return;
    void activePlayer.prefetch(bgmPhase);
    if (settings.bgmSelection === 'auto' && ambience.blend > 0) void activePlayer.prefetch(ambience.next);
  }, [activePlayer, audible, bgmPhase, settings.bgmSelection, ambience.blend, ambience.next]);

  useEffect(() => {
    if (!audible || !activePlayer.warmCache) return;
    let cancelled = false;
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const phases = (Object.keys(BGM_TRACKS) as CampusPhase[]).filter((phase) => phase !== bgmPhase &&
      !(settings.bgmSelection === 'auto' && ambience.blend > 0 && phase === ambience.next));
    const schedule = () => {
      if (cancelled || phases.length === 0) return;
      const run = () => { void activePlayer.warmCache!(phases.shift()!).finally(schedule); };
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(run);
      else timer = setTimeout(run, 0);
    };
    schedule();
    return () => {
      cancelled = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [activePlayer, audible, bgmPhase, settings.bgmSelection, ambience.blend, ambience.next]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const visibility = () => {
      if (!unlockedRef.current) return;
      // AudioEngine creates AudioContext (not OfflineAudioContext) for its buses.
      const ctx = engine.bus('bgm')?.context as AudioContext | undefined;
      if (!ctx) return;
      if (timer) clearTimeout(timer);
      if (document.hidden) {
        engine.setBusGain('bgm', 0);
        timer = setTimeout(() => {
          if (document.hidden) void ctx.suspend().catch(() => {});
        }, 300);
      } else {
        void ctx.resume().then(() => {
          if (!document.hidden) engine.setBusGain('bgm', channelGain(bgmRef.current));
        }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      if (timer) clearTimeout(timer);
    };
  }, [engine]);

  useEffect(() => () => { void activePlayer.setTarget(null); }, [activePlayer]);

  return <SoundSettingsContext.Provider value={{ settings, setVolume, toggleMute, setBgmSelection, bgmPhase, setPlaybackEnabled }}>
    {children}
  </SoundSettingsContext.Provider>;
}

/** Playback follows the lifetime of the authenticated campus, not the login screen. */
export function BgmPlaybackGate(): null {
  const setPlaybackEnabled = useContext(SoundSettingsContext)?.setPlaybackEnabled;
  useEffect(() => {
    setPlaybackEnabled?.(true);
    return () => setPlaybackEnabled?.(false);
  }, [setPlaybackEnabled]);
  return null;
}

/** Returns null when the consumer is outside the campus sound provider. */
export function useSoundSettings(): SoundSettingsValue | null {
  return useContext(SoundSettingsContext);
}
