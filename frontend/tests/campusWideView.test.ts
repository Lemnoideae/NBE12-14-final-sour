import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campusFrameMaxHeight, hasCampusGrowthRoom, createCampusWideViewStore } from '../src/utils/campusWideView';

test('캠퍼스 프레임 상한과 24px 경계', () => {
  assert.equal(campusFrameMaxHeight(366), 400);
  assert.equal(hasCampusGrowthRoom(366, 376), true);
  assert.equal(hasCampusGrowthRoom(366, 376.01), false);
});

test('저장소에 선택을 기억하고 예외는 기본값으로 처리한다', () => {
  const values = new Map<string, string>();
  const store = createCampusWideViewStore(() => ({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } }));
  assert.equal(store.load(), false);
  store.save(true);
  assert.equal(store.load(), true);
  const broken = createCampusWideViewStore(() => { throw new Error('blocked'); });
  assert.equal(broken.load(), false);
  assert.doesNotThrow(() => broken.save(true));
});
