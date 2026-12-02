// POST /api/v1/clicks 스파이크 테스트: 행사 시작처럼 VUS(기본 계정 전부)명이 10초 만에 몰려 1분 동안 클릭한다.
// 로그인은 tokens.js로 미리 해 두므로 클릭만 몰린다. 사용법은 perf/README.md
import { VUS, clickOptions, clickOnce } from '../../lib/clicks.js';

export const options = clickOptions('spike', {
  executor: 'ramping-vus',
  startVUs: 0,
  stages: [
    { duration: '10s', target: VUS },
    { duration: '1m', target: VUS },
    { duration: '10s', target: 0 },
  ],
});

export default function () {
  clickOnce();
}
