// POST /api/v1/clicks 스트레스 테스트: 계정 전부(학교 100곳 × PER_UNIVERSITY)의 20% → 50% → 100%로 올려 한계를 찾는다.
// 운영에서는 실행되지 않는다(lib/config.js). 사용법은 perf/README.md
import { clickOptions, clickOnce } from '../../lib/clicks.js';
import { TOTAL_ACCOUNTS } from '../../lib/accounts.js';

const step = (ratio) => Math.max(1, Math.floor(TOTAL_ACCOUNTS * ratio));

export const options = clickOptions('stress', {
  executor: 'ramping-vus',
  startVUs: 0,
  stages: [
    { duration: '3m', target: step(0.2) },
    { duration: '3m', target: step(0.2) },
    { duration: '3m', target: step(0.5) },
    { duration: '3m', target: step(0.5) },
    { duration: '3m', target: step(1) },
    { duration: '3m', target: step(1) },
    { duration: '1m', target: 0 },
  ],
});

export default function () {
  clickOnce();
}
