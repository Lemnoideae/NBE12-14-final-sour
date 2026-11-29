// Sound effects and background music share one context; only this engine connects their buses to destination.
type BusName = 'sfx' | 'bgm';

function browserContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return AudioCtx ? new AudioCtx() : null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buses: Record<BusName, GainNode> | null = null;
  private targets: Record<BusName, number> = { sfx: 1, bgm: 1 };

  constructor(private readonly createContext: () => AudioContext | null = browserContext) {}

  /** Lazily create the shared context and connect both buses to its output. */
  context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const ctx = this.createContext();
    if (!ctx) return null;
    const sfx = ctx.createGain();
    const bgm = ctx.createGain();
    sfx.gain.value = this.targets.sfx;
    bgm.gain.value = this.targets.bgm;
    sfx.connect(ctx.destination);
    bgm.connect(ctx.destination);
    this.ctx = ctx;
    this.buses = { sfx, bgm };
    return ctx;
  }

  /** Return an existing bus without creating a context. */
  bus(name: BusName): GainNode | null { return this.buses?.[name] ?? null; }

  /** Remember a gain target and smooth live changes with a 0.03-second time constant. */
  setBusGain(name: BusName, gain: number): void {
    this.targets[name] = gain;
    if (this.ctx && this.buses) this.buses[name].gain.setTargetAtTime(gain, this.ctx.currentTime, 0.03);
  }

  /** Create the context if needed and resume it when suspended, ignoring rejected resumes. */
  async unlock(): Promise<void> {
    const ctx = this.context();
    if (ctx?.state === 'suspended') {
      try { await ctx.resume(); } catch { /* browser denied resume */ }
    }
  }
}

export const audioEngine = new AudioEngine();
