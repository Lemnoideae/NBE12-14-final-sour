// POST /api/v1/clicks 스모크 테스트: 스크립트와 계정이 맞는지 5 VU(학교 5곳)로 1분 확인
// 사용법은 perf/README.md
import { clickOptions, clickOnce } from '../../lib/clicks.js';

export const options = clickOptions('smoke', { executor: 'constant-vus', vus: 5, duration: '1m' });

export default function () {
  clickOnce();
}
