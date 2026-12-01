import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FICTIONAL_SCHOOL_ID, SCHOOL_ID } from '../src/data/schoolIds.ts';
import { REAL_UNIVERSITIES } from '../src/data/universitiesData.ts';

// V2 creates the original public schools, V14 adds the hidden operator school, and V20 adds new public schools.
function seedNames(filename: string): string[] {
  const sql = readFileSync(new URL(`../../src/main/resources/db/migration/${filename}`, import.meta.url), 'utf8');
  const insert = sql.match(/INSERT INTO university \(name\) VALUES([\s\S]*?);/);
  assert.ok(insert, filename);
  return [...insert[1].matchAll(/^\s*\('([^']+)'\)[,]?\s*$/gm)].map((match) => match[1]);
}

function publicSeedRows() {
  const original = seedNames('V2__seed_universities.sql');
  const additional = seedNames('V20__seed_additional_universities.sql');
  const hiddenSql = readFileSync(new URL('../../src/main/resources/db/migration/V14__add_hidden_operator_university.sql', import.meta.url), 'utf8');
  assert.match(hiddenSql, /INSERT INTO university \(name, hidden\) VALUES \('와플대학교', true\)/);
  assert.equal(original.length, 76);
  assert.equal(additional.length, 68);
  return [...original.map((name, index) => ({ id: index + 1, name })),
    ...additional.map((name, index) => ({ id: original.length + 2 + index, name }))];
}

test('SCHOOL_ID는 V2·V14·V20의 삽입 순서와 같다', () => {
  const rows = publicSeedRows();
  assert.deepEqual(Object.values(SCHOOL_ID), rows.map(row => row.id));
  assert.ok(!Object.values(SCHOOL_ID).some(id => Number(id) === 77));
});

test('프론트 학교 목록은 공개 시드 학교와 ID·이름이 일치한다', () => {
  const rows = publicSeedRows();
  const byId = new Map(REAL_UNIVERSITIES.map(school => [school.id, school.name]));
  assert.equal(byId.size, REAL_UNIVERSITIES.length, '학교 ID가 중복된다');
  for (const {id, name} of rows) assert.equal(byId.get(id), name, `school ${id}`);
  assert.equal(REAL_UNIVERSITIES.length, rows.length);
});

test('가상 학교 ID는 백엔드 ID와 겹칠 수 없다', () => {
  assert.ok(FICTIONAL_SCHOOL_ID < 1, 'IDENTITY는 1부터 시작하므로 가상 학교는 1 미만이어야 한다');
});
