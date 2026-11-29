// Audio settings model and storage, as specified in plan §2 (SCRUM-357).
import type { CampusPhase } from '../data/campusAmbience';

/** Automatic or fixed campus phase for background music. */
export type BgmSelection = 'auto' | CampusPhase;
/** Volume and mute state for one audio channel. */
export interface ChannelSetting {
  volume: number;
  muted: boolean;
}
/** Persisted settings for both audio channels and background music selection. */
export interface AudioSettings {
  bgm: ChannelSetting;
  sfx: ChannelSetting;
  bgmSelection: BgmSelection;
}

/** Default channel volumes, mute states and background music selection. */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  bgm: { volume: 0.4, muted: false },
  sfx: { volume: 0.8, muted: false },
  bgmSelection: 'auto',
};
/** Versioned local storage key for audio settings. */
export const AUDIO_SETTINGS_KEY = 'sour.audio.settings.v1';

function volume(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(1, Math.max(0, value)) * 20) / 20 : fallback;
}
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}
function channel(value: unknown, fallback: ChannelSetting): ChannelSetting {
  const input = record(value);
  return { volume: volume(input.volume, fallback.volume), muted: typeof input.muted === 'boolean' ? input.muted : fallback.muted };
}
/** Parse each persisted field independently, falling back to its default when invalid. */
export function parseAudioSettings(raw: string | null): AudioSettings {
  let input: Record<string, unknown> = {};
  try { input = record(raw === null ? null : JSON.parse(raw)); } catch { /* use defaults */ }
  const selection = input.bgmSelection;
  return {
    bgm: channel(input.bgm, DEFAULT_AUDIO_SETTINGS.bgm), sfx: channel(input.sfx, DEFAULT_AUDIO_SETTINGS.sfx),
    bgmSelection: selection === 'dawn' || selection === 'day' || selection === 'dusk' || selection === 'night' ? selection : 'auto',
  };
}
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
/** Read and write settings without throwing when storage is unavailable. */
export function createAudioSettingsStore(storage: () => StorageAccess = () => globalThis.localStorage) {
  return {
    load(): AudioSettings {
      try {
        return parseAudioSettings(storage().getItem(AUDIO_SETTINGS_KEY));
      } catch {
        return parseAudioSettings(null);
      }
    },
    save(settings: AudioSettings): void {
      try {
        storage().setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        // Storage may be unavailable or full.
      }
    },
  };
}

/** A channel is audible only when unmuted and its volume is positive. */
export function isAudible(ch: ChannelSetting): boolean {
  return !ch.muted && ch.volume > 0;
}

/** Square the volume for a more useful perceived-loudness curve, or return zero when inaudible. */
export function channelGain(ch: ChannelSetting): number {
  return isAudible(ch) ? ch.volume ** 2 : 0;
}

/** Clamp and round a new volume; a value above zero also unmutes the channel. */
export function withVolume(ch: ChannelSetting, v: number): ChannelSetting {
  const next = volume(v, ch.volume);
  return { volume: next, muted: next > 0 ? false : ch.muted };
}
/** Toggle audibility, restoring the default volume when unmuting a channel at zero volume. */
export function withMuteToggled(ch: ChannelSetting, defaultVolume: number): ChannelSetting {
  if (isAudible(ch)) return { ...ch, muted: true };
  return { volume: ch.volume === 0 ? volume(defaultVolume, 0) : ch.volume, muted: false };
}

/** Toggle both channels together, retaining nonzero volumes and restoring defaults when needed. */
export function withAllMuteToggled(settings: AudioSettings): AudioSettings {
  if (isAudible(settings.bgm) || isAudible(settings.sfx)) {
    return { ...settings, bgm: { ...settings.bgm, muted: true }, sfx: { ...settings.sfx, muted: true } };
  }
  return {
    ...settings,
    bgm: withMuteToggled(settings.bgm, DEFAULT_AUDIO_SETTINGS.bgm.volume),
    sfx: withMuteToggled(settings.sfx, DEFAULT_AUDIO_SETTINGS.sfx.volume),
  };
}
