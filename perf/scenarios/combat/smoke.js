// 클릭·공격·지원 8:1:1 스모크 테스트: 10 VU(학교 10곳, 연합 5개)로 1분 동안 스크립트·계정·연합을 확인한다.
// 먼저 tokens.js(VUS 100 이상), combat/alliances.js를 실행한다. 사용법은 perf/README.md
import { combatOnce, combatOptions, verifyAlliances } from '../../lib/combat.js';

export const options = combatOptions({
  executor: 'constant-vus',
  vus: 10,
  duration: '1m',
  gracefulStop: '5s',
}, 2);

export function setup() {
  verifyAlliances();
}

export default combatOnce;
