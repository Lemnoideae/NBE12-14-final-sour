// POST /api/v1/clicks 부하 테스트: VUS(기본 계정 전부, 학교 100곳 × PER_UNIVERSITY)까지 2분 동안 늘리고 10분 유지한다.
// 먼저 tokens.js로 토큰을 발급한다. 사용법은 perf/README.md
import { VUS, clickOptions, clickOnce } from '../../lib/clicks.js';

export const options = clickOptions('load', {
  executor: 'ramping-vus',
  startVUs: 0,
  stages: [
    { duration: '2m', target: VUS },
    { duration: '10m', target: VUS },
    { duration: '30s', target: 0 },
  ],
});

export default function () {
  clickOnce();
}
