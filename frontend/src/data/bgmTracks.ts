// Like sfxClips.ts, literal URLs let Vite bundle each asset while Node only constructs file URLs.
// Sources: assets/bgm/CREDITS.md. The asset and metadata sensor is tests/bgmAssets.test.ts.
import loops from '../assets/bgm/loops.json';
import type { CampusPhase, CampusPhaseInfo } from './campusAmbience';
import type { BgmSelection } from '../utils/audioSettings';

export interface BgmTrack {
  phase: CampusPhase;
  url: string;
  loopStartS: number;
  loopEndS: number;
}

export const BGM_TRACKS: Readonly<Record<CampusPhase, BgmTrack>> = {
  dawn: { phase: 'dawn', url: new URL('../assets/bgm/dawn.mp3', import.meta.url).href, loopStartS: loops.dawn.loopStartS, loopEndS: loops.dawn.loopEndS },
  day: { phase: 'day', url: new URL('../assets/bgm/day.mp3', import.meta.url).href, loopStartS: loops.day.loopStartS, loopEndS: loops.day.loopEndS },
  dusk: { phase: 'dusk', url: new URL('../assets/bgm/dusk.mp3', import.meta.url).href, loopStartS: loops.dusk.loopStartS, loopEndS: loops.dusk.loopEndS },
  night: { phase: 'night', url: new URL('../assets/bgm/night.mp3', import.meta.url).href, loopStartS: loops.night.loopStartS, loopEndS: loops.night.loopEndS },
};

export const BGM_OPTIONS: readonly { value: BgmSelection; label: string }[] = [
  { value: 'auto', label: '자동' },
  { value: 'dawn', label: '아침' },
  { value: 'day', label: '정오' },
  { value: 'dusk', label: '저녁' },
  { value: 'night', label: '밤' },
];

/** Automatic switching occurs at the same point as the particle colour change. */
export function resolveBgmPhase(selection: BgmSelection, ambience: Pick<CampusPhaseInfo, 'phase' | 'next' | 'blend'>): CampusPhase {
  if (selection !== 'auto') return selection;
  return ambience.blend >= 0.5 ? ambience.next : ambience.phase;
}
