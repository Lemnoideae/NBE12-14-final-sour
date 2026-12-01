import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EARTH_RADIUS_METERS, libraryDistanceMeters, libraryProximity, selectLibraryDisplay } from '../src/utils/libraryDistance';

const origin = { latitude: 0, longitude: 0 };
const north = (meters: number) => ({ latitude: meters / EARTH_RADIUS_METERS * 180 / Math.PI, longitude: 0 });

test('서버와 같은 하버사인 거리로 99m와 101m를 구분한다', () => {
  assert.equal(libraryProximity(origin, [north(99)]), 'near');
  assert.equal(libraryProximity(origin, [north(101)]), 'far');
  assert.ok(Math.abs(libraryDistanceMeters(origin, north(100)) - 100) < 1e-10);
  assert.equal(libraryProximity(origin, [north(100)]), 'near');
});

test('여러 도서관 중 하나라도 반경 안이면 예상 보너스를 표시한다', () => {
  assert.equal(libraryProximity(origin, [north(101), north(99)]), 'near');
  assert.equal(libraryProximity(origin, [north(101), north(200)]), 'far');
  assert.equal(libraryProximity(origin, [north(99), north(100)]), 'near');
});

test('서버 판정이 예상치보다 우선하고 비활성 또는 만료면 숨긴다', () => {
  assert.equal(selectLibraryDisplay(true, true, 'near', { libraryBonus: false, multiplier: 1 }), null);
  assert.deepEqual(selectLibraryDisplay(true, true, 'far', { libraryBonus: true, multiplier: 1.2 }), { kind: 'confirmed', multiplier: 1.2 });
  assert.deepEqual(selectLibraryDisplay(true, true, 'near', null), { kind: 'expected' });
  assert.equal(selectLibraryDisplay(false, true, 'near', null), null);
  assert.equal(selectLibraryDisplay(true, false, 'near', { libraryBonus: true, multiplier: 1.2 }), null);
});

test('좌표 또는 학교 도서관이 없으면 판정하지 않는다', () => {
  assert.equal(libraryProximity(undefined, [origin]), 'unknown');
  assert.equal(libraryProximity(origin, undefined), 'unknown');
  assert.equal(libraryProximity(origin, []), 'unknown');
  assert.equal(libraryProximity(origin, [{ latitude: NaN, longitude: 127 }]), 'unknown');
});
