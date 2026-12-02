import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REAL_UNIVERSITIES } from '../src/data/universitiesData.ts';
import {
  ADMINISTRATIVE_REGIONS, administrativeRegionOf, countAdministrativeRegions, schoolsInAdministrativeRegion,
} from '../src/data/schoolAdministrativeRegion.ts';

test('17개 시·도가 중복 없이 정의되고 모든 공개 대학은 정확히 한 시·도에 속한다', () => {
  assert.equal(ADMINISTRATIVE_REGIONS.length, 17);
  assert.equal(new Set(ADMINISTRATIVE_REGIONS).size, 17);
  const missing = REAL_UNIVERSITIES.filter((school) => !administrativeRegionOf(school)).map((school) => school.name);
  assert.deepEqual(missing, []);
  const ids = ADMINISTRATIVE_REGIONS.flatMap((region) => schoolsInAdministrativeRegion(REAL_UNIVERSITIES, region).map((school) => school.id));
  assert.deepEqual(ids.sort((a, b) => a - b), REAL_UNIVERSITIES.map((school) => school.id).sort((a, b) => a - b));
});

test('광주광역시와 경기도 광주시를 구별하고 통합 권역을 분리한다', () => {
  assert.equal(administrativeRegionOf({ region: '경기', city: '광주' }), '경기');
  assert.equal(administrativeRegionOf({ region: '전라', city: '광주' }), '광주');
  assert.equal(administrativeRegionOf({ region: '전라', city: '임실' }), '전북');
  assert.equal(administrativeRegionOf({ region: '전라', city: '나주' }), '전남');
  assert.equal(administrativeRegionOf({ region: '충남·대전', city: '대전' }), '대전');
  assert.equal(administrativeRegionOf({ region: '충남·대전', city: '금산' }), '충남');
  assert.equal(administrativeRegionOf({ region: '충남·대전', city: '세종' }), '세종');
  assert.equal(administrativeRegionOf({ region: '경상', city: '부산' }), '부산');
  assert.equal(administrativeRegionOf({ region: '경상', city: '대구' }), '대구');
  assert.equal(administrativeRegionOf({ region: '경상', city: '울산' }), '울산');
  assert.equal(administrativeRegionOf({ region: '경상', city: '구미' }), '경북');
  assert.equal(administrativeRegionOf({ region: '경상', city: '김해' }), '경남');
});

test('시·도별 대학 수 합계는 공개 대학 수와 같고 빈 지역도 포함한다', () => {
  const counts = countAdministrativeRegions(REAL_UNIVERSITIES);
  assert.equal(counts.size, 17);
  assert.equal([...counts.values()].reduce((sum, n) => sum + n, 0), REAL_UNIVERSITIES.length);
  assert.equal(counts.get('세종'), schoolsInAdministrativeRegion(REAL_UNIVERSITIES, '세종').length);
  assert.equal(countAdministrativeRegions([]).get('세종'), 0);
});

test('지역 필터는 기존 순서를 유지하고 미분류 학교를 제외한다', () => {
  assert.deepEqual(schoolsInAdministrativeRegion(REAL_UNIVERSITIES, '전체'), REAL_UNIVERSITIES);
  assert.deepEqual(schoolsInAdministrativeRegion(REAL_UNIVERSITIES, '서울'), REAL_UNIVERSITIES.filter((school) => school.region === '서울'));
  assert.deepEqual(schoolsInAdministrativeRegion([{ region: '기타', city: '비공개 학교' }, { region: '경상', city: '미등록 도시' }], '전체'), []);
});
