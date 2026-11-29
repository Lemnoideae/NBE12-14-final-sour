import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { resolveBgmPhase } from '../data/bgmTracks';
import type { CampusPhase } from '../data/campusAmbience';
import { useCampusTimePhase } from './useCampusTimePhase';
import { audioEngine, type AudioEngine } from '../utils/audioEngine';
import { BgmPlayer } from '../utils/bgmPlayer';
import { soundManager } from '../utils/sound';
import {
  channelGain, createAudioSettingsStore, DEFAULT_AUDIO_SETTINGS, isAudible, withAllMuteToggled, withMuteToggled, withVolume,
  type AudioSettings, type BgmSelection,
} from '../utils/audioSettings';

type Channel = 'bgm' | 'sfx';
type Engine = Pick<AudioEngine, 'bus' | 'setBusGain' | 'unlock'>;
type Player = Pick<BgmPlayer, 'setTarget' | 'prefetch'>;
type Store = ReturnType<typeof createAudioSettingsStore>;
type SoundSettingsValue = {
  settings: AudioSettings;
  setVolume: (channel: Channel, volume: number) => void;
  toggleMute: (channel: Channel) => void;
  setBgmSelection: (selection: BgmSelection) => void;
  bgmPhase: CampusPhase;
  soundOn: boolean;
  toggleSound: () => void;
};
const SoundSettingsContext = createContext<SoundSettingsValue | null>(null);
let defaultPlayer: BgmPlayer | undefined;
const getDefaultPlayer = () => defaultPlayer ??= new BgmPlayer();
const defaultStore = createAudioSettingsStore();

/** Sound settings and background music lifetime for every screen inside CampusGame (including demo comparison views). */
export function SoundSettingsProvider({ children, engine = audioEngine, player, store = defaultStore, sfx = soundManager }: {
  children: React.ReactNode; engine?: Engine; player?: Player; store?: Store; sfx?: { enabled: boolean };
}) {
  const [activePlayer] = useState(() => player ?? getDefaultPlayer());
  const [settings, setSettings] = useState(() => store.load());
  const [unlocked, setUnlocked] = useState(false);
  const unlockedRef = useRef(false);
  const bgmRef = useRef(settings.bgm);
  bgmRef.current = settings.bgm;
  const ambience = useCampusTimePhase();
  const bgmPhase = resolveBgmPhase(settings.bgmSelection, ambience);
  const audible = isAudible(settings.bgm);
  const soundOn = audible || isAudible(settings.sfx);

  const setVolume = useCallback((channel: Channel, value: number) => {
    setSettings((previous) => ({ ...previous, [channel]: withVolume(previous[channel], value) }));
  }, []);
  const toggleMute = useCallback((channel: Channel) => {
    setSettings((previous) => ({ ...previous, [channel]: withMuteToggled(previous[channel], DEFAULT_AUDIO_SETTINGS[channel].volume) }));
  }, []);
  const setBgmSelection = useCallback((selection: BgmSelection) => {
    setSettings((previous) => ({ ...previous, bgmSelection: selection }));
  }, []);
  const toggleSound = useCallback(() => setSettings(withAllMuteToggled), []);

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
  }, [engine]);

  useEffect(() => {
    void activePlayer.setTarget(unlocked && audible ? bgmPhase : null);
  }, [activePlayer, unlocked, audible, bgmPhase]);

  useEffect(() => {
    if (!audible) return;
    void activePlayer.prefetch(bgmPhase);
    if (settings.bgmSelection === 'auto' && ambience.blend > 0) void activePlayer.prefetch(ambience.next);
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

  return <SoundSettingsContext.Provider value={{ settings, setVolume, toggleMute, setBgmSelection, bgmPhase, soundOn, toggleSound }}>
    {children}
  </SoundSettingsContext.Provider>;
}

/** Returns null when the consumer is outside the campus sound provider. */
export function useSoundSettings(): SoundSettingsValue | null {
  return useContext(SoundSettingsContext);
}
