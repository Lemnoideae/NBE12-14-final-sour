import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCampusPoller } from '../src/utils/campusPoller';
import type { CampusSnapshot, CampusSnapshotPart } from '../src/api/campus';

const snapshot = (failed: string[] = []): CampusSnapshot => ({
  activity: { second: 1, clicks: 1, attacks: 0, assists: 0 },
  detail: { id: 7, name: '학교', logoUrl: null, totalScore: 1, rank: 1, memberCount: 1, topDepartments: [], topContributors: [], isMyUniversity: true, isMyAlly: false, rankChange: null },
  effect: null, failed,
});

function harness(send: (parts: readonly CampusSnapshotPart[]) => Promise<CampusSnapshot> = async () => snapshot()) {
  let now = 0, hidden = false, fresh = false;
  let callback = () => {};
  const calls: CampusSnapshotPart[][] = [];
  const received: Array<{ parts: readonly CampusSnapshotPart[]; value: CampusSnapshot }> = [];
  const poller = createCampusPoller({
    now: () => now, isHidden: () => hidden, isFresh: () => fresh,
    interval: (fn) => { callback = fn; return () => { callback = () => {}; }; },
    request: (parts) => { calls.push([...parts]); return send(parts); },
    receive: (value, parts) => received.push({ value, parts }),
  });
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  const tick = async (ms = 1000) => { now += ms; callback(); await flush(); };
  return { poller, calls, received, tick, flush, setHidden: (v: boolean) => { hidden = v; }, setFresh: (v: boolean) => { fresh = v; } };
}

test('첫 조회와 1초 활동, 5초 상세, 신선한 활동 건너뛰기', async () => {
  const h = harness(); h.poller.start(); await h.flush();
  assert.deepEqual(h.calls, [['activity', 'detail', 'effect']]);
  await h.tick(); assert.deepEqual(h.calls[1], ['activity']);
  h.setFresh(true); await h.tick(); await h.tick(); await h.tick(); assert.equal(h.calls.length, 2);
  await h.tick(); assert.equal(h.calls.length, 2);
  await h.tick(); assert.deepEqual(h.calls[2], ['detail']);
  h.setFresh(false); await h.tick(5000); assert.deepEqual(h.calls[3], ['activity', 'detail']);
  h.poller.stop();
});

test('상세 응답이 수십 ms 늦어도 요청 시작 tick에서 5초마다 상세를 조회한다', async () => {
  let now = 0;
  let tick = () => {};
  const detailsAt: number[] = [];
  const pending: Array<() => void> = [];
  const poller = createCampusPoller({
    now: () => now, isHidden: () => false, isFresh: () => false,
    interval: (callback) => { tick = callback; return () => {}; },
    request: (parts) => {
      if (parts.includes('detail')) detailsAt.push(now);
      return new Promise((resolve) => pending.push(() => resolve(snapshot())));
    },
    receive: () => {},
  });
  const respond = async () => { now += 50; pending.shift()?.(); for (let i = 0; i < 10; i++) await Promise.resolve(); };
  poller.start(); await respond();
  for (let second = 1; second <= 10; second++) {
    now = second * 1000; tick();
    if (pending.length) await respond();
  }
  assert.deepEqual(detailsAt, [0, 5000, 10000]);
  poller.stop();
});

test('다섯 번째 tick이 1ms 일찍 와도 상세를 다음 초로 미루지 않는다', async () => {
  const h = harness();
  h.poller.start(); await h.flush(); h.setFresh(false);
  await h.tick(4999);
  assert.deepEqual(h.calls[1], ['activity', 'detail']);
  h.poller.stop();
});

test('활동이 2초마다 필요하면 5초에 대기하고 6초 활동 요청에 상세를 얹는다', async () => {
  const h = harness(); h.poller.start(); await h.flush();
  for (let second = 1; second <= 12; second++) {
    h.setFresh(second % 2 === 1);
    await h.tick();
  }
  assert.deepEqual(h.calls, [
    ['activity', 'detail', 'effect'], ['activity'], ['activity'], ['activity', 'detail'],
    ['activity'], ['activity'], ['activity', 'detail'],
  ]);
  h.poller.stop();
});

test('활동이 계속 신선하면 상세를 6초마다 단독 요청한다', async () => {
  const h = harness(); h.poller.start(); await h.flush(); h.setFresh(true);
  for (let second = 1; second <= 12; second++) {
    await h.tick();
    if (second === 5) assert.equal(h.calls.length, 1);
    if (second === 6) assert.deepEqual(h.calls[1], ['detail']);
  }
  assert.deepEqual(h.calls, [['activity', 'detail', 'effect'], ['detail'], ['detail']]);
  h.poller.stop();
});

test('숨긴 탭, 진행 중 요청, 오류 백오프와 중지 후 응답 무시', async () => {
  let resolve!: (value: CampusSnapshot) => void;
  let count = 0;
  const h = harness(() => {
    count++;
    if (count === 1) return new Promise((r) => { resolve = r; });
    if (count < 4) return Promise.reject(new Error('오류'));
    return Promise.resolve(snapshot());
  });
  h.setHidden(true); h.poller.start(); await h.tick(); assert.equal(count, 0);
  h.setHidden(false); await h.tick(); await h.tick(); assert.equal(count, 1);
  resolve(snapshot()); await h.flush(); await h.tick(); assert.equal(count, 2);
  await h.tick(); assert.equal(count, 2); await h.tick(); assert.equal(count, 3);
  await h.tick(3000); assert.equal(count, 3); await h.tick(); assert.equal(count, 4);
  h.poller.stop(); await h.tick(20_000); assert.equal(count, 4);
});

test('반복 오류 백오프는 2·4·8·10초에서 제한하고 성공 후 초기화한다', async () => {
  let n = 0;
  const h = harness(async () => { if (n++ < 5) throw new Error('offline'); return snapshot(); });
  h.poller.start(); await h.flush();
  for (const delay of [2000, 4000, 8000, 10000, 10000]) {
    const previous = h.calls.length;
    await h.tick(delay - 1000); assert.equal(h.calls.length, previous);
    await h.tick(); assert.equal(h.calls.length, previous + 1);
  }
  await h.tick(); assert.equal(h.calls.length, 7);
  h.poller.stop();
});

test('중지된 요청이 나중에 성공해도 결과를 반영하지 않는다', async () => {
  let resolve!: (value: CampusSnapshot) => void;
  const h = harness(() => new Promise((done) => { resolve = done; }));
  h.poller.start(); h.poller.stop(); resolve(snapshot()); await h.flush();
  assert.equal(h.received.length, 0);
});

test('상세 부분 실패는 받은 시각을 갱신하지 않아 다음 tick에 다시 요청한다', async () => {
  let n = 0;
  const h = harness(async () => snapshot(n++ === 0 ? ['detail'] : []));
  h.poller.start(); await h.flush(); h.setFresh(true); await h.tick();
  assert.deepEqual(h.calls[1], ['detail']);
  h.poller.stop();
});
