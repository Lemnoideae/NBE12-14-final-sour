// 클릭·공격·지원 8:1:1 부하 테스트: VUS(기본 100, 학교마다 1개)까지 2분 동안 늘리고 10분 유지한다.
// 먼저 tokens.js(VUS 이상), combat/alliances.js를 실행한다. 사용법은 perf/README.md
import { combatOnce, combatOptions, verifyAlliances } from '../../lib/combat.js';

const vus = Number(__ENV.VUS || 100);

export const options = combatOptions({
  executor: 'ramping-vus',
  startVUs: 0,
  stages: [
    { duration: '2m', target: 500 },
    { duration: '2m', target: 1000 },
    { duration: '2m', target: 1500 },
    { duration: '2m', target: 2000 },
    { duration: '2m', target: 2500 },
    { duration: '2m', target: 3000 },
    { duration: '2m', target: 3500 },
    { duration: '2m', target: 4000 },
    // { duration: '2m', target: 4500 },
    // { duration: '2m', target: 5000 },
    // { duration: '2m', target: 5000 },
    { duration: '2m', target: 4000 },
    { duration: '30s', target: 0 },
  ],
  gracefulRampDown: '5s',
  gracefulStop: '5s',
}, 13);

export function setup() {
  verifyAlliances();
}

export default combatOnce;
