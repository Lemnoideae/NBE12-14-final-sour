// AudioBuffer gives exact loop points; HTMLAudioElement.loop would also repeat the padding.
// Decoded buffers cost about 46–60 MB each; at most two playing tracks are retained during a crossfade.
// decodeAudioData detaches its input, so cached bytes are always copied before decoding.
import { BGM_TRACKS, type BgmTrack } from '../data/bgmTracks';
import type { CampusPhase } from '../data/campusAmbience';
import { AudioEngine, audioEngine } from './audioEngine';
import { defaultBgmCache, type BgmCache } from './bgmCache';

/** Duration of the initial fade-in, in seconds. */
export const BGM_FADE_IN_S = 2;
/** Duration of an equal-power crossfade, in seconds. */
export const BGM_CROSSFADE_S = 4;
/** Duration of the fade-out when playback stops, in seconds. */
export const BGM_FADE_OUT_S = 0.3;

const CURVE_POINTS = 65;

function equalPowerCurve(direction: 'in' | 'out', amplitude = 1): Float32Array {
  return Float32Array.from({ length: CURVE_POINTS }, (_, i) => {
    const angle = i / (CURVE_POINTS - 1) * Math.PI / 2;
    return direction === 'in' ? Math.sin(angle) : i === CURVE_POINTS - 1 ? 0 : amplitude * Math.cos(angle);
  });
}

type PlayerOptions = {
  engine?: Pick<AudioEngine, 'context' | 'bus'>;
  tracks?: Readonly<Record<CampusPhase, BgmTrack>>;
  fetch?: (url: string) => Promise<Pick<Response, 'ok' | 'arrayBuffer'> & Partial<Pick<Response, 'clone'>>>;
  cache?: BgmCache | null;
  warn?: (...args: unknown[]) => void;
};
type Voice = { phase: CampusPhase; source: AudioBufferSourceNode; gain: GainNode; ended: Promise<void> };

/** A lazy, last-request-wins background music player. */
export class BgmPlayer {
  private readonly engine: Pick<AudioEngine, 'context' | 'bus'>;
  private readonly tracks: Readonly<Record<CampusPhase, BgmTrack>>;
  private readonly fetchBytes: NonNullable<PlayerOptions['fetch']>;
  private readonly warn: NonNullable<PlayerOptions['warn']>;
  private readonly cache = new Map<CampusPhase, ArrayBuffer>();
  private readonly pending = new Map<CampusPhase, Promise<ArrayBuffer>>();
  private readonly warned = new Set<CampusPhase>();
  private readonly bgmCache: BgmCache | null;
  private readonly decoded = new Map<CampusPhase, AudioBuffer>();
  private readonly decodePending = new Map<CampusPhase, Promise<AudioBuffer | null>>();
  private decodedCtx: AudioContext | null = null;
  private voices: Voice[] = [];
  private generation = 0;
  private decoding: Promise<void> = Promise.resolve();
  private current: CampusPhase | null = null;

  constructor(options: PlayerOptions = {}) {
    this.engine = options.engine ?? audioEngine;
    this.tracks = options.tracks ?? BGM_TRACKS;
    this.fetchBytes = options.fetch ?? ((url) => fetch(url));
    this.warn = options.warn ?? ((...args) => console.warn(...args));
    this.bgmCache = options.cache === undefined ? defaultBgmCache : options.cache;
  }

  /** The last valid requested target; on failure it returns to the track actually playing. */
  get target(): CampusPhase | null {
    return this.current;
  }

  private async bytes(phase: CampusPhase): Promise<ArrayBuffer> {
    const cached = this.cache.get(phase);
    if (cached) {
      this.cache.delete(phase);
      this.cache.set(phase, cached);
      return cached;
    }
    const data = await this.loadBytes(phase);
    this.cache.delete(phase);
    this.cache.set(phase, data);
    while (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value!);
    return data;
  }

  /** Share cache lookup and download between priority prefetch and background warming. */
  private loadBytes(phase: CampusPhase): Promise<ArrayBuffer> {
    const existing = this.pending.get(phase);
    if (existing) return existing;
    const request = (async () => {
      const url = this.tracks[phase].url;
      let stored: ArrayBuffer | null = null;
      try { stored = await this.bgmCache?.match(url) ?? null; } catch { /* Cache is optional. */ }
      if (stored) return stored;
      const response = await this.fetchBytes(url);
      if (!response.ok) throw new Error(`BGM fetch failed: ${phase}`);
      let clone: Response | null = null;
      if (this.bgmCache && typeof response.clone === 'function') {
        try { clone = response.clone(); } catch { /* Playback can still use the response. */ }
      }
      const data = await response.arrayBuffer();
      if (this.bgmCache) {
        try {
          const copy = clone ?? (typeof Response !== 'undefined' ? new Response(data.slice(0)) : null);
          if (copy) await this.bgmCache.put(url, copy);
        } catch { /* Cache writes never prevent playback. */ }
      }
      return data;
    })();
    this.pending.set(phase, request);
    void request.finally(() => { if (this.pending.get(phase) === request) this.pending.delete(phase); }).catch(() => {});
    return request;
  }

