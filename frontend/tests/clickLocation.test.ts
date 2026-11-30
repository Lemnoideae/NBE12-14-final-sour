import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClickLocation, LOCATION_MAX_AGE_MS, type LocationFix } from '../src/utils/clickLocation';

function fixture() {
  let time = 100_000;
  const watches: Array<{ ok: (fix: LocationFix) => void; fail: (error: { code: number }) => void; options: PositionOptions }> = [];
  const cleared: number[] = [];
  const timers = new Map<() => void, number>();
  const location = createClickLocation({ isSecure: () => true, now: () => time,
    geolocation: () => ({ watchPosition(ok, fail, options) { watches.push({ ok, fail, options }); return watches.length; }, clearWatch(id) { cleared.push(id); } }),
    schedule: (run, delay) => { timers.set(run, time + delay); return () => { timers.delete(run); }; },
  });
  const advance = (ms: number) => { time += ms; for (const [run, at] of [...timers]) if (at <= time) { timers.delete(run); run(); } };
  const fix = (accuracy = 25, timestamp = time): LocationFix => ({ timestamp, coords: { latitude: 37.5, longitude: 127, accuracy } });
  return { location, watches, cleared, timers, advance, fix };
}

test('활성 캠퍼스에서만 감시하고 정지하면 좌표와 타이머를 지운다', () => {
  const f = fixture();
  f.location.setEnabled(true); assert.equal(f.watches.length, 0);
  f.location.setActive(true); f.location.setActive(true);
  assert.equal(f.watches.length, 1);
  assert.deepEqual(f.watches[0].options, { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 });
  f.watches[0].ok(f.fix());
  const copy = f.location.getCoordinates()!; assert.deepEqual(copy, { latitude: 37.5, longitude: 127 });
  copy.latitude = 0; assert.equal(f.location.getCoordinates()?.latitude, 37.5);
  f.location.setActive(false); assert.deepEqual(f.cleared, [1]); assert.equal(f.location.getCoordinates(), undefined);
  assert.equal(f.timers.size, 0);
  f.location.setActive(true); assert.equal(f.watches.length, 2);
  f.watches[0].ok(f.fix()); f.watches[0].fail({ code: 1 });
  assert.equal(f.location.getSnapshot().status, 'locating');
  f.watches[1].ok(f.fix()); f.location.setEnabled(false);
  assert.deepEqual(f.cleared, [1, 2]); assert.equal(f.location.getCoordinates(), undefined);
});

test('권한 거부 후에는 끄고 다시 켜기 전까지 재시도하지 않는다', () => {
  const f = fixture(); f.location.setActive(true); f.location.setEnabled(true);
  f.watches[0].fail({ code: 1 }); assert.equal(f.location.getSnapshot().status, 'denied');
  assert.equal(f.location.getSnapshot().enabled, true); assert.deepEqual(f.cleared, [1]);
  f.location.setActive(false); f.location.setActive(true); f.location.setEnabled(true);
  assert.equal(f.watches.length, 1);
  f.location.setEnabled(false); f.location.setEnabled(true); assert.equal(f.watches.length, 2);
});

test('위치 유효성·정확도·만료를 확인하고 갱신마다 만료를 연장한다', () => {
  const f = fixture(); f.location.setEnabled(true); f.location.setActive(true);
  f.watches[0].ok(f.fix(101)); assert.equal(f.location.getSnapshot().status, 'inaccurate');
  assert.equal(f.location.getCoordinates(), undefined);
  f.watches[0].ok(f.fix(100)); f.advance(20_000); f.watches[0].ok(f.fix());
  f.advance(10_000); assert.ok(f.location.getCoordinates());
  f.advance(LOCATION_MAX_AGE_MS - 10_000); assert.equal(f.location.getCoordinates(), undefined);
  assert.equal(f.location.getSnapshot().status, 'expired');
  for (const fix of [f.fix(-1), f.fix(NaN), f.fix(2, 1), { ...f.fix(), coords: { latitude: 91, longitude: 0, accuracy: 5 } }]) {
    f.watches[0].ok(fix); assert.equal(f.location.getCoordinates(), undefined);
  }
  f.location.clear(); assert.equal(f.timers.size, 0);
});

for (const [code, status] of [[2, 'unavailable'], [3, 'timeout']] as const) {
  test(`위치 오류 ${code}를 분류하고 좌표를 지운다`, () => {
    const f = fixture(); f.location.setActive(true); f.location.setEnabled(true); f.watches[0].ok(f.fix()); f.watches[0].fail({ code });
    assert.equal(f.location.getSnapshot().status, status); assert.equal(f.location.getCoordinates(), undefined);
  });
}

test('지연된 만료 타이머, 미래 시각, 잘못된 좌표도 전송을 막는다', () => {
  let now = 100_000;
  let callback: ((fix: LocationFix) => void) | undefined;
  let expiry: (() => void) | undefined;
  const location = createClickLocation({ isSecure: () => true, now: () => now,
    geolocation: () => ({ watchPosition(ok) { callback = ok; return 1; }, clearWatch() {} }),
    schedule(run) { expiry = run; return () => { expiry = undefined; }; },
  });
  location.setActive(true); location.setEnabled(true);
  const fix = (latitude: number, longitude: number, accuracy: number, timestamp = now): LocationFix => ({ coords: { latitude, longitude, accuracy }, timestamp });
  for (const valid of [fix(0, 0, 100), fix(90, -180, 0)]) { callback!(valid); assert.ok(location.getCoordinates()); }
  for (const invalid of [fix(NaN, 0, 1), fix(0, 181, 1), fix(0, Infinity, 1), fix(0, 0, NaN), fix(0, 0, 2, now + 1), fix(0, 0, 2, NaN)]) {
    callback!(invalid); assert.equal(location.getCoordinates(), undefined);
  }
  callback!(fix(37, 127, 2, now - 1000)); now += LOCATION_MAX_AGE_MS - 1000;
  assert.equal(location.getCoordinates(), undefined);
  assert.equal(location.getSnapshot().status, 'expired'); assert.equal(expiry, undefined);
});

test('동기 감시 오류와 구독 해제를 처리한다', () => {
  let updates = 0;
  const location = createClickLocation({ isSecure: () => true, geolocation: () => ({ watchPosition() { throw new Error('unavailable'); }, clearWatch() {} }) });
  const unsubscribe = location.subscribe(() => { updates++; });
  location.setActive(true); location.setEnabled(true);
  assert.equal(location.getSnapshot().status, 'unavailable');
  unsubscribe(); const before = updates; location.clear(); assert.equal(updates, before);
});

test('비보안 및 미지원 환경에서는 감시하지 않는다', () => {
  let probed = 0;
  const insecure = createClickLocation({ isSecure: () => false, geolocation: () => { probed++; return undefined; } });
  insecure.setActive(true); insecure.setEnabled(true); assert.equal(insecure.getSnapshot().status, 'insecure'); assert.equal(probed, 0);
  const unsupported = createClickLocation({ isSecure: () => true, geolocation: () => undefined });
  unsupported.setActive(true); unsupported.setEnabled(true); assert.equal(unsupported.getSnapshot().status, 'unsupported');
});
