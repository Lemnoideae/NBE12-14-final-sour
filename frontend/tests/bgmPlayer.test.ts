import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BGM_TRACKS } from '../src/data/bgmTracks';
import { BgmPlayer, BGM_CROSSFADE_S, BGM_FADE_IN_S, BGM_FADE_OUT_S } from '../src/utils/bgmPlayer';
import { BGM_CACHE_NAME, createBgmCache, type BgmCache } from '../src/utils/bgmCache';

class Param {
  value = 1;
  calls: { method: string; args: unknown[] }[] = [];
  setValueAtTime(...args: [number, number]) { this.value = args[0]; this.calls.push({ method: 'set', args }); return this; }
  cancelScheduledValues(...args: [number]) { this.calls.push({ method: 'cancel', args }); return this; }
  linearRampToValueAtTime(...args: [number, number]) { this.calls.push({ method: 'linear', args }); return this; }
  setValueCurveAtTime(...args: [Float32Array, number, number]) { this.calls.push({ method: 'curve', args }); return this; }
}
class Node {
  connections: unknown[] = [];
  disconnected = false;
  connect(node: unknown) { this.connections.push(node); }
  disconnect() { this.disconnected = true; }
}
class Gain extends Node { gain = new Param(); }
class Source extends Node {
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  starts: number[][] = [];
  stops: number[] = [];
  onended: (() => void) | null = null;
  start(...args: [number, number]) { this.starts.push(args); }
  stop(time: number) { this.stops.push(time); }
}
class Context {
  currentTime = 10;
  gains: Gain[] = [];
  sources: Source[] = [];
  decoded: ArrayBuffer[] = [];
  seen = new WeakSet<ArrayBuffer>();
  failDecode = false;
  createGain() { const gain = new Gain(); this.gains.push(gain); return gain; }
  createBufferSource() { const source = new Source(); this.sources.push(source); return source; }
  async decodeAudioData(bytes: ArrayBuffer) {
    if (this.seen.has(bytes) || this.failDecode) throw Error('decode failure');
    this.seen.add(bytes);
    this.decoded.push(bytes);
    return {};
  }
}
const asAudioContext = (ctx: Context) => ctx as unknown as AudioContext;
const asAudioNode = (node: Node) => node as unknown as GainNode;
function setup() {
  const ctx = new Context();
  const bus = new Node();
  const calls: string[] = [];
  const warnings: unknown[][] = [];
  const originals: ArrayBuffer[] = [];
  const fetch = async (url: string) => {
    calls.push(url);
    const bytes = new ArrayBuffer(8);
    originals.push(bytes);
    return { ok: true, arrayBuffer: async () => bytes };
  };
  const engine = { context: () => asAudioContext(ctx), bus: () => asAudioNode(bus) };
  const player = new BgmPlayer({ engine, fetch, warn: (...args) => warnings.push(args) });
  return { player, ctx, bus, calls, warnings, originals, engine, fetch };
}
const curve = (param: Param) => [...param.calls].reverse().find((call) => call.method === 'curve')!;

test('first track loops at metadata offset through bgm bus and fades in', async () => {
  const { player, ctx, bus, calls } = setup();
  await player.setTarget('day');
  const source = ctx.sources[0];
  assert.equal(player.target, 'day');
  assert.equal(source.loop, true);
  assert.equal(source.loopStart, BGM_TRACKS.day.loopStartS);
  assert.equal(source.loopEnd, BGM_TRACKS.day.loopEndS);
  assert.deepEqual(source.starts, [[10, BGM_TRACKS.day.loopStartS]]);
  assert.deepEqual(source.connections, [ctx.gains[0]]);
  assert.deepEqual(ctx.gains[0].connections, [bus]);
  assert.deepEqual(ctx.gains[0].gain.calls.map((call) => [call.method, ...call.args]), [['set', 0, 10], ['linear', 1, 10 + BGM_FADE_IN_S]]);
  await player.setTarget('day');
  assert.equal(calls.length, 1);
  assert.equal(ctx.sources.length, 1);
});

