import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchContributionView } from '../src/utils/matchScoreView';
import type { AllianceMatch } from '../src/api/alliances';

const match = (contributions: AllianceMatch['contributions']): AllianceMatch => ({
  id: 1, allianceAId: 7, allianceBId: 8, winnerAllianceId: null, status: 'IN_PROGRESS', durationHours: 3,
  requestExpiredAt: '', scheduledStartAt: null, startedAt: null, endedAt: null, aScore: 3, bScore: 3, contributions,
});

test('학교 기여는 연합과 순서를 보존하고 반올림 합계를 100으로 맞춘다', () => {
  const data = match([
    { allianceId: 7, universityId: 1, universityName: '첫 학교', score: 1 },
    { allianceId: 7, universityId: 2, universityName: null, score: 2 },
    { allianceId: 8, universityId: 3, universityName: '상대', score: 3 },
    { allianceId: 8, universityId: 4, universityName: '상대2', score: 3 },
  ]);
  assert.deepEqual(matchContributionView(data, 7), [
    { universityId: 1, name: '첫 학교', score: 1, percent: 33 },
    { universityId: 2, name: '학교 #2', score: 2, percent: 67 },
  ]);
  assert.deepEqual(matchContributionView(data, 8)?.map((c) => c.percent), [50, 50]);
  assert.equal(matchContributionView(data, 99), null);
  assert.equal(matchContributionView(match([]), 7), null);
});

test('기여 합계가 0이면 비율을 생략하고 끝수는 마지막 학교에 배분한다', () => {
  const c = (score: number, universityId: number) => ({ allianceId: 7, universityId, universityName: '학교', score });
  assert.deepEqual(matchContributionView(match([c(0, 1), c(0, 2)]), 7)?.map((v) => v.percent), [null, null]);
  assert.deepEqual(matchContributionView(match([c(2, 1), c(1, 2)]), 7)?.map((v) => v.percent), [67, 33]);
});