  async warmCache(phase: CampusPhase): Promise<void> {
    if (!this.bgmCache || this.cache.has(phase)) return;
    try { await this.loadBytes(phase); } catch (error) { this.failed(phase, error); }
  }

  async pruneCache(): Promise<void> {
    try { await this.bgmCache?.prune(new Set(Object.values(this.tracks).map((track) => track.url))); }
    catch { /* Cache is optional. */ }
  }

  async predecode(phase: CampusPhase): Promise<void> {
    try {
      const ctx = this.engine.context();
      if (ctx) await this.decodedBuffer(ctx, phase);
    } catch (error) { this.failed(phase, error); }
  }

  private failed(phase: CampusPhase, error: unknown): void {
    this.cache.delete(phase);
    if (!this.warned.has(phase)) {
      this.warned.add(phase);
      try {
        this.warn(`Background music failed: ${phase}`, error);
      } catch {
        /* A warning must not interrupt playback. */
      }
    }
  }

  /** Fetch bytes without decoding, caching only the two most recently used tracks. */
  async prefetch(phase: CampusPhase): Promise<void> {
    try {
      await this.bytes(phase);
    } catch (error) {
      this.failed(phase, error);
    }
  }

  private fadeOut(voice: Voice, now: number, duration: number, curve: boolean): void {
    const param = voice.gain.gain;
    const value = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
    if (curve) {
      const points = equalPowerCurve('out', value);
      param.setValueCurveAtTime(points, now, duration);
    } else {
      param.linearRampToValueAtTime(0, now + duration);
    }
    voice.source.stop(now + duration);
  }

  private decodedBuffer(ctx: AudioContext, phase: CampusPhase): Promise<AudioBuffer | null> {
    if (this.decodedCtx !== ctx) {
      this.decoded.clear();
      this.decodePending.clear();
      this.decodedCtx = ctx;
    }
    const cached = this.decoded.get(phase);
    if (cached) {
      this.decoded.delete(phase);
      this.decoded.set(phase, cached);
      return Promise.resolve(cached);
    }
    const existing = this.decodePending.get(phase);
    if (existing) return existing;
    // Download independently; serialize only allocations, so a slow download cannot block a later target.
    const task = this.bytes(phase).then((data) => {
      const allocation = this.decoding.then(async () => {
        while (this.voices.length >= 2) await this.voices[0].ended;
        if (this.decodedCtx !== ctx) return null;
        const active = new Set(this.voices.map((voice) => voice.source.buffer));
        for (const [key, value] of this.decoded) {
          const total = new Set([...active, ...this.decoded.values()]);
          if (total.size < 2) break;
          if (!active.has(value)) this.decoded.delete(key);
        }
        const buffer = await ctx.decodeAudioData(data.slice(0));
        if (this.decodedCtx !== ctx) return null;
        this.decoded.set(phase, buffer);
        return buffer;
      });
      this.decoding = allocation.then(() => {}, () => {});
      return allocation;
    });
    this.decodePending.set(phase, task);
    void task.finally(() => { if (this.decodePending.get(phase) === task) this.decodePending.delete(phase); }).catch(() => {});
    return task;
  }

  /** Always resolves; only the latest request starts, and a third crossfade track waits for the oldest of two buffers to end. */
  async setTarget(phase: CampusPhase | null): Promise<void> {
    try {
      await this.applyTarget(phase);
    } catch (error) {
      if (phase !== null) this.failed(phase, error);
      if (this.current === phase) this.current = this.voices.at(-1)?.phase ?? null;
    }
  }

  private async applyTarget(phase: CampusPhase | null): Promise<void> {
    if (phase === this.current) return;
    const generation = ++this.generation;
    if (phase === null) {
      this.current = null;
      const ctx = this.engine.context();
      if (ctx) for (const voice of this.voices) this.fadeOut(voice, ctx.currentTime, BGM_FADE_OUT_S, false);
      return;
    }
    const ctx = this.engine.context();
    const bus = this.engine.bus('bgm');
    if (!ctx || !bus) return;
    this.current = phase;
    try {
      const buffer = await this.decodedBuffer(ctx, phase);
      if (!buffer || generation !== this.generation) return;
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const track = this.tracks[phase];
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = track.loopStartS;
      source.loopEnd = track.loopEndS;
      source.connect(gain);
      gain.connect(bus);
      let finish!: () => void;
      const ended = new Promise<void>((resolve) => { finish = resolve; });
      const voice = { phase, source, gain, ended };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        this.voices = this.voices.filter((entry) => entry !== voice);
        finish();
      };
      const crossfade = this.voices.length > 0;
      for (const old of this.voices) this.fadeOut(old, now, BGM_CROSSFADE_S, true);
      gain.gain.setValueAtTime(0, now);
      if (crossfade) {
        const points = equalPowerCurve('in');
        gain.gain.setValueCurveAtTime(points, now, BGM_CROSSFADE_S);
      } else {
        gain.gain.linearRampToValueAtTime(1, now + BGM_FADE_IN_S);
      }
      this.voices.push(voice);
      source.start(now, track.loopStartS);
    } catch (error) {
      this.failed(phase, error);
      if (generation === this.generation) this.current = this.voices.at(-1)?.phase ?? null;
    }
  }
}