test('crossfade uses equal-power curves and stops the old source', async () => {
  const { player, ctx } = setup();
  await player.setTarget('day');
  ctx.gains[0].gain.value = 0.7;
  ctx.currentTime = 20;
  await player.setTarget('night');
  const old = curve(ctx.gains[0].gain);
  const next = curve(ctx.gains[1].gain);
  const a = old.args[0] as Float32Array;
  const b = next.args[0] as Float32Array;
  assert.ok(Math.abs(a[0] - 0.7) < 1e-6);
  assert.equal(a.at(-1), 0);
  assert.equal(b[0], 0);
  assert.equal(b.at(-1), 1);
  assert.ok(Math.abs(a[32] - 0.7 * Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(b[32] - Math.SQRT1_2) < 1e-6);
  assert.deepEqual(old.args.slice(1), [20, BGM_CROSSFADE_S]);
  assert.deepEqual(next.args.slice(1), [20, BGM_CROSSFADE_S]);
  assert.deepEqual(ctx.sources[0].stops, [24]);
});

test('last request wins even if the previous fetch resolves later', async () => {
  const { ctx, engine } = setup();
  const pending = new Map<string, (value: { ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }) => void>();
  const fetch = (url: string) => new Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>((resolve) => pending.set(url, resolve));
  const player = new BgmPlayer({ engine, fetch });
  const a = player.setTarget('day');
  const b = player.setTarget('night');
  await new Promise((resolve) => setImmediate(resolve));
  const response = { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  pending.get(BGM_TRACKS.night.url)!(response);
  await b;
  pending.get(BGM_TRACKS.day.url)!(response);
  await a;
  assert.equal(player.target, 'night');
  assert.equal(ctx.sources.length, 1);
  assert.equal(ctx.sources[0].loopEnd, BGM_TRACKS.night.loopEndS);
});

test('stale in-flight decoding is discarded before the latest decode starts', async () => {
  const { player, ctx } = setup();
  const decode = ctx.decodeAudioData.bind(ctx);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let started = 0;
  ctx.decodeAudioData = async (bytes: ArrayBuffer) => {
    started++;
    if (started === 1) await gate;
    return decode(bytes);
  };
  const first = player.setTarget('day');
  await new Promise((resolve) => setImmediate(resolve));
  const latest = player.setTarget('night');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, 1);
  release();
  await Promise.all([first, latest]);
  assert.equal(started, 2);
  assert.equal(ctx.sources.length, 1);
  assert.equal(player.target, 'night');
});

test('interrupted fades cancel automation before new curves; null fades and stops', async () => {
  const { player, ctx } = setup();
  await player.setTarget('day');
  ctx.gains[0].gain.value = 0.6;
  await player.setTarget('night');
  ctx.gains[1].gain.value = 0.4;
  ctx.currentTime = 11;
  const next = player.setTarget('dusk');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(ctx.decoded.length, 2, 'third buffer waits for the oldest fade to end');
  assert.equal(ctx.sources.length, 2);
  const decoded = (player as unknown as { decoded: Map<string, unknown> }).decoded;
  assert.ok(new Set([...decoded.values(), ...ctx.sources.map((source) => source.buffer)]).size <= 2);
  ctx.sources[0].onended?.();
  await next;
  const methods = ctx.gains[1].gain.calls.map((call) => call.method);
  assert.deepEqual(methods.slice(-3), ['cancel', 'set', 'curve']);
  assert.equal(ctx.sources[0].stops.at(-1), 14);
  assert.equal(ctx.sources[0].disconnected, true);
  await player.setTarget(null);
  assert.equal(player.target, null);
  for (const source of ctx.sources.slice(1)) assert.equal(source.stops.at(-1), 11 + BGM_FADE_OUT_S);
  for (const gain of ctx.gains.slice(1)) assert.deepEqual(gain.gain.calls.at(-1), { method: 'linear', args: [0, 11 + BGM_FADE_OUT_S] });
});

test('failed fetches and decodes warn once, preserve playing track and retry', async () => {
  for (const mode of ['http', 'throw', 'decode'] as const) {
    const { player, ctx, calls, warnings, engine, fetch } = setup();
    await player.setTarget('day');
    let failures = 0;
    const failingFetch = async (url: string) => {
      if (url === BGM_TRACKS.night.url) {
        failures++;
        if (mode === 'throw') throw Error('network');
        if (mode === 'http') return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
        ctx.failDecode = true;
      }
      return fetch(url);
    };
    const p = new BgmPlayer({ engine, fetch: failingFetch, warn: (...args) => warnings.push(args) });
    ctx.failDecode = false;
    await p.setTarget('day');
    const playing = ctx.sources.at(-1)!;
    await p.setTarget('night');
    assert.equal(p.target, 'day', mode);
    assert.deepEqual(playing.stops, [], mode);
    await p.setTarget('night');
    assert.equal(failures, 2, mode);
    assert.equal(warnings.length, 1, mode);
    assert.ok(calls.length >= 1);
  }
});

test('prefetch shares bytes and replay reuses its decoded buffer', async () => {
  const { player, ctx, calls, originals } = setup();
  await player.prefetch('day');
  assert.equal(ctx.decoded.length, 0);
  await player.setTarget('day');
  assert.equal(calls.length, 1);
  assert.notEqual(ctx.decoded[0], originals[0]);
  await player.setTarget(null);
  ctx.sources[0].onended?.();
  await player.setTarget('day');
  assert.equal(calls.length, 1);
  assert.equal(ctx.decoded.length, 1);
});

test('prefetch shares in-flight fetch and LRU evicts the least recently used bytes', async () => {
  const { player, calls } = setup();
  await Promise.all([player.prefetch('day'), player.prefetch('day')]);
  assert.equal(calls.length, 1);
  await player.prefetch('night');
  await player.prefetch('day'); // Touch day so night becomes least recently used.
  await player.prefetch('dusk');
  await player.setTarget('night');
  assert.equal(calls.filter((url) => url === BGM_TRACKS.night.url).length, 2);
  assert.equal(calls.filter((url) => url === BGM_TRACKS.day.url).length, 1);
});

test('ended source disconnects and is removed before the next fade', async () => {
  const { player, ctx } = setup();
  await player.setTarget('day');
  await player.setTarget(null);
  ctx.sources[0].onended?.();
  assert.equal(ctx.sources[0].disconnected, true);
  assert.equal(ctx.gains[0].disconnected, true);
  await player.setTarget('night');
  assert.equal(ctx.gains[1].gain.calls.at(-1)?.method, 'linear');
});

test('setTarget resolves even if context creation or warning delivery throws', async () => {
  const player = new BgmPlayer({
    engine: { context: () => { throw Error('audio unavailable'); }, bus: () => null },
    warn: () => { throw Error('warning unavailable'); },
  });
  await assert.doesNotReject(player.setTarget('day'));
  assert.equal(player.target, null);
});

test('persistent cache hit, miss and background warm preserve the RAM LRU', async () => {
  const { ctx, engine, calls, fetch } = setup();
  const entries = new Map<string, ArrayBuffer>();
  const cache: BgmCache = {
    match: async (url) => entries.get(url)?.slice(0) ?? null,
    put: async (url, response) => { entries.set(url, await response.arrayBuffer()); },
    prune: async () => {},
  };
  entries.set(BGM_TRACKS.day.url, new ArrayBuffer(8));
  const player = new BgmPlayer({ engine, fetch, cache });
  await player.prefetch('day');
  assert.equal(calls.length, 0);
  await player.prefetch('night');
  assert.ok(entries.has(BGM_TRACKS.night.url));
  await player.warmCache('dusk');
  assert.ok(entries.has(BGM_TRACKS.dusk.url));
  entries.delete(BGM_TRACKS.day.url);
  await player.setTarget('day');
  assert.equal(calls.filter((url) => url === BGM_TRACKS.day.url).length, 0, 'warm did not evict day from RAM');
  assert.equal(ctx.decoded.length, 1);
});

test('Cache Storage prunes only stale normalized URLs and degrades safely', async () => {
  const requests = [new Request('http://localhost/assets/day.mp3'), new Request('http://localhost/old.mp3')];
  const deleted: string[] = [];
  const storage = { open: async (name: string) => {
    assert.equal(name, BGM_CACHE_NAME);
    return { keys: async () => requests, delete: async (request: Request) => { deleted.push(request.url); return true; },
      match: async () => undefined, put: async () => { throw new DOMException('full', 'QuotaExceededError'); } };
  } } as unknown as CacheStorage;
  const warnings: unknown[][] = [];
  const cache = createBgmCache(storage, (...args) => warnings.push(args));
  await cache.prune(new Set(['/assets/day.mp3']));
  assert.deepEqual(deleted, ['http://localhost/old.mp3']);
  await cache.put('/a', new Response('x'));
  await cache.put('/a', new Response('x'));
  assert.equal(warnings.length, 1);
  const unavailable = createBgmCache(null);
  assert.equal(await unavailable.match('/a'), null);
  await unavailable.put('/a', new Response('x'));
  await unavailable.prune(new Set());
});

test('cache security and response read errors do not escape', async () => {
  const warnings: unknown[][] = [];
  const denied = createBgmCache({ open: async () => { throw new DOMException('denied', 'SecurityError'); } } as unknown as CacheStorage,
    (...args) => warnings.push(args));
  assert.equal(await denied.match('/x'), null);
  await denied.prune(new Set());
  assert.equal(warnings.length, 1);
  const unreadable = createBgmCache({ open: async () => ({ match: async () => ({ arrayBuffer: async () => { throw Error('read'); } }) }) } as unknown as CacheStorage,
    (...args) => warnings.push(args));
  assert.equal(await unreadable.match('/x'), null);
  assert.equal(warnings.length, 2);
});

test('predecode tolerates missing and throwing audio contexts without fetching', async () => {
  let requests = 0;
  for (const context of [() => null, () => { throw Error('unavailable'); }]) {
    const player = new BgmPlayer({ engine: { context, bus: () => null }, warn: () => {},
      fetch: async () => { requests++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; } });
    await player.predecode('day');
  }
  assert.equal(requests, 0);
});

test('changing audio context discards decoded buffers', async () => {
  const { ctx, bus, fetch } = setup();
  const next = new Context();
  let active = ctx;
  const player = new BgmPlayer({ engine: { context: () => asAudioContext(active), bus: () => asAudioNode(bus) }, fetch });
  await player.predecode('day');
  active = next;
  await player.predecode('day');
  assert.equal(ctx.decoded.length, 1);
  assert.equal(next.decoded.length, 1);
});

test('pruneCache forwards all current tracks', async () => {
  const { engine, fetch } = setup();
  let valid = new Set<string>();
  const cache: BgmCache = { match: async () => null, put: async () => {}, prune: async (urls) => { valid = new Set(urls); } };
  await new BgmPlayer({ engine, fetch, cache }).pruneCache();
  assert.deepEqual(valid, new Set(Object.values(BGM_TRACKS).map((track) => track.url)));
});

test('predecode is silent and shares concurrent work with setTarget', async () => {
  const { player, ctx, calls } = setup();
  const prepare = player.predecode('day');
  const play = player.setTarget('day');
  await Promise.all([prepare, play]);
  assert.equal(calls.length, 1);
  assert.equal(ctx.decoded.length, 1);
  assert.equal(ctx.sources.length, 1);
  assert.equal(ctx.sources[0].buffer != null, true);
});

test('eviction redecodes with a fresh byte copy and at most two unique buffers', async () => {
  const { player, ctx, calls, originals } = setup();
  const decode = ctx.decodeAudioData.bind(ctx);
  ctx.decodeAudioData = async (bytes) => decode(structuredClone(bytes, { transfer: [bytes] }));
  await player.predecode('day');
  assert.equal(ctx.sources.length, 0);
  await player.predecode('night');
  await player.prefetch('day'); // Keep day in the byte LRU while its decoded buffer is evicted.
  await player.predecode('dusk');
  await player.setTarget('day');
  assert.equal(ctx.decoded.length, 4);
  assert.notEqual(ctx.decoded[0], ctx.decoded[3]);
  assert.notEqual(ctx.decoded[3], originals[0]);
  assert.equal(originals[0].byteLength, 8, 'decode did not detach the cached original');
  assert.equal(calls.filter((url) => url === BGM_TRACKS.day.url).length, 1);
  const decoded = (player as unknown as { decoded: Map<string, unknown> }).decoded;
  const retained = new Set([...decoded.values(), ...ctx.sources.map((source) => source.buffer)]);
  assert.ok(retained.size <= 2);
});

test('missing context or bus leaves target unchanged and does not fetch', async () => {
  for (const missing of ['context', 'bus'] as const) {
    const { ctx, bus } = setup();
    let fetched = false;
    const player = new BgmPlayer({
      engine: { context: () => missing === 'context' ? null : asAudioContext(ctx), bus: () => missing === 'bus' ? null : asAudioNode(bus) },
      fetch: async () => { fetched = true; return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; },
    });
    await player.setTarget('day');
    await player.setTarget(null);
    assert.equal(player.target, null);
    assert.equal(fetched, false);
    assert.equal(ctx.sources.length, 0);
  }
});
